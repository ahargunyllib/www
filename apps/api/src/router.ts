import { implement, ORPCError } from "@orpc/server";
import { contract } from "@www/contracts";

import * as agents from "./agents.ts";
import type { Session } from "./auth.ts";
import * as content from "./content.ts";
import type { Database } from "./db/index.ts";
import * as media from "./media.ts";
import * as publish from "./publish.ts";

export interface Context {
  db: Database;
  bucket: R2Bucket;
  apiUrl: string;
  publish: publish.PublishSettings;
  /** Null for anonymous calls, such as the web build. */
  session: Session | null;
}

const base = implement(contract).$context<Context>();

// Sign-in already refuses everyone outside ADMIN_EMAILS, so any session belongs to an admin.
const admin = base.use(({ context, next }) => {
  if (!context.session) {
    throw new ORPCError("UNAUTHORIZED");
  }
  return next({ context: { session: context.session } });
});

const CMS = { source: "cms" } as const;

export const router = base.router({
  site: {
    content: base.site.content.handler(async ({ context }) => {
      const [site, imageSizes] = await Promise.all([
        content.siteContent(context.db),
        media.imageSizes(context.db),
      ]);
      return { ...site, imageSizes };
    }),
  },
  singletons: {
    get: admin.singletons.get.handler(
      async ({ context, input }) =>
        await content.getSingleton(context.db, input.key)
    ),
    save: admin.singletons.save.handler(
      async ({ context, input }) =>
        await content.saveSingleton(context.db, input.key, input.data, {
          ...CMS,
          expectedUpdatedAt: input.expectedUpdatedAt,
        })
    ),
  },
  collections: {
    list: admin.collections.list.handler(
      async ({ context, input }) =>
        await content.listEntries(context.db, input.collection)
    ),
    create: admin.collections.create.handler(
      async ({ context, input }) =>
        await content.createEntry(context.db, input.collection, input.data)
    ),
    update: admin.collections.update.handler(
      async ({ context, input }) =>
        await content.updateEntry(
          context.db,
          input.collection,
          input.id,
          input.data,
          { ...CMS, expectedUpdatedAt: input.expectedUpdatedAt }
        )
    ),
    duplicate: admin.collections.duplicate.handler(
      async ({ context, input }) =>
        await content.duplicateEntry(context.db, input.collection, input.id)
    ),
    remove: admin.collections.remove.handler(async ({ context, input }) => {
      await content.removeEntry(
        context.db,
        input.collection,
        input.id,
        CMS.source
      );
    }),
    reorder: admin.collections.reorder.handler(async ({ context, input }) => {
      await content.reorderEntries(context.db, input.collection, input.ids);
    }),
  },
  posts: {
    list: admin.posts.list.handler(
      async ({ context, input }) =>
        await content.listPosts(context.db, input.kind)
    ),
    get: admin.posts.get.handler(
      async ({ context, input }) => await content.getPost(context.db, input.id)
    ),
    create: admin.posts.create.handler(
      async ({ context, input }) => await content.createPost(context.db, input)
    ),
    update: admin.posts.update.handler(
      async ({ context, input }) =>
        await content.updatePost(context.db, input.id, input.post, {
          ...CMS,
          expectedUpdatedAt: input.expectedUpdatedAt,
        })
    ),
    duplicate: admin.posts.duplicate.handler(
      async ({ context, input }) =>
        await content.duplicatePost(context.db, input.id)
    ),
    remove: admin.posts.remove.handler(async ({ context, input }) => {
      await content.removePost(context.db, input.id, CMS.source);
    }),
  },
  revisions: {
    list: admin.revisions.list.handler(
      async ({ context, input }) =>
        await content.listRevisions(context.db, input.ref)
    ),
    deleted: admin.revisions.deleted.handler(
      async ({ context }) => await content.listDeleted(context.db)
    ),
    restore: admin.revisions.restore.handler(
      async ({ context, input }) =>
        await content.restoreRevision(context.db, input.id, CMS.source)
    ),
  },
  media: {
    list: admin.media.list.handler(
      async ({ context }) => await media.listMedia(context.db, context.apiUrl)
    ),
    // zod types `z.file()` with its own File stand-in; at runtime it is the Workers File.
    upload: admin.media.upload.handler(
      async ({ context, input }) =>
        await media.uploadMedia(
          context.db,
          context.bucket,
          context.apiUrl,
          // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- see the comment above
          input.file as unknown as File,
          { width: input.width, height: input.height }
        )
    ),
    usage: admin.media.usage.handler(
      async ({ context, input }) => await media.mediaUsage(context.db, input.id)
    ),
    remove: admin.media.remove.handler(async ({ context, input }) => {
      await media.removeMedia(
        context.db,
        context.bucket,
        input.id,
        input.force
      );
    }),
  },
  agents: {
    list: admin.agents.list.handler(
      async ({ context }) =>
        await agents.listAgents(context.db, context.session.user.id)
    ),
    disconnect: admin.agents.disconnect.handler(async ({ context, input }) => {
      await agents.disconnectAgent(
        context.db,
        context.session.user.id,
        input.clientId
      );
    }),
  },
  publish: {
    status: admin.publish.status.handler(
      async ({ context }) =>
        await publish.publishStatus(context.db, context.publish)
    ),
    check: admin.publish.check.handler(
      async ({ context }) => await content.checkContent(context.db)
    ),
    trigger: admin.publish.trigger.handler(async ({ context }) => {
      await publish.publishSite(context.db, context.publish);
    }),
  },
});
