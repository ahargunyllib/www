import { postKinds } from "@www/contracts";
import type { PublishedPost } from "@www/contracts";
import type { APIRoute, GetStaticPaths } from "astro";

import { getContent } from "@/lib/content";
import { linkPreview } from "@/lib/link-preview";
import { formatDate } from "@/lib/site";

// The link preview for each post, at /og/<blogs|writeups|solutions>/<slug>.png.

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

export const GET: APIRoute<Props> = async ({ props: { post, name } }) =>
  await linkPreview({
    title: post.title,
    detail: formatDate(post.date),
    footer: name,
  });
