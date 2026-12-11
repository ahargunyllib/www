import { useQuery } from "@tanstack/react-query";
import type { RecordRef, Revision } from "@www/contracts";
import { Button } from "@www/ui/components/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@www/ui/components/sheet";
import { Skeleton } from "@www/ui/components/skeleton";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@www/ui/components/tooltip";
import { History } from "lucide-react";
import { useState } from "react";

import { errorMessage, orpc } from "@/lib/api";
import { timeAgo } from "@/lib/time";

import { Notice } from "./notice";
import { BY } from "./record-link";

const dateTime = new Intl.DateTimeFormat("en", {
  dateStyle: "medium",
  timeStyle: "short",
});

/** The top-level fields where a version differs from the values now in the form. */
const changedFields = (
  data: Record<string, unknown>,
  current: Record<string, unknown>
) =>
  [...new Set([...Object.keys(data), ...Object.keys(current)])].filter(
    (key) => JSON.stringify(data[key]) !== JSON.stringify(current[key])
  );

const PLACEHOLDERS = ["a", "b", "c"];

/** Field names to the labels the form shows them with. */
export const titlesOf = (fields: { name: string; title: string }[]) => {
  const titles: Record<string, string> = {};
  for (const field of fields) {
    titles[field.name] = field.title;
  }
  return titles;
};

/**
 * A record's earlier versions. Loading one puts it in the form as unsaved
 * changes, so it can be checked before it's saved.
 */
export const HistoryButton = ({
  record,
  current,
  fieldTitles,
  onLoad,
}: {
  record: RecordRef;
  current: Record<string, unknown>;
  /** Field names to the labels the form shows. */
  fieldTitles: Record<string, string>;
  onLoad: (revision: Revision) => void;
}) => {
  const [open, setOpen] = useState(false);
  const revisions = useQuery({
    ...orpc.revisions.list.queryOptions({ input: { ref: record } }),
    enabled: open,
  });

  return (
    <>
      <Tooltip>
        <TooltipTrigger
          render={
            <Button
              variant="ghost"
              size="icon-lg"
              aria-label="History"
              className="text-muted-foreground"
              onClick={() => {
                setOpen(true);
              }}
            />
          }
        >
          <History />
        </TooltipTrigger>
        <TooltipContent>History</TooltipContent>
      </Tooltip>
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent className="w-full gap-0 sm:max-w-md">
          <SheetHeader className="border-b px-5 pt-5 pb-4">
            <SheetTitle className="font-serif text-lg font-semibold">
              History
            </SheetTitle>
            <SheetDescription>
              Earlier versions, newest first. Loading one puts it in the form;
              save to keep it.
            </SheetDescription>
          </SheetHeader>
          <div className="flex-1 overflow-y-auto px-5 py-4">
            {revisions.error && (
              <Notice tone="error">{errorMessage(revisions.error)}</Notice>
            )}
            {revisions.isPending && (
              <div aria-busy className="flex flex-col gap-5">
                {PLACEHOLDERS.map((key) => (
                  <div key={key} className="flex flex-col gap-2">
                    <Skeleton className="h-4 w-1/2" />
                    <Skeleton className="h-3 w-3/4" />
                  </div>
                ))}
              </div>
            )}
            {revisions.data?.length === 0 && (
              <Notice>
                No earlier versions yet. Each save keeps the version it
                replaces.
              </Notice>
            )}
            <ol className="flex flex-col divide-y">
              {revisions.data?.map((revision) => {
                const changed = changedFields(revision.data, current);
                return (
                  <li
                    key={revision.id}
                    className="flex flex-col gap-2 py-4 first:pt-0"
                  >
                    <div className="flex items-baseline justify-between gap-3">
                      <p className="text-sm font-medium">
                        {revision.savedAt === null
                          ? "Earlier version"
                          : dateTime.format(revision.savedAt)}
                      </p>
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={changed.length === 0}
                        onClick={() => {
                          onLoad(revision);
                          setOpen(false);
                        }}
                      >
                        Load
                      </Button>
                    </div>
                    <p className="text-faint text-xs">
                      {revision.action === "delete" ? "Deleted" : "Replaced"}{" "}
                      {timeAgo(revision.createdAt)} {BY[revision.source]}
                    </p>
                    <p className="text-muted-foreground text-xs">
                      {changed.length === 0
                        ? "Same as the form now."
                        : `Differs in ${changed
                            .map((key) => fieldTitles[key] ?? key)
                            .join(", ")}.`}
                    </p>
                  </li>
                );
              })}
            </ol>
          </div>
        </SheetContent>
      </Sheet>
    </>
  );
};
