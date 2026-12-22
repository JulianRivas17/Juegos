import { defineConfig } from "@playwright/test";

const PORT = 5188;

export default defineConfig({
  testDir: "./e2e",
  forbidOnly: true,
  // Screenshots are kept per platform, because fonts and anti-aliasing differ between systems.
  snapshotPathTemplate: "{testDir}/__screenshots__/{platform}/{arg}{ext}",
  // A trace of every failed test, for the CI artifact.
  use: { baseURL: `http://localhost:${PORT}`, trace: "retain-on-failure" },
  webServer: {
    // Its own port, so it may run beside a developer's dev server.
    command: `pnpm exec vite --port ${PORT} --strictPort --bypass-lock`,
    url: `http://localhost:${PORT}/studio`,
    reuseExistingServer: false,
  },
});
