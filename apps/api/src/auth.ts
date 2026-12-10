import { drizzleAdapter } from "@better-auth/drizzle-adapter";
import { betterAuth } from "better-auth";
import { APIError } from "better-auth/api";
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
export const createAuth = (db: Database, settings: AuthSettings) =>
  betterAuth({
    baseURL: settings.apiUrl,
    secret: settings.secret,
    trustedOrigins: [settings.cmsOrigin],
    database: drizzleAdapter(db, {
      provider: "sqlite",
      schema: {
        user: schema.user,
        session: schema.session,
        account: schema.account,
        verification: schema.verification,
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
