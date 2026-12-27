import type { PublishedPost } from "@www/contracts";
import type { Loader } from "astro/loaders";
import { z } from "astro/zod";
import { defineCollection } from "astro:content";

import { getContent } from "./lib/content";

// Posts are Markdown written in the CMS. These loaders take them from the api, so pages keep
// using getCollection() and render().

// `astro check` (the typecheck script) only needs the collection types, not the posts, so it
// runs without an api. Builds always load.
const skipLoad = process.env.CONTENT_TYPES_ONLY === "1";

const postLoader = (kind: PublishedPost["kind"]): Loader => ({
  name: `api-${kind}-posts`,
  load: async (context) => {
    if (skipLoad) {
      return;
    }
    const { posts } = await getContent();
    const entries = await Promise.all(
      posts
        .filter((post) => post.kind === kind)
        .map(async (post) => ({
          id: post.slug,
          data: await context.parseData({
            id: post.slug,
            data: {
              title: post.title,
              date: post.date,
              tags: post.tags,
              ...post.meta,
            },
          }),
          body: post.body,
          rendered: await context.renderMarkdown(post.body),
          digest: context.generateDigest(post),
        }))
    );
    context.store.clear();
    for (const entry of entries) {
      context.store.set(entry);
    }
  },
});

const common = {
  title: z.string(),
  date: z.string(),
  tags: z.array(z.string()),
};

const difficulty = z.enum(["easy", "medium", "hard"]);

const blog = defineCollection({
  loader: postLoader("blog"),
  schema: z.object({ ...common, excerpt: z.string() }),
});

const solution = defineCollection({
  loader: postLoader("solution"),
  schema: z.object({
    ...common,
    excerpt: z.string().optional(),
    platform: z.enum(["codeforces", "leetcode", "atcoder", "tlx", "other"]),
    problemUrl: z.string(),
    difficulty,
  }),
});

const writeup = defineCollection({
  loader: postLoader("writeup"),
  schema: z.object({
    ...common,
    excerpt: z.string().optional(),
    competition: z.string(),
    category: z.array(z.string()),
    difficulty: difficulty.optional(),
  }),
});

export const collections = { blog, solution, writeup };
