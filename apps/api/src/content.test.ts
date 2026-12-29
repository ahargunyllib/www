import { ORPCError } from "@orpc/server";
import { ConflictData, ExpectedUpdatedAt } from "@www/contracts";
import { and, eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, test } from "vite-plus/test";

import * as content from "./content.ts";
import type { Database } from "./db/index.ts";
import { entry, post, revision, singleton } from "./db/schema.ts";
import { createTestDb } from "./test/d1.ts";
import { blogPost, later, project } from "./test/fixtures.ts";

// One database for the file: each test makes the records it works on.
let db: Database;
let dispose: () => Promise<void>;

beforeAll(async () => {
  ({ db, dispose } = await createTestDb());
});

afterAll(async () => {
  await dispose();
});

const errorCode = async (promise: Promise<unknown>) => {
  try {
    await promise;
  } catch (error) {
    return error instanceof ORPCError ? String(error.code) : "not an ORPCError";
  }
  return "no error";
};

const updatedAtOf = async (key: "profile" | "services") => {
  const { updatedAt } = await content.getSingleton(db, key);
  return updatedAt;
};

const revisionsOf = async (recordId: string) =>
  await db.select().from(revision).where(eq(revision.recordId, recordId));

/** Whether a write marked the site as behind. */
const changedAfter = async (write: () => Promise<unknown>) => {
  const before = await content.contentChangedAt(db);
  await later();
  await write();
  return (await content.contentChangedAt(db)) !== before;
};

describe("conflicts", () => {
  test("a save from an older version fails with CONFLICT and changes nothing", async () => {
    const created = await content.createEntry(db, "projects", project());
    await later();
    const saved = await content.updateEntry(
      db,
      "projects",
      created.id,
      project("Edited in the CMS"),
      { source: "cms", expectedUpdatedAt: created.updatedAt }
    );

    expect(
      await errorCode(
        content.updateEntry(
          db,
          "projects",
          created.id,
          project("Edited by an agent"),
          { source: "mcp", expectedUpdatedAt: created.updatedAt }
        )
      )
    ).toBe("CONFLICT");
    const [stored] = await content
      .listEntries(db, "projects")
      .then((items) => items.filter((item) => item.id === created.id));
    expect(stored?.data).toMatchObject({ name: "Edited in the CMS" });
    expect(stored?.updatedAt).toBe(saved.updatedAt);
  });

  test("posts and singletons check expectedUpdatedAt too", async () => {
    const created = await content.createPost(db, blogPost());
    await later();
    await content.updatePost(db, created.id, blogPost({ ...created }), {
      source: "cms",
      expectedUpdatedAt: created.updatedAt,
    });
    expect(
      await errorCode(
        content.updatePost(db, created.id, blogPost({ ...created }), {
          source: "mcp",
          expectedUpdatedAt: created.updatedAt,
        })
      )
    ).toBe("CONFLICT");

    const profile = await content.getSingleton(db, "profile");
    expect(
      await errorCode(
        content.saveSingleton(db, "profile", profile.data, {
          source: "mcp",
          expectedUpdatedAt: (profile.updatedAt ?? 0) - 1,
        })
      )
    ).toBe("CONFLICT");
  });

  test("a save without expectedUpdatedAt is refused, with a message telling an agent to read first", () => {
    const missing = ExpectedUpdatedAt.safeParse(undefined);
    expect(missing.success).toBe(false);
    expect(missing.error?.issues[0]?.message).toMatch(/Read the record first/u);
    expect(ExpectedUpdatedAt.safeParse(null).success).toBe(true);
    expect(ExpectedUpdatedAt.safeParse(1_796_947_200_000).success).toBe(true);
  });

  test("overwriting with the changedAt from a conflict saves over the newer version", async () => {
    const created = await content.createEntry(db, "projects", project());
    await later();
    await content.updateEntry(db, "projects", created.id, project("Theirs"), {
      source: "mcp",
      expectedUpdatedAt: created.updatedAt,
    });

    const conflict = await content
      .updateEntry(db, "projects", created.id, project("Mine"), {
        source: "cms",
        expectedUpdatedAt: created.updatedAt,
      })
      .catch((error: unknown) => error);
    const { changedAt } = ConflictData.parse(
      conflict instanceof ORPCError ? conflict.data : null
    );
    expect(changedAt).not.toBeNull();

    const saved = await content.updateEntry(
      db,
      "projects",
      created.id,
      project("Mine"),
      { source: "cms", expectedUpdatedAt: changedAt }
    );
    expect(saved.data).toMatchObject({ name: "Mine" });
  });

  test("a singleton never saved is created with null, and null fails once it exists", async () => {
    const { data } = await content.getSingleton(db, "services");
    await db.delete(singleton).where(eq(singleton.key, "services"));
    expect(await updatedAtOf("services")).toBeNull();
    const created = await content.saveSingleton(db, "services", data, {
      source: "cms",
      expectedUpdatedAt: null,
    });
    expect(await updatedAtOf("services")).toBe(created.updatedAt);

    const before = await content.listRevisions(db, {
      type: "singleton",
      key: "profile",
    });
    const profile = await content.getSingleton(db, "profile");
    expect(
      await errorCode(
        content.saveSingleton(db, "profile", profile.data, {
          source: "mcp",
          expectedUpdatedAt: null,
        })
      )
    ).toBe("CONFLICT");
    expect(
      await content.listRevisions(db, { type: "singleton", key: "profile" })
    ).toHaveLength(before.length);
  });

  test("reordering keeps each entry's updatedAt, so open editors don't conflict", async () => {
    const before = await content.listEntries(db, "experiences");
    expect(before.length).toBeGreaterThan(1);
    await later();
    await content.reorderEntries(
      db,
      "experiences",
      before.map((item) => item.id).toReversed()
    );
    const after = await content.listEntries(db, "experiences");

    expect(after.map((item) => item.id)).toEqual(
      before.map((item) => item.id).toReversed()
    );
    for (const item of after) {
      expect(item.updatedAt).toBe(
        before.find((old) => old.id === item.id)?.updatedAt
      );
    }
  });
});

