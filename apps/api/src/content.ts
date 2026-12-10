import { ORPCError } from "@orpc/server";
import {
  collections,
  SiteContent as SiteContentSchema,
  singletons,
} from "@www/contracts";
import type {
  CollectionKey,
  Entry,
  Post,
  PostInput,
  PostKind,
  PostSummary,
  SingletonKey,
  SiteContent,
} from "@www/contracts";
import { and, asc, desc, eq, max } from "drizzle-orm";
import { nanoid } from "nanoid";
import type * as z from "zod";

import type { Database } from "./db/index.ts";
import { entry, post, setting, singleton } from "./db/schema.ts";

const CONTENT_CHANGED_AT = "content_changed_at";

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

/** Records that content changed, so the CMS knows the site is behind. */
const touch = (db: Database) =>
  db
    .insert(setting)
    .values({ key: CONTENT_CHANGED_AT, value: String(Date.now()) })
    .onConflictDoUpdate({
      target: setting.key,
      set: { value: String(Date.now()) },
    });

export const contentChangedAt = async (
  db: Database
): Promise<number | null> => {
  const [row] = await db
    .select()
    .from(setting)
    .where(eq(setting.key, CONTENT_CHANGED_AT));
  return row ? Number(row.value) : null;
};

// Singletons

export const getSingleton = async (db: Database, key: SingletonKey) => {
  const [row] = await db.select().from(singleton).where(eq(singleton.key, key));
  return {
    data: row?.data ?? null,
    updatedAt: row?.updatedAt.getTime() ?? null,
  };
};

export const saveSingleton = async (
  db: Database,
  key: SingletonKey,
  data: unknown
) => {
  const valid = validate(singletons[key].schema, data);
  await db.batch([
    db
      .insert(singleton)
      .values({ key, data: valid })
      .onConflictDoUpdate({
        target: singleton.key,
        set: { data: valid, updatedAt: new Date() },
      }),
    touch(db),
  ]);
};

// Collections

const toEntry = (row: typeof entry.$inferSelect): Entry => ({
  id: row.id,
  position: row.position,
  data: row.data,
  updatedAt: row.updatedAt.getTime(),
});

const notFound = (what: string) =>
  new ORPCError("NOT_FOUND", { message: `${what} not found` });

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

export const createEntry = async (
  db: Database,
  collection: CollectionKey,
  data: unknown
): Promise<Entry> => {
  const valid = validate(collections[collection].schema, data);
  const [last] = await db
    .select({ position: max(entry.position) })
    .from(entry)
    .where(eq(entry.collection, collection));
  const [created] = await db.batch([
    db
      .insert(entry)
      .values({
        id: nanoid(),
        collection,
        position: (last?.position ?? -1) + 1,
        data: valid,
      })
      .returning(),
    touch(db),
  ]);
  const [row] = created;
  if (!row) {
    throw new ORPCError("INTERNAL_SERVER_ERROR");
  }
  return toEntry(row);
};

export const updateEntry = async (
  db: Database,
  collection: CollectionKey,
  id: string,
  data: unknown
): Promise<Entry> => {
  const valid = validate(collections[collection].schema, data);
  const [updated] = await db.batch([
    db
      .update(entry)
      .set({ data: valid })
      .where(and(eq(entry.collection, collection), eq(entry.id, id)))
      .returning(),
    touch(db),
  ]);
  const [row] = updated;
  if (!row) {
    throw notFound("Entry");
  }
  return toEntry(row);
};

export const removeEntry = async (
  db: Database,
  collection: CollectionKey,
  id: string
) => {
  await db.batch([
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
    ...ids.map((id, position) =>
      db
        .update(entry)
        .set({ position })
        .where(and(eq(entry.collection, collection), eq(entry.id, id)))
    ),
  ]);
};

// Posts

// Rows were validated against PostInput when they were written, so they fit the union.
const toPost = (row: typeof post.$inferSelect): Post =>
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion
  ({
    id: row.id,
    kind: row.kind,
    slug: row.slug,
    title: row.title,
    date: row.date,
    tags: row.tags,
    status: row.status,
    body: row.body,
    meta: row.meta,
    updatedAt: row.updatedAt.getTime(),
  }) as Post;

const postColumns = (input: PostInput) => ({
  kind: input.kind,
  slug: input.slug,
  title: input.title,
  date: input.date,
  tags: input.tags,
  status: input.status,
  body: input.body,
  meta: input.meta,
});

const isUniqueViolation = (error: unknown) =>
  error instanceof Error &&
  `${error.message} ${error.cause instanceof Error ? error.cause.message : ""}`.includes(
    "UNIQUE constraint failed"
  );

const slugTaken = (input: PostInput) =>
  new ORPCError("CONFLICT", {
    message: `Another ${input.kind} post already uses the slug "${input.slug}"`,
    data: { issues: [{ path: "slug", message: "This slug is taken" }] },
  });

export const listPosts = async (
  db: Database,
  kind: PostKind
): Promise<PostSummary[]> => {
  const rows = await db
    .select({
      id: post.id,
      kind: post.kind,
      slug: post.slug,
      title: post.title,
      date: post.date,
      status: post.status,
      updatedAt: post.updatedAt,
    })
    .from(post)
    .where(eq(post.kind, kind))
    .orderBy(desc(post.date));
  return rows.map((row) => ({ ...row, updatedAt: row.updatedAt.getTime() }));
};

export const getPost = async (db: Database, id: string): Promise<Post> => {
  const [row] = await db.select().from(post).where(eq(post.id, id));
  if (!row) {
    throw notFound("Post");
  }
  return toPost(row);
};

export const createPost = async (
  db: Database,
  input: PostInput
): Promise<Post> => {
  try {
    const [created] = await db.batch([
      db
        .insert(post)
        .values({ id: nanoid(), ...postColumns(input) })
        .returning(),
      touch(db),
    ]);
    const [row] = created;
    if (!row) {
      throw new ORPCError("INTERNAL_SERVER_ERROR");
    }
    return toPost(row);
  } catch (error) {
    throw isUniqueViolation(error) ? slugTaken(input) : error;
  }
};

export const updatePost = async (
  db: Database,
  id: string,
  input: PostInput
): Promise<Post> => {
  try {
    const [updated] = await db.batch([
      db
        .update(post)
        .set(postColumns(input))
        .where(eq(post.id, id))
        .returning(),
      touch(db),
    ]);
    const [row] = updated;
    if (!row) {
      throw notFound("Post");
    }
    return toPost(row);
  } catch (error) {
    throw isUniqueViolation(error) ? slugTaken(input) : error;
  }
};

export const removePost = async (db: Database, id: string) => {
  await db.batch([db.delete(post).where(eq(post.id, id)), touch(db)]);
};

// The site

/** Everything published, for one build of the site. Fails loudly when a record no longer fits its schema. */
export const siteContent = async (db: Database): Promise<SiteContent> => {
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
  const collectionData = Object.fromEntries(
    Object.keys(collections).map((key) => [
      key,
      entryRows.filter((row) => row.collection === key).map((row) => row.data),
    ])
  );
  // Checked against SiteContent below, with everything else.
  const posts = postRows.map((row) => ({
    kind: row.kind,
    slug: row.slug,
    title: row.title,
    date: row.date,
    tags: row.tags,
    body: row.body,
    meta: row.meta,
  }));

  return validate(SiteContentSchema, {
    ...singletonData,
    ...collectionData,
    posts,
  });
};
