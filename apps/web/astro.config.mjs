// @ts-check
import { satteri } from "@astrojs/markdown-satteri";
import sitemap from "@astrojs/sitemap";
import { defineConfig } from "astro/config";

import { getContent } from "./src/lib/content.ts";
import { imageSizesPlugin } from "./src/lib/image-sizes.ts";
import { shortLinks } from "./src/lib/short-links.ts";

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
  // Posts are rendered from Markdown at build time; images from the CMS get their stored size.
  markdown: {
    // Code is one color, like the rest of the site.
    syntaxHighlight: false,
    processor: satteri({
      hastPlugins: [
        imageSizesPlugin(async () => {
          const { imageSizes } = await getContent();
          return imageSizes;
        }),
      ],
    }),
  },
  integrations: [
    shortLinks(async () => {
      const content = await getContent();
      return content.shortLinks;
    }),
    sitemap({
      filter: (page) =>
        !hiddenPages.some((path) => new URL(page).pathname.startsWith(path)),
    }),
  ],
  redirects: {
    "/analytics": "https://cloud.umami.is/share/eRIQq2WDxJVgvbcV",
    // These used to be separate lists. Posts keep their addresses.
    "/blogs": "/writing",
    "/solutions": "/writing",
    "/writeups": "/writing",
  },
});
