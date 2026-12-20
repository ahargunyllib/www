import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { CollectionKey, collections } from "@www/contracts";
import type { Entry } from "@www/contracts";
import { Button } from "@www/ui/components/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@www/ui/components/dropdown-menu";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@www/ui/components/empty";
import { cn } from "@www/ui/lib/utils";
import {
  ArrowDown,
  ArrowUp,
  Copy,
  ListOrdered,
  MoreHorizontal,
  Plus,
} from "lucide-react";
import { useRef, useState } from "react";
import { toast } from "sonner";

import { Notice } from "@/components/notice";
import { PageHeader } from "@/components/page-header";
import { ListSkeleton } from "@/components/skeletons";
import { DragHandle, SortableList, useSortable } from "@/components/sortable";
import { errorMessage, orpc } from "@/lib/api";

const display = (value: unknown) =>
  typeof value === "string" || typeof value === "number" ? String(value) : "";

const moveItem = <T,>(items: T[], from: number, to: number) => {
  const next = [...items];
  const [item] = next.splice(from, 1);
  if (item !== undefined) {
    next.splice(to, 0, item);
  }
  return next;
};

const EntryRow = ({
  collection,
  entry,
  index,
  count,
  onMove,
  onDrop,
}: {
  collection: CollectionKey;
  entry: Entry;
  index: number;
  count: number;
  onMove: (from: number, to: number) => void;
  onDrop: () => void;
}) => {
  const { titleField, subtitleField } = collections[collection];
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const duplicate = useMutation(
    orpc.collections.duplicate.mutationOptions({
      onSuccess: (copy) => {
        void queryClient.invalidateQueries({ queryKey: orpc.key() });
        toast.success("Duplicated. You’re editing the copy.");
        void navigate({
          to: "/collections/$collection/$id",
          params: { collection, id: copy.id },
        });
      },
      onError: (error) => {
        toast.error(errorMessage(error));
      },
    })
  );
  const { row, handle, isDragging } = useSortable({
    type: `entry:${collection}`,
    index,
    onMove,
    onDrop,
  });
  const title = display(entry.data[titleField]) || "Untitled";
  const moveBy = (by: -1 | 1) => {
    onMove(index, index + by);
    onDrop();
  };

  return (
    <li
      ref={row}
      className={cn(
        "bg-background flex items-center gap-1 transition-opacity duration-150",
        isDragging && "opacity-40"
      )}
    >
      <DragHandle
        ref={handle}
        label={title}
        index={index}
        count={count}
        onMove={onMove}
        onDrop={onDrop}
      />
      <Link
        to="/collections/$collection/$id"
        params={{ collection, id: entry.id }}
        className="hover:bg-muted flex min-w-0 flex-1 items-baseline gap-4 rounded-md px-2 py-3 transition-colors duration-150"
      >
        <span className="text-faint w-5 shrink-0 font-mono text-xs tabular-nums">
          {String(index + 1).padStart(2, "0")}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-base">{title}</span>
          <span className="text-faint block truncate text-sm">
            {display(entry.data[subtitleField])}
          </span>
        </span>
      </Link>
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <Button
              variant="ghost"
              size="icon"
              aria-label={`More for ${title}`}
              className="text-faint"
            />
          }
        >
          <MoreHorizontal />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-40">
          <DropdownMenuItem
            disabled={index === 0}
            onClick={() => {
              moveBy(-1);
            }}
          >
            <ArrowUp /> Move up
          </DropdownMenuItem>
          <DropdownMenuItem
            disabled={index === count - 1}
            onClick={() => {
              moveBy(1);
            }}
          >
            <ArrowDown /> Move down
          </DropdownMenuItem>
          <DropdownMenuItem
            disabled={duplicate.isPending}
            onClick={() => {
              duplicate.mutate({ collection, id: entry.id });
            }}
          >
            <Copy /> Duplicate
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </li>
  );
};

const CollectionPage = () => {
  const { collection } = Route.useParams();
  const { label } = collections[collection];
  const queryClient = useQueryClient();
  const listOptions = orpc.collections.list.queryOptions({
    input: { collection },
  });
  const entries = useQuery(listOptions);
  // The order while a drag is under way; saved when the row is dropped.
  const [draft, setDraft] = useState<Entry[] | null>(null);
  const draftRef = useRef<Entry[] | null>(null);
  const shown = draft ?? entries.data;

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

  const onMove = (from: number, to: number) => {
    const current = draftRef.current ?? entries.data ?? [];
    if (to < 0 || to >= current.length) {
      return;
    }
    draftRef.current = moveItem(current, from, to);
    setDraft(draftRef.current);
  };

  const onDrop = () => {
    const next = draftRef.current;
    draftRef.current = null;
    setDraft(null);
    const saved = entries.data?.map((item) => item.id).join(",");
    const ids = next?.map((item) => item.id);
    if (ids && ids.join(",") !== saved) {
      reorder.mutate({ collection, ids });
    }
  };

  const newLink = (
    <Button
      size="lg"
      nativeButton={false}
      render={
        <Link
          to="/collections/$collection/$id"
          params={{ collection, id: "new" }}
        />
      }
    >
      <Plus data-icon="inline-start" /> New entry
    </Button>
  );

  return (
    <div className="max-w-(--content-width)">
      <PageHeader
        title={label}
        description="The site shows these in this order. Drag to reorder."
        actions={entries.data?.length === 0 ? undefined : newLink}
      />
      <div className="flex flex-col gap-4">
        {entries.error && (
          <Notice tone="error">{errorMessage(entries.error)}</Notice>
        )}
        {reorder.error && (
          <Notice tone="error">{errorMessage(reorder.error)}</Notice>
        )}
        {entries.isPending && <ListSkeleton />}
        {entries.data?.length === 0 && (
          <Empty className="border">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <ListOrdered />
              </EmptyMedia>
              <EmptyTitle>No {label.toLowerCase()} yet</EmptyTitle>
              <EmptyDescription>
                Add the first entry. Entries show on the site in the order you
                set here.
              </EmptyDescription>
            </EmptyHeader>
            <EmptyContent>{newLink}</EmptyContent>
          </Empty>
        )}
        {shown && shown.length > 0 && (
          <SortableList>
            <ul className="divide-y border-y">
              {shown.map((entry, index) => (
                <EntryRow
                  key={entry.id}
                  collection={collection}
                  entry={entry}
                  index={index}
                  count={shown.length}
                  onMove={onMove}
                  onDrop={onDrop}
                />
              ))}
            </ul>
          </SortableList>
        )}
      </div>
    </div>
  );
};

export const Route = createFileRoute("/collections/$collection/")({
  params: {
    parse: (params) => ({ collection: CollectionKey.parse(params.collection) }),
  },
  component: CollectionPage,
});
