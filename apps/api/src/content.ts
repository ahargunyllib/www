import { ORPCError } from "@orpc/server";
import {
  CollectionKey,
  collections,
  ContentProblem as ContentProblemSchema,
  fieldTitle,
  PostInput,
  PostKind,
  postKinds,
  SingletonKey,
  SiteContent as SiteContentSchema,
  singletons,
} from "@www/contracts";
import type {
  ChangeSource,
  ConflictData,
  ContentProblem,
  Entry,
  Post,
  PostSummary,
  RecordRef,
  Revision,
  ScheduledPublishFailure,
  SiteChange,
  SiteContent,
} from "@www/contracts";
import {
  and,
  asc,
  desc,
  eq,
  gt,
  inArray,
  like,
  lte,
  max,
  notInArray,
  sql,
} from "drizzle-orm";
import { nanoid } from "nanoid";
import * as z from "zod";

import type { Database } from "./db/index.ts";
import { entry, post, revision, setting, singleton } from "./db/schema.ts";

const CONTENT_CHANGED_AT = "content_changed_at";
const ORDER_CHANGED_AT = "order_changed_at:";
const SCHEDULED_FAILURE = "scheduled_publish_failure";
/** Earlier versions kept per record. Deletes are always kept, so they can be restored. */
const REVISIONS_KEPT = 50;

/** Who is making a change, and the `updatedAt` their edit started from. */
export interface Edit {
  source: ChangeSource;
  /** Null for a singleton never saved. */
  expectedUpdatedAt: number | null;
}

/** Validates a record, and turns a failure into a 400 the CMS can show next to each field. */
export const validate = <S extends z.ZodType>(
  schema: S,
  value: unknown
): z.infer<S> => {
  const result = schema.safeParse(value);
  if (!result.success) {
    throw new ORPCError("BAD_REQUEST", {
      message: "Some fields need fixing",
      data: {
        issues: result.error.issues.map((issue) => ({
          path: issue.path.join("."),
          message: issue.message,
        })),
      },
    });
  }
  return result.data;
};

const upsertSetting = (db: Database, key: string, value: string) =>
  db
    .insert(setting)
    .values({ key, value })
    .onConflictDoUpdate({ target: setting.key, set: { value } });

/** Records that content on the site changed, so the CMS knows the site is behind. */
const touch = (db: Database) =>
  upsertSetting(db, CONTENT_CHANGED_AT, String(Date.now()));

/** Records that a collection's order changed, for the list of unpublished changes. */
const touchOrder = (db: Database, collection: CollectionKey) =>
  upsertSetting(db, `${ORDER_CHANGED_AT}${collection}`, String(Date.now()));

export const contentChangedAt = async (
  db: Database
): Promise<number | null> => {
  const [row] = await db
    .select()
    .from(setting)
    .where(eq(setting.key, CONTENT_CHANGED_AT));
  return row ? Number(row.value) : null;
};

const notFound = (what: string) =>
  new ORPCError("NOT_FOUND", { message: `${what} not found` });

const changedSince = (changedAt: number | null) =>
  new ORPCError("CONFLICT", {
    message:
      "This changed since you opened it. Load the newer version, or overwrite it with yours.",
    data: { changedAt } satisfies ConflictData,
  });

/** Refuses a save that started from another version than the one stored. */
const checkExpected = (edit: Edit, current: Date | null | undefined) => {
  const currentTime = current?.getTime() ?? null;
  if (edit.expectedUpdatedAt !== currentTime) {
    throw changedSince(currentTime);
  }
};

// Revisions

const refParts = (ref: RecordRef) => {
  switch (ref.type) {
    case "singleton": {
      return {
        recordType: ref.type,
        recordGroup: ref.key,
        recordId: ref.key,
      } as const;
    }
    case "entry": {
      return {
        recordType: ref.type,
        recordGroup: ref.collection,
        recordId: ref.id,
      } as const;
    }
    case "post": {
      return {
        recordType: ref.type,
        recordGroup: ref.kind,
        recordId: ref.id,
      } as const;
    }
    default: {
      const unknown: never = ref;
      throw new Error(`Unknown record: ${JSON.stringify(unknown)}`);
    }
  }
};

const refOf = (row: typeof revision.$inferSelect): RecordRef => {
  switch (row.recordType) {
    case "singleton": {
      return { type: "singleton", key: SingletonKey.parse(row.recordGroup) };
    }
    case "entry": {
      return {
        type: "entry",
        collection: CollectionKey.parse(row.recordGroup),
        id: row.recordId,
      };
    }
    case "post": {
      return {
        type: "post",
        kind: PostKind.parse(row.recordGroup),
        id: row.recordId,
      };
    }
    default: {
      const unknown: never = row.recordType;
      throw new Error(`Unknown record type: ${String(unknown)}`);
    }
  }
};

