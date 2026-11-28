"use strict";

const { defineConfig, devices } = require("@playwright/test");

module.exports = defineConfig({
  testDir: "./e2e",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 30_000,
  expect: { timeout: 5_000 },
  reporter: [["list"], ["html", { open: "never" }]],
  use: {
    ...devices["Desktop Chrome"],
    headless: true,
    reducedMotion: "reduce",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    serviceWorkers: "block",
    ignoreHTTPSErrors: !!process.env.VQ_E2E_TLS_CERT
  },
  projects: [
    { name: "chromium", use: { browserName: "chromium" } },
    ...(process.env.VQ_E2E_TLS_CERT ? [{ name: "webkit", use: { browserName: "webkit" } }] : [])
  ]
});
