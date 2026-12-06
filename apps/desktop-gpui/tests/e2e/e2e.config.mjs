import { desktop } from "@e2e-dev/desktop";
import { isAbsolute, join } from "node:path";

const appPath = process.env.ANARLOG_APP_PATH;
const testDirectory = process.env.ANARLOG_E2E_DIR;
if (
  !appPath ||
  !isAbsolute(appPath) ||
  !testDirectory ||
  !isAbsolute(testDirectory)
) {
  throw new Error(
    "Set ANARLOG_APP_PATH and ANARLOG_E2E_DIR to absolute paths.",
  );
}

export default {
  tests: "tests/**/*.e2e.mjs",
  workers: 1,
  timeout: process.env.ANARLOG_E2E_OLLAMA_URL ? 120_000 : 75_000,
  targets: [
    {
      name: "mac",
      engine: desktop({ physicalInput: true }),
      app: {
        appPath,
        launchArguments: ["--profile", join(testDirectory, "profile")],
      },
    },
  ],
};
