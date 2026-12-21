import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["web/src/**/*.test.js", "supabase/**/*.test.js"],
    environment: "node",
  },
});
