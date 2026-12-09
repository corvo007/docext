# @citemine/docext

## Processing Pipeline

```
PDF -> MuPDF (render / structured text / embedded images)
    -> PP-DocLayoutV3 (ORT: DirectML / CoreML ML Program / WebGPU / CPU, 25 layout classes)
    -> TATR (ORT, same; tatr_structure.onnx stored as fp16 and cast to fp32 at load; header boxes deduplicated by overlap) + MuPDF text matching -> Markdown tables
    -> Native regions -> Host TypeScript post-processing (in CiteMine)
```

## Build & Verification

```sh
npm install --ignore-scripts --omit=optional --package-lock=false
node scripts/setup-deps.mjs
npm run build:native
npm run build
node scripts/smoke-test.mjs
```

Prebuilt binaries are produced by GitHub Actions for `win32-x64`, `darwin-arm64`, and `linux-x64` (Intel Mac is no longer published). Model weights are hosted separately (Hugging Face `Corvo007/citemine-models`) and passed in via `init({ modelDir })`.

## Runtime & Threading Invariants

- **Single in-process ONNX Runtime**: ORT 1.31.1 shared libraries are distributed beside `docext.node` inside each platform package (`onnxruntime.dll` + `DirectML.dll` + `dxcompiler.dll` on Windows, `libonnxruntime.1.dylib` on macOS, `libonnxruntime.so.1` on Linux). The native addon does NOT statically link ORT; `initOnnxRuntime` loads the shared library dynamically at runtime and resolves `OrtGetApiBase`. Compile-time ORT headers (`native/lib/onnxruntime/include`) must never be newer than the distributed runtime library.
- **GPU selection & fallback**: Execution provider setup (CoreML ML Program with compile cache, DirectML, WebGPU) and GPU fallback (probe on startup; fall back to CPU on blank-input failure or when WebGPU is slower than CPU) live in `native/src/ort_runtime.cpp`. Setting `CITEMINE_FORCE_CPU=1` forces CPU execution.
- **Multi-thread lifetime**: The addon can be loaded across multiple Node worker threads. Extraction models and MuPDF context belong to the thread that calls `initLayout`; other threads exiting must not release them. The ORT library and environment are shared across `ModelSession` instances (`createSession` / `runSession`) and must only be torn down after the last thread exits and all sessions and in-flight inference calls have completed.
- **Native crash reporting**: Uses `sentry-native` (`native` backend) statically linked into `docext.node` with out-of-process `sentry-crash` (and `sentry-wer.dll` on Windows) staged beside `docext.node`.

## Engineering Rules

- When evaluating an acceleration backend, always check node coverage and partition count before comparing milliseconds; any backend that changes numerical precision must be compared box-by-box against CPU output.
- Build options do not prove binary capabilities: before publishing native binaries, verify actual exported symbols, runtime linkage, and dynamic library paths with `nm`, `otool -L`, or `readelf -d`.
- DETR-style detectors (such as TATR) lack hard non-maximum suppression (NMS): for classes whose overlap changes semantics (such as table headers), post-processing must perform class-specific geometric deduplication keeping the tighter box rather than stacking heuristics.
