import { useQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { collections, postKinds, singletons } from "@www/contracts";
import type { CollectionKey, PostKind } from "@www/contracts";
import { ChevronRight } from "lucide-react";
import type { ReactNode } from "react";

import { List, PageHeader, SectionLabel } from "@/components/page-header";
import { orpc } from "@/lib/api";
import { entriesOf } from "@/lib/entries";

const rowClass =
  "group -mx-2 flex items-center gap-4 rounded-md px-2 py-3 transition-colors duration-150 hover:bg-muted";

const Count = ({
  value,
  one,
  other,
}: {
  value: number | undefined;
  one: string;
  other: string;
}) => (
  // Fixed width, so rows don't shift as the counts arrive.
  <span className="text-faint w-20 shrink-0 text-right text-sm tabular-nums">
    {value === undefined ? "" : `${value} ${value === 1 ? one : other}`}
  </span>
);

const CollectionCount = ({ collection }: { collection: CollectionKey }) => {
  const { data } = useQuery(
    orpc.collections.list.queryOptions({ input: { collection } })
  );
  return <Count value={data?.length} one="entry" other="entries" />;
};

const PostCount = ({ kind }: { kind: PostKind }) => {
  const { data } = useQuery(orpc.posts.list.queryOptions({ input: { kind } }));
  return <Count value={data?.length} one="post" other="posts" />;
};

const Row = ({ label, meta }: { label: string; meta?: ReactNode }) => (
  <>
    <span className="min-w-0 flex-1 truncate text-base">{label}</span>
    {meta}
    <ChevronRight
      aria-hidden
      className="text-input group-hover:text-faint size-4 shrink-0 transition-colors duration-150"
    />
  </>
);

const Group = ({
  title,
  description,
  children,
}: {
  title: string;
  description: string;
  children: ReactNode;
}) => (
  <section className="flex flex-col gap-3">
    <div className="flex items-baseline justify-between gap-4">
      <SectionLabel>{title}</SectionLabel>
      <p className="text-faint text-xs">{description}</p>
    </div>
    <List>{children}</List>
  </section>
);

const Overview = () => (
  <div className="max-w-(--content-width)">
    <PageHeader
      title="Content"
      description="Changes save right away. Publish rebuilds ahargunyllib.dev with them."
    />
    <div className="flex flex-col gap-12">
      <Group title="Pages" description="One record each">
        {entriesOf(singletons).map(([key, { label }]) => (
          <li key={key}>
            <Link to="/singletons/$key" params={{ key }} className={rowClass}>
              <Row label={label} />
            </Link>
          </li>
        ))}
      </Group>
      <Group title="Lists" description="Ordered entries">
        {entriesOf(collections).map(([key, { label }]) => (
          <li key={key}>
            <Link
              to="/collections/$collection"
              params={{ collection: key }}
              className={rowClass}
            >
              <Row label={label} meta={<CollectionCount collection={key} />} />
            </Link>
          </li>
        ))}
      </Group>
      <Group title="Posts" description="Markdown, newest first">
        {entriesOf(postKinds).map(([kind, { label }]) => (
          <li key={kind}>
            <Link to="/posts/$kind" params={{ kind }} className={rowClass}>
              <Row label={label} meta={<PostCount kind={kind} />} />
            </Link>
          </li>
        ))}
      </Group>
    </div>
  </div>
);

export const Route = createFileRoute("/")({
  component: Overview,
});
