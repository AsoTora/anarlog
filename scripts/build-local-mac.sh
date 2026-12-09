#!/usr/bin/env bash
# Builds the local-only Apple Silicon app bundle and zip (replaces the old local-desktop workflow).
# Usage: scripts/build-local-mac.sh [out-dir]   (default: dist/local-mac)
set -euo pipefail

root="$(cd "$(dirname "$0")/.." && pwd)"
out="${1:-$root/dist/local-mac}"
test "$(uname -m)" = arm64

export ANARLOG_CHANNEL=stable
export MACOSX_DEPLOYMENT_TARGET=15.0
export CARGO_PROFILE_RELEASE_DEBUG=0
export CARGO_PROFILE_RELEASE_INCREMENTAL=false
export CARGO_PROFILE_RELEASE_OPT_LEVEL=s
export CARGO_PROFILE_RELEASE_STRIP=symbols
export APP_VERSION="$(jq -er .version "$root/release-version.json")"

command -v cargo >/dev/null || { echo "cargo not found: install rustup (https://rustup.rs); apps/desktop-gpui/rust-toolchain.toml pins the toolchain." >&2; exit 1; }
cd "$root/apps/desktop-gpui"
cargo build --locked --release --bin desktop-gpui

bin=target/release/desktop-gpui
fail() { echo "$1" >&2; exit 1; }
if strings -a "$bin" | grep -ioE 'posthog|(^|[^[:alnum:]])sentry([^[:alnum:]]|$)|sentry[-_]core'; then
  fail 'Unexpected analytics or crash reporting code in the desktop binary.'
fi
if strings -a "$bin" | grep -ioF 'https://api.anarlog.so/mcp'; then
  fail 'Unexpected hosted MCP endpoint in the desktop binary.'
fi
if strings -a "$bin" | grep -ioE 'api\.(deepgram\.com|assemblyai\.com|openai\.com|anthropic\.com|groq\.com)|auth\.openai\.com|openrouter\.ai'; then
  fail 'Unexpected hosted provider endpoint in the default desktop binary.'
fi

cargo test --locked --release --lib local_only::tests
cargo test --locked --release --lib live_transcript_is_selected_by_default_and_explicit_tab_choices_are_preserved
cargo test --locked --release --lib export_writes_the_chosen_parts_into_the_export_folder_and_remembers_them

rm -rf "$out"
python3 packaging/bundle_local_mac.py --binary "$bin" \
  --version "$APP_VERSION" --commit "$(git rev-parse HEAD)" --out "$out"
"$out/Anarlog.app/Contents/MacOS/anarlog" --help >/dev/null

echo "Built $out/Anarlog.app and $out/Anarlog-macOS-arm64.zip"
echo "Sign before installing: \"\$HOME/.config/anarlog-signing/sign.sh\" <path-to-Anarlog.app>"
