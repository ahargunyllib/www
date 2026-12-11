import { McpServer } from "@modelcontextprotocol/server";
import type { CallToolResult } from "@modelcontextprotocol/server";
import { ORPCError } from "@orpc/server";
import {
  CollectionKey,
  collections,
  PostInput,
  PostKind,
  postKinds,
  SingletonKey,
  singletons,
} from "@www/contracts";
import * as z from "zod";

import * as content from "./content.ts";
import type { Database } from "./db/index.ts";
import * as media from "./media.ts";
import * as publish from "./publish.ts";

// The site's content as MCP tools, for agents. Each tool calls the same functions as the CMS, so
// records are validated against the same schemas. Callers are authenticated before they get here.

export interface McpContext {
  db: Database;
  bucket: R2Bucket;
  apiUrl: string;
  publish: publish.PublishSettings;
}

const INSTRUCTIONS = `This server edits the content of ahargunyllib.dev, a personal website: the profile, the services page, ordered collections (experience, projects, and more), and Markdown posts (blog posts, competitive programming solutions, and CTF writeups).

Call get_content_model first: it lists every section and the JSON Schema its records must fit. Saving a record replaces it whole, so read it, change what you need, and send all of its fields back.

Edits are saved right away but don't reach the live site until it's rebuilt. Call publish_site when the user wants the changes live, and only then.`;

const json = (value: unknown): CallToolResult => ({
  content: [{ type: "text", text: JSON.stringify(value, null, 2) }],
});

const done = (message: string): CallToolResult => ({
  content: [{ type: "text", text: message }],
});

const IssuesData = z.object({
  issues: z.array(z.object({ path: z.string(), message: z.string() })),
});

// The content functions report bad input as ORPCErrors. An agent can fix those, so they come back
// as tool errors it can read, with one line per field that needs fixing.
const run = async (
  action: () => Promise<CallToolResult>
): Promise<CallToolResult> => {
  try {
    return await action();
  } catch (error) {
    if (!(error instanceof ORPCError)) {
      throw error;
    }
    const issues = IssuesData.safeParse(error.data);
    const lines = issues.success
      ? issues.data.issues.map(
          (issue) => `- ${issue.path || "(record)"}: ${issue.message}`
        )
      : [];
    return {
      isError: true,
      content: [{ type: "text", text: [error.message, ...lines].join("\n") }],
    };
  }
};

const schemaOf = (schema: z.ZodType) =>
  z.toJSONSchema(schema, { io: "input", unrepresentable: "any" });

const contentModel = () => ({
  singletons: Object.fromEntries(
    Object.entries(singletons).map(([key, singleton]) => [
      key,
      { label: singleton.label, schema: schemaOf(singleton.schema) },
    ])
  ),
  collections: Object.fromEntries(
    Object.entries(collections).map(([key, collection]) => [
      key,
      { label: collection.label, schema: schemaOf(collection.schema) },
    ])
  ),
  posts: {
    kinds: Object.fromEntries(
      Object.entries(postKinds).map(([kind, info]) => [
        kind,
        { label: info.label, urlPath: `/${info.path}/<slug>` },
      ])
    ),
    schema: schemaOf(PostInput),
  },
});

const Data = z
  .record(z.string(), z.unknown())
  .describe(
    "Every field of the record, as get_content_model describes for this section."
  );

const MAX_UPLOAD_BYTES = 25 * 1024 * 1024;

const fileFrom = async (input: {
  filename: string;
  url?: string | undefined;
  base64?: string | undefined;
  contentType?: string | undefined;
}): Promise<File> => {
  if (input.url !== undefined) {
    const response = await fetch(input.url);
    if (!response.ok) {
      throw new ORPCError("BAD_REQUEST", {
        message: `Downloading ${input.url} failed with ${response.status}`,
      });
    }
    const body = await response.arrayBuffer();
    if (body.byteLength > MAX_UPLOAD_BYTES) {
      throw new ORPCError("BAD_REQUEST", { message: "The file is over 25 MB" });
    }
    return new File([body], input.filename, {
      type: input.contentType ?? response.headers.get("content-type") ?? "",
    });
  }
  if (input.base64 !== undefined) {
    return new File([Uint8Array.fromBase64(input.base64)], input.filename, {
      type: input.contentType ?? "",
    });
  }
  throw new ORPCError("BAD_REQUEST", {
    message: "Give either url or base64",
  });
};

