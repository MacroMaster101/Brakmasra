import { configDefaults, defineConfig } from "vitest/config";
export default defineConfig({
  resolve: { alias: { "@": import.meta.dirname } },
  // Worktrees under .claude hold other branches of this project. tests/db needs the local database: npm run test:db
  test: { environment: "node", exclude: [...configDefaults.exclude, ".claude/**", "tests/db/**"] },
});