describe("revisions", () => {
  test("an update keeps the version it replaced", async () => {
    const created = await content.createEntry(db, "projects", project("First"));
    await content.updateEntry(db, "projects", created.id, project("Second"), {
      source: "mcp",
      expectedUpdatedAt: created.updatedAt,
    });

    const [kept] = await content.listRevisions(db, {
      type: "entry",
      collection: "projects",
      id: created.id,
    });
    expect(kept).toMatchObject({
      action: "update",
      source: "mcp",
      title: "First",
      data: { name: "First" },
      savedAt: created.updatedAt,
    });
  });

  test("a delete keeps the record, and restoring it brings it back", async () => {
    const created = await content.createPost(db, blogPost({ title: "Gone" }));
    await content.removePost(db, created.id, "cms");
    expect(await errorCode(content.getPost(db, created.id))).toBe("NOT_FOUND");

    const deleted = await content.listDeleted(db);
    const kept = deleted.find(
      (item) => item.ref.type === "post" && item.ref.id === created.id
    );
    expect(kept).toMatchObject({ action: "delete", title: "Gone" });

    await content.restoreRevision(db, kept?.id ?? "", "cms");
    expect(await content.getPost(db, created.id)).toMatchObject({
      title: "Gone",
    });

    // Restoring over a newer version replaces it.
    const current = await content.getPost(db, created.id);
    await content.updatePost(
      db,
      created.id,
      blogPost({ ...current, title: "Newer" }),
      {
        source: "cms",
        expectedUpdatedAt: current.updatedAt,
      }
    );
    const [older] = await content.listRevisions(db, {
      type: "post",
      kind: "blog",
      id: created.id,
    });
    await content.restoreRevision(db, older?.id ?? "", "cms");
    const restored = await content.getPost(db, created.id);
    expect(restored.title).toBe("Gone");
    const deletedNow = await content.listDeleted(db);
    expect(deletedNow.some((item) => item.id === kept?.id)).toBe(false);
  });

  test("a record keeps its 50 newest earlier versions, and its delete", async () => {
    const created = await content.createEntry(db, "projects", project("v0"));
    let { updatedAt } = created;
    for (let version = 1; version <= 53; version += 1) {
      // One after another, so each version replaces the one before.
      // oxlint-disable-next-line eslint/no-await-in-loop
      ({ updatedAt } = await content.updateEntry(
        db,
        "projects",
        created.id,
        project(`v${version}`),
        { source: "cms", expectedUpdatedAt: updatedAt }
      ));
    }
    await content.removeEntry(db, "projects", created.id, "cms");

    const kept = await revisionsOf(created.id);
    const updates = kept.filter((row) => row.action === "update");
    expect(updates).toHaveLength(50);
    expect(updates.map((row) => row.title)).not.toContain("v0");
    expect(updates.map((row) => row.title)).toContain("v52");
    expect(kept.filter((row) => row.action === "delete")).toHaveLength(1);
    // 54 writes in a row.
  }, 60_000);

  test("an update that fails its conflict check saves no revision", async () => {
    const created = await content.createEntry(db, "projects", project());
    await later();
    await content.updateEntry(db, "projects", created.id, project("B"), {
      source: "cms",
      expectedUpdatedAt: created.updatedAt,
    });
    await content
      .updateEntry(db, "projects", created.id, project("C"), {
        source: "mcp",
        expectedUpdatedAt: created.updatedAt,
      })
      .catch(() => null);

    expect(await revisionsOf(created.id)).toHaveLength(1);
  });
});

