import { ORPCError } from "@orpc/server";
import type { ImageSizes, Media, MediaUse } from "@www/contracts";
import { and, desc, eq, isNotNull } from "drizzle-orm";
import { nanoid } from "nanoid";

import { allRecords } from "./content.ts";
import type { ContentRecord } from "./content.ts";
import type { Database } from "./db/index.ts";
import { media } from "./db/schema.ts";

// Uploaded files live in R2 under a random prefix, so a URL never changes what it points to and
// the api can let browsers cache them forever.

const UNSAFE_FILENAME_CHARACTERS = /[^a-zA-Z0-9._-]+/gu;

const mediaUrl = (apiUrl: string, key: string) =>
  new URL(`/media/${key}`, apiUrl).href;

const toMedia = (
  apiUrl: string,
  row: typeof media.$inferSelect,
  uses: number
): Media => ({
  id: row.id,
  filename: row.filename,
  contentType: row.contentType,
  size: row.size,
  width: row.width,
  height: row.height,
  url: mediaUrl(apiUrl, row.key),
  uses,
  createdAt: row.createdAt.getTime(),
});

// A file's key starts with its own random id, so finding the key finds links to that file only,
// whichever host the link uses.
const usesOf = (records: ContentRecord[], key: string): MediaUse[] =>
  records
    .filter((record) => record.text.includes(`/media/${key}`))
    .map(({ ref, title }) => ({ ref, title }));

export const listMedia = async (
  db: Database,
  apiUrl: string
): Promise<Media[]> => {
  const [rows, records] = await Promise.all([
    db.select().from(media).orderBy(desc(media.createdAt)),
    allRecords(db),
  ]);
  return rows.map((row) =>
    toMedia(apiUrl, row, usesOf(records, row.key).length)
  );
};

/** The width and height of every image whose size was saved at upload. */
export const imageSizes = async (db: Database): Promise<ImageSizes> => {
  const rows = await db
    .select({ key: media.key, width: media.width, height: media.height })
    .from(media)
    .where(and(isNotNull(media.width), isNotNull(media.height)));
  return Object.fromEntries(
    rows.flatMap((row) =>
      row.width !== null && row.height !== null
        ? [[row.key, { width: row.width, height: row.height }]]
        : []
    )
  );
};

/** The records that link to a file. */
export const mediaUsage = async (
  db: Database,
  id: string
): Promise<MediaUse[]> => {
  const [row] = await db.select().from(media).where(eq(media.id, id));
  if (!row) {
    throw new ORPCError("NOT_FOUND", { message: "File not found" });
  }
  return usesOf(await allRecords(db), row.key);
};

export const uploadMedia = async (
  db: Database,
  bucket: R2Bucket,
  apiUrl: string,
  file: File,
  size?: { width?: number | undefined; height?: number | undefined }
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
    .values({
      id,
      key,
      filename,
      contentType,
      size: file.size,
      width: size?.width ?? null,
      height: size?.height ?? null,
    })
    .returning();
  if (!row) {
    throw new ORPCError("INTERNAL_SERVER_ERROR");
  }
  return toMedia(apiUrl, row, 0);
};

/** Deletes a file. Refuses with CONFLICT, listing the records, while any uses it, unless forced. */
export const removeMedia = async (
  db: Database,
  bucket: R2Bucket,
  id: string,
  force = false
) => {
  const [row] = await db.select().from(media).where(eq(media.id, id));
  if (!row) {
    return;
  }
  if (!force) {
    const uses = usesOf(await allRecords(db), row.key);
    if (uses.length > 0) {
      throw new ORPCError("CONFLICT", {
        message: `${uses.length === 1 ? "1 record uses" : `${uses.length} records use`} this file: ${uses.map((use) => use.title).join(", ")}`,
        data: { uses },
      });
    }
  }
  await db.delete(media).where(eq(media.id, id));
  await bucket.delete(row.key);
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
