const MODEL = "onnx-community/whisper-tiny";
const MODEL_REVISION = "ff4177021cc41f7db950912b73ea4fdf7d01d8e7";
const MODEL_BASE = `https://huggingface.co/${MODEL}/resolve/${MODEL_REVISION}/`;
const RUNTIME_BASE = "https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.8.1/dist/";

// These are the published browser bundle and its matching ONNX Runtime build.
const RUNTIME = [
  ["transformers.min.js", "text/javascript", "sha384-sOua6i337lNLWtuIG44PBf5JXIvhoicFClCcI4XHDe/eHW3dwhQ3Y6t6wQjfRrkT"],
  ["ort-wasm-simd-threaded.jsep.mjs", "text/javascript", "sha384-7GJqH5vc83Yt7VHwrMXTM8bNCrt/e/8eCtok8zlB2u5dwqmhzSakzCkQWrfYGRN4"],
  ["ort-wasm-simd-threaded.jsep.wasm", "application/wasm", "sha384-u/bDsx39c+wt0LbHmOCydxt4fyiig3118hQgOTfOvrfkgScM4hRo2IwTtlxyoI02"]
];

const MODEL_FILES = new Map(Object.entries({
  "config.json": "sha256-Rq7qCkBq++tWP8jlnKEGCSA99Cma9qg/c3Uv7zae/S0=",
  "generation_config.json": "sha256-9cZ+Wk9xAvjLTQWLyV2idrvBnu7JlyZ8O7DyXvaPrNE=",
  "preprocessor_config.json": "sha256-pqdtKMk+2yc2aeueCwY2or3bsScsMmHke3ym39usG40=",
  "tokenizer.json": "sha256-J/xHa/5/FymUgL4ic/wGCOTVqZq6KrXexTdLRILRpWY=",
  "tokenizer_config.json": "sha256-KkxCgc+fUaxszEBv3HEaCHr+ZTD2cfp7gJU+3EmCdc4=",
  "onnx/encoder_model_quantized.onnx": "sha256-KvSkFMpHqjD2EkYBfl/oKwqNIpKB0SVbpmaip/a4TRk=",
  "onnx/decoder_model_merged_quantized.onnx": "sha256-JegHqWK2NJNW0OpdDf5TC35b8OKkhK7KA1nQMUP63dM="
}).map(([name, integrity]) => [MODEL_BASE + name, integrity]));

const fetchAsset = globalThis.fetch.bind(globalThis);
const loadingIds = new Set();
const metadataRequests = new Map();
let wasmUrl;
let modelPromise;
let transcribing = false;
let loadingProgress = 0;

function send(type, id, data = {}) {
  globalThis.postMessage({ type, id, ...data });
}

function reportProgress(progress) {
  if (progress <= loadingProgress) return;
  loadingProgress = progress;
  for (const id of loadingIds) send("progress", id, { progress });
}

function fetchVerified(url, integrity) {
  return fetchAsset(url, {
    method: "GET",
    mode: "cors",
    credentials: "omit",
    referrerPolicy: "no-referrer",
    cache: "force-cache",
    integrity
  });
}

// The public network allowlist in this worker only accepts versioned assets.
// Return a 404 for optional files the runtime may probe.
globalThis.fetch = async input => {
  const url = typeof input === "string" ? input : input instanceof URL ? input.href : input?.url;
  if (url && url === wasmUrl) return fetchAsset(wasmUrl);
  const integrity = MODEL_FILES.get(url);
  if (!integrity || !loadingIds.size) return new Response(null, { status: 404 });
  if (!url.endsWith(".json")) return fetchVerified(url, integrity);
  // The tokenizer and feature extractor can request the same configuration
  // concurrently. Start only one verified download and give each its own body.
  if (!metadataRequests.has(url)) metadataRequests.set(url, fetchVerified(url, integrity));
  return (await metadataRequests.get(url)).clone();
};

async function readRuntimeFile([name, type, integrity]) {
  const response = await fetchVerified(RUNTIME_BASE + name, integrity);
  if (!response.ok) throw new Error("Voice runtime download failed.");
  return new Blob([await response.arrayBuffer()], { type });
}

