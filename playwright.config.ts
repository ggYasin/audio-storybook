import { defineConfig, devices } from "@playwright/test";

const baseURL = process.env.E2E_BASE_URL ?? "http://127.0.0.1:4000";

export default defineConfig({
  testDir: "./tests/e2e",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 60_000,
  expect: {
    // Local Next.js development routes can take several seconds to compile on first visit.
    timeout: 15_000,
  },
  reporter: [["list"], ["html", { open: "never" }]],
  use: {
    baseURL,
    ignoreHTTPSErrors: true,
    locale: "fa-IR",
    timezoneId: "Asia/Tehran",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    video: "retain-on-failure",
  },
  projects: [
    {
      name: "chromium-mobile",
      use: { ...devices["Pixel 7"], browserName: "chromium" },
    },
    {
      name: "chromium-tablet-landscape",
      // Keep iPad dimensions/touch behavior while using the same locally available engine.
      use: { ...devices["iPad Pro 11 landscape"], browserName: "chromium" },
    },
    {
      name: "chromium-mobile-landscape",
      use: { ...devices["Pixel 7 landscape"], browserName: "chromium" },
    },
  ],
});
