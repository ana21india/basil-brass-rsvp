import { defineConfig } from "@playwright/test";

// Browser tests against a LOCAL copy of the app, driving your installed Chrome (no download).
// Safety: Gmail, Resend and Gemini are switched off, only TEST- events are touched (the agent and the
// mail sender ignore every other event in this mode), and the clock route is enabled for TEST- events.
const PORT = 3320;

export default defineConfig({
  testDir: "./e2e",
  testMatch: /.*\.spec\.ts/,
  timeout: 120_000,
  expect: { timeout: 20_000 },
  workers: 1, // one shared database: run one test at a time
  retries: 0,
  reporter: [["list"]],
  use: {
    baseURL: `http://localhost:${PORT}`,
    channel: "chrome",
    headless: true,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  webServer: {
    command: `npx next dev -p ${PORT}`,
    url: `http://localhost:${PORT}/api/state`,
    reuseExistingServer: false,
    timeout: 180_000,
    env: {
      ENABLE_TEST_ROUTES: "1",
      E2E_OFFLINE_AI: "1",
      E2E_TEST_EVENTS_ONLY: "1",
      GMAIL_USER: "",
      GMAIL_APP_PASSWORD: "",
      RESEND_API_KEY: "",
      GEMINI_API_KEY: "",
      MOCK_RECIPIENT: "",
    },
  },
});
