import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, test } from "vite-plus/test";

import { disconnectAgent, isConnected, listAgents } from "./agents.ts";
import type { Database } from "./db/index.ts";
import {
  oauthAccessToken,
  oauthClient,
  oauthConsent,
  oauthRefreshToken,
  user,
} from "./db/schema.ts";
import { createTestDb } from "./test/d1.ts";

let db: Database;
let dispose: () => Promise<void>;

beforeAll(async () => {
  ({ db, dispose } = await createTestDb());
  await db.insert(user).values([
    { id: "admin", name: "Admin", email: "admin@example.com" },
    { id: "other", name: "Other admin", email: "other@example.com" },
  ]);
});

afterAll(async () => {
  await dispose();
});

// Better Auth stores the consent's time in whole seconds, like a JWT's iat.
const CONSENTED_AT = new Date("2026-12-01T00:00:00Z");
const seconds = (date: Date) => date.getTime() / 1000;

/** A client the given users have allowed, each holding a refresh and an access token. */
const connect = async (clientId: string, userIds: string[]) => {
  const tokenFor = (userId: string, kind: string) => ({
    id: `${clientId}-${userId}-${kind}`,
    token: `${clientId}-${userId}-${kind}`,
    clientId,
    userId,
    scopes: "[]",
    expiresAt: new Date("2027-01-01"),
    createdAt: CONSENTED_AT,
  });
  await db.insert(oauthClient).values({
    id: clientId,
    clientId,
    name: clientId,
    redirectUris: "[]",
  });
  await db.insert(oauthConsent).values(
    userIds.map((userId) => ({
      id: `${clientId}-${userId}`,
      clientId,
      userId,
      scopes: "[]",
      createdAt: CONSENTED_AT,
      updatedAt: CONSENTED_AT,
    }))
  );
  await db
    .insert(oauthRefreshToken)
    .values(userIds.map((userId) => tokenFor(userId, "refresh")));
  await db
    .insert(oauthAccessToken)
    .values(userIds.map((userId) => tokenFor(userId, "access")));
};

const agentIds = async (userId: string) => {
  const agents = await listAgents(db, userId);
  return agents.map((agent) => agent.clientId);
};

const rowsFor = async (clientId: string) => {
  const [clients, consents, refreshes, accesses] = await Promise.all([
    db.select().from(oauthClient).where(eq(oauthClient.clientId, clientId)),
    db.select().from(oauthConsent).where(eq(oauthConsent.clientId, clientId)),
    db
      .select()
      .from(oauthRefreshToken)
      .where(eq(oauthRefreshToken.clientId, clientId)),
    db
      .select()
      .from(oauthAccessToken)
      .where(eq(oauthAccessToken.clientId, clientId)),
  ]);
  return { clients, consents, refreshes, accesses };
};

describe("disconnectAgent", () => {
  test("deletes the consent, the tokens, and the client nobody else has connected", async () => {
    await connect("solo", ["admin"]);
    expect(await agentIds("admin")).toContain("solo");

    await disconnectAgent(db, "admin", "solo");

    const rows = await rowsFor("solo");
    expect(rows).toEqual({
      clients: [],
      consents: [],
      refreshes: [],
      accesses: [],
    });
    expect(await agentIds("admin")).not.toContain("solo");
  });

  test("keeps the client and the other admin's connection when someone else has it connected", async () => {
    await connect("shared", ["admin", "other"]);

    await disconnectAgent(db, "admin", "shared");

    const rows = await rowsFor("shared");
    expect(rows.clients).toHaveLength(1);
    for (const kept of [rows.consents, rows.refreshes, rows.accesses]) {
      expect(kept.map((row) => row.userId)).toEqual(["other"]);
    }
  });

  test("refuses a client that isn't connected", async () => {
    await expect(disconnectAgent(db, "admin", "never")).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
  });
});

describe("isConnected, which /mcp checks for every token", () => {
  test("accepts a token issued after the consent", async () => {
    await connect("live", ["admin"]);
    expect(
      await isConnected(db, {
        clientId: "live",
        userId: "admin",
        issuedAt: seconds(CONSENTED_AT) + 60,
      })
    ).toBe(true);
  });

  test("rejects a token whose consent is gone", async () => {
    await connect("removed", ["admin"]);
    await disconnectAgent(db, "admin", "removed");
    expect(
      await isConnected(db, {
        clientId: "removed",
        userId: "admin",
        issuedAt: seconds(CONSENTED_AT) + 60,
      })
    ).toBe(false);
  });

  test("rejects a token issued before the current consent", async () => {
    await connect("reconnected", ["admin"]);
    expect(
      await isConnected(db, {
        clientId: "reconnected",
        userId: "admin",
        issuedAt: seconds(CONSENTED_AT) - 60,
      })
    ).toBe(false);
  });

  test("rejects a token for another admin's connection", async () => {
    await connect("theirs", ["other"]);
    expect(
      await isConnected(db, {
        clientId: "theirs",
        userId: "admin",
        issuedAt: seconds(CONSENTED_AT) + 60,
      })
    ).toBe(false);
  });
});
