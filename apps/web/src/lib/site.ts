import { postKinds } from "@www/contracts";
import type { PublishedPost, SocialLink, UsesCategory } from "@www/contracts";

export const SITE_URL = "https://ahargunyllib.dev";

/** The groups of the Uses page, in order. */
export const usesLabels: { category: UsesCategory; label: string }[] = [
  { category: "hardware", label: "Hardware" },
  { category: "os", label: "Operating system" },
  { category: "software", label: "Software" },
];

type Solution = Extract<PublishedPost, { kind: "solution" }>;

export const platformLabels: Record<Solution["meta"]["platform"], string> = {
  codeforces: "Codeforces",
  leetcode: "LeetCode",
  atcoder: "AtCoder",
  tlx: "TLX",
  other: "Other",
};

export const postPath = (post: Pick<PublishedPost, "kind" | "slug">): string =>
  `/${postKinds[post.kind].path}/${post.slug}`;

/** What search results, link previews, and the feed say about a post. */
export const postDescription = (post: PublishedPost): string => {
  if (post.meta.excerpt !== undefined && post.meta.excerpt !== "") {
    return post.meta.excerpt;
  }
  switch (post.kind) {
    case "blog": {
      return post.title;
    }
    case "writeup": {
      return `${post.meta.competition} writeup: ${post.meta.category.join(", ")}.`;
    }
    case "solution": {
      return `Solution to a ${post.meta.difficulty} ${platformLabels[post.meta.platform]} problem.`;
    }
    default: {
      return "";
    }
  }
};

const TWITTER_HOSTS = new Set([
  "twitter.com",
  "www.twitter.com",
  "x.com",
  "www.x.com",
]);

/** "@handle" from the first Twitter or X link, for the twitter:site card tag. */
export const twitterHandle = (links: SocialLink[]): string | undefined => {
  for (const link of links) {
    const url = URL.parse(link.url);
    const handle = url?.pathname.split("/").find((part) => part !== "");
    if (url && TWITTER_HOSTS.has(url.hostname) && handle !== undefined) {
      return `@${handle}`;
    }
  }
  return undefined;
};

const WORDS_PER_MINUTE = 220;

/** "5 min read", from the Markdown body. Code blocks count like prose. */
export const readingTime = (body: string | undefined): string => {
  const words = body?.split(/\s+/u).filter((word) => word !== "").length ?? 0;
  return `${Math.max(1, Math.round(words / WORDS_PER_MINUTE))} min read`;
};

export const formatDate = (date: string): string =>
  new Date(date).toLocaleDateString("en-US", {
    year: "numeric",
    month: "long",
    day: "numeric",
  });
