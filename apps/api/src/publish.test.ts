import { ORPCError } from "@orpc/server";
import { ProblemsData } from "@www/contracts";
import { eq } from "drizzle-orm";
import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  test,
  vi,
} from "vite-plus/test";

import * as content from "./content.ts";
import type { Database } from "./db/index.ts";
import { entry } from "./db/schema.ts";
import { publishDue, publishSite } from "./publish.ts";
import { createTestDb } from "./test/d1.ts";
import { blogPost } from "./test/fixtures.ts";

let db: Database;
let dispose: () => Promise<void>;

beforeAll(async () => {
  ({ db, dispose } = await createTestDb());
});

afterAll(async () => {
  await dispose();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

const settings = { token: "test-token", repository: "owner/repo" };

/** Answers GitHub's API like a successful workflow dispatch, and records the calls. */
const stubGitHub = () => {
  const fetch = vi.fn(
    async () => await Promise.resolve(new Response(null, { status: 204 }))
  );
  vi.stubGlobal("fetch", fetch);
  return fetch;
};

describe("publishSite", () => {
  test("starts the deploy workflow when the content would build", async () => {
    const fetch = stubGitHub();
    await publishSite(db, settings);

    expect(fetch).toHaveBeenCalledOnce();
    expect(fetch).toHaveBeenCalledWith(
      "https://api.github.com/repos/owner/repo/actions/workflows/deploy.yml/dispatches",
      expect.objectContaining({
        method: "POST",
        // Only the site: the api and cms deploy when main changes.
        body: JSON.stringify({ ref: "main", inputs: { target: "site" } }),
      })
    );
  });

  test("refuses, listing the problems, when a record would fail the build", async () => {
    const fetch = stubGitHub();
    await db.insert(entry).values({
      id: "broken-project",
      collection: "projects",
      position: 999,
      data: { name: "", description: "No name", techStack: [] },
    });

    const error = await publishSite(db, settings).catch(
      (error_: unknown) => error_
    );

    expect(error).toBeInstanceOf(ORPCError);
    expect(error).toMatchObject({ code: "PRECONDITION_FAILED" });
    const data = ProblemsData.parse(
      error instanceof ORPCError ? error.data : null
    );
    expect(data.problems).toContainEqual(
      expect.objectContaining({
        ref: { type: "entry", collection: "projects", id: "broken-project" },
        path: "name",
      })
    );
    expect(fetch).not.toHaveBeenCalled();

    await db.delete(entry).where(eq(entry.id, "broken-project"));
  });

  test("refuses when publishing isn't set up", async () => {
    const fetch = stubGitHub();
    await expect(
      publishSite(db, { token: "", repository: "owner/repo" })
    ).rejects.toMatchObject({ code: "PRECONDITION_FAILED" });
    expect(fetch).not.toHaveBeenCalled();
  });
});

const schedulePost = async (title: string) =>
  await content.createPost(
    db,
    blogPost({
      title,
      status: "scheduled",
      publishAt: "2026-01-01T00:00:00Z",
    })
  );
const breakProject = async () => {
  await db.insert(entry).values({
    id: "broken-for-schedule",
    collection: "projects",
    position: 999,
    data: { name: "", description: "No name", techStack: [] },
  });
};
const fixProject = async () => {
  await db.delete(entry).where(eq(entry.id, "broken-for-schedule"));
};

describe("publishDue, which the cron runs every 5 minutes", () => {
  test("does nothing when no post is due and nothing failed", async () => {
    const fetch = stubGitHub();
    expect(await publishDue(db, settings)).toEqual([]);
    expect(fetch).not.toHaveBeenCalled();
    expect(await content.scheduledFailure(db)).toBeNull();
  });

  test("records why the site couldn't rebuild, retries, and clears once it starts", async () => {
    const fetch = stubGitHub();
    await breakProject();
    const first = await schedulePost("First");

    await expect(publishDue(db, settings)).rejects.toMatchObject({
      code: "PRECONDITION_FAILED",
    });
    const failure = await content.scheduledFailure(db);
    expect(failure?.posts.map((item) => item.id)).toEqual([first.id]);
    expect(failure?.message).toMatch(/wouldn't build/u);
    expect(failure?.problems).toContainEqual(
      expect.objectContaining({ path: "name" })
    );

    // Another post comes due while the content is still broken: both wait.
    const second = await schedulePost("Second");
    await expect(publishDue(db, settings)).rejects.toThrow();
    const waiting = await content.scheduledFailure(db);
    expect(waiting?.posts.map((item) => item.id).toSorted()).toEqual(
      [first.id, second.id].toSorted()
    );
    expect(fetch).not.toHaveBeenCalled();

    // Fixed: the next run rebuilds though nothing new is due, and the failure clears.
    await fixProject();
    expect(await publishDue(db, settings)).toEqual([]);
    expect(fetch).toHaveBeenCalledOnce();
    expect(await content.scheduledFailure(db)).toBeNull();
  });

  test("records GitHub's error when it refuses the deploy", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () =>
          await Promise.resolve(
            new Response("Bad credentials", { status: 401 })
          )
      )
    );
    const post = await schedulePost("Refused");

    await expect(publishDue(db, settings)).rejects.toMatchObject({
      code: "BAD_GATEWAY",
    });
    const failure = await content.scheduledFailure(db);
    expect(failure?.message).toBe("GitHub answered 401: Bad credentials");
    expect(failure?.problems).toEqual([]);
    expect(failure?.posts.map((item) => item.id)).toEqual([post.id]);
  });

  test("a publish from the CMS clears it too", async () => {
    stubGitHub();
    expect(await content.scheduledFailure(db)).not.toBeNull();
    await publishSite(db, settings);
    expect(await content.scheduledFailure(db)).toBeNull();
  });
});