describe("site changes", () => {
  test("editing what the site shows marks it as behind", async () => {
    expect(
      await changedAfter(
        async () => await content.createEntry(db, "projects", project("New"))
      )
    ).toBe(true);
    expect(
      await changedAfter(
        async () =>
          await content.createPost(db, blogPost({ status: "published" }))
      )
    ).toBe(true);
  });

  test("saving a draft doesn't", async () => {
    let draft = await content.createPost(db, blogPost());
    expect(
      await changedAfter(async () => {
        draft = await content.createPost(db, blogPost());
      })
    ).toBe(false);
    expect(
      await changedAfter(
        async () =>
          await content.updatePost(
            db,
            draft.id,
            blogPost({ ...draft, title: "New" }),
            { source: "cms", expectedUpdatedAt: draft.updatedAt }
          )
      )
    ).toBe(false);
    expect(
      await changedAfter(async () => {
        await content.removePost(db, draft.id, "cms");
      })
    ).toBe(false);
  });

  test("taking a post off the site does", async () => {
    const live = await content.createPost(
      db,
      blogPost({ status: "published" })
    );
    expect(
      await changedAfter(
        async () =>
          await content.updatePost(
            db,
            live.id,
            blogPost({ ...live, status: "draft" }),
            { source: "cms", expectedUpdatedAt: live.updatedAt }
          )
      )
    ).toBe(true);
  });
});

describe("scheduling", () => {
  test("publishes only posts whose time has passed, and records the change", async () => {
    const now = new Date("2026-12-20T12:00:00Z");
    const due = await content.createPost(
      db,
      blogPost({ status: "scheduled", publishAt: "2026-12-20T11:59:00Z" })
    );
    const notYet = await content.createPost(
      db,
      blogPost({ status: "scheduled", publishAt: "2026-12-20T12:01:00Z" })
    );

    const changed = await content.contentChangedAt(db);
    await later();
    await content.publishDuePosts(db, now);

    const [published, waiting] = await Promise.all([
      content.getPost(db, due.id),
      content.getPost(db, notYet.id),
    ]);
    expect(published.status).toBe("published");
    expect(waiting.status).toBe("scheduled");
    expect(await content.contentChangedAt(db)).not.toBe(changed);
    const [kept] = await content.listRevisions(db, {
      type: "post",
      kind: "blog",
      id: due.id,
    });
    expect(kept).toMatchObject({
      source: "schedule",
      data: { status: "scheduled" },
    });
    expect(await revisionsOf(notYet.id)).toHaveLength(0);

    // Run again with nothing due.
    await content.publishDuePosts(db, now);
    expect(await revisionsOf(due.id)).toHaveLength(1);
  });
});

