import type { PublishedPost, SiteContent, SocialLink } from "@www/contracts";

export const SITE_URL = "https://ahargunyllib.dev";

export interface NavLink {
  href: string;
  label: string;
}

const postPages: { kind: PublishedPost["kind"]; link: NavLink }[] = [
  { kind: "blog", link: { href: "/blogs", label: "Blog" } },
  { kind: "writeup", link: { href: "/writeups", label: "Writeups" } },
  { kind: "solution", link: { href: "/solutions", label: "Solutions" } },
];

export const hasPosts = (
  content: SiteContent,
  kind: PublishedPost["kind"]
): boolean => content.posts.some((post) => post.kind === kind);

/** Post pages that have at least one post. An empty page stays reachable but unlinked. */
export const postNavLinks = (content: SiteContent): NavLink[] =>
  postPages
    .filter(({ kind }) => hasPosts(content, kind))
    .map(({ link }) => link);

export const usesLink = (content: SiteContent): NavLink[] =>
  content.uses.length > 0 ? [{ href: "/uses", label: "Uses" }] : [];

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
