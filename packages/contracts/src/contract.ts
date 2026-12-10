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
  status: PostStatus,
  updatedAt: Timestamp,
});
export type PostSummary = z.infer<typeof PostSummary>;

export const Post = PostInput.and(
  z.object({ id: z.string(), updatedAt: Timestamp })
);
export type Post = z.infer<typeof Post>;

export const Media = z.object({
  id: z.string(),
  filename: z.string(),
  contentType: z.string(),
  size: z.number().int(),
  url: z.url(),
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

export const PublishStatus = z.object({
  /** False until the api has a GitHub token, so the CMS can explain why Publish is off. */
  configured: z.boolean(),
  contentChangedAt: Timestamp.nullable(),
  runs: z.array(DeployRun),
});
export type PublishStatus = z.infer<typeof PublishStatus>;

const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;

export const contract = {
  site: {
    /** Published content for one build of the site. Public. */
    content: oc.output(SiteContent),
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
        z.object({ key: SingletonKey, data: z.record(z.string(), z.unknown()) })
      )
      .output(z.void()),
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
        })
      )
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
      .input(z.object({ id: z.string(), post: PostInput }))
      .output(Post),
    remove: oc.input(z.object({ id: z.string() })).output(z.void()),
  },
  media: {
    list: oc.output(z.array(Media)),
    upload: oc
      .input(
        z.object({
          file: z
            .file()
            .max(MAX_UPLOAD_BYTES, "Files must be 10 MB or smaller"),
        })
      )
      .output(Media),
    remove: oc.input(z.object({ id: z.string() })).output(z.void()),
  },
  publish: {
    status: oc.output(PublishStatus),
    trigger: oc.output(z.void()),
  },
};

export type Contract = typeof contract;