const toRevision = (row: typeof revision.$inferSelect): Revision => ({
  id: row.id,
  ref: refOf(row),
  action: row.action,
  source: row.source,
  title: row.title,
  data: row.data,
  savedAt: row.savedAt?.getTime() ?? null,
  createdAt: row.createdAt.getTime(),
});

interface Snapshot {
  ref: RecordRef;
  title: string;
  data: Record<string, unknown>;
  savedAt: Date | null;
}

const saveRevision = (
  db: Database,
  action: "update" | "delete",
  source: ChangeSource,
  snapshot: Snapshot
) =>
  db.insert(revision).values({
    id: nanoid(),
    ...refParts(snapshot.ref),
    action,
    source,
    title: snapshot.title,
    data: snapshot.data,
    savedAt: snapshot.savedAt,
  });

/** Drops a record's oldest versions past REVISIONS_KEPT. */
const pruneRevisions = (db: Database, ref: RecordRef) => {
  const { recordType, recordId } = refParts(ref);
  const sameRecord = and(
    eq(revision.recordType, recordType),
    eq(revision.recordId, recordId)
  );
  return db
    .delete(revision)
    .where(
      and(
        sameRecord,
        eq(revision.action, "update"),
        notInArray(
          revision.id,
          db
            .select({ id: revision.id })
            .from(revision)
            .where(sameRecord)
            .orderBy(desc(revision.createdAt))
            .limit(REVISIONS_KEPT)
        )
      )
    );
};

/** Keeps the version an edit is about to replace. */
const keepVersion = (db: Database, source: ChangeSource, snapshot: Snapshot) =>
  [
    saveRevision(db, "update", source, snapshot),
    pruneRevisions(db, snapshot.ref),
  ] as const;

// Singletons

export const getSingleton = async (db: Database, key: SingletonKey) => {
  const [row] = await db.select().from(singleton).where(eq(singleton.key, key));
  return {
    data: row?.data ?? null,
    updatedAt: row?.updatedAt.getTime() ?? null,
  };
};

/** The CONFLICT for a singleton save that lost a race, with the version that won. */
const singletonChangedSince = async (db: Database, key: SingletonKey) => {
  const { updatedAt } = await getSingleton(db, key);
  return changedSince(updatedAt);
};

export const saveSingleton = async (
  db: Database,
  key: SingletonKey,
  data: unknown,
  edit: Edit
): Promise<{ updatedAt: number }> => {
  const valid = validate(singletons[key].schema, data);
  const [current] = await db
    .select()
    .from(singleton)
    .where(eq(singleton.key, key));
  checkExpected(edit, current?.updatedAt);
  const updatedAt = new Date();

  if (!current) {
    const [created] = await db.batch([
      db
        .insert(singleton)
        .values({ key, data: valid, updatedAt })
        .onConflictDoNothing()
        .returning(),
      touch(db),
    ]);
    if (created.length === 0) {
      throw await singletonChangedSince(db, key);
    }
    return { updatedAt: updatedAt.getTime() };
  }

  const [updated] = await db.batch([
    db
      .update(singleton)
      .set({ data: valid, updatedAt })
      .where(
        and(eq(singleton.key, key), eq(singleton.updatedAt, current.updatedAt))
      )
      .returning(),
    ...keepVersion(db, edit.source, {
      ref: { type: "singleton", key },
      title: singletons[key].label,
      data: current.data,
      savedAt: current.updatedAt,
    }),
    touch(db),
  ]);
  if (updated.length === 0) {
    throw await singletonChangedSince(db, key);
  }
  return { updatedAt: updatedAt.getTime() };
};

// Collections

const toEntry = (row: typeof entry.$inferSelect): Entry => ({
  id: row.id,
  position: row.position,
  data: row.data,
  updatedAt: row.updatedAt.getTime(),
});

const display = (value: unknown) =>
  typeof value === "string" || typeof value === "number" ? String(value) : "";

/** An entry's name in lists, from its collection's title field. */
export const entryTitle = (
  collection: CollectionKey,
  data: Record<string, unknown>
) => display(data[collections[collection].titleField]) || "Untitled";

const findEntry = async (
  db: Database,
  collection: CollectionKey,
  id: string
) => {
  const [row] = await db
    .select()
    .from(entry)
    .where(and(eq(entry.collection, collection), eq(entry.id, id)));
  return row;
};

const nextPosition = async (db: Database, collection: CollectionKey) => {
  const [last] = await db
    .select({ position: max(entry.position) })
    .from(entry)
    .where(eq(entry.collection, collection));
  return (last?.position ?? -1) + 1;
};

