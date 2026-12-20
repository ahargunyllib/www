import { oc } from "@orpc/contract";
import * as z from "zod";

import {
  CollectionKey,
  PostInput,
  PostKind,
  PostStatus,
  SingletonKey,
  SiteContent,
} from "./content.ts";

// The API contract. The api implements it; the cms and the web build call it.

const Timestamp = z.number().int();

/**
 * The `updatedAt` an edit started from. Every save sends it, and fails with CONFLICT when the
 * record changed since instead of overwriting the newer version. Null for a singleton never
 * saved. To overwrite on purpose, send the newer `changedAt` the CONFLICT reported.
 */
export const ExpectedUpdatedAt = z
  .number({
    error:
      "Read the record first and pass its updatedAt as expectedUpdatedAt (null for a singleton never saved)",
  })
  .int()
  .nullable()
  .describe(
    "The updatedAt you read (null for a singleton never saved). The save fails if the record changed since."
  );

/** The data of a CONFLICT error from a save whose record changed since the edit began. */
export const ConflictData = z.object({ changedAt: Timestamp.nullable() });
export type ConflictData = z.infer<typeof ConflictData>;

/** One record the CMS edits. */
export const RecordRef = z.discriminatedUnion("type", [
  z.object({ type: z.literal("singleton"), key: SingletonKey }),
  z.object({
    type: z.literal("entry"),
    collection: CollectionKey,
    id: z.string(),
  }),
  z.object({ type: z.literal("post"), kind: PostKind, id: z.string() }),
]);
export type RecordRef = z.infer<typeof RecordRef>;

export const Entry = z.object({
  id: z.string(),
  position: z.number().int(),
  data: z.record(z.string(), z.unknown()),
  updatedAt: Timestamp,
});
export type Entry = z.infer<typeof Entry>;

export const PostSummary = z.object({
  id: z.string(),
  kind: PostKind,
  slug: z.string(),
  title: z.string(),
  date: z.string(),
  tags: z.array(z.string()),
  status: PostStatus,
  publishAt: z.string().optional(),
  updatedAt: Timestamp,
});
export type PostSummary = z.infer<typeof PostSummary>;

export const Post = PostInput.and(
  z.object({ id: z.string(), updatedAt: Timestamp })
);
export type Post = z.infer<typeof Post>;

/** Who made a change: someone in the CMS, an agent over MCP, or the scheduler. */
export const ChangeSource = z.enum(["cms", "mcp", "schedule"]);
export type ChangeSource = z.infer<typeof ChangeSource>;

/** A record as it was before an edit replaced it or a delete removed it. */
export const Revision = z.object({
  id: z.string(),
  ref: RecordRef,
  action: z.enum(["update", "delete"]),
  /** Who replaced or deleted this version. */
  source: ChangeSource,
  title: z.string(),
  /** The record's fields: a singleton's or entry's data, or a post as PostInput. */
  data: z.record(z.string(), z.unknown()),
  /** When this version was saved, if known. */
  savedAt: Timestamp.nullable(),
  /** When it was replaced or deleted. */
  createdAt: Timestamp,
});
export type Revision = z.infer<typeof Revision>;

/** A record that uses an uploaded file. */
export const MediaUse = z.object({ ref: RecordRef, title: z.string() });
export type MediaUse = z.infer<typeof MediaUse>;

export const Media = z.object({
  id: z.string(),
  filename: z.string(),
  contentType: z.string(),
  size: z.number().int(),
  width: z.number().int().nullable(),
  height: z.number().int().nullable(),
  url: z.url(),
  /** How many records link to it. */
  uses: z.number().int(),
  createdAt: Timestamp,
});
export type Media = z.infer<typeof Media>;

export const DeployRun = z.object({
  id: z.number(),
  status: z.string(),
  conclusion: z.string().nullable(),
  url: z.url(),
  createdAt: z.string(),
});
export type DeployRun = z.infer<typeof DeployRun>;

/** Something that changed since the last build that went live. */
export const SiteChange = z.object({
  kind: z.enum([
    "created",
    "updated",
    "deleted",
    "reordered",
    "published",
    "unpublished",
  ]),
  /** The section's label, such as Projects or Blog. */
  section: z.string(),
  title: z.string(),
  /** Null for a deleted record and for a reordered list. */
  ref: RecordRef.nullable(),
  /** The list, for a reorder. */
  collection: CollectionKey.optional(),
  at: Timestamp,
});
export type SiteChange = z.infer<typeof SiteChange>;

/** A record that would fail the site build. */
export const ContentProblem = z.object({
  section: z.string(),
  title: z.string(),
  /** Null when the record doesn't exist yet, such as a singleton never saved. */
  ref: RecordRef.nullable(),
  /** The field, when the problem is in one. */
  path: z.string(),
  /** The field's label, as the CMS form shows it. */
  field: z.string().optional(),
  message: z.string(),
});
export type ContentProblem = z.infer<typeof ContentProblem>;

/** The data of the PRECONDITION_FAILED error a publish of broken content fails with. */
export const ProblemsData = z.object({ problems: z.array(ContentProblem) });

/**
 * Scheduled posts that went live in the CMS while the site couldn't rebuild, so they aren't on
 * the site yet. The scheduler retries every 5 minutes, and any publish that starts clears it.
 */
export const ScheduledPublishFailure = z.object({
  /** When the last attempt failed. */
  at: Timestamp,
  /** Why: GitHub's error, or that the content wouldn't build. */
  message: z.string(),
  /** The content problems, when that was the reason. */
  problems: z.array(ContentProblem),
  posts: z.array(PostSummary),
});
export type ScheduledPublishFailure = z.infer<typeof ScheduledPublishFailure>;

