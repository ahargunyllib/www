import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { CollectionKey, collections } from "@www/contracts";
import type { Entry } from "@www/contracts";
import { ArrowDown, ArrowUp, Plus } from "lucide-react";

import { Button, buttonClass, List, Notice, PageHeader } from "@/components/ui";
import { errorMessage, orpc } from "@/lib/api";

const display = (value: unknown) =>
  typeof value === "string" || typeof value === "number" ? String(value) : "";

const CollectionPage = () => {
  const { collection } = Route.useParams();
  const { label, titleField, subtitleField } = collections[collection];
  const queryClient = useQueryClient();
  const listOptions = orpc.collections.list.queryOptions({
    input: { collection },
  });
  const entries = useQuery(listOptions);

  const reorder = useMutation(
    orpc.collections.reorder.mutationOptions({
      // Show the new order at once; the server confirms it.
      onMutate: ({ ids }) => {
        const previous = queryClient.getQueryData<Entry[]>(
          listOptions.queryKey
        );
        queryClient.setQueryData<Entry[]>(listOptions.queryKey, (current) =>
          ids.flatMap((id) => current?.find((item) => item.id === id) ?? [])
        );
        return { previous };
      },
      onError: (_error, _input, context) => {
        queryClient.setQueryData(listOptions.queryKey, context?.previous);
      },
      onSettled: () => {
        void queryClient.invalidateQueries({ queryKey: orpc.key() });
      },
    })
  );

  const move = (index: number, by: -1 | 1) => {
    const ids = (entries.data ?? []).map((item) => item.id);
    const first = Math.min(index, index + by);
    const [upper, lower] = [ids[first], ids[first + 1]];
    if (upper !== undefined && lower !== undefined) {
      reorder.mutate({
        collection,
        ids: ids.toSpliced(first, 2, lower, upper),
      });
    }
  };

  return (
    <div className="max-w-3xl">
      <PageHeader
        title={label}
        description="Shown on the site in this order."
        actions={
          <Link
            to="/collections/$collection/$id"
            params={{ collection, id: "new" }}
            className={buttonClass("primary")}
          >
            <Plus className="size-4" /> New
          </Link>
        }
      />
      {entries.error && (
        <Notice tone="error">{errorMessage(entries.error)}</Notice>
      )}
      {reorder.error && (
        <Notice tone="error">{errorMessage(reorder.error)}</Notice>
      )}
      {entries.data?.length === 0 && <Notice>Nothing here yet.</Notice>}
      {entries.data && entries.data.length > 0 && (
        <List>
          {entries.data.map((item, index) => (
            <li key={item.id} className="flex items-center gap-2 px-3 py-2">
              <Link
                to="/collections/$collection/$id"
                params={{ collection, id: item.id }}
                className="min-w-0 flex-1 rounded-md px-1 py-1 hover:bg-neutral-50 dark:hover:bg-neutral-900"
              >
                <span className="block truncate text-sm font-medium">
                  {display(item.data[titleField]) || "Untitled"}
                </span>
                <span className="block truncate text-xs text-neutral-500">
                  {display(item.data[subtitleField])}
                </span>
              </Link>
              <Button
                variant="ghost"
                aria-label="Move up"
                disabled={index === 0 || reorder.isPending}
                onClick={() => {
                  move(index, -1);
                }}
              >
                <ArrowUp className="size-4" />
              </Button>
              <Button
                variant="ghost"
                aria-label="Move down"
                disabled={
                  index === entries.data.length - 1 || reorder.isPending
                }
                onClick={() => {
                  move(index, 1);
                }}
              >
                <ArrowDown className="size-4" />
              </Button>
            </li>
          ))}
        </List>
      )}
    </div>
  );
};

export const Route = createFileRoute("/collections/$collection/")({
  params: {
    parse: (params) => ({ collection: CollectionKey.parse(params.collection) }),
  },
  component: CollectionPage,
});
