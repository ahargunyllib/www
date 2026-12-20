import { setTimeout } from "node:timers/promises";

import type { PostInput } from "@www/contracts";
import { nanoid } from "nanoid";

/** A blog post that fits PostInput. A fresh slug each time, so posts don't collide. */
export const blogPost = (overrides: Partial<PostInput> = {}): PostInput => {
  const base: PostInput = {
    kind: "blog",
    slug: `post-${nanoid(8)
      .toLowerCase()
      .replaceAll(/[^a-z0-9]/gu, "x")}`,
    title: "A post",
    date: "2026-12-01",
    tags: [],
    status: "draft",
    body: "Hello.",
    meta: { excerpt: "A short summary." },
  };
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion
  return { ...base, ...overrides } as PostInput;
};

/** A project entry that fits the Project schema. */
export const project = (name = "A project") => ({
  name,
  description: "What it does.",
  techStack: ["TypeScript"],
});

/** Moves time on, so the next write gets a later timestamp than the last. */
export const later = async () => {
  await setTimeout(5);
};
