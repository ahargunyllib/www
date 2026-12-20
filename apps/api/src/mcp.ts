import { McpServer } from "@modelcontextprotocol/server";
import type { CallToolResult } from "@modelcontextprotocol/server";
import { ORPCError } from "@orpc/server";
import {
  CollectionKey,
  collections,
  PostInput,
  PostKind,
  postKinds,
  ProblemsData,
  RecordRef,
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

Call get_content_model first: it lists every section and the JSON Schema its records must fit. Saving a record replaces it whole, so read it, change what you need, and send all of its fields back. Pass the updatedAt you read as expectedUpdatedAt: if the record changed since, the save fails instead of overwriting someone else's edit, and you can read it again.

Every edit and delete keeps the version it replaced. list_revisions shows a record's earlier versions, list_deleted shows deleted records, and restore_revision puts either back.

A post with status "scheduled" and a publishAt time goes live on its own at that time, and the site rebuilds then. If that rebuild can't start, get_publish_status shows why in scheduledFailure, and it's retried every 5 minutes.

Edits are saved right away but don't reach the live site until it's rebuilt. Call publish_site when the user wants the changes live, and only then. It checks the content first and refuses, listing the problems, if the site wouldn't build; check_content runs the same check on its own.`;

const json = (value: unknown): CallToolResult => ({
  content: [{ type: "text", text: JSON.stringify(value, null, 2) }],
});

const done = (message: string): CallToolResult => ({
  content: [{ type: "text", text: message }],
});

const IssuesData = z.object({
  issues: z.array(z.object({ path: z.string(), message: z.string() })),
});

const MCP = { source: "mcp" } as const;

const detailLines = (data: unknown) => {
  const issues = IssuesData.safeParse(data);
  if (issues.success) {
    return issues.data.issues.map(
      (issue) => `- ${issue.path || "(record)"}: ${issue.message}`
    );
  }
  const problems = ProblemsData.safeParse(data);
  if (problems.success) {
    return problems.data.problems.map(
      (problem) =>
        `- ${[problem.section, problem.title, problem.field ?? problem.path].filter(Boolean).join(", ")}: ${problem.message}`
    );
  }
  return [];
};

// The content functions report bad input as ORPCErrors. An agent can fix those, so they come back
// as tool errors it can read, with one line per field or record that needs fixing.
const run = async (
  action: () => Promise<CallToolResult>
): Promise<CallToolResult> => {
  try {
    return await action();
  } catch (error) {
    if (!(error instanceof ORPCError)) {
      throw error;
    }
    return {
      isError: true,
      content: [
        {
          type: "text",
          text: [error.message, ...detailLines(error.data)].join("\n"),
        },
      ],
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

const ExpectedUpdatedAt = z
  .number()
  .int()
  .nullable()
  .optional()
  .describe(
    "The updatedAt you read (null for a singleton never saved). The save fails if the record changed since."
  );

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
      inputSchema: z.object({
        key: SingletonKey,
        data: Data,
        expectedUpdatedAt: ExpectedUpdatedAt,
      }),
      annotations: { idempotentHint: true },
    },
    async ({ key, data, expectedUpdatedAt }) =>
      await run(async () =>
        json(
          await content.saveSingleton(db, key, data, {
            ...MCP,
            expectedUpdatedAt,
          })
        )
      )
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
        expectedUpdatedAt: ExpectedUpdatedAt,
      }),
      annotations: { idempotentHint: true },
    },
    async ({ collection, id, data, expectedUpdatedAt }) =>
      await run(async () =>
        json(
          await content.updateEntry(db, collection, id, data, {
            ...MCP,
            expectedUpdatedAt,
          })
        )
      )
  );

  server.registerTool(
    "duplicate_entry",
    {
      title: "Duplicate an entry",
      description:
        "Copies an entry, adds (copy) to its title, and puts the copy right after it. Returns the copy.",
      inputSchema: z.object({ collection: CollectionKey, id: z.string() }),
    },
    async ({ collection, id }) =>
      await run(async () =>
        json(await content.duplicateEntry(db, collection, id))
      )
  );

  server.registerTool(
    "delete_entry",
    {
      title: "Delete an entry",
      description:
        "Deletes an entry from a collection. restore_revision can bring it back.",
      inputSchema: z.object({ collection: CollectionKey, id: z.string() }),
      annotations: { destructiveHint: true, idempotentHint: true },
    },
    async ({ collection, id }) => {
      await content.removeEntry(db, collection, id, MCP.source);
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
        "Lists the posts of one kind, newest first, without their bodies. Drafts and scheduled posts are included.",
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
        'Creates a post. Use status "draft" unless the user asked to publish it; drafts never reach the site. Use "scheduled" with publishAt to have it go live at a set time.',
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
      inputSchema: z.object({
        id: z.string(),
        post: PostInput,
        expectedUpdatedAt: ExpectedUpdatedAt,
      }),
      annotations: { idempotentHint: true },
    },
    async ({ id, post, expectedUpdatedAt }) =>
      await run(async () =>
        json(
          await content.updatePost(db, id, post, { ...MCP, expectedUpdatedAt })
        )
      )
  );

  server.registerTool(
    "duplicate_post",
    {
      title: "Duplicate a post",
      description:
        "Copies a post as a new draft, with (copy) after its title and a free slug. Returns the copy.",
      inputSchema: z.object({ id: z.string() }),
    },
    async ({ id }) =>
      await run(async () => json(await content.duplicatePost(db, id)))
  );

  server.registerTool(
    "delete_post",
    {
      title: "Delete a post",
      description: "Deletes a post. restore_revision can bring it back.",
      inputSchema: z.object({ id: z.string() }),
      annotations: { destructiveHint: true, idempotentHint: true },
    },
    async ({ id }) => {
      await content.removePost(db, id, MCP.source);
      return done(`Deleted post ${id}.`);
    }
  );

  // Revisions

  server.registerTool(
    "list_revisions",
    {
      title: "List a record's earlier versions",
      description:
        "Lists the versions of a record that edits replaced, newest first, with who replaced each (cms, mcp, or schedule) and the full data.",
      inputSchema: z.object({ ref: RecordRef }),
      annotations: { readOnlyHint: true },
    },
    async ({ ref }) => json(await content.listRevisions(db, ref))
  );

  server.registerTool(
    "list_deleted",
    {
      title: "List deleted records",
      description:
        "Lists entries and posts that were deleted and not restored, newest first.",
      annotations: { readOnlyHint: true },
    },
    async () => json(await content.listDeleted(db))
  );

  server.registerTool(
    "restore_revision",
    {
      title: "Restore a version",
      description:
        "Puts a version from list_revisions or list_deleted back: brings a deleted record back, or replaces the record's current version (which is kept as a revision too).",
      inputSchema: z.object({ id: z.string() }),
    },
    async ({ id }) =>
      await run(async () =>
        json(await content.restoreRevision(db, id, MCP.source))
      )
  );

  // Media

  server.registerTool(
    "list_media",
    {
      title: "List media",
      description:
        "Lists uploaded files, newest first, with how many records use each. Use a file's `url` in Markdown or in a URL field.",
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
    "get_media_usage",
    {
      title: "Find where a file is used",
      description: "Lists the records that link to an uploaded file.",
      inputSchema: z.object({ id: z.string() }),
      annotations: { readOnlyHint: true },
    },
    async ({ id }) =>
      await run(async () => json(await media.mediaUsage(db, id)))
  );

  server.registerTool(
    "delete_media",
    {
      title: "Delete a file",
      description:
        "Deletes an uploaded file. It can't be undone. Refuses while records use it, unless `force` is true; those records would then show a broken image or link.",
      inputSchema: z.object({ id: z.string(), force: z.boolean().optional() }),
      annotations: { destructiveHint: true, idempotentHint: true },
    },
    async ({ id, force }) =>
      await run(async () => {
        await media.removeMedia(db, context.bucket, id, force);
        return done(`Deleted file ${id}.`);
      })
  );

  // Publishing

  server.registerTool(
    "get_publish_status",
    {
      title: "Get publish status",
      description:
        "Lists what changed since the last site build that went live, the recent builds, and the scheduled posts. scheduledFailure is set when scheduled posts went live but the site couldn't rebuild: it says why and which posts aren't on the site yet.",
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async () =>
      await run(async () =>
        json(await publish.publishStatus(db, context.publish))
      )
  );

  server.registerTool(
    "check_content",
    {
      title: "Check the content",
      description:
        "Lists every record that would fail the site build, with the field and the problem. An empty list means the site would build.",
      annotations: { readOnlyHint: true },
    },
    async () => json(await content.checkContent(db))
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
        await publish.publishSite(db, context.publish);
        return done(
          "Started a site build. It usually takes a few minutes; get_publish_status shows its progress."
        );
      })
  );

  return server;
};
