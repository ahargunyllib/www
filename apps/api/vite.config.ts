import { defineConfig } from "vite-plus";

export default defineConfig({
  test: {
    // Each test file starts its own Miniflare (a workerd process) with a fresh D1 database.
    hookTimeout: 60_000,
  },
});
