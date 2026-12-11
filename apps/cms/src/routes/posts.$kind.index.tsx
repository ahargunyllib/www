import { useQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { PostKind, postKinds, PostStatus } from "@www/contracts";
import type { PostSummary } from "@www/contracts";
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
import { Input } from "@www/ui/components/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@www/ui/components/select";
import { FileText, Plus, Search } from "lucide-react";
import { useState } from "react";
import * as z from "zod";

import { Notice } from "@/components/notice";
import { List, PageHeader } from "@/components/page-header";
import { ListSkeleton } from "@/components/skeletons";
import { errorMessage, orpc } from "@/lib/api";

const dateFormat = new Intl.DateTimeFormat("en", { dateStyle: "medium" });
const dateTimeFormat = new Intl.DateTimeFormat("en", {
  dateStyle: "medium",
  timeStyle: "short",
});

/** A post's YYYY-MM-DD date, read as a calendar day rather than UTC midnight. */
const formatDate = (date: string) => {
  const [year = 0, month = 1, day = 1] = date.split("-").map(Number);
  return dateFormat.format(new Date(year, month - 1, day));
};

const STATUS_LABELS: Record<PostStatus, string> = {
  draft: "Draft",
  scheduled: "Scheduled",
  published: "Published",
};

const ALL = "all";

// Filters live in the URL, so a filtered list survives going into a post and back.
const Filters = z.object({
  q: z.string().optional().catch(undefined),
  status: PostStatus.optional().catch(undefined),
  tag: z.string().optional().catch(undefined),
});
type Filters = z.infer<typeof Filters>;

const matches = (post: PostSummary, filters: Filters) => {
  const query = filters.q?.trim().toLowerCase() ?? "";
  return (
    (query === "" ||
      post.title.toLowerCase().includes(query) ||
      post.slug.includes(query)) &&
    (filters.status === undefined || post.status === filters.status) &&
    (filters.tag === undefined || post.tags.includes(filters.tag))
  );
};

const StatusBadge = ({ post }: { post: PostSummary }) => {
  if (post.status === "draft") {
    return (
      <Badge variant="outline" className="text-muted-foreground">
        Draft
      </Badge>
    );
  }
  if (post.status === "scheduled") {
    return (
      <Badge variant="secondary">
        {post.publishAt === undefined
          ? "Scheduled"
          : `Goes live ${dateTimeFormat.format(new Date(post.publishAt))}`}
      </Badge>
    );
  }
  return null;
};

const FilterBar = ({
  filters,
  tags,
  onChange,
}: {
  filters: Filters;
  tags: string[];
  onChange: (filters: Filters) => void;
}) => {
  // Typing updates the list at once; the URL follows.
  const [query, setQuery] = useState(filters.q ?? "");
  const statusItems = [
    { value: ALL, label: "Any status" },
    ...PostStatus.options.map((status) => ({
      value: status,
      label: STATUS_LABELS[status],
    })),
  ];
  const tagItems = [
    { value: ALL, label: "Any tag" },
    ...tags.map((tag) => ({ value: tag, label: tag })),
  ];

  return (
    <div className="flex flex-wrap gap-2">
      <div className="relative min-w-48 flex-1">
        <Search
          aria-hidden
          className="text-faint pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2"
        />
        <Input
          aria-label="Search posts"
          placeholder="Search titles and slugs"
          className="pl-8"
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
            onChange({ ...filters, q: event.target.value || undefined });
          }}
        />
      </div>
      <Select
        items={statusItems}
        value={filters.status ?? ALL}
        onValueChange={(value) => {
          const status = PostStatus.safeParse(value);
          onChange({
            ...filters,
            status: status.success ? status.data : undefined,
          });
        }}
      >
        <SelectTrigger aria-label="Status" className="w-36">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {statusItems.map((item) => (
            <SelectItem key={item.value} value={item.value}>
              {item.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {tags.length > 0 && (
        <Select
          items={tagItems}
          value={filters.tag ?? ALL}
          onValueChange={(value) => {
            onChange({
              ...filters,
              tag:
                typeof value === "string" && value !== ALL ? value : undefined,
            });
          }}
        >
          <SelectTrigger aria-label="Tag" className="w-36">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {tagItems.map((item) => (
              <SelectItem key={item.value} value={item.value}>
                {item.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      )}
    </div>
  );
};

const PostsPage = () => {
  const { kind } = Route.useParams();
  const filters = Route.useSearch();
  const navigate = Route.useNavigate();
  const { label, path } = postKinds[kind];
  const posts = useQuery(orpc.posts.list.queryOptions({ input: { kind } }));
  const tags = [...new Set(posts.data?.flatMap((post) => post.tags))].toSorted(
    (a, b) => a.localeCompare(b)
  );
  const shown = posts.data?.filter((post) => matches(post, filters));
  const filtering =
    filters.q !== undefined ||
    filters.status !== undefined ||
    filters.tag !== undefined;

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
        description="Newest first. Drafts and scheduled posts stay off the site until they’re published."
        actions={posts.data?.length === 0 ? undefined : newLink}
      />
      <div className="flex flex-col gap-4">
        {posts.error && (
          <Notice tone="error">{errorMessage(posts.error)}</Notice>
        )}
        {posts.data !== undefined && posts.data.length > 0 && (
          <FilterBar
            filters={filters}
            tags={tags}
            onChange={(next) => {
              void navigate({ search: next, replace: true });
            }}
          />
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
        {filtering && shown?.length === 0 && (
          <Notice>No posts match. Try other words or another filter.</Notice>
        )}
        {shown && shown.length > 0 && (
          <List>
            {shown.map((post) => (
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
                      {post.tags.length > 0 && ` · ${post.tags.join(", ")}`}
                    </span>
                  </span>
                  <StatusBadge post={post} />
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
  validateSearch: Filters,
  component: PostsPage,
});
