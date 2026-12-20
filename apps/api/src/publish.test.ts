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

import type { Database } from "./db/index.ts";
import { entry } from "./db/schema.ts";
import { publishSite } from "./publish.ts";
import { createTestDb } from "./test/d1.ts";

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
      expect.objectContaining({ method: "POST" })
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