export const listEntries = async (
  db: Database,
  collection: CollectionKey
): Promise<Entry[]> => {
  const rows = await db
    .select()
    .from(entry)
    .where(eq(entry.collection, collection))
    .orderBy(asc(entry.position));
  return rows.map(toEntry);
};

const insertEntry = async (
  db: Database,
  collection: CollectionKey,
  values: { id: string; position: number; data: Record<string, unknown> }
): Promise<Entry> => {
  const [created] = await db.batch([
    db
      .insert(entry)
      .values({ ...values, collection })
      .returning(),
    touch(db),
  ]);
  const [row] = created;
  if (!row) {
    throw new ORPCError("INTERNAL_SERVER_ERROR");
  }
  return toEntry(row);
};

export const createEntry = async (
  db: Database,
  collection: CollectionKey,
  data: unknown
): Promise<Entry> => {
  const valid = validate(collections[collection].schema, data);
  return await insertEntry(db, collection, {
    id: nanoid(),
    position: await nextPosition(db, collection),
    data: valid,
  });
};

export const updateEntry = async (
  db: Database,
  collection: CollectionKey,
  id: string,
  data: unknown,
  edit: Edit
): Promise<Entry> => {
  const valid = validate(collections[collection].schema, data);
  const current = await findEntry(db, collection, id);
  if (!current) {
    throw notFound("Entry");
  }
  checkExpected(edit, current.updatedAt);

  const [updated] = await db.batch([
    db
      .update(entry)
      .set({ data: valid, updatedAt: new Date() })
      .where(and(eq(entry.id, id), eq(entry.updatedAt, current.updatedAt)))
      .returning(),
    ...keepVersion(db, edit.source, {
      ref: { type: "entry", collection, id },
      title: entryTitle(collection, current.data),
      data: current.data,
      savedAt: current.updatedAt,
    }),
    touch(db),
  ]);
  const [row] = updated;
  if (!row) {
    const now = await findEntry(db, collection, id);
    throw changedSince(now?.updatedAt.getTime() ?? null);
  }
  return toEntry(row);
};

const withCopySuffix = (value: unknown) =>
  typeof value === "string" && value !== "" ? `${value} (copy)` : value;

/** Copies an entry, and puts the copy right after it. */
export const duplicateEntry = async (
  db: Database,
  collection: CollectionKey,
  id: string
): Promise<Entry> => {
  const current = await findEntry(db, collection, id);
  if (!current) {
    throw notFound("Entry");
  }
  const { titleField } = collections[collection];
  const data = validate(collections[collection].schema, {
    ...current.data,
    [titleField]: withCopySuffix(current.data[titleField]),
  });

  const [, created] = await db.batch([
    // Make room. Moving isn't an edit of the entry, so updatedAt stays.
    db
      .update(entry)
      .set({
        position: sql`${entry.position} + 1`,
        updatedAt: sql`${entry.updatedAt}`,
      })
      .where(
        and(
          eq(entry.collection, collection),
          gt(entry.position, current.position)
        )
      ),
    db
      .insert(entry)
      .values({
        id: nanoid(),
        collection,
        position: current.position + 1,
        data,
      })
      .returning(),
    touchOrder(db, collection),
    touch(db),
  ]);
  const [row] = created;
  if (!row) {
    throw new ORPCError("INTERNAL_SERVER_ERROR");
  }
  return toEntry(row);
};

export const removeEntry = async (
  db: Database,
  collection: CollectionKey,
  id: string,
  source: ChangeSource
) => {
  const current = await findEntry(db, collection, id);
  if (!current) {
    return;
  }
  await db.batch([
    saveRevision(db, "delete", source, {
      ref: { type: "entry", collection, id },
      title: entryTitle(collection, current.data),
      data: current.data,
      savedAt: current.updatedAt,
    }),
    db
      .delete(entry)
      .where(and(eq(entry.collection, collection), eq(entry.id, id))),
    touch(db),
  ]);
};

export const reorderEntries = async (
  db: Database,
  collection: CollectionKey,
  ids: string[]
) => {
  const current = await listEntries(db, collection);
  const known = new Set(current.map((item) => item.id));
  if (ids.length !== known.size || !ids.every((id) => known.has(id))) {
    throw new ORPCError("BAD_REQUEST", {
      message: "The new order must list every entry exactly once",
    });
  }
  await db.batch([
    touch(db),
    touchOrder(db, collection),
    // Moving isn't an edit of the entry, so updatedAt stays and open editors don't conflict.
    ...ids.map((id, position) =>
      db
        .update(entry)
        .set({ position, updatedAt: sql`${entry.updatedAt}` })
        .where(and(eq(entry.collection, collection), eq(entry.id, id)))
    ),
  ]);
};

