import { appendFile } from "node:fs/promises";

import type { ShortLink } from "@www/contracts";
import type { AstroIntegration } from "astro";

// Short links from the CMS: ahargunyllib.dev/l/<slug> redirects to the link's URL. The site is
// static, so the build writes them to dist/_redirects, which Cloudflare applies before serving
// files. They change when the site is published, like the rest of the content.

const PREFIX = "/l/";

const pathOf = (link: ShortLink) => `${PREFIX}${link.slug}`;

/**
 * One Cloudflare redirect rule per link. 302, not 301: browsers keep a 301 for good, so a link
 * whose URL changes later would keep sending them to the old one.
 */
export const redirectRules = (links: ShortLink[]): string =>
  links
    .map((link) => `${pathOf(link)} ${new URL(link.url).href} 302\n`)
    .join("");

export const shortLinks = (
  load: () => Promise<ShortLink[]>
): AstroIntegration => ({
  name: "short-links",
  hooks: {
    // `astro dev` doesn't read _redirects, so follow the links there too. The dev server reads
    // the content once, as the pages do.
    "astro:server:setup": async ({ server }) => {
      const links = await load();
      server.middlewares.use((request, response, next) => {
        const path = new URL(request.url ?? "/", "http://localhost").pathname;
        const link = links.find((candidate) => pathOf(candidate) === path);
        if (link === undefined) {
          next();
          return;
        }
        response.writeHead(302, { Location: new URL(link.url).href });
        response.end();
      });
    },
    // Appends, so a _redirects in public/ keeps its rules.
    "astro:build:done": async ({ dir }) => {
      await appendFile(new URL("_redirects", dir), redirectRules(await load()));
    },
  },
});
