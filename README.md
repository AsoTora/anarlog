# Anarlog

This fork of [Anarlog](https://github.com/fastrepl/anarlog) records meetings and displays a live transcript on Apple Silicon Macs. Soniqo Parakeet Streaming transcribes on the Mac, and Whisper Base can transcribe after recording. Download the transcription model you choose in **Manage local models**. Ollama, LM Studio, and llama-server generate summaries through a loopback connection.

Notes and transcripts use the existing Anarlog SQLite library. The export menu writes Markdown to a folder you choose, including a Proton Drive sync folder.

## Build and test

There is no GitHub CI; everything runs on your Mac. From the repository root:

```sh
pnpm check         # fast checks
pnpm check:full    # adds desktop clippy and tests
pnpm build:mac     # release app in dist/local-mac/
```

For local development, use the toolchain pinned in `apps/desktop-gpui/rust-toolchain.toml` and Xcode with the Metal Toolchain. From `apps/desktop-gpui`, run:

```sh
cargo run --locked
```

This opens an isolated library. The [desktop test guide](apps/desktop-gpui/tests/e2e/README.md) explains how to verify recording, summaries, and export with synthetic data.

## Install a local build on macOS

Quit Anarlog and back up `~/Library/Application Support/anarlog` before you replace the app bundle.

Use the same **Anarlog Local Signing** identity for every local install. Before you move the new bundle into `/Applications`, run `~/.config/anarlog-signing/sign.sh` with the path to the staged bundle. Immediately after you install the bundle, sign the installed copy and verify it before you open it.

```sh
"$HOME/.config/anarlog-signing/sign.sh" /Applications/Anarlog.app
codesign --verify --deep --strict /Applications/Anarlog.app
codesign -dr - /Applications/Anarlog.app
```

Check that the designated requirement uses `com.hyprnote.stable` and the same certificate leaf as the previous build. This lets macOS keep the Microphone and System Audio Recording grants when the app changes.

The local certificate has no Apple Team ID. Keep `com.apple.security.cs.disable-library-validation` enabled in the local signing helper so the Hardened Runtime can load the SQLite extension inside the signed app bundle.

## License

The desktop app and community source are distributed under the [MIT license](LICENSE). See [LICENSING.md](LICENSING.md) for the licensing boundary and [Fastrepl’s Anarlog repository](https://github.com/fastrepl/anarlog) for upstream development.