// Posts

/** A stored post as PostInput, the shape it's validated and saved in. */
const postInputOf = (row: typeof post.$inferSelect) => ({
  kind: row.kind,
  slug: row.slug,
  title: row.title,
  date: row.date,
  tags: row.tags,
  status: row.status,
  ...(row.publishAt !== null && { publishAt: row.publishAt.toISOString() }),
  body: row.body,
  meta: row.meta,
});

// Rows were validated against PostInput when they were written, so they fit the union.
const toPost = (row: typeof post.$inferSelect): Post =>
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion
  ({
    id: row.id,
    ...postInputOf(row),
    updatedAt: row.updatedAt.getTime(),
  }) as Post;

const postColumns = (input: PostInput) => ({
  kind: input.kind,
  slug: input.slug,
  title: input.title,
  date: input.date,
  tags: input.tags,
  status: input.status,
  publishAt: input.publishAt === undefined ? null : new Date(input.publishAt),
  body: input.body,
  meta: input.meta,
});

const postSnapshot = (row: typeof post.$inferSelect): Snapshot => ({
  ref: { type: "post", kind: row.kind, id: row.id },
  title: row.title,
  data: postInputOf(row),
  savedAt: row.updatedAt,
});

const isUniqueViolation = (error: unknown) =>
  error instanceof Error &&
  `${error.message} ${error.cause instanceof Error ? error.cause.message : ""}`.includes(
    "UNIQUE constraint failed"
  );

const slugTaken = (input: Pick<PostInput, "kind" | "slug">) =>
  new ORPCError("CONFLICT", {
    message: `Another ${input.kind} post already uses the slug "${input.slug}"`,
    data: { issues: [{ path: "slug", message: "This slug is taken" }] },
  });

/** Runs a write that may hit the unique slug index, and reports that as a slug error. */
const withSlugCheck = async <T>(
  input: Pick<PostInput, "kind" | "slug">,
  write: () => Promise<T>
): Promise<T> => {
  try {
    return await write();
  } catch (error) {
    throw isUniqueViolation(error) ? slugTaken(input) : error;
  }
};

const summaryColumns = {
  id: post.id,
  kind: post.kind,
  slug: post.slug,
  title: post.title,
  date: post.date,
  tags: post.tags,
  status: post.status,
  publishAt: post.publishAt,
  updatedAt: post.updatedAt,
};

const toSummary = (row: {
  id: string;
  kind: PostKind;
  slug: string;
  title: string;
  date: string;
  tags: string[];
  status: Post["status"];
  publishAt: Date | null;
  updatedAt: Date;
}): PostSummary => ({
  ...row,
  publishAt: row.publishAt?.toISOString(),
  updatedAt: row.updatedAt.getTime(),
});

const findPost = async (db: Database, id: string) => {
  const [row] = await db.select().from(post).where(eq(post.id, id));
  return row;
};

export const listPosts = async (
  db: Database,
  kind: PostKind
): Promise<PostSummary[]> => {
  const rows = await db
    .select(summaryColumns)
    .from(post)
    .where(eq(post.kind, kind))
    .orderBy(desc(post.date));
  return rows.map(toSummary);
};

/** Scheduled posts of every kind, soonest first. */
export const listScheduled = async (db: Database): Promise<PostSummary[]> => {
  const rows = await db
    .select(summaryColumns)
    .from(post)
    .where(eq(post.status, "scheduled"))
    .orderBy(asc(post.publishAt));
  return rows.map(toSummary);
};

export const getPost = async (db: Database, id: string): Promise<Post> => {
  const row = await findPost(db, id);
  if (!row) {
    throw notFound("Post");
  }
  return toPost(row);
};

const insertPost = async (
  db: Database,
  id: string,
  input: PostInput
): Promise<Post> =>
  await withSlugCheck(input, async () => {
    const [created] = await db.batch([
      db
        .insert(post)
        .values({ id, ...postColumns(input) })
        .returning(),
      // Drafts and scheduled posts aren't on the site, so adding one changes nothing there.
      ...(input.status === "published" ? [touch(db)] : []),
    ]);
    const [row] = created;
    if (!row) {
      throw new ORPCError("INTERNAL_SERVER_ERROR");
    }
    return toPost(row);
  });

export const createPost = async (
  db: Database,
  input: PostInput
): Promise<Post> => await insertPost(db, nanoid(), input);

