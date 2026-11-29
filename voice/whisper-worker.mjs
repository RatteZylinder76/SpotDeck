const RUNTIME_BASE = "https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.8.1/dist/";

// These are the published browser bundle and its matching ONNX Runtime build.
const RUNTIME = [
  ["transformers.min.js", "text/javascript", "sha384-sOua6i337lNLWtuIG44PBf5JXIvhoicFClCcI4XHDe/eHW3dwhQ3Y6t6wQjfRrkT"],
  ["ort-wasm-simd-threaded.jsep.mjs", "text/javascript", "sha384-7GJqH5vc83Yt7VHwrMXTM8bNCrt/e/8eCtok8zlB2u5dwqmhzSakzCkQWrfYGRN4"],
  ["ort-wasm-simd-threaded.jsep.wasm", "application/wasm", "sha384-u/bDsx39c+wt0LbHmOCydxt4fyiig3118hQgOTfOvrfkgScM4hRo2IwTtlxyoI02"]
];

const COMMON_MODEL_FILES = {
  "preprocessor_config.json": "sha256-pqdtKMk+2yc2aeueCwY2or3bsScsMmHke3ym39usG40=",
  "tokenizer.json": "sha256-J/xHa/5/FymUgL4ic/wGCOTVqZq6KrXexTdLRILRpWY=",
  "tokenizer_config.json": "sha256-KkxCgc+fUaxszEBv3HEaCHr+ZTD2cfp7gJU+3EmCdc4="
};
function modelVariant(name, revision, hashes) {
  const repo = `onnx-community/whisper-${name}`;
  const base = `https://huggingface.co/${repo}/resolve/${revision}/`;
  return { repo, revision, files: new Map(Object.entries({ ...COMMON_MODEL_FILES, ...hashes })
    .map(([path, integrity]) => [base + path, integrity])) };
}
const TINY = modelVariant("tiny", "ff4177021cc41f7db950912b73ea4fdf7d01d8e7", {
  "config.json": "sha256-Rq7qCkBq++tWP8jlnKEGCSA99Cma9qg/c3Uv7zae/S0=",
  "generation_config.json": "sha256-9cZ+Wk9xAvjLTQWLyV2idrvBnu7JlyZ8O7DyXvaPrNE=",
  "onnx/encoder_model_quantized.onnx": "sha256-KvSkFMpHqjD2EkYBfl/oKwqNIpKB0SVbpmaip/a4TRk=",
  "onnx/decoder_model_merged_quantized.onnx": "sha256-JegHqWK2NJNW0OpdDf5TC35b8OKkhK7KA1nQMUP63dM="
});
const SMALL = modelVariant("small", "36050c46d777d46dc4b5f43f6d90574fc38f8732", {
  "config.json": "sha256-RXhU1FLxdmHhl9dK7hK450+3W6MOv6p0JtDWHqHgihg=",
  "generation_config.json": "sha256-9TiygiDGptbxrxRY1BQcrLTvSWPfPemKGUkEQMQS3fA=",
  "onnx/encoder_model_quantized.onnx": "sha256-pDqD88U2HNWRz6fDbxS0PPfLIvR6QVzBSo1Ve+gA+pI=",
  "onnx/decoder_model_merged_quantized.onnx": "sha256-7AfDy7ZBcsOXkeJu6HCmWsIrRYw2civ+J3az2/dB4Mk="
});

const fetchAsset = globalThis.fetch.bind(globalThis);
const loadingIds = new Set();
const metadataRequests = new Map();
let wasmUrl;
let selectedModel = TINY;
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
  const integrity = selectedModel.files.get(url);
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
    const model = await pipeline("automatic-speech-recognition", selectedModel.repo, {
      revision: selectedModel.revision,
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

const MUSIC_CONTEXT = "Spotify commands: Play an English song by an artist.";
async function recognize(model, samples, language, musicContext = false) {
  const options = { language, task: "transcribe", return_timestamps: false, max_new_tokens: 80, do_sample: false };
  if (musicContext) {
    const cfg = model.model.generation_config;
    const tokens = [cfg?.decoder_start_token_id, cfg?.lang_to_id?.["<|de|>"], cfg?.task_to_id?.transcribe, cfg?.no_timestamps_token_id];
    if (tokens.every(Number.isInteger)) {
      options.decoder_input_ids = [
        ...model.tokenizer.encode("<|startofprev|> " + MUSIC_CONTEXT, { add_special_tokens: false }),
        ...tokens
      ];
    }
  }
  const result = await model(samples, options);
  let text = String(result.text ?? "").replace(/\s+/g, " ").trim();
  if (musicContext && text.startsWith(MUSIC_CONTEXT)) text = text.slice(MUSIC_CONTEXT.length).trim();
  return text.slice(0, 350);
}

globalThis.addEventListener("message", async event => {
  const { type, id, samples, model: requested, alternative } = event.data ?? {};
  if (!Number.isSafeInteger(id)) return;

  if (type === "load") {
    try {
      const variant = requested === "small" ? SMALL : TINY;
      if (modelPromise && variant !== selectedModel) throw new Error("Restart worker for model changes.");
      selectedModel = variant;
      await getModel(id);
      send("ready", id);
    } catch {
      send("error", id, { message: "Whisper konnte nicht geladen werden. Bitte prüfe die Internetverbindung und versuche es erneut." });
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
    let alternatives = [];
    if (hasSpeechLevel(samples)) {
      const model = await getModel(id);
      if (alternative === true && selectedModel === TINY) {
        const mixed = await recognize(model, samples, "de", true).catch(() => "");
        const english = await recognize(model, samples, "en").catch(() => "");
        alternatives = [...new Set([mixed, english].filter(Boolean))];
      } else {
        text = await recognize(model, samples, "de");
      }
    }
    send("transcript", id, { text, alternatives });
  } catch {
    send("error", id, { message: "Spracherkennung fehlgeschlagen. Bitte versuche es erneut." });
  } finally {
    samples.fill(0);
    transcribing = false;
  }
});
