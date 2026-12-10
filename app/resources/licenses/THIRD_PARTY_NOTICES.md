# Third-party notices

Memuar — Copyright (c) 2026 Yulia Kazakulova (Moje Lab). MIT License (see LICENSE).

Based on Yogurt — Copyright (c) 2026 Frigade. MIT License.
https://github.com/FrigadeHQ/yogurt  (full text: licenses/yogurt-MIT.txt)

Memuar includes or uses third-party software under its own licences.

- Licence texts for bundled and statically linked code are in [app/resources/licenses](app/resources/licenses). Installers ship them in a `licenses` folder.
  - Fonts: Bricolage Grotesque (OFL).
  - UI: Base UI, Motion, Hugeicons, and `@animate-ui/react` (MIT + Commons Clause, not covered by Memuar's MIT license).
  - Speech: whisper.cpp / ggml, Silero VAD, cpp-httplib, nlohmann/json.
  - Telling speakers apart: sherpa-onnx (Apache-2.0) and the ONNX Runtime inside its packages (MIT).
  - Audio recorders: libopus and the `ogg` crate (BSD-3-Clause).
  - Windows and Linux: the NVIDIA CUDA runtime inside node-llama-cpp's CUDA backends, and the web2 word list.
- The app's JavaScript dependencies are listed in `LICENSES.txt`, generated at build time next to the renderer bundle (`out/renderer`) and the main-process bundle (`out/main`).
- Notices: Gemma is provided under and subject to the Gemma Terms of Use found at gemma.ai/resources/terms; use of Gemma is subject to the Gemma Prohibited Use Policy: gemma.ai/resources/prohibited_use_policy. See `licenses/NOTICE-Gemma.txt`.

## Models

Memuar doesn't ship any models in this repo or the installers. It downloads them from their publishers' Hugging Face pages on first run, and each keeps its own terms:

- Gemma 4 (E2B, E4B, 26B A4B): Google, Apache-2.0 (rights holder: Google LLC). See `licenses/gemma-4-Apache-2.0.txt`.
- Qwen3 1.7B and gpt-oss (20B, 120B): Apache-2.0.
- Whisper (speech to text) and Silero VAD (voice detection): MIT.
- Parakeet TDT 0.6B v3 (speech to text in the 25 languages it covers) by NVIDIA: CC BY 4.0. This app downloads converted weights, the GGML q8_0 file from ggml-org/parakeet-GGUF, converted from NVIDIA's original and quantized to 8 bits. The credit and licence text are in `licenses/parakeet-tdt-0.6b-v3-CC-BY-4.0.txt`.
- TitaNet Large (telling speakers apart by voice) by NVIDIA: CC BY 4.0. This app downloads converted weights, the ONNX file from the sherpa-onnx project's speaker models, converted from NVIDIA's original. The credit and licence text are in `licenses/titanet-large-CC-BY-4.0.txt`.
- GigaAM v3/v4 (speech to text in Russian) by Sber (GigaChat Team): MIT. Memuar downloads the sherpa-onnx ONNX export from k2-fsa/sherpa-onnx's published models; the licence text is in `licenses/gigaam-MIT.txt`.
- EmbeddingGemma 300M: converted to GGUF and quantized to Q8_0 by [ggml-org](https://huggingface.co/ggml-org/embeddinggemma-300M-GGUF). Provided under and subject to the Gemma Terms of Use (`licenses/gemma-terms-of-use.txt`). See `licenses/NOTICE-Gemma.txt` and `licenses/gemma-prohibited-use-policy.txt`.