export const updatePost = async (
  db: Database,
  id: string,
  input: PostInput,
  edit: Edit
): Promise<Post> => {
  const current = await findPost(db, id);
  if (!current) {
    throw notFound("Post");
  }
  checkExpected(edit, current.updatedAt);
  const onSite = current.status === "published" || input.status === "published";

  return await withSlugCheck(input, async () => {
    const [updated] = await db.batch([
      db
        .update(post)
        .set({ ...postColumns(input), updatedAt: new Date() })
        .where(and(eq(post.id, id), eq(post.updatedAt, current.updatedAt)))
        .returning(),
      ...keepVersion(db, edit.source, postSnapshot(current)),
      ...(onSite ? [touch(db)] : []),
    ]);
    const [row] = updated;
    if (!row) {
      const now = await findPost(db, id);
      throw changedSince(now?.updatedAt.getTime() ?? null);
    }
    return toPost(row);
  });
};

const COPY_SUFFIX = "-copy";

/** Copies a post as a new draft, with a slug no other post of its kind uses. */
export const duplicatePost = async (db: Database, id: string) => {
  const current = await findPost(db, id);
  if (!current) {
    throw notFound("Post");
  }
  const base = `${current.slug}${COPY_SUFFIX}`;
  const similar = await db
    .select({ slug: post.slug })
    .from(post)
    .where(and(eq(post.kind, current.kind), like(post.slug, `${base}%`)));
  const taken = new Set(similar.map((row) => row.slug));
  let slug = base;
  for (let n = 2; taken.has(slug); n += 1) {
    slug = `${base}-${n}`;
  }

  const input = validate(PostInput, {
    ...postInputOf(current),
    slug,
    title: `${current.title} (copy)`,
    status: "draft",
    publishAt: undefined,
  });
  return await insertPost(db, nanoid(), input);
};

export const removePost = async (
  db: Database,
  id: string,
  source: ChangeSource
) => {
  const current = await findPost(db, id);
  if (!current) {
    return;
  }
  await db.batch([
    saveRevision(db, "delete", source, postSnapshot(current)),
    db.delete(post).where(eq(post.id, id)),
    ...(current.status === "published" ? [touch(db)] : []),
  ]);
};

/** Publishes scheduled posts whose time has come. Returns the ids of the posts it published. */
export const publishDuePosts = async (
  db: Database,
  now = new Date()
): Promise<string[]> => {
  const due = await db
    .select()
    .from(post)
    .where(and(eq(post.status, "scheduled"), lte(post.publishAt, now)));
  if (due.length === 0) {
    return [];
  }
  await db.batch([
    touch(db),
    ...due.flatMap((row) => [
      ...keepVersion(db, "schedule", postSnapshot(row)),
      db
        .update(post)
        .set({ status: "published", updatedAt: new Date() })
        .where(eq(post.id, row.id)),
    ]),
  ]);
  return due.map((row) => row.id);
};

/** What `ScheduledPublishFailure` keeps in the setting table: post ids, not summaries. */
const StoredScheduledFailure = z.object({
  at: z.number(),
  message: z.string(),
  problems: z.array(ContentProblemSchema),
  postIds: z.array(z.string()),
});
type StoredScheduledFailure = z.infer<typeof StoredScheduledFailure>;

const readScheduledFailure = async (
  db: Database
): Promise<StoredScheduledFailure | null> => {
  const [row] = await db
    .select()
    .from(setting)
    .where(eq(setting.key, SCHEDULED_FAILURE));
  return row ? StoredScheduledFailure.parse(JSON.parse(row.value)) : null;
};

/** True while scheduled posts are waiting for a rebuild that failed. */
export const hasScheduledFailure = async (db: Database) =>
  (await readScheduledFailure(db)) !== null;

/**
 * Records that the site couldn't rebuild after these scheduled posts went live. Posts from an
 * earlier failure that hasn't cleared stay on the list.
 */
export const recordScheduledFailure = async (
  db: Database,
  failure: { message: string; problems: ContentProblem[]; postIds: string[] }
) => {
  const earlier = await readScheduledFailure(db);
  const stored: StoredScheduledFailure = {
    at: Date.now(),
    message: failure.message,
    problems: failure.problems,
    postIds: [...new Set([...(earlier?.postIds ?? []), ...failure.postIds])],
  };
  await upsertSetting(db, SCHEDULED_FAILURE, JSON.stringify(stored));
};

/** Clears the failure once a rebuild starts, since it builds every published post. */
export const clearScheduledFailure = async (db: Database) => {
  await db.delete(setting).where(eq(setting.key, SCHEDULED_FAILURE));
};

/** The failure with its posts as they are now. Posts deleted since are left out. */
export const scheduledFailure = async (
  db: Database
): Promise<ScheduledPublishFailure | null> => {
  const stored = await readScheduledFailure(db);
  if (!stored) {
    return null;
  }
  const rows =
    stored.postIds.length === 0
      ? []
      : await db
          .select(summaryColumns)
          .from(post)
          .where(inArray(post.id, stored.postIds))
          .orderBy(asc(post.publishAt));
  return {
    at: stored.at,
    message: stored.message,
    problems: stored.problems,
    posts: rows.map(toSummary),
  };
};

