import { describe, expect, test } from "vite-plus/test";

import { redirectRules } from "./short-links";

describe("redirectRules", () => {
  test("writes one temporary redirect per link", () => {
    expect(
      redirectRules([
        { slug: "cv", url: "https://example.com/cv.pdf" },
        { slug: "meet", url: "https://cal.com/someone/30min?ref=site" },
      ])
    ).toBe(
      "/l/cv https://example.com/cv.pdf 302\n/l/meet https://cal.com/someone/30min?ref=site 302\n"
    );
  });

  test("encodes spaces, which would split a rule", () => {
    expect(
      redirectRules([{ slug: "doc", url: "https://example.com/a file" }])
    ).toBe("/l/doc https://example.com/a%20file 302\n");
  });

  test("writes nothing without links", () => {
    expect(redirectRules([])).toBe("");
  });
});
