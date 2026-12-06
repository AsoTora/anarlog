# macOS meeting tests

Run these tests on an unlocked Mac with Accessibility and Screen Recording access for the test runner. For the live test, grant System Audio access to the app and download Soniqo Parakeet Streaming in the test profile. Launch the app with `--profile "$ANARLOG_E2E_DIR/profile"` to prepare that profile, then quit the app before the tests start.

```sh
export ANARLOG_APP_PATH=/absolute/path/to/Anarlog.app
export ANARLOG_E2E_DIR="$(mktemp -d)"
export E2E_TELEMETRY_DISABLED=1
npm ci --ignore-scripts
npm test
```

The export test uses a local test endpoint for the summary and writes the export to the test directory. Use `npm test -- --grep 'generates a summary'` to run it without a speech model.
