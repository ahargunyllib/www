import { createORPCClient } from "@orpc/client";
import { RPCLink } from "@orpc/client/fetch";
import type { ContractRouterClient } from "@orpc/contract";
import type { Contract, PublishedPost, SiteContent } from "@www/contracts";

// The site is static: every page reads its content from the api once, at build time.
// Alchemy sets API_URL for `vp run dev` and for deploys.

const apiUrl = process.env.API_URL;

let content: Promise<SiteContent> | undefined;

export const getContent = async (): Promise<SiteContent> => {
  if (apiUrl === undefined || apiUrl === "") {
    throw new Error(
      "API_URL is not set. Run the site through Alchemy (`vp run dev` at the repo root)."
    );
  }
  const client: ContractRouterClient<Contract> = createORPCClient(
    new RPCLink({ url: new URL("/rpc", apiUrl) })
  );
  content ??= client.site.content();
  return await content;
};

export const latestPost = <K extends PublishedPost["kind"]>(
  posts: PublishedPost[],
  kind: K
) =>
  posts.find(
    (post): post is Extract<PublishedPost, { kind: K }> => post.kind === kind
  ) ?? null;
