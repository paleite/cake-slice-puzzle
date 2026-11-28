import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["scripts/combo-statistics.benchmark.ts"],
    testTimeout: 240_000,
  },
});