describe("the site's content", () => {
  test("leaves out hidden social links", async () => {
    const hidden = await content.createEntry(db, "socialLinks", {
      platform: "Hidden",
      url: "https://example.com/hidden",
      category: "development",
    });
    await content.updateEntry(
      db,
      "socialLinks",
      hidden.id,
      { ...hidden.data, hidden: true },
      { source: "cms", expectedUpdatedAt: hidden.updatedAt }
    );

    const site = await content.siteContent(db);
    expect(site.socialLinks.map((link) => link.platform)).not.toContain(
      "Hidden"
    );
    expect(site.socialLinks.length).toBeGreaterThan(0);
  });

  test("checkContent still validates hidden links", async () => {
    const id = "broken-hidden-link";
    await db.insert(entry).values({
      id,
      collection: "socialLinks",
      position: 999,
      data: {
        platform: "Broken",
        url: "not a url",
        category: "development",
        hidden: true,
      },
    });

    const problems = await content.checkContent(db);
    expect(problems).toContainEqual(
      expect.objectContaining({
        section: "Social links",
        ref: { type: "entry", collection: "socialLinks", id },
        path: "url",
      })
    );

    await db
      .delete(entry)
      .where(and(eq(entry.id, id), eq(entry.collection, "socialLinks")));
    expect(await content.checkContent(db)).toEqual([]);
  });

  test("checkContent points at an intro link that leads nowhere", async () => {
    const saved = await content.getSingleton(db, "profile");
    await db
      .update(singleton)
      .set({ data: { ...saved.data, intro: "I made [Gone](project:gone)." } })
      .where(eq(singleton.key, "profile"));

    expect(await content.checkContent(db)).toEqual([
      expect.objectContaining({
        ref: { type: "singleton", key: "profile" },
        path: "intro",
        field: "Intro",
      }),
    ]);

    await db
      .update(singleton)
      .set({ data: saved.data ?? {} })
      .where(eq(singleton.key, "profile"));
    expect(await content.checkContent(db)).toEqual([]);
  });

  test("short links must have their own slugs", async () => {
    const link = { slug: "cv", url: "https://example.com/cv.pdf" };
    await content.createEntry(db, "shortLinks", link);
    const site = await content.siteContent(db);
    expect(site.shortLinks).toEqual([link]);
    const second = await content.createEntry(db, "shortLinks", link);

    // Each record is valid alone; the clash only shows across them.
    expect(await content.checkContent(db)).toEqual([
      expect.objectContaining({
        section: "Short links",
        ref: { type: "entry", collection: "shortLinks", id: second.id },
        path: "slug",
        message: "Another short link already uses /l/cv",
      }),
    ]);

    await db.delete(entry).where(eq(entry.collection, "shortLinks"));
    expect(await content.checkContent(db)).toEqual([]);
  });

  test("achievements reach the site, and need a year", async () => {
    const achievement = {
      result: "3rd place",
      competition: "Hackvidia",
      category: "hackathon",
      format: "24-hour hackathon",
      organizer: "Arkavidia ITB",
      year: 2026,
    };
    await content.createEntry(db, "achievements", achievement);
    const site = await content.siteContent(db);
    expect(site.achievements).toEqual([achievement]);

    const { year: _, ...withoutYear } = achievement;
    expect(
      await errorCode(content.createEntry(db, "achievements", withoutYear))
    ).toBe("BAD_REQUEST");

    await db.delete(entry).where(eq(entry.collection, "achievements"));
  });

  test("short links only go to web addresses", async () => {
    expect(
      await errorCode(
        content.createEntry(db, "shortLinks", {
          slug: "x",
          url: "ftp://example.com/cv.pdf",
        })
      )
    ).toBe("BAD_REQUEST");
  });

  test("drafts aren't in it", async () => {
    const draft = await content.createPost(db, blogPost({ title: "Secret" }));
    const site = await content.siteContent(db);
    expect(site.posts.map((item) => item.slug)).not.toContain(draft.slug);
    await db.delete(post).where(eq(post.id, draft.id));
  });
});