export const PublishStatus = z.object({
  /** False until the api has a GitHub token, so the CMS can explain why Publish is off. */
  configured: z.boolean(),
  contentChangedAt: Timestamp.nullable(),
  runs: z.array(DeployRun),
  /** What changed since the last build that went live. Null when there hasn't been one. */
  changes: z.array(SiteChange).nullable(),
  /** Posts waiting for their time, soonest first. */
  scheduled: z.array(PostSummary),
  /** Set while scheduled posts are published in the CMS but the site couldn't rebuild. */
  scheduledFailure: ScheduledPublishFailure.nullable(),
});
export type PublishStatus = z.infer<typeof PublishStatus>;

/** An agent (an MCP client) the signed-in admin allowed to work on the site. */
export const Agent = z.object({
  clientId: z.string(),
  /** The name the client registered with, if it gave one. */
  name: z.string().nullable(),
  /** The client's website, if it gave one. */
  uri: z.string().nullable(),
  /** When the admin allowed it. */
  connectedAt: Timestamp,
  /**
   * When it last got a token, if it ever refreshed one. Clients refresh about once an hour while
   * they work, so this is when it was last active, give or take an hour.
   */
  lastActiveAt: Timestamp.nullable(),
});
export type Agent = z.infer<typeof Agent>;

const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;
const Dimension = z.number().int().positive();

/**
 * Stored image sizes in pixels, by media key (the part of a file's URL after /media/), so the
 * site can give each image its width and height. Files uploaded before sizes were saved aren't in it.
 */
export const ImageSizes = z.record(
  z.string(),
  z.object({ width: Dimension, height: Dimension })
);
export type ImageSizes = z.infer<typeof ImageSizes>;

/** Everything one build of the site reads. */
export const SiteBuild = SiteContent.extend({ imageSizes: ImageSizes });
export type SiteBuild = z.infer<typeof SiteBuild>;

export const contract = {
  site: {
    /** Published content for one build of the site. Public. */
    content: oc.output(SiteBuild),
  },
  singletons: {
    get: oc.input(z.object({ key: SingletonKey })).output(
      z.object({
        data: z.record(z.string(), z.unknown()).nullable(),
        updatedAt: Timestamp.nullable(),
      })
    ),
    save: oc
      .input(
        z.object({
          key: SingletonKey,
          data: z.record(z.string(), z.unknown()),
          expectedUpdatedAt: ExpectedUpdatedAt,
        })
      )
      .output(z.object({ updatedAt: Timestamp })),
  },
  collections: {
    list: oc
      .input(z.object({ collection: CollectionKey }))
      .output(z.array(Entry)),
    create: oc
      .input(
        z.object({
          collection: CollectionKey,
          data: z.record(z.string(), z.unknown()),
        })
      )
      .output(Entry),
    update: oc
      .input(
        z.object({
          collection: CollectionKey,
          id: z.string(),
          data: z.record(z.string(), z.unknown()),
          expectedUpdatedAt: ExpectedUpdatedAt,
        })
      )
      .output(Entry),
    /** Copies an entry and puts the copy right after it. */
    duplicate: oc
      .input(z.object({ collection: CollectionKey, id: z.string() }))
      .output(Entry),
    remove: oc
      .input(z.object({ collection: CollectionKey, id: z.string() }))
      .output(z.void()),
    reorder: oc
      .input(z.object({ collection: CollectionKey, ids: z.array(z.string()) }))
      .output(z.void()),
  },
  posts: {
    list: oc.input(z.object({ kind: PostKind })).output(z.array(PostSummary)),
    get: oc.input(z.object({ id: z.string() })).output(Post),
    create: oc.input(PostInput).output(Post),
    update: oc
      .input(
        z.object({
          id: z.string(),
          post: PostInput,
          expectedUpdatedAt: ExpectedUpdatedAt,
        })
      )
      .output(Post),
    /** Copies a post as a new draft with a free slug. */
    duplicate: oc.input(z.object({ id: z.string() })).output(Post),
    remove: oc.input(z.object({ id: z.string() })).output(z.void()),
  },
  revisions: {
    /** Earlier versions of a record, newest first. */
    list: oc.input(z.object({ ref: RecordRef })).output(z.array(Revision)),
    /** Records that were deleted and not restored, newest first. */
    deleted: oc.output(z.array(Revision)),
    /** Puts a version back: brings a deleted record back, or makes an old version current. */
    restore: oc.input(z.object({ id: z.string() })).output(RecordRef),
  },
  media: {
    list: oc.output(z.array(Media)),
    upload: oc
      .input(
        z.object({
          file: z
            .file()
            .max(MAX_UPLOAD_BYTES, "Files must be 10 MB or smaller"),
          width: Dimension.optional(),
          height: Dimension.optional(),
        })
      )
      .output(Media),
    /** The records that link to a file. */
    usage: oc.input(z.object({ id: z.string() })).output(z.array(MediaUse)),
    /** Refuses with CONFLICT while records use the file, unless `force` is set. */
    remove: oc
      .input(z.object({ id: z.string(), force: z.boolean().optional() }))
      .output(z.void()),
  },
  agents: {
    /** The agents the signed-in admin allowed, most recently connected first. */
    list: oc.output(z.array(Agent)),
    /** Cuts an agent off at once: its tokens stop working and it has to be allowed again. */
    disconnect: oc.input(z.object({ clientId: z.string() })).output(z.void()),
  },
  publish: {
    status: oc.output(PublishStatus),
    /** Every problem that would fail the site build. Empty when it would build. */
    check: oc.output(z.array(ContentProblem)),
    /** Refuses with PRECONDITION_FAILED and ProblemsData when the content would fail the build. */
    trigger: oc.output(z.void()),
  },
};

export type Contract = typeof contract;
