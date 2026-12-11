import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import type { Media } from "@www/contracts";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@www/ui/components/alert-dialog";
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
import { Skeleton } from "@www/ui/components/skeleton";
import { Toggle } from "@www/ui/components/toggle";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@www/ui/components/tooltip";
import { cn } from "@www/ui/lib/utils";
import { Check, Copy, ImageIcon, Search, Trash2, Upload } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { DragEvent } from "react";
import { toast } from "sonner";

import { MediaThumb } from "@/components/media-picker";
import { Notice } from "@/components/notice";
import { PageHeader } from "@/components/page-header";
import { RecordLink } from "@/components/record-link";
import { errorMessage, orpc } from "@/lib/api";
import { timeAgo } from "@/lib/time";
import { isImage, useUpload } from "@/lib/upload";

const sizeFormat = new Intl.NumberFormat("en", {
  style: "unit",
  unit: "kilobyte",
  maximumFractionDigits: 0,
});

const markdownFor = (item: Media) =>
  isImage(item) ? `![](${item.url})` : `[${item.filename}](${item.url})`;

const COPIED_FOR_MS = 1500;
const PLACEHOLDERS = ["a", "b", "c"];

const details = (item: Media) =>
  [
    sizeFormat.format(item.size / 1024),
    item.width !== null && item.height !== null
      ? `${item.width}×${item.height}`
      : null,
    timeAgo(item.createdAt),
  ]
    .filter((part) => part !== null)
    .join(" · ");

const hasFiles = (event: DragEvent) =>
  event.dataTransfer.types.includes("Files");

const UploadButton = ({
  uploading,
  onFiles,
}: {
  uploading: number;
  onFiles: (files: File[]) => void;
}) => {
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <Button
        size="lg"
        onClick={() => {
          input.current?.click();
        }}
      >
        <Upload data-icon="inline-start" />
        {uploading > 0 ? `Uploading ${uploading}…` : "Upload files"}
      </Button>
      <input
        ref={input}
        type="file"
        multiple
        tabIndex={-1}
        aria-hidden
        className="sr-only"
        onChange={(event) => {
          onFiles([...(event.target.files ?? [])]);
          event.target.value = "";
        }}
      />
    </>
  );
};

