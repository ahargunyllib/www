import { ORPCError } from "@orpc/server";
import type { Media } from "@www/contracts";
import { desc, eq } from "drizzle-orm";
import { nanoid } from "nanoid";

import type { Database } from "./db/index.ts";
import { media } from "./db/schema.ts";

// Uploaded files live in R2 under a random prefix, so a URL never changes what it points to and
// the api can let browsers cache them forever.

const UNSAFE_FILENAME_CHARACTERS = /[^a-zA-Z0-9._-]+/gu;

const mediaUrl = (apiUrl: string, key: string) =>
  new URL(`/media/${key}`, apiUrl).href;

const toMedia = (apiUrl: string, row: typeof media.$inferSelect): Media => ({
  id: row.id,
  filename: row.filename,
  contentType: row.contentType,
  size: row.size,
  url: mediaUrl(apiUrl, row.key),
  createdAt: row.createdAt.getTime(),
});

export const listMedia = async (
  db: Database,
  apiUrl: string
): Promise<Media[]> => {
  const rows = await db.select().from(media).orderBy(desc(media.createdAt));
  return rows.map((row) => toMedia(apiUrl, row));
};

export const uploadMedia = async (
  db: Database,
  bucket: R2Bucket,
  apiUrl: string,
  file: File
): Promise<Media> => {
  const id = nanoid();
  const filename =
    file.name.replaceAll(UNSAFE_FILENAME_CHARACTERS, "-") || "file";
  const key = `${id}/${filename}`;
  const contentType = file.type || "application/octet-stream";

  await bucket.put(key, await file.arrayBuffer(), {
    httpMetadata: { contentType },
  });
  const [row] = await db
    .insert(media)
    .values({ id, key, filename, contentType, size: file.size })
    .returning();
  if (!row) {
    throw new ORPCError("INTERNAL_SERVER_ERROR");
  }
  return toMedia(apiUrl, row);
};

export const removeMedia = async (
  db: Database,
  bucket: R2Bucket,
  id: string
) => {
  const [row] = await db.delete(media).where(eq(media.id, id)).returning();
  if (row) {
    await bucket.delete(row.key);
  }
};

/** Serves an uploaded file. Public: the site links to these. */
export const serveMedia = async (
  bucket: R2Bucket,
  key: string
): Promise<Response> => {
  const object = await bucket.get(key);
  if (!object) {
    return new Response("Not found", { status: 404 });
  }
  const headers = new Headers();
  object.writeHttpMetadata(headers);
  headers.set("etag", object.httpEtag);
  headers.set("cache-control", "public, max-age=31536000, immutable");
  return new Response(object.body, { headers });
};