export const createMcpServer = (context: McpContext) => {
  const { db } = context;
  const server = new McpServer(
    { name: "ahargunyllib.dev", version: "1.0.0" },
    { instructions: INSTRUCTIONS }
  );

  server.registerTool(
    "get_content_model",
    {
      title: "Get the content model",
      description:
        "Lists every section of the site (singletons, collections, and post kinds) with the JSON Schema its records must fit.",
      annotations: { readOnlyHint: true },
    },
    () => json(contentModel())
  );

  // Singletons

  server.registerTool(
    "get_singleton",
    {
      title: "Get a singleton",
      description:
        "Reads a one-record section, such as the profile. `data` is null until it's first saved.",
      inputSchema: z.object({ key: SingletonKey }),
      annotations: { readOnlyHint: true },
    },
    async ({ key }) => json(await content.getSingleton(db, key))
  );

  server.registerTool(
    "save_singleton",
    {
      title: "Save a singleton",
      description:
        "Replaces a one-record section with `data`, which must hold every field.",
      inputSchema: z.object({ key: SingletonKey, data: Data }),
      annotations: { idempotentHint: true },
    },
    async ({ key, data }) =>
      await run(async () => {
        await content.saveSingleton(db, key, data);
        return done(`Saved ${key}.`);
      })
  );

  // Collections

  server.registerTool(
    "list_entries",
    {
      title: "List a collection",
      description:
        "Lists the entries of a collection in the order the site shows them.",
      inputSchema: z.object({ collection: CollectionKey }),
      annotations: { readOnlyHint: true },
    },
    async ({ collection }) => json(await content.listEntries(db, collection))
  );

  server.registerTool(
    "create_entry",
    {
      title: "Add an entry",
      description: "Adds an entry to the end of a collection.",
      inputSchema: z.object({ collection: CollectionKey, data: Data }),
    },
    async ({ collection, data }) =>
      await run(async () =>
        json(await content.createEntry(db, collection, data))
      )
  );

  server.registerTool(
    "update_entry",
    {
      title: "Update an entry",
      description:
        "Replaces an entry's data, which must hold every field. Its position stays the same.",
      inputSchema: z.object({
        collection: CollectionKey,
        id: z.string(),
        data: Data,
      }),
      annotations: { idempotentHint: true },
    },
    async ({ collection, id, data }) =>
      await run(async () =>
        json(await content.updateEntry(db, collection, id, data))
      )
  );

  server.registerTool(
    "delete_entry",
    {
      title: "Delete an entry",
      description: "Deletes an entry from a collection. It can't be undone.",
      inputSchema: z.object({ collection: CollectionKey, id: z.string() }),
      annotations: { destructiveHint: true, idempotentHint: true },
    },
    async ({ collection, id }) => {
      await content.removeEntry(db, collection, id);
      return done(`Deleted ${id} from ${collection}.`);
    }
  );

  server.registerTool(
    "reorder_entries",
    {
      title: "Reorder a collection",
      description:
        "Sets the order of a collection. `ids` must list every entry exactly once, first to last.",
      inputSchema: z.object({
        collection: CollectionKey,
        ids: z.array(z.string()),
      }),
      annotations: { idempotentHint: true },
    },
    async ({ collection, ids }) =>
      await run(async () => {
        await content.reorderEntries(db, collection, ids);
        return done(`Reordered ${collection}.`);
      })
  );

  // Posts

  server.registerTool(
    "list_posts",
    {
      title: "List posts",
      description:
        "Lists the posts of one kind, newest first, without their bodies. Drafts are included.",
      inputSchema: z.object({ kind: PostKind }),
      annotations: { readOnlyHint: true },
    },
    async ({ kind }) => json(await content.listPosts(db, kind))
  );

  server.registerTool(
    "get_post",
    {
      title: "Get a post",
      description: "Reads a post, including its Markdown body.",
      inputSchema: z.object({ id: z.string() }),
      annotations: { readOnlyHint: true },
    },
    async ({ id }) => await run(async () => json(await content.getPost(db, id)))
  );

  server.registerTool(
    "create_post",
    {
      title: "Create a post",
      description:
        'Creates a post. Use status "draft" unless the user asked to publish it; drafts never reach the site.',
      inputSchema: z.object({ post: PostInput }),
    },
    async ({ post }) =>
      await run(async () => json(await content.createPost(db, post)))
  );

  server.registerTool(
    "update_post",
    {
      title: "Update a post",
      description:
        "Replaces a post. Send every field, including the body, as get_post returned them with your changes.",
      inputSchema: z.object({ id: z.string(), post: PostInput }),
      annotations: { idempotentHint: true },
    },
    async ({ id, post }) =>
      await run(async () => json(await content.updatePost(db, id, post)))
  );

  server.registerTool(
    "delete_post",
    {
      title: "Delete a post",
      description: "Deletes a post. It can't be undone.",
      inputSchema: z.object({ id: z.string() }),
      annotations: { destructiveHint: true, idempotentHint: true },
    },
    async ({ id }) => {
      await content.removePost(db, id);
      return done(`Deleted post ${id}.`);
    }
  );

  // Media

  server.registerTool(
    "list_media",
    {
      title: "List media",
      description:
        "Lists uploaded files, newest first. Use a file's `url` in Markdown or in a URL field.",
      annotations: { readOnlyHint: true },
    },
    async () => json(await media.listMedia(db, context.apiUrl))
  );

  server.registerTool(
    "upload_media",
    {
      title: "Upload a file",
      description:
        "Uploads an image or other file for posts, from a public `url` or from `base64` bytes. Returns its permanent URL.",
      inputSchema: z.object({
        filename: z.string().min(1).describe("For example cover.png"),
        url: z.url().optional().describe("A public URL to download it from"),
        base64: z.string().optional().describe("The file's bytes, in base64"),
        contentType: z
          .string()
          .optional()
          .describe("For example image/png. Guessed when left out."),
      }),
    },
    async (input) =>
      await run(async () =>
        json(
          await media.uploadMedia(
            db,
            context.bucket,
            context.apiUrl,
            await fileFrom(input)
          )
        )
      )
  );

  server.registerTool(
    "delete_media",
    {
      title: "Delete a file",
      description:
        "Deletes an uploaded file. Pages that still link to it will show a broken link.",
      inputSchema: z.object({ id: z.string() }),
      annotations: { destructiveHint: true, idempotentHint: true },
    },
    async ({ id }) => {
      await media.removeMedia(db, context.bucket, id);
      return done(`Deleted file ${id}.`);
    }
  );

  // Publishing

  server.registerTool(
    "get_publish_status",
    {
      title: "Get publish status",
      description:
        "Says whether content changed since the last site build, with the recent builds.",
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async () =>
      await run(async () =>
        json({
          configured: publish.isPublishConfigured(context.publish),
          contentChangedAt: await content.contentChangedAt(db),
          runs: await publish.recentRuns(context.publish),
        })
      )
  );

  server.registerTool(
    "publish_site",
    {
      title: "Publish the site",
      description:
        "Rebuilds and deploys the live site with the current content. It takes a few minutes; check get_publish_status for progress.",
      annotations: { openWorldHint: true },
    },
    async () =>
      await run(async () => {
        await publish.triggerDeploy(context.publish);
        return done(
          "Started a site build. It usually takes a few minutes; get_publish_status shows its progress."
        );
      })
  );

  return server;
};