/** Deletes a file, after showing the records that use it, if any. */
const DeleteButton = ({ item }: { item: Media }) => {
  const [open, setOpen] = useState(false);
  const queryClient = useQueryClient();
  const usage = useQuery({
    ...orpc.media.usage.queryOptions({ input: { id: item.id } }),
    enabled: open,
  });
  const remove = useMutation(
    orpc.media.remove.mutationOptions({
      onSuccess: () => {
        void queryClient.invalidateQueries({ queryKey: orpc.media.key() });
        toast.success(`Deleted ${item.filename}`);
      },
      onError: (error) => {
        toast.error(errorMessage(error));
      },
    })
  );
  const uses = usage.data ?? [];

  return (
    <AlertDialog open={open} onOpenChange={setOpen}>
      <Tooltip>
        <TooltipTrigger
          render={
            <Button
              variant="ghost"
              size="icon"
              aria-label={`Delete ${item.filename}`}
              className="text-faint hover:bg-destructive/10 hover:text-destructive"
              disabled={remove.isPending}
              onClick={() => {
                setOpen(true);
              }}
            />
          }
        >
          <Trash2 />
        </TooltipTrigger>
        <TooltipContent>Delete</TooltipContent>
      </Tooltip>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Delete {item.filename}?</AlertDialogTitle>
          <AlertDialogDescription>
            {usage.isPending && "Checking where it’s used…"}
            {usage.data?.length === 0 &&
              "Nothing links to it. This can’t be undone."}
            {uses.length > 0 &&
              `${uses.length === 1 ? "This record links" : `These ${uses.length} records link`} to it, and would show a broken image or link. This can’t be undone.`}
          </AlertDialogDescription>
        </AlertDialogHeader>
        {uses.length > 0 && (
          <ul className="flex flex-col gap-1 text-sm">
            {uses.map((use) => (
              <li key={JSON.stringify(use.ref)}>
                <RecordLink
                  record={use.ref}
                  className="underline-offset-4 hover:underline"
                >
                  {use.title}
                </RecordLink>
              </li>
            ))}
          </ul>
        )}
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <AlertDialogAction
            variant="destructive"
            disabled={usage.isPending}
            onClick={() => {
              setOpen(false);
              remove.mutate({ id: item.id, force: uses.length > 0 });
            }}
          >
            {uses.length > 0 ? "Delete anyway" : "Delete"}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
};

const MediaCard = ({
  item,
  copied,
  onCopy,
}: {
  item: Media;
  copied: boolean;
  onCopy: () => void;
}) => (
  <li className="flex min-w-0 flex-col gap-3">
    <MediaThumb item={item} className="aspect-video rounded-lg" />
    <div className="flex items-start gap-1">
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium" title={item.filename}>
          {item.filename}
        </p>
        <p className="text-faint text-xs tabular-nums">{details(item)}</p>
        <p
          className={cn(
            "text-xs",
            item.uses === 0 ? "text-faint" : "text-muted-foreground"
          )}
        >
          {item.uses === 0
            ? "Not used"
            : `Used in ${item.uses === 1 ? "1 record" : `${item.uses} records`}`}
        </p>
      </div>
      <Button
        variant="ghost"
        // Wide enough for "Markdown", so "Copied" doesn't shift the row.
        className="min-w-26 justify-start"
        onClick={onCopy}
      >
        {copied ? (
          <Check data-icon="inline-start" />
        ) : (
          <Copy data-icon="inline-start" />
        )}
        {copied ? "Copied" : "Markdown"}
      </Button>
      <DeleteButton item={item} />
    </div>
  </li>
);

const MediaPage = () => {
  const media = useQuery(orpc.media.list.queryOptions());
  const upload = useUpload();
  const [uploading, setUploading] = useState(0);
  const [dragging, setDragging] = useState(false);
  const [search, setSearch] = useState("");
  const [unusedOnly, setUnusedOnly] = useState(false);
  const [copied, setCopied] = useState<string | null>(null);
  const copiedTimer = useRef<ReturnType<typeof setTimeout>>(undefined);

  useEffect(
    () => () => {
      clearTimeout(copiedTimer.current);
    },
    []
  );

  const uploadAll = (files: File[]) => {
    setUploading((count) => count + files.length);
    for (const file of files) {
      upload.mutate(file, {
        onSuccess: (item) => {
          toast.success(`Uploaded ${item.filename}`);
        },
        onSettled: () => {
          setUploading((count) => count - 1);
        },
      });
    }
  };

  // "Copied" shows long enough to read, then the button goes back to normal.
  const copy = async (item: Media) => {
    await navigator.clipboard.writeText(markdownFor(item));
    setCopied(item.id);
    clearTimeout(copiedTimer.current);
    copiedTimer.current = setTimeout(() => {
      setCopied(null);
    }, COPIED_FOR_MS);
  };

  const query = search.trim().toLowerCase();
  const shown = media.data?.filter(
    (item) =>
      item.filename.toLowerCase().includes(query) &&
      (!unusedOnly || item.uses === 0)
  );
  const uploadButton = (
    <UploadButton uploading={uploading} onFiles={uploadAll} />
  );

  return (
    <div
      className="relative max-w-5xl"
      onDragOver={(event) => {
        if (hasFiles(event)) {
          event.preventDefault();
          setDragging(true);
        }
      }}
      onDragLeave={(event) => {
        // Leaving for a child of the page isn't leaving the page.
        const { relatedTarget } = event;
        if (
          !(relatedTarget instanceof Node) ||
          !event.currentTarget.contains(relatedTarget)
        ) {
          setDragging(false);
        }
      }}
      onDrop={(event) => {
        if (hasFiles(event)) {
          event.preventDefault();
          setDragging(false);
          uploadAll([...event.dataTransfer.files]);
        }
      }}
    >
      {dragging && (
        <div
          aria-hidden
          className="border-ring bg-background/80 pointer-events-none absolute inset-0 z-20 grid place-items-center rounded-xl border-2 border-dashed"
        >
          <p className="text-muted-foreground text-sm">Drop to upload</p>
        </div>
      )}
      <PageHeader
        title="Media"
        description="Files for posts. Drop files anywhere here to upload them. Insert them from the post editor, or copy their Markdown."
        actions={media.data?.length === 0 ? undefined : uploadButton}
      />
      <div className="flex flex-col gap-4">
        {media.error && (
          <Notice tone="error">{errorMessage(media.error)}</Notice>
        )}
        {media.data !== undefined && media.data.length > 0 && (
          <div className="flex flex-wrap gap-2">
            <div className="relative min-w-48 flex-1">
              <Search
                aria-hidden
                className="text-faint pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2"
              />
              <Input
                aria-label="Search files"
                placeholder="Search by file name"
                className="pl-8"
                value={search}
                onChange={(event) => {
                  setSearch(event.target.value);
                }}
              />
            </div>
            <Toggle
              variant="outline"
              pressed={unusedOnly}
              onPressedChange={setUnusedOnly}
            >
              Not used
            </Toggle>
          </div>
        )}
        {media.data?.length === 0 && (
          <Empty className="border">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <ImageIcon />
              </EmptyMedia>
              <EmptyTitle>No files yet</EmptyTitle>
              <EmptyDescription>
                Upload images and files here, or drop them on this page, then
                insert them into a post.
              </EmptyDescription>
            </EmptyHeader>
            <EmptyContent>{uploadButton}</EmptyContent>
          </Empty>
        )}
        {media.data !== undefined &&
          media.data.length > 0 &&
          shown?.length === 0 && <Notice>No files match.</Notice>}
        <ul className="grid gap-x-6 gap-y-8 sm:grid-cols-2 lg:grid-cols-3">
          {media.isPending &&
            PLACEHOLDERS.map((key) => (
              <li key={key} aria-hidden className="flex flex-col gap-3">
                <Skeleton className="aspect-video rounded-lg" />
                <Skeleton className="h-4 w-2/3" />
              </li>
            ))}
          {shown?.map((item) => (
            <MediaCard
              key={item.id}
              item={item}
              copied={copied === item.id}
              onCopy={() => {
                void copy(item);
              }}
            />
          ))}
        </ul>
      </div>
    </div>
  );
};

export const Route = createFileRoute("/media")({
  component: MediaPage,
});
