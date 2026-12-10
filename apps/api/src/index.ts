import { RPCHandler } from "@orpc/server/fetch";
import { env } from "cloudflare:workers";
import { Hono } from "hono";
import { cors } from "hono/cors";

import { createAuth, parseAdminEmails } from "./auth.ts";
import { createDb } from "./db/index.ts";
import { serveMedia } from "./media.ts";
import { router } from "./router.ts";

// Routes:
//   /api/auth/*  Better Auth (GitHub sign-in for the CMS)
//   /rpc/*       the oRPC contract in @www/contracts
//   /media/*     uploaded files, public

const db = createDb(env.DB);

const auth = createAuth(db, {
  apiUrl: env.API_URL,
  cmsOrigin: env.CMS_ORIGIN,
  secret: env.BETTER_AUTH_SECRET,
  githubClientId: env.GITHUB_CLIENT_ID,
  githubClientSecret: env.GITHUB_CLIENT_SECRET,
  adminEmails: parseAdminEmails(env.ADMIN_EMAILS),
});

const rpcHandler = new RPCHandler(router);

const app = new Hono();

app.use(
  "/*",
  cors({
    origin: env.CMS_ORIGIN,
    allowMethods: ["GET", "POST", "OPTIONS"],
    allowHeaders: ["Content-Type"],
    credentials: true,
  })
);

app.on(
  ["GET", "POST"],
  "/api/auth/*",
  async (c) => await auth.handler(c.req.raw)
);

app.get(
  "/media/*",
  async (c) => await serveMedia(env.MEDIA, c.req.path.slice("/media/".length))
);

// Nothing else serves /rpc/*, so a path outside the contract is a 404.
app.all("/rpc/*", async (c) => {
  const session = await auth.api.getSession({ headers: c.req.raw.headers });
  const { matched, response } = await rpcHandler.handle(c.req.raw, {
    prefix: "/rpc",
    context: {
      db,
      bucket: env.MEDIA,
      apiUrl: env.API_URL,
      publish: {
        token: env.GITHUB_DEPLOY_TOKEN,
        repository: env.GITHUB_REPOSITORY,
      },
      session,
    },
  });
  return matched ? c.newResponse(response.body, response) : await c.notFound();
});

app.get("/", (c) => c.text("OK"));

export default app;
