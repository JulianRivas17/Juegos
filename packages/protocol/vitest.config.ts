import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    // A committed `.only` must fail instead of silently skipping other tests.
    allowOnly: false,
  },
});
