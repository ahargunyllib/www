import type { APIRoute } from "astro";

import { getContent } from "@/lib/content";
import { linkPreview } from "@/lib/link-preview";

// The link preview for every page that isn't a post.

export const GET: APIRoute = async () => {
  const { profile } = await getContent();
  return await linkPreview({
    title: profile.name,
    detail: `${profile.role} in ${profile.location}`,
  });
};
