import rss from "@astrojs/rss";
import type { APIRoute } from "astro";

import { getContent } from "@/lib/content";
import { postDescription, postPath, SITE_URL } from "@/lib/site";

// One feed for every published post: blog posts, writeups, and solutions.

export const GET: APIRoute = async () => {
  const { posts, profile } = await getContent();
  return await rss({
    title: profile.name,
    description: profile.metaDescription,
    site: SITE_URL,
    items: posts
      .toSorted((a, b) => b.date.localeCompare(a.date))
      .map((post) => ({
        title: post.title,
        link: postPath(post),
        pubDate: new Date(post.date),
        description: postDescription(post),
        categories: post.tags,
      })),
    customData: "<language>en</language>",
  });
};
