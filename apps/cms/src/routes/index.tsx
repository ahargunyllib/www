import { createFileRoute, Link } from "@tanstack/react-router";
import { collections, postKinds, singletons } from "@www/contracts";

import { PageHeader } from "@/components/ui";
import { entriesOf } from "@/lib/entries";

const card =
  "block rounded-lg border border-neutral-200 p-4 text-sm font-medium hover:border-neutral-400 dark:border-neutral-800 dark:hover:border-neutral-600";

const Overview = () => (
  <div className="max-w-3xl">
    <PageHeader
      title="Content"
      description="Changes save right away. Publish rebuilds ahargunyllib.dev with them."
    />
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {entriesOf(singletons).map(([key, { label }]) => (
        <Link key={key} to="/singletons/$key" params={{ key }} className={card}>
          {label}
        </Link>
      ))}
      {entriesOf(collections).map(([key, { label }]) => (
        <Link
          key={key}
          to="/collections/$collection"
          params={{ collection: key }}
          className={card}
        >
          {label}
        </Link>
      ))}
      {entriesOf(postKinds).map(([kind, { label }]) => (
        <Link key={kind} to="/posts/$kind" params={{ kind }} className={card}>
          {label}
        </Link>
      ))}
    </div>
  </div>
);

export const Route = createFileRoute("/")({
  component: Overview,
});