// Revisions

export const listRevisions = async (
  db: Database,
  ref: RecordRef
): Promise<Revision[]> => {
  const { recordType, recordId } = refParts(ref);
  const rows = await db
    .select()
    .from(revision)
    .where(
      and(eq(revision.recordType, recordType), eq(revision.recordId, recordId))
    )
    .orderBy(desc(revision.createdAt))
    .limit(REVISIONS_KEPT);
  return rows.map(toRevision);
};

/** Which of these entry and post ids still exist. */
const existingIds = async (db: Database, ids: string[]) => {
  if (ids.length === 0) {
    return new Set<string>();
  }
  const [entries, posts] = await db.batch([
    db.select({ id: entry.id }).from(entry).where(inArray(entry.id, ids)),
    db.select({ id: post.id }).from(post).where(inArray(post.id, ids)),
  ]);
  return new Set([...entries, ...posts].map((row) => row.id));
};

const DELETED_SHOWN = 100;

export const listDeleted = async (db: Database): Promise<Revision[]> => {
  const rows = await db
    .select()
    .from(revision)
    .where(eq(revision.action, "delete"))
    .orderBy(desc(revision.createdAt))
    .limit(DELETED_SHOWN);
  const existing = await existingIds(
    db,
    rows.map((row) => row.recordId)
  );
  const seen = new Set<string>();
  return rows
    .filter((row) => {
      if (existing.has(row.recordId) || seen.has(row.recordId)) {
        return false;
      }
      seen.add(row.recordId);
      return true;
    })
    .map(toRevision);
};

/** Makes a revision current again: brings back a deleted record, or replaces the current version. */
export const restoreRevision = async (
  db: Database,
  id: string,
  source: ChangeSource
): Promise<RecordRef> => {
  const [row] = await db.select().from(revision).where(eq(revision.id, id));
  if (!row) {
    throw notFound("Version");
  }
  const ref = refOf(row);

  switch (ref.type) {
    // Restoring replaces whatever is there now, so each save expects the version just read.
    case "singleton": {
      const { updatedAt } = await getSingleton(db, ref.key);
      await saveSingleton(db, ref.key, row.data, {
        source,
        expectedUpdatedAt: updatedAt,
      });
      return ref;
    }
    case "entry": {
      const current = await findEntry(db, ref.collection, ref.id);
      if (current) {
        await updateEntry(db, ref.collection, ref.id, row.data, {
          source,
          expectedUpdatedAt: current.updatedAt.getTime(),
        });
        return ref;
      }
      await insertEntry(db, ref.collection, {
        id: ref.id,
        position: await nextPosition(db, ref.collection),
        data: validate(collections[ref.collection].schema, row.data),
      });
      return ref;
    }
    case "post": {
      const input = validate(PostInput, row.data);
      const current = await findPost(db, ref.id);
      if (current) {
        await updatePost(db, ref.id, input, {
          source,
          expectedUpdatedAt: current.updatedAt.getTime(),
        });
        return ref;
      }
      await insertPost(db, ref.id, input);
      return ref;
    }
    default: {
      const unknown: never = ref;
      throw new Error(`Unknown record: ${JSON.stringify(unknown)}`);
    }
  }
};

// Every record, for finding where a file is used

export interface ContentRecord {
  ref: RecordRef;
  title: string;
  /** Everything in the record, as text to search. */
  text: string;
}

export const allRecords = async (db: Database): Promise<ContentRecord[]> => {
  const [singletonRows, entryRows, postRows] = await db.batch([
    db.select().from(singleton),
    db.select().from(entry),
    db.select().from(post),
  ]);
  return [
    ...singletonRows.flatMap((row) => {
      const key = SingletonKey.safeParse(row.key);
      return key.success
        ? [
            {
              ref: { type: "singleton", key: key.data } as const,
              title: singletons[key.data].label,
              text: JSON.stringify(row.data),
            },
          ]
        : [];
    }),
    ...entryRows.flatMap((row) => {
      const collection = CollectionKey.safeParse(row.collection);
      return collection.success
        ? [
            {
              ref: {
                type: "entry",
                collection: collection.data,
                id: row.id,
              } as const,
              title: entryTitle(collection.data, row.data),
              text: JSON.stringify(row.data),
            },
          ]
        : [];
    }),
    ...postRows.map((row) => ({
      ref: { type: "post", kind: row.kind, id: row.id } as const,
      title: row.title,
      text: `${row.body}\n${JSON.stringify(row.meta)}`,
    })),
  ];
};

