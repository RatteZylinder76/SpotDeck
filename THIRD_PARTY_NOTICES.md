# js-yaml 4.3.2

The standalone `index.html` embeds the unmodified `dist/js-yaml.min.js` browser distribution from the official npm release `js-yaml@4.3.2`.

- Upstream tag: <https://github.com/nodeca/js-yaml/tree/4.3.2>
- Upstream commit and npm `gitHead`: `79ca68d90f333fbe6d9e42827527e62636200191`
- Release package: <https://registry.npmjs.org/js-yaml/-/js-yaml-4.3.2.tgz>
- Embedded distribution size: 43,644 bytes.
- SHA-256 of the exact embedded distribution bytes, including its source-map comment and trailing newline: `32391560601990bb6e0daabd8106a35a6a539de088532413931a70a4cb4f4769`.

The downloaded release tarball was verified against the npm registry's SHA-512 integrity value before extracting the distribution, license and package metadata. Its `gitHead` matches the fixed upstream tag. No package installation or build hooks were run. Upstream stopped committing generated `dist/` files in 4.2.0, so the published npm package supplies the official browser build.

This update adds upstream parser hardening. SpotDeck retains its JSON schema and bounded-input validation; the update does not assert that a known advisory was exploitable through SpotDeck.

(The MIT License)

Copyright (C) 2011-2015 by Vitaly Puzrin

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in
all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN
THE SOFTWARE.

# Jarvis speech recognition

SpotDeck downloads approximately 66 MB of runtime and model files when the user first prepares Whisper. The Web Worker verifies each download against the pinned hashes and transcribes short microphone clips locally. [Worker source](voice/whisper-worker.mjs)

- **Transformers.js 3.8.1**, copyright Hugging Face, Apache License 2.0. The verified browser bundle and its matching WebAssembly files come from the published distribution. [Release and license](https://github.com/huggingface/transformers.js/tree/3.8.1) · [Published browser files](https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.8.1/dist/)
- **ONNX Runtime Web**, copyright Microsoft Corporation, MIT License. Transformers.js 3.8.1 declares the runtime version `1.22.0-dev.20250409-89f8206ba4`. [Dependency declaration](https://github.com/huggingface/transformers.js/blob/3.8.1/package.json) · [ONNX Runtime license](https://github.com/microsoft/onnxruntime/blob/main/LICENSE)
- **Whisper Tiny and optional Whisper Small multilingual**, copyright OpenAI, MIT License for the upstream code and weights. SpotDeck uses the quantized ONNX conversions pinned to separate model revisions in the worker. [Whisper license](https://github.com/openai/whisper/blob/main/LICENSE) · [Tiny ONNX](https://huggingface.co/onnx-community/whisper-tiny/tree/ff4177021cc41f7db950912b73ea4fdf7d01d8e7) · [Small ONNX](https://huggingface.co/onnx-community/whisper-small/tree/36050c46d777d46dc4b5f43f6d90574fc38f8732)

The development smoke test transcribed a CC0 German audio sample with the production runtime and model in a simulated worker. It covered model initialization, speech recognition and confirmed zero network requests during transcription. [Public audio sample from Thorsten-Voice](https://huggingface.co/Thorsten-Voice/Piper-Thorsten-CC0/blob/main/samples/testsaetze/10.wav)

# Jarvis workshop voice

The short German replies in `voice/natural-voice.mjs` were generated offline with Piper 1.4.2 and the CC0 Thorsten-Voice model. The deployed files contain only compressed MP3 output. The inference library and model are build-time inputs. [Pinned Thorsten-Voice model and license](https://huggingface.co/Thorsten-Voice/Piper-Thorsten-CC0/tree/9beb8542b91ec176ad58adbf9f6085f96b6caa17) · [Piper source](https://github.com/OHF-Voice/piper1-gpl)
