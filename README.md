# @citemine/docext

Native Node.js document extraction engine built for [CiteMine](https://github.com/corvo007/Citemine).

Provides:
- PDF rendering, structured text extraction, and embedded image extraction via MuPDF
- 25-class document layout detection (`pp_doclayoutv3.onnx`)
- Table structure recognition (`tatr_structure.onnx`) aligned with MuPDF text lines
- Glyph fingerprint, encoding, and neural glyph repair
- Shared ONNX Runtime (`1.31.1`) session host (`createSession` / `runSession`) for host-managed models
- Out-of-process native crash reporting via `sentry-native` (`sentry-crash`)

## Supported Platforms

Prebuilt platform binaries are published as optional npm packages for Node.js 22+ (ESM only):
- `@citemine/docext-darwin-arm64`
- `@citemine/docext-win32-x64`
- `@citemine/docext-linux-x64`

## Building from Source

Requires CMake, a C++17 compiler toolchain (Xcode Command Line Tools on macOS, Visual Studio 2022+ C++ tools on Windows, or `build-essential` + `libcurl4-openssl-dev` on Linux), and Node.js 22+.

```sh
npm install --ignore-scripts --omit=optional --package-lock=false
node scripts/setup-deps.mjs
npm run build:native
npm run build
node scripts/smoke-test.mjs
```

`setup-deps.mjs` downloads ONNX Runtime `1.31.1` headers and shared libraries and compiles MuPDF `1.27.0` from source into `native/lib/`.

## Runtime Environment Variables

- `CITEMINE_FORCE_CPU=1`: Force CPU execution for ONNX Runtime sessions instead of GPU acceleration (CoreML, DirectML, WebGPU).

## License

AGPL-3.0. See [LICENSE](LICENSE).
