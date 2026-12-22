import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    // A committed `.only` must fail instead of silently skipping other tests.
    allowOnly: false,
    // Every file opens its own database, so files run in parallel.
    testTimeout: 60_000,
    hookTimeout: 60_000,
  },
});
