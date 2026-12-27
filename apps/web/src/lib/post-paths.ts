import type { PublishedPost } from "@www/contracts";

import { getContent } from "./content";

/** getStaticPaths for the pages of one kind of post. */
export const postPaths = async (kind: PublishedPost["kind"]) => {
  const { posts } = await getContent();
  return posts
    .filter((post) => post.kind === kind)
    .map((post) => ({ params: { slug: post.slug }, props: { post } }));
};
