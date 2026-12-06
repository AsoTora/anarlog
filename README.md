# Anarlog

This fork of [Anarlog](https://github.com/fastrepl/anarlog) records meetings and displays a live transcript on Apple Silicon Macs. Soniqo Parakeet Streaming transcribes on the Mac, and Whisper Base can transcribe after recording. Download the transcription model you choose in **Manage local models**. Ollama, LM Studio, and llama-server generate summaries through a loopback connection.

Notes and transcripts use the existing Anarlog SQLite library. The export menu writes Markdown to a folder you choose, including a Proton Drive sync folder.

## Build and test

The [macOS build workflow](.github/workflows/local-desktop.yaml) builds the Apple Silicon app from `main` and uploads `Anarlog-local-macOS-arm64` to the workflow run.

For local development, use the toolchain pinned in `apps/desktop-gpui/rust-toolchain.toml` and Xcode with the Metal Toolchain. From `apps/desktop-gpui`, run:

```sh
cargo run --locked
```

This opens an isolated library. The [desktop test guide](apps/desktop-gpui/tests/e2e/README.md) explains how to verify recording, summaries, and export with synthetic data.

## License

The desktop app and community source are distributed under the [MIT license](LICENSE). See [LICENSING.md](LICENSING.md) for the licensing boundary and [Fastrepl’s Anarlog repository](https://github.com/fastrepl/anarlog) for upstream development.
