import { ORPCError } from "@orpc/server";
import type { Agent } from "@www/contracts";
import { and, desc, eq, lte, max, notExists } from "drizzle-orm";

import type { Database } from "./db/index.ts";
import {
  oauthAccessToken,
  oauthClient,
  oauthConsent,
  oauthRefreshToken,
} from "./db/schema.ts";

// The agents (MCP clients) an admin has connected. Better Auth writes an oauthConsent row when the
// admin allows a client on /connect, so a consent is a connection.
//
// Better Auth's own endpoints don't cover disconnecting: deleting a consent leaves the client's
// refresh tokens working, and deleting a client is refused for clients that registered themselves,
// which is all of them here. So the api does both itself.

export const listAgents = async (
  db: Database,
  userId: string
): Promise<Agent[]> => {
  const [consents, refreshes] = await Promise.all([
    db
      .select({
        clientId: oauthConsent.clientId,
        name: oauthClient.name,
        uri: oauthClient.uri,
        connectedAt: oauthConsent.createdAt,
      })
      .from(oauthConsent)
      .innerJoin(oauthClient, eq(oauthClient.clientId, oauthConsent.clientId))
      .where(eq(oauthConsent.userId, userId))
      .orderBy(desc(oauthConsent.createdAt)),
    // A client gets a new refresh token each time it refreshes, so the newest one is its last
    // sign of life. Access tokens are JWTs and aren't stored.
    db
      .select({
        clientId: oauthRefreshToken.clientId,
        lastActiveAt: max(oauthRefreshToken.createdAt),
      })
      .from(oauthRefreshToken)
      .where(eq(oauthRefreshToken.userId, userId))
      .groupBy(oauthRefreshToken.clientId),
  ]);
  const lastActive = new Map(
    refreshes.map((row) => [row.clientId, row.lastActiveAt])
  );
  return consents.map((consent) => ({
    clientId: consent.clientId,
    name: consent.name,
    uri: consent.uri,
    connectedAt: consent.connectedAt.getTime(),
    lastActiveAt: lastActive.get(consent.clientId)?.getTime() ?? null,
  }));
};

/**
 * Removes the admin's consent and every token the client holds for them, then the client's
 * registration once no one else has it connected. A client that registered itself has no use
 * without a connection, and the MCP SDK registers again when its client id stops working.
 */
export const disconnectAgent = async (
  db: Database,
  userId: string,
  clientId: string
) => {
  const thisConsent = and(
    eq(oauthConsent.clientId, clientId),
    eq(oauthConsent.userId, userId)
  );
  const [consent] = await db
    .select({ id: oauthConsent.id })
    .from(oauthConsent)
    .where(thisConsent);
  if (!consent) {
    throw new ORPCError("NOT_FOUND", {
      message: "This agent isn’t connected",
    });
  }
  await db.batch([
    db
      .delete(oauthAccessToken)
      .where(
        and(
          eq(oauthAccessToken.clientId, clientId),
          eq(oauthAccessToken.userId, userId)
        )
      ),
    db
      .delete(oauthRefreshToken)
      .where(
        and(
          eq(oauthRefreshToken.clientId, clientId),
          eq(oauthRefreshToken.userId, userId)
        )
      ),
    db.delete(oauthConsent).where(thisConsent),
    db
      .delete(oauthClient)
      .where(
        and(
          eq(oauthClient.clientId, clientId),
          notExists(
            db
              .select({ id: oauthConsent.id })
              .from(oauthConsent)
              .where(eq(oauthConsent.clientId, clientId))
          )
        )
      ),
  ]);
};

/**
 * Whether an access token still stands for a live connection. Access tokens are JWTs that /mcp
 * verifies without the database, so without this check one would keep working for up to an hour
 * after its agent was disconnected. A token issued before the current consent, from a connection
 * that was removed and made again, doesn't count either.
 */
export const isConnected = async (
  db: Database,
  token: { clientId: string; userId: string; issuedAt: number }
) => {
  const [consent] = await db
    .select({ id: oauthConsent.id })
    .from(oauthConsent)
    .where(
      and(
        eq(oauthConsent.clientId, token.clientId),
        eq(oauthConsent.userId, token.userId),
        // Both are whole seconds: Better Auth stores the consent's time from the same clock.
        lte(oauthConsent.createdAt, new Date(token.issuedAt * 1000))
      )
    )
    .limit(1);
  return consent !== undefined;
};
