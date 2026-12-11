import { drizzleAdapter } from "@better-auth/drizzle-adapter";
import { mcp } from "@better-auth/mcp";
import { betterAuth } from "better-auth";
import { APIError } from "better-auth/api";
import { jwt } from "better-auth/plugins";
import { eq } from "drizzle-orm";

import type { Database } from "./db/index.ts";
import * as schema from "./db/schema.ts";

export interface AuthSettings {
  apiUrl: string;
  cmsOrigin: string;
  secret: string;
  githubClientId: string;
  githubClientSecret: string;
  adminEmails: readonly string[];
}

/** The MCP endpoint, which is also the audience of every token issued to an MCP client. */
export const mcpResource = (apiUrl: string) => new URL("/mcp", apiUrl).href;

export const parseAdminEmails = (value: string): string[] =>
  value
    .split(",")
    .map((email) => email.trim().toLowerCase())
    .filter(Boolean);

export const isAdmin = (
  settings: Pick<AuthSettings, "adminEmails">,
  email: string
) => settings.adminEmails.includes(email.toLowerCase());

const refuse = () =>
  new APIError("FORBIDDEN", {
    code: "NOT_AN_ADMIN",
    message: "This GitHub account can't sign in to the CMS",
  });

// GitHub is the only way in, and only for the accounts in ADMIN_EMAILS. The check runs when the
// user is created and again for every new session, so removing an email locks that account out.
//
// The api is also an OAuth server for MCP clients (agents). A client registers itself, sends the
// admin to the CMS's /connect page to sign in and allow it, and gets a token for /mcp only.
export const createAuth = (db: Database, settings: AuthSettings) =>
  betterAuth({
    baseURL: settings.apiUrl,
    secret: settings.secret,
    trustedOrigins: [settings.cmsOrigin],
    // The JWT plugin's /token hands out session JWTs; MCP tokens come from /oauth2/token.
    disabledPaths: ["/token"],
    plugins: [
      jwt({ disableSettingJwtHeader: true }),
      mcp({
        resource: mcpResource(settings.apiUrl),
        loginPage: new URL("/connect", settings.cmsOrigin).href,
        consentPage: new URL("/connect", settings.cmsOrigin).href,
        // MCP clients register themselves. A client still needs the admin to sign in and allow
        // it before it gets a token.
        allowDynamicClientRegistration: true,
        allowUnauthenticatedClientRegistration: true,
        // Claude Code, Cursor, and other local clients register an http://localhost callback
        // without saying they're native apps.
        clientRegistrationDefaultApplicationType: "infer",
      }),
    ],
    database: drizzleAdapter(db, {
      provider: "sqlite",
      schema: {
        user: schema.user,
        session: schema.session,
        account: schema.account,
        verification: schema.verification,
        jwks: schema.jwks,
        oauthClient: schema.oauthClient,
        oauthResource: schema.oauthResource,
        oauthClientResource: schema.oauthClientResource,
        oauthRefreshToken: schema.oauthRefreshToken,
        oauthAccessToken: schema.oauthAccessToken,
        oauthConsent: schema.oauthConsent,
        oauthClientAssertion: schema.oauthClientAssertion,
      },
    }),
    socialProviders: {
      github: {
        clientId: settings.githubClientId,
        clientSecret: settings.githubClientSecret,
      },
    },
    telemetry: { enabled: false },
    databaseHooks: {
      user: {
        create: {
          before: async (user) => {
            if (!isAdmin(settings, user.email)) {
              throw refuse();
            }
            return await Promise.resolve({ data: user });
          },
        },
      },
      session: {
        create: {
          before: async (session) => {
            const [owner] = await db
              .select({ email: schema.user.email })
              .from(schema.user)
              .where(eq(schema.user.id, session.userId));
            if (!(owner && isAdmin(settings, owner.email))) {
              throw refuse();
            }
          },
        },
      },
    },
  });

export type Auth = ReturnType<typeof createAuth>;
export type Session = NonNullable<
  Awaited<ReturnType<Auth["api"]["getSession"]>>
>;