async function initializeModel() {
  const assets = await Promise.all(RUNTIME.map(readRuntimeFile));
  const [bundleUrl, factoryUrl, binaryUrl] = assets.map(asset => URL.createObjectURL(asset));
  wasmUrl = binaryUrl;
  try {
    reportProgress(32);
    const { env, pipeline } = await import(bundleUrl);
    env.allowLocalModels = false;
    env.useBrowserCache = false;
    env.backends.onnx.wasm.numThreads = 1;
    env.backends.onnx.wasm.proxy = false;
    env.backends.onnx.wasm.wasmPaths = { mjs: factoryUrl, wasm: binaryUrl };

    let encoder = 0;
    let decoder = 0;
    const model = await pipeline("automatic-speech-recognition", MODEL, {
      revision: MODEL_REVISION,
      device: "wasm",
      dtype: "q8",
      progress_callback: event => {
        const fraction = event.status === "done" ? 1
          : event.status === "progress" && event.total > 0 ? Math.min(1, event.loaded / event.total) : 0;
        if (event.file === "onnx/encoder_model_quantized.onnx") encoder = Math.max(encoder, fraction);
        if (event.file === "onnx/decoder_model_merged_quantized.onnx") decoder = Math.max(decoder, fraction);
        reportProgress(Math.floor(37 + 61 * (encoder * 0.25 + decoder * 0.75)));
      }
    });
    reportProgress(100);
    return model;
  } finally {
    for (const url of [bundleUrl, factoryUrl, binaryUrl]) URL.revokeObjectURL(url);
    wasmUrl = undefined;
    metadataRequests.clear();
  }
}

async function getModel(id) {
  loadingIds.add(id);
  try {
    if (!modelPromise) {
      loadingProgress = 0;
      modelPromise = initializeModel().catch(error => {
        modelPromise = undefined;
        throw error;
      });
    } else if (loadingProgress < 100) {
      send("progress", id, { progress: loadingProgress });
    }
    return await modelPromise;
  } finally {
    loadingIds.delete(id);
  }
}

// Audio input is normalized mono PCM at Whisper's fixed 16 kHz sample rate.
const MIN_SAMPLES = 4_000;
const MAX_SAMPLES = 16_000 * 15;
function hasSpeechLevel(samples) {
  let peak = 0;
  let energy = 0;
  for (const sample of samples) {
    if (!Number.isFinite(sample) || Math.abs(sample) > 1.01) throw new Error("Invalid PCM sample.");
    peak = Math.max(peak, Math.abs(sample));
    energy += sample * sample;
  }
  return peak >= 0.007 && Math.sqrt(energy / samples.length) >= 0.0015;
}

globalThis.addEventListener("message", async event => {
  const { type, id, samples } = event.data ?? {};
  if (!Number.isSafeInteger(id)) return;

  if (type === "load") {
    try {
      await getModel(id);
      send("ready", id);
    } catch {
      send("error", id, { message: "Whisper Tiny konnte nicht geladen werden. Bitte prüfe die Internetverbindung und versuche es erneut." });
    }
    return;
  }

  if (type !== "transcribe") return;
  if (!(samples instanceof Float32Array) || samples.length < MIN_SAMPLES || samples.length > MAX_SAMPLES) {
    send("error", id, { message: "Die Aufnahme ist zu kurz, zu lang oder ungültig." });
    return;
  }
  if (transcribing) {
    samples.fill(0);
    send("error", id, { message: "Eine Sprachaufnahme wird bereits erkannt." });
    return;
  }

  transcribing = true;
  try {
    let text = "";
    if (hasSpeechLevel(samples)) {
      const model = await getModel(id);
      const result = await model(samples, {
        language: "de",
        task: "transcribe",
        return_timestamps: false,
        max_new_tokens: 80,
        do_sample: false
      });
      text = String(result.text ?? "").replace(/\s+/g, " ").trim().slice(0, 350);
    }
    send("transcript", id, { text });
  } catch {
    send("error", id, { message: "Spracherkennung fehlgeschlagen. Bitte versuche es erneut." });
  } finally {
    samples.fill(0);
    transcribing = false;
  }
});
