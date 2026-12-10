import type { ApiEnv } from "../../alchemy.run.ts";

// Types for the cloudflare:workers environment, inferred from the Api Worker in alchemy.run.ts.

declare module "cloudflare:workers" {
  namespace Cloudflare {
    // Declaration merging needs an interface, and it adds nothing of its own.
    // oxlint-disable-next-line typescript/no-empty-interface, typescript/no-empty-object-type
    export interface Env extends ApiEnv {}
  }
}