// The site

/** The records of one build, with where each came from so problems can point at them. */
const loadSite = async (db: Database) => {
  const [singletonRows, entryRows, postRows] = await db.batch([
    db.select().from(singleton),
    db.select().from(entry).orderBy(asc(entry.position)),
    db
      .select()
      .from(post)
      .where(eq(post.status, "published"))
      .orderBy(desc(post.date)),
  ]);

  const singletonData = Object.fromEntries(
    singletonRows.map((row) => [row.key, row.data])
  );
  const entriesBy = Object.fromEntries(
    Object.keys(collections).map((key) => [
      key,
      entryRows.filter((row) => row.collection === key),
    ])
  );
  const collectionData = Object.fromEntries(
    Object.entries(entriesBy).map(([key, rows]) => [
      key,
      rows.map((row) => row.data),
    ])
  );
  // Checked against SiteContent, with everything else.
  const posts = postRows.map((row) => ({
    kind: row.kind,
    slug: row.slug,
    title: row.title,
    date: row.date,
    tags: row.tags,
    body: row.body,
    meta: row.meta,
  }));

  return {
    value: { ...singletonData, ...collectionData, posts },
    singletonKeys: new Set(singletonRows.map((row) => row.key)),
    entriesBy,
    postRows,
  };
};

/** Everything published, for one build of the site. Fails loudly when a record no longer fits its schema. */
export const siteContent = async (db: Database): Promise<SiteContent> => {
  const site = await loadSite(db);
  const content = validate(SiteContentSchema, site.value);
  return {
    ...content,
    socialLinks: content.socialLinks.filter((link) => link.hidden !== true),
  };
};

const postSchema = (kind: PostKind) =>
  PostInput.options.find((option) => option.shape.kind.value === kind) ??
  PostInput.options[0];

/** Every problem that would fail the site build, pointing at the record it's in. */
export const checkContent = async (db: Database): Promise<ContentProblem[]> => {
  const site = await loadSite(db);
  const result = SiteContentSchema.safeParse(site.value);
  if (result.success) {
    return [];
  }

  return result.error.issues.map((issue): ContentProblem => {
    const [section, index, ...rest] = issue.path.map(String);
    const singletonKey = SingletonKey.safeParse(section);
    if (singletonKey.success) {
      const { label } = singletons[singletonKey.data];
      const saved = site.singletonKeys.has(singletonKey.data);
      return {
        section: label,
        title: label,
        ref: saved ? { type: "singleton", key: singletonKey.data } : null,
        path: [index, ...rest].filter((part) => part !== undefined).join("."),
        field: fieldTitle(
          singletons[singletonKey.data].schema,
          issue.path.slice(1)
        ),
        message: saved ? issue.message : "Not saved yet. Open it and save it.",
      };
    }
    const collection = CollectionKey.safeParse(section);
    if (collection.success) {
      const row = site.entriesBy[collection.data]?.[Number(index)];
      return {
        section: collections[collection.data].label,
        title: row ? entryTitle(collection.data, row.data) : "An entry",
        ref: row
          ? { type: "entry", collection: collection.data, id: row.id }
          : null,
        path: rest.join("."),
        field: fieldTitle(
          collections[collection.data].schema,
          issue.path.slice(2)
        ),
        message: issue.message,
      };
    }
    const row = section === "posts" ? site.postRows[Number(index)] : undefined;
    if (row) {
      return {
        section: postKinds[row.kind].label,
        title: row.title,
        ref: { type: "post", kind: row.kind, id: row.id },
        path: rest.join("."),
        field: fieldTitle(postSchema(row.kind), issue.path.slice(2)),
        message: issue.message,
      };
    }
    return {
      section: section ?? "Content",
      title: section ?? "Content",
      ref: null,
      path: issue.path.join("."),
      message: issue.message,
    };
  });
};

// What changed since the last build

type RevisionRow = typeof revision.$inferSelect;

const wasPublished = (data: Record<string, unknown>) =>
  data.status === "published";

const sectionOf = (ref: RecordRef) => {
  switch (ref.type) {
    case "singleton": {
      return singletons[ref.key].label;
    }
    case "entry": {
      return collections[ref.collection].label;
    }
    case "post": {
      return postKinds[ref.kind].label;
    }
    default: {
      const unknown: never = ref;
      throw new Error(`Unknown record: ${JSON.stringify(unknown)}`);
    }
  }
};

const singletonChanges = (
  rows: (typeof singleton.$inferSelect)[]
): SiteChange[] =>
  rows.flatMap((row) => {
    const key = SingletonKey.safeParse(row.key);
    if (!key.success) {
      return [];
    }
    const { label } = singletons[key.data];
    return [
      {
        kind: "updated",
        section: label,
        title: label,
        ref: { type: "singleton", key: key.data },
        at: row.updatedAt.getTime(),
      },
    ];
  });

