import { defineConfig } from "@playwright/test";

// Read-only checks of the LIVE site (no events are created, nothing is emailed).
//   npm run e2e:deployed
//   BASE_URL=https://your-site.vercel.app npm run e2e:deployed
export default defineConfig({
  testDir: "./e2e-deployed",
  testMatch: /.*\.spec\.ts/,
  timeout: 60_000,
  expect: { timeout: 20_000 },
  workers: 1,
  reporter: [["list"]],
  use: {
    baseURL: process.env.BASE_URL || "https://basil-brass-rsvp-ananta17.vercel.app",
    channel: "chrome",
    headless: true,
    trace: "retain-on-failure",
  },
});
