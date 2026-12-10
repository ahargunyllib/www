import { useQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { PostKind, postKinds } from "@www/contracts";
import { Plus } from "lucide-react";

import { buttonClass, cx, List, Notice, PageHeader } from "@/components/ui";
import { errorMessage, orpc } from "@/lib/api";

const PostsPage = () => {
  const { kind } = Route.useParams();
  const posts = useQuery(orpc.posts.list.queryOptions({ input: { kind } }));

  return (
    <div className="max-w-3xl">
      <PageHeader
        title={postKinds[kind].label}
        description="Newest first. Drafts stay off the site."
        actions={
          <Link
            to="/posts/$kind/$id"
            params={{ kind, id: "new" }}
            className={buttonClass("primary")}
          >
            <Plus className="size-4" /> New post
          </Link>
        }
      />
      {posts.error && <Notice tone="error">{errorMessage(posts.error)}</Notice>}
      {posts.data?.length === 0 && <Notice>No posts yet.</Notice>}
      {posts.data && posts.data.length > 0 && (
        <List>
          {posts.data.map((post) => (
            <li key={post.id}>
              <Link
                to="/posts/$kind/$id"
                params={{ kind, id: post.id }}
                className="flex items-center gap-3 px-4 py-3 hover:bg-neutral-50 dark:hover:bg-neutral-900"
              >
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium">
                    {post.title}
                  </span>
                  <span className="block text-xs text-neutral-500 tabular-nums">
                    {post.date} · /{postKinds[kind].path}/{post.slug}
                  </span>
                </span>
                <span
                  className={cx(
                    "rounded-full px-2 py-0.5 text-xs",
                    post.status === "published"
                      ? "bg-green-50 text-green-700 dark:bg-green-950 dark:text-green-300"
                      : "bg-neutral-100 text-neutral-600 dark:bg-neutral-800 dark:text-neutral-400"
                  )}
                >
                  {post.status}
                </span>
              </Link>
            </li>
          ))}
        </List>
      )}
    </div>
  );
};

export const Route = createFileRoute("/posts/$kind/")({
  params: { parse: (params) => ({ kind: PostKind.parse(params.kind) }) },
  component: PostsPage,
});