const entryChanges = (
  rows: (typeof entry.$inferSelect)[],
  after: Date
): SiteChange[] =>
  rows.flatMap((row) => {
    const collection = CollectionKey.safeParse(row.collection);
    if (!collection.success) {
      return [];
    }
    return [
      {
        kind: row.createdAt > after ? "created" : "updated",
        section: collections[collection.data].label,
        title: entryTitle(collection.data, row.data),
        ref: { type: "entry", collection: collection.data, id: row.id },
        at: row.updatedAt.getTime(),
      },
    ];
  });

/** How a post's change looks on the site, given whether it was on it at the last build. */
const postChangeKind = (
  was: boolean,
  is: boolean,
  isNew: boolean
): SiteChange["kind"] | null => {
  if (was) {
    return is ? "updated" : "unpublished";
  }
  if (is) {
    return isNew ? "created" : "published";
  }
  return null;
};

const postChanges = (
  rows: (typeof post.$inferSelect)[],
  after: Date,
  firstReplaced: Map<string, RevisionRow>
): SiteChange[] =>
  rows.flatMap((row) => {
    const before = firstReplaced.get(row.id);
    const isNew = row.createdAt > after;
    const was = before
      ? wasPublished(before.data)
      : !isNew && row.status === "published";
    const kind = postChangeKind(was, row.status === "published", isNew);
    if (kind === null) {
      return [];
    }
    return [
      {
        kind,
        section: postKinds[row.kind].label,
        title: row.title,
        ref: { type: "post", kind: row.kind, id: row.id },
        at: row.updatedAt.getTime(),
      },
    ];
  });

const deleteChanges = async (
  db: Database,
  revisionRows: RevisionRow[],
  firstReplaced: Map<string, RevisionRow>
): Promise<SiteChange[]> => {
  const deletes = revisionRows.filter((row) => row.action === "delete");
  const existing = await existingIds(
    db,
    deletes.map((row) => row.recordId)
  );
  // The newest delete of each record that's still gone.
  const deleted = new Map<string, RevisionRow>();
  for (const row of deletes) {
    if (!existing.has(row.recordId)) {
      deleted.set(row.recordId, row);
    }
  }
  return [...deleted.values()].flatMap((row) => {
    const ref = refOf(row);
    const first = firstReplaced.get(row.recordId) ?? row;
    // A post that wasn't on the site leaves nothing behind there.
    if (ref.type === "post" && !wasPublished(first.data)) {
      return [];
    }
    return [
      {
        kind: "deleted",
        section: sectionOf(ref),
        title: row.title,
        ref: null,
        at: row.createdAt.getTime(),
      },
    ];
  });
};

const orderChanges = (
  rows: (typeof setting.$inferSelect)[],
  since: number
): SiteChange[] =>
  rows.flatMap((row) => {
    const collection = CollectionKey.safeParse(
      row.key.slice(ORDER_CHANGED_AT.length)
    );
    const at = Number(row.value);
    if (!collection.success || at <= since) {
      return [];
    }
    const { label } = collections[collection.data];
    return [
      {
        kind: "reordered",
        section: label,
        title: label,
        ref: null,
        collection: collection.data,
        at,
      },
    ];
  });

/** What changed on the site's content since `since`, newest first. */
export const changesSince = async (
  db: Database,
  since: number
): Promise<SiteChange[]> => {
  const after = new Date(since);
  const [singletonRows, entryRows, postRows, revisionRows, orderRows] =
    await db.batch([
      db.select().from(singleton).where(gt(singleton.updatedAt, after)),
      db.select().from(entry).where(gt(entry.updatedAt, after)),
      db.select().from(post).where(gt(post.updatedAt, after)),
      db
        .select()
        .from(revision)
        .where(gt(revision.createdAt, after))
        .orderBy(asc(revision.createdAt)),
      db
        .select()
        .from(setting)
        .where(like(setting.key, `${ORDER_CHANGED_AT}%`)),
    ]);

  // The first version replaced since `since` is the one the live site was built from.
  const firstReplaced = new Map<string, RevisionRow>();
  for (const row of revisionRows) {
    if (!firstReplaced.has(row.recordId)) {
      firstReplaced.set(row.recordId, row);
    }
  }

  const changes = [
    ...singletonChanges(singletonRows),
    ...entryChanges(entryRows, after),
    ...postChanges(postRows, after, firstReplaced),
    ...(await deleteChanges(db, revisionRows, firstReplaced)),
    ...orderChanges(orderRows, since),
  ];
  return changes.toSorted((a, b) => b.at - a.at);
};
