#!/usr/bin/env bash
# Local replacement for GitHub CI. Fast checks by default; --full adds the Rust workspace.
set -euo pipefail

cd "$(dirname "$0")/.."
full=false
[[ "${1:-}" == "--full" ]] && full=true

step() { printf '\n==> %s\n' "$*"; }

step "Swift bridge modules"
python3 .github/scripts/test_check_swift_bridge_modules.py
python3 .github/scripts/check_swift_bridge_modules.py

step "Script tests"
node --test scripts/dev.test.mjs apps/desktop-gpui/packaging/prepare-meeting-helpers.test.mjs
python3 -m unittest discover -s apps/desktop-gpui/packaging

step "JS lint"
pnpm exec oxlint --quiet packages/ browser-meeting-extension/

step "Format (changed files vs main)"
base="$(git merge-base main HEAD)"
{ git diff --name-only --diff-filter=ACMR -z "$base"; git ls-files --others --exclude-standard -z; } |
  xargs -0 pnpm exec dprint check --allow-no-files

command -v cargo >/dev/null || { echo "cargo not found: install rustup (https://rustup.rs); apps/desktop-gpui/rust-toolchain.toml pins the toolchain." >&2; exit 1; }
cd apps/desktop-gpui
step "cargo fmt"
cargo fmt --check

if $full; then
  step "cargo clippy"
  cargo clippy --locked --workspace --all-targets --no-deps -- -D warnings
  step "cargo test"
  cargo test --locked --workspace
fi

step "All checks passed"
