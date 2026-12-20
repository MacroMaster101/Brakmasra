import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

// Runs the real code against the local test database. Start it with: npm run test:db
export default defineConfig({
  resolve: {
    alias: {
      "@": import.meta.dirname,
      "server-only": fileURLToPath(new URL("tests/db/server-only.ts", import.meta.url)),
    },
  },
  test: {
    environment: "node",
    include: ["tests/db/**/*.test.ts"],
    // Both files count and clean shared tables.
    fileParallelism: false,
    testTimeout: 30_000,
    hookTimeout: 30_000,
  },
});
