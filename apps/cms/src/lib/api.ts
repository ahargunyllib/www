import { createORPCClient, ORPCError } from "@orpc/client";
import { RPCLink } from "@orpc/client/fetch";
import type { ContractRouterClient } from "@orpc/contract";
import { createTanstackQueryUtils } from "@orpc/tanstack-query";
import type { Contract } from "@www/contracts";
import * as z from "zod";

export const API_URL: string =
  import.meta.env.VITE_API_URL ?? "http://localhost:3000";

const link = new RPCLink({
  url: new URL("/rpc", API_URL).href,
  // The session cookie lives on the api's domain.
  fetch: async (request, init) =>
    await fetch(request, { ...init, credentials: "include" }),
});

const client: ContractRouterClient<Contract> = createORPCClient(link);

export const orpc = createTanstackQueryUtils(client);

export type FieldIssues = Record<string, string>;

const IssuesData = z.object({
  issues: z.array(z.object({ path: z.string(), message: z.string() })),
});

/** Field errors from a 400 the api sent for a record that failed validation. */
export const issuesFrom = (error: unknown): FieldIssues => {
  if (!(error instanceof ORPCError)) {
    return {};
  }
  const data = IssuesData.safeParse(error.data);
  if (!data.success) {
    return {};
  }
  return Object.fromEntries(
    data.data.issues.map((issue) => [issue.path, issue.message])
  );
};

export const errorMessage = (error: unknown) =>
  error instanceof Error ? error.message : "Something went wrong";
