import { requireMcpAuth } from "@better-auth/mcp";
import { createMcpHandler } from "@modelcontextprotocol/server";
import { RPCHandler } from "@orpc/server/fetch";
import { env } from "cloudflare:workers";
import { Hono } from "hono";
import { cors } from "hono/cors";

import { isConnected } from "./agents.ts";
import { createAuth, mcpResource, parseAdminEmails } from "./auth.ts";
import { createDb } from "./db/index.ts";
import { createMcpServer } from "./mcp.ts";
import { serveMedia } from "./media.ts";
import { publishDue } from "./publish.ts";
import { router } from "./router.ts";

// Routes:
//   /api/auth/*     Better Auth (GitHub sign-in for the CMS, and OAuth for MCP clients)
//   /.well-known/*  OAuth discovery for MCP clients, also served by Better Auth
//   /rpc/*          the oRPC contract in @www/contracts
//   /mcp            the content as MCP tools, for agents
//   /media/*        uploaded files, public
//
// A Cron Trigger (see `crons` in alchemy.run.ts) publishes scheduled posts when their time comes.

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

const publishSettings = {
  token: env.GITHUB_DEPLOY_TOKEN,
  repository: env.GITHUB_REPOSITORY,
};

const mcpHandler = createMcpHandler(() =>
  createMcpServer({
    db,
    bucket: env.MEDIA,
    apiUrl: env.API_URL,
    publish: publishSettings,
  })
);

// Answered like any other bad token, so the client asks the admin to connect it again.
const disconnected = () => {
  const metadata = new URL(
    "/.well-known/oauth-protected-resource/mcp",
    env.API_URL
  );
  return Response.json(
    {
      jsonrpc: "2.0",
      error: { code: -32_000, message: "This agent was disconnected" },
      id: null,
    },
    {
      status: 401,
      headers: {
        "WWW-Authenticate": `Bearer error="invalid_token", error_description="This agent was disconnected", resource_metadata="${metadata.href}"`,
        "Access-Control-Expose-Headers": "WWW-Authenticate",
      },
    }
  );
};

// Only tokens issued for /mcp get in, and only an admin can allow a client to get one. The token
// is a JWT, so the consent behind it is checked too, which lets disconnecting take effect at once.
const serveMcp = requireMcpAuth(
  auth,
  async (request, claims) => {
    const live =
      typeof claims.azp === "string" &&
      typeof claims.sub === "string" &&
      typeof claims.iat === "number" &&
      (await isConnected(db, {
        clientId: claims.azp,
        userId: claims.sub,
        issuedAt: claims.iat,
      }));
    return live ? await mcpHandler.fetch(request) : disconnected();
  },
  { resource: mcpResource(env.API_URL) }
);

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
  ["/api/auth/*", "/.well-known/*"],
  async (c) => await auth.handler(c.req.raw)
);

app.all("/mcp", async (c) => await serveMcp(c.req.raw));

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
      publish: publishSettings,
      session,
    },
  });
  return matched ? c.newResponse(response.body, response) : await c.notFound();
});

app.get("/", (c) => c.text("OK"));

const publishScheduled = async () => {
  try {
    const published = await publishDue(db, publishSettings);
    if (published.length > 0) {
      console.log(`Published ${published.length} scheduled post(s)`);
    }
  } catch (error) {
    console.error("Publishing scheduled posts failed", error);
  }
};

export default {
  fetch: app.fetch,
  scheduled: (_controller, _env, context) => {
    context.waitUntil(publishScheduled());
  },
} satisfies ExportedHandler;
