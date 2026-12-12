import { defineConfig } from "@playwright/test";

// The suite drives an installed Chrome; it never downloads a browser.
//   E2E_CHROME_PATH     path to the Chrome binary (default /usr/bin/google-chrome)
//   E2E_CHROME_CHANNEL  use a Playwright channel instead of a path, e.g. "chrome" on CI
//   E2E_WORKERS         parallel workers (default 2)
// Run it through `npm run e2e` (e2e/run.mjs), which builds and starts the servers these URLs point at.
const channel = process.env.E2E_CHROME_CHANNEL;
const executablePath = process.env.E2E_CHROME_PATH ?? "/usr/bin/google-chrome";

export default defineConfig({
  testDir: "./e2e",
  outputDir: "./e2e/.results/artifacts",
  timeout: 45_000,
  expect: { timeout: 8_000 },
  fullyParallel: false,
  workers: Number(process.env.E2E_WORKERS ?? 2),
  retries: 0,
  forbidOnly: Boolean(process.env.CI),
  reporter: [["list"], ["json", { outputFile: "e2e/.results/report.json" }]],
  use: {
    baseURL: process.env.E2E_BASE_URL ?? "http://127.0.0.1:3210",
    browserName: "chromium",
    headless: true,
    viewport: { width: 1280, height: 800 },
    launchOptions: {
      ...(channel ? { channel } : { executablePath }),
      // No proxy and no DNS for anything but this machine: the suite cannot reach the internet even by accident.
      args: ["--no-sandbox", "--disable-dev-shm-usage", "--no-proxy-server", "--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost, EXCLUDE 127.0.0.1"],
    },
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
});
