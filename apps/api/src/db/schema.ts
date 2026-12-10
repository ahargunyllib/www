import { sql } from "drizzle-orm";
import {
  index,
  integer,
  sqliteTable,
  text,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";

const now = sql`(cast(unixepoch('subsecond') * 1000 as integer))`;

const timestamps = {
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .default(now)
    .notNull(),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" })
    .default(now)
    .$onUpdate(() => new Date())
    .notNull(),
};

// Content. Records are stored as JSON and validated against the schemas in @www/contracts,
// so a new field on the site needs no migration.

/** One record per key in `singletons`, such as the profile. */
export const singleton = sqliteTable("singleton", {
  key: text("key").primaryKey(),
  data: text("data", { mode: "json" })
    .$type<Record<string, unknown>>()
    .notNull(),
  updatedAt: timestamps.updatedAt,
});

/** The records of every collection in `collections`, ordered by `position`. */
export const entry = sqliteTable(
  "entry",
  {
    id: text("id").primaryKey(),
    collection: text("collection").notNull(),
    position: integer("position").notNull(),
    data: text("data", { mode: "json" })
      .$type<Record<string, unknown>>()
      .notNull(),
    ...timestamps,
  },
  (table) => [
    index("entry_collection_position_idx").on(table.collection, table.position),
  ]
);

export const post = sqliteTable(
  "post",
  {
    id: text("id").primaryKey(),
    kind: text("kind", { enum: ["blog", "solution", "writeup"] }).notNull(),
    slug: text("slug").notNull(),
    title: text("title").notNull(),
    date: text("date").notNull(),
    tags: text("tags", { mode: "json" }).$type<string[]>().notNull(),
    meta: text("meta", { mode: "json" })
      .$type<Record<string, unknown>>()
      .notNull(),
    body: text("body").notNull(),
    status: text("status", { enum: ["draft", "published"] }).notNull(),
    ...timestamps,
  },
  (table) => [uniqueIndex("post_kind_slug_idx").on(table.kind, table.slug)]
);

export const media = sqliteTable("media", {
  id: text("id").primaryKey(),
  key: text("key").notNull().unique(),
  filename: text("filename").notNull(),
  contentType: text("content_type").notNull(),
  size: integer("size").notNull(),
  createdAt: timestamps.createdAt,
});

/** Small values the api keeps for itself, such as when content last changed. */
export const setting = sqliteTable("setting", {
  key: text("key").primaryKey(),
  value: text("value").notNull(),
});

// Better Auth. Column names follow its drizzle adapter.

export const user = sqliteTable("user", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  emailVerified: integer("email_verified", { mode: "boolean" })
    .default(false)
    .notNull(),
  image: text("image"),
  ...timestamps,
});

export const session = sqliteTable(
  "session",
  {
    id: text("id").primaryKey(),
    expiresAt: integer("expires_at", { mode: "timestamp_ms" }).notNull(),
    token: text("token").notNull().unique(),
    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    ...timestamps,
  },
  (table) => [index("session_user_id_idx").on(table.userId)]
);

export const account = sqliteTable(
  "account",
  {
    id: text("id").primaryKey(),
    accountId: text("account_id").notNull(),
    providerId: text("provider_id").notNull(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    accessToken: text("access_token"),
    refreshToken: text("refresh_token"),
    idToken: text("id_token"),
    accessTokenExpiresAt: integer("access_token_expires_at", {
      mode: "timestamp_ms",
    }),
    refreshTokenExpiresAt: integer("refresh_token_expires_at", {
      mode: "timestamp_ms",
    }),
    scope: text("scope"),
    password: text("password"),
    ...timestamps,
  },
  (table) => [index("account_user_id_idx").on(table.userId)]
);

export const verification = sqliteTable(
  "verification",
  {
    id: text("id").primaryKey(),
    identifier: text("identifier").notNull(),
    value: text("value").notNull(),
    expiresAt: integer("expires_at", { mode: "timestamp_ms" }).notNull(),
    ...timestamps,
  },
  (table) => [index("verification_identifier_idx").on(table.identifier)]
);
