// @ts-check
import sitemap from "@astrojs/sitemap";
import { defineConfig } from "astro/config";

// Pages that are reachable by direct link only (also marked noindex)
const hiddenPages = ["/services"];

// Static site. Every page is prerendered from the api's content, so Cloudflare serves only files.
export default defineConfig({
  site: "https://ahargunyllib.dev",
  output: "static",
  // Write /uses as uses.html, so Cloudflare serves /uses without redirecting to /uses/.
  // Canonical URLs on every page have no trailing slash.
  trailingSlash: "never",
  build: { format: "file" },
  integrations: [
    sitemap({
      filter: (page) =>
        !hiddenPages.some((path) => new URL(page).pathname.startsWith(path)),
    }),
  ],
  redirects: {
    "/analytics": "https://cloud.umami.is/share/eRIQq2WDxJVgvbcV",
  },
});
