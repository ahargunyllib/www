import { useQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { PostKind, postKinds } from "@www/contracts";
import { Badge } from "@www/ui/components/badge";
import { Button } from "@www/ui/components/button";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@www/ui/components/empty";
import { FileText, Plus } from "lucide-react";

import { Notice } from "@/components/notice";
import { List, PageHeader } from "@/components/page-header";
import { ListSkeleton } from "@/components/skeletons";
import { errorMessage, orpc } from "@/lib/api";

const dateFormat = new Intl.DateTimeFormat("en", { dateStyle: "medium" });

/** A post's YYYY-MM-DD date, read as a calendar day rather than UTC midnight. */
const formatDate = (date: string) => {
  const [year = 0, month = 1, day = 1] = date.split("-").map(Number);
  return dateFormat.format(new Date(year, month - 1, day));
};

const PostsPage = () => {
  const { kind } = Route.useParams();
  const { label, path } = postKinds[kind];
  const posts = useQuery(orpc.posts.list.queryOptions({ input: { kind } }));

  const newLink = (
    <Button
      size="lg"
      nativeButton={false}
      render={<Link to="/posts/$kind/$id" params={{ kind, id: "new" }} />}
    >
      <Plus data-icon="inline-start" /> New post
    </Button>
  );

  return (
    <div className="max-w-(--content-width)">
      <PageHeader
        title={label}
        description="Newest first. Drafts stay off the site."
        actions={posts.data?.length === 0 ? undefined : newLink}
      />
      <div className="flex flex-col gap-4">
        {posts.error && (
          <Notice tone="error">{errorMessage(posts.error)}</Notice>
        )}
        {posts.isPending && <ListSkeleton />}
        {posts.data?.length === 0 && (
          <Empty className="border">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <FileText />
              </EmptyMedia>
              <EmptyTitle>No posts yet</EmptyTitle>
              <EmptyDescription>
                Write the first one. It stays a draft until you mark it
                published, and shows at /{path}.
              </EmptyDescription>
            </EmptyHeader>
            <EmptyContent>{newLink}</EmptyContent>
          </Empty>
        )}
        {posts.data && posts.data.length > 0 && (
          <List>
            {posts.data.map((post) => (
              <li key={post.id}>
                <Link
                  to="/posts/$kind/$id"
                  params={{ kind, id: post.id }}
                  className="hover:bg-muted -mx-2 flex items-center gap-4 rounded-md px-2 py-3 transition-colors duration-150"
                >
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-base">
                      {post.title}
                    </span>
                    <span className="text-faint block truncate text-sm">
                      <time dateTime={post.date} className="tabular-nums">
                        {formatDate(post.date)}
                      </time>
                      {" · "}/{path}/{post.slug}
                    </span>
                  </span>
                  {post.status === "draft" && (
                    <Badge variant="outline" className="text-muted-foreground">
                      Draft
                    </Badge>
                  )}
                </Link>
              </li>
            ))}
          </List>
        )}
      </div>
    </div>
  );
};

export const Route = createFileRoute("/posts/$kind/")({
  params: { parse: (params) => ({ kind: PostKind.parse(params.kind) }) },
  component: PostsPage,
});
