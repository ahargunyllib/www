import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";

import { Resvg } from "@resvg/resvg-js";
import { postKinds } from "@www/contracts";
import type { PublishedPost } from "@www/contracts";
import type { APIRoute, GetStaticPaths } from "astro";
import satori from "satori";

import { getContent } from "@/lib/content";
import { SITE_URL } from "@/lib/site";

// The link preview for each post, at /og/<blogs|writeups|solutions>/<slug>.png. Drawn at build
// time in the site's own type: Satori lays it out as SVG and resvg turns that into a PNG.

const WIDTH = 1200;
const HEIGHT = 630;

// Satori reads WOFF but not WOFF2, so these come from the static @fontsource packages.
const require = createRequire(import.meta.url);
const font = async (file: string) => await readFile(require.resolve(file));
const fonts = Promise.all([
  font("@fontsource/cormorant/files/cormorant-latin-600-normal.woff"),
  font(
    "@fontsource/plus-jakarta-sans/files/plus-jakarta-sans-latin-400-normal.woff"
  ),
  font(
    "@fontsource/plus-jakarta-sans/files/plus-jakarta-sans-latin-500-normal.woff"
  ),
]);

const kindLabels: Record<PublishedPost["kind"], string> = {
  blog: "Blog",
  writeup: "Writeup",
  solution: "Solution",
};

const eyebrow = (post: PublishedPost): string => {
  switch (post.kind) {
    case "blog": {
      return kindLabels.blog;
    }
    case "writeup": {
      return `${kindLabels.writeup} · ${post.meta.competition}`;
    }
    case "solution": {
      return `${kindLabels.solution} · ${post.meta.platform}`;
    }
    default: {
      return "";
    }
  }
};

export const getStaticPaths = (async () => {
  const { posts, profile } = await getContent();
  return posts.map((post) => ({
    params: { kind: postKinds[post.kind].path, slug: post.slug },
    props: { post, name: profile.name },
  }));
}) satisfies GetStaticPaths;

interface Props {
  post: PublishedPost;
  name: string;
}

// Satori takes React-shaped nodes; plain objects avoid pulling React into the site.
const node = (
  type: string,
  style: Record<string, string | number>,
  children?: unknown
) => ({ type, key: null, props: { style, children } });

export const GET: APIRoute<Props> = async ({ props }) => {
  const { post, name } = props;
  const [serif, sans, sansMedium] = await fonts;
  const titleSize = post.title.length > 60 ? 60 : 72;

  // Satori adds padding to a fixed size, so the inset is a margin on an inner box.
  const svg = await satori(
    node(
      "div",
      {
        width: WIDTH,
        height: HEIGHT,
        display: "flex",
        backgroundColor: "#fafafa",
        color: "#1a1a1a",
        fontFamily: "Plus Jakarta Sans",
      },
      node(
        "div",
        {
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          flexGrow: 1,
          margin: "72px 80px",
        },
        [
          node(
            "div",
            {
              display: "flex",
              fontSize: 24,
              fontWeight: 500,
              letterSpacing: "0.08em",
              textTransform: "uppercase",
              color: "#9e9e9e",
            },
            eyebrow(post)
          ),
          node(
            "div",
            {
              display: "flex",
              fontFamily: "Cormorant",
              fontSize: titleSize,
              fontWeight: 600,
              lineHeight: 1.1,
              letterSpacing: "-0.01em",
            },
            post.title
          ),
          node(
            "div",
            {
              display: "flex",
              justifyContent: "space-between",
              paddingTop: 32,
              borderTop: "1px solid #e8e8e8",
              fontSize: 26,
              color: "#666666",
            },
            [node("span", {}, name), node("span", {}, new URL(SITE_URL).host)]
          ),
        ]
      )
    ),
    {
      width: WIDTH,
      height: HEIGHT,
      fonts: [
        { name: "Cormorant", data: serif, weight: 600, style: "normal" },
        { name: "Plus Jakarta Sans", data: sans, weight: 400, style: "normal" },
        {
          name: "Plus Jakarta Sans",
          data: sansMedium,
          weight: 500,
          style: "normal",
        },
      ],
    }
  );

  const png = new Resvg(svg, { fitTo: { mode: "width", value: WIDTH } })
    .render()
    .asPng();
  return new Response(new Uint8Array(png), {
    headers: { "Content-Type": "image/png" },
  });
};
