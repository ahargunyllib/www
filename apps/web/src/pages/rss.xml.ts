import rss from "@astrojs/rss";
import { postKinds } from "@www/contracts";
import type { PublishedPost } from "@www/contracts";
import type { APIRoute } from "astro";

import { getContent } from "@/lib/content";
import { SITE_URL } from "@/lib/site";

// One feed for every published post: blog posts, writeups, and solutions.

const summary = (post: PublishedPost): string => {
  switch (post.kind) {
    case "blog": {
      return post.meta.excerpt;
    }
    case "writeup": {
      return `${post.meta.competition} writeup: ${post.meta.category.join(", ")}.`;
    }
    case "solution": {
      return `Solution to a ${post.meta.difficulty} ${post.meta.platform} problem.`;
    }
    default: {
      return "";
    }
  }
};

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
        link: `/${postKinds[post.kind].path}/${post.slug}`,
        pubDate: new Date(post.date),
        description: summary(post),
        categories: post.tags,
      })),
    customData: "<language>en</language>",
  });
};
