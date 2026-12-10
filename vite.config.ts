import ultracite from "ultracite/oxfmt";
import astro from "ultracite/oxlint/astro";
import core from "ultracite/oxlint/core";
import react from "ultracite/oxlint/react";
import { defineConfig } from "vite-plus";

// Vite+ settings for the whole repository: format (Oxfmt), lint (Oxlint), staged checks, and tasks.
const ignorePatterns = [
  ...(core.ignorePatterns ?? []),
  ...(ultracite.ignorePatterns ?? []),
  "**/*.md",
  "apps/api/migrations/**",
  "apps/cms/src/routeTree.gen.ts",
];

export default defineConfig({
  staged: {
    "*": "vp check --fix",
  },
  fmt: {
    ...ultracite,
    ignorePatterns,
  },
  lint: {
    jsPlugins: [{ name: "vite-plus", specifier: "vite-plus/oxlint-plugin" }],
    extends: [core, astro, react],
    options: { typeAware: true, typeCheck: true },
    rules: {
      "vite-plus/prefer-vite-plus-imports": "error",
      // Effect generators in the Alchemy stack are unnamed and may not yield.
      "func-names": "off",
      "require-yield": "off",
      // A zod schema and its inferred type share one name, as in home.
      "no-redeclare": "off",
      "oxc/no-barrel-file": "off",
    },
    ignorePatterns,
  },
  run: {
    cache: true,
  },
});
