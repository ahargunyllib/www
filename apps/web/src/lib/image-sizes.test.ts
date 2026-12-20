import { markdownToHtml } from "satteri";
import { describe, expect, test } from "vite-plus/test";

import { imageSizesPlugin, sizeOf } from "./image-sizes";

const sizes = { "abc123/photo.png": { width: 1600, height: 900 } };
const API = "https://www-api.ahargunyllib.dev";

const render = async (markdown: string) => {
  const result = await markdownToHtml(markdown, {
    hastPlugins: [imageSizesPlugin(async () => await Promise.resolve(sizes))],
  });
  return result.html;
};

describe("sizeOf", () => {
  test("finds a media file by its key, on any host", () => {
    expect(sizeOf(sizes, `${API}/media/abc123/photo.png`)).toEqual({
      width: 1600,
      height: 900,
    });
    expect(
      sizeOf(sizes, "http://localhost:3000/media/abc123/photo.png")
    ).toEqual({ width: 1600, height: 900 });
  });

  test("ignores other images and files without a stored size", () => {
    expect(
      sizeOf(sizes, "https://example.com/abc123/photo.png")
    ).toBeUndefined();
    expect(sizeOf(sizes, `${API}/media/old/file.png`)).toBeUndefined();
    expect(sizeOf(sizes, undefined)).toBeUndefined();
  });
});

describe("imageSizesPlugin", () => {
  test("gives a post's media images their stored size", async () => {
    const html = await render(
      `Text.\n\n![A photo](${API}/media/abc123/photo.png)\n\nMore text.`
    );
    expect(html).toContain('width="1600"');
    expect(html).toContain('height="900"');
  });

  test("leaves other images as they are", async () => {
    const html = await render(
      `![Elsewhere](https://example.com/photo.png)\n\n![Old upload](${API}/media/old/file.png)`
    );
    expect(html).not.toContain("width=");
    expect(html).not.toContain("height=");
  });

  test("keeps a size the post sets itself", async () => {
    const html = await render(
      `<img src="${API}/media/abc123/photo.png" width="300" alt="">`
    );
    expect(html).toContain('width="300"');
    expect(html).not.toContain('height="900"');
  });
});
