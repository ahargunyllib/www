import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";

import { Resvg } from "@resvg/resvg-js";
import satori from "satori";

import { SITE_URL } from "./site";

// Link preview images, drawn at build time in the site's own type: Satori lays one out as SVG and
// resvg turns that into a PNG. Always the light colors from @www/ui/tokens.css.

const WIDTH = 1200;
const HEIGHT = 630;
const TEXT = "#171717";
const MUTED = "#6b6b6b";

// Satori reads WOFF but not WOFF2, so these come from the static @fontsource package.
const require = createRequire(import.meta.url);
const font = async (weight: 400 | 500) => ({
  name: "Geist",
  data: await readFile(
    require.resolve(`@fontsource/geist/files/geist-latin-${weight}-normal.woff`)
  ),
  weight,
  style: "normal" as const,
});
const fonts = Promise.all([font(400), font(500)]);

// Satori takes React-shaped nodes; plain objects avoid pulling React into the site.
const node = (style: Record<string, string | number>, children: unknown) => ({
  type: "div",
  key: null,
  props: { style: { display: "flex", ...style }, children },
});

export interface LinkPreview {
  title: string;
  /** Under the title, in gray. */
  detail: string;
  /** In the bottom left corner. The site's address is always in the right one. */
  footer?: string;
}

/** A 1200×630 PNG response. */
export const linkPreview = async ({
  title,
  detail,
  footer = "",
}: LinkPreview): Promise<Response> => {
  // Satori adds padding to a fixed size, so the inset is a margin on an inner box.
  const svg = await satori(
    node(
      {
        width: WIDTH,
        height: HEIGHT,
        backgroundColor: "#ffffff",
        color: TEXT,
        fontFamily: "Geist",
      },
      node(
        {
          flexDirection: "column",
          justifyContent: "space-between",
          flexGrow: 1,
          margin: "88px 96px",
        },
        [
          node(
            {
              flexDirection: "column",
              fontSize: 52,
              lineHeight: 1.3,
              letterSpacing: "-0.02em",
            },
            [node({ fontWeight: 500 }, title), node({ color: MUTED }, detail)]
          ),
          node(
            { justifyContent: "space-between", fontSize: 30, color: MUTED },
            [node({}, footer), node({}, new URL(SITE_URL).host)]
          ),
        ]
      )
    ),
    { width: WIDTH, height: HEIGHT, fonts: await fonts }
  );

  const png = new Resvg(svg, { fitTo: { mode: "width", value: WIDTH } })
    .render()
    .asPng();
  return new Response(new Uint8Array(png), {
    headers: { "Content-Type": "image/png" },
  });
};
