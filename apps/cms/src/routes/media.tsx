import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import type { Media } from "@www/contracts";
import { Button } from "@www/ui/components/button";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@www/ui/components/empty";
import { Skeleton } from "@www/ui/components/skeleton";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@www/ui/components/tooltip";
import { Check, Copy, ImageIcon, Trash2, Upload } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";

import { ConfirmButton } from "@/components/confirm-button";
import { Notice } from "@/components/notice";
import { PageHeader } from "@/components/page-header";
import { errorMessage, orpc } from "@/lib/api";
import { timeAgo } from "@/lib/time";

const sizeFormat = new Intl.NumberFormat("en", {
  style: "unit",
  unit: "kilobyte",
  maximumFractionDigits: 0,
});

const markdownFor = (item: Media) =>
  item.contentType.startsWith("image/")
    ? `![${item.filename}](${item.url})`
    : `[${item.filename}](${item.url})`;

const COPIED_FOR_MS = 1500;
const PLACEHOLDERS = ["a", "b", "c"];

const UploadButton = ({
  uploading,
  onFile,
}: {
  uploading: boolean;
  onFile: (file: File) => void;
}) => {
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <Button
        size="lg"
        disabled={uploading}
        onClick={() => {
          input.current?.click();
        }}
      >
        <Upload data-icon="inline-start" />
        {uploading ? "Uploading…" : "Upload file"}
      </Button>
      <input
        ref={input}
        type="file"
        tabIndex={-1}
        aria-hidden
        className="sr-only"
        onChange={(event) => {
          const file = event.target.files?.[0];
          if (file) {
            onFile(file);
          }
          event.target.value = "";
        }}
      />
    </>
  );
};

const MediaPage = () => {
  const queryClient = useQueryClient();
  const media = useQuery(orpc.media.list.queryOptions());
  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: orpc.media.key() });
  };
  const upload = useMutation(
    orpc.media.upload.mutationOptions({
      onSuccess: (item) => {
        refresh();
        toast.success(`Uploaded ${item.filename}`);
      },
      onError: (error) => {
        toast.error(errorMessage(error));
      },
    })
  );
  const remove = useMutation(
    orpc.media.remove.mutationOptions({
      onSuccess: () => {
        refresh();
        toast.success("File deleted");
      },
      onError: (error) => {
        toast.error(errorMessage(error));
      },
    })
  );
  const [copied, setCopied] = useState<string | null>(null);
  const copiedTimer = useRef<ReturnType<typeof setTimeout>>(undefined);

  useEffect(
    () => () => {
      clearTimeout(copiedTimer.current);
    },
    []
  );

  // "Copied" shows long enough to read, then the button goes back to normal.
  const copy = async (item: Media) => {
    await navigator.clipboard.writeText(markdownFor(item));
    setCopied(item.id);
    clearTimeout(copiedTimer.current);
    copiedTimer.current = setTimeout(() => {
      setCopied(null);
    }, COPIED_FOR_MS);
  };

  const uploadButton = (
    <UploadButton
      uploading={upload.isPending}
      onFile={(file) => {
        upload.mutate({ file });
      }}
    />
  );

  return (
    <div className="max-w-5xl">
      <PageHeader
        title="Media"
        description="Files for posts. Insert them from the post editor, or copy their Markdown here."
        actions={media.data?.length === 0 ? undefined : uploadButton}
      />
      <div className="flex flex-col gap-4">
        {media.error && (
          <Notice tone="error">{errorMessage(media.error)}</Notice>
        )}
        {media.data?.length === 0 && (
          <Empty className="border">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <ImageIcon />
              </EmptyMedia>
              <EmptyTitle>No files yet</EmptyTitle>
              <EmptyDescription>
                Upload images and files here, then copy their Markdown into a
                post.
              </EmptyDescription>
            </EmptyHeader>
            <EmptyContent>{uploadButton}</EmptyContent>
          </Empty>
        )}
        <ul className="grid gap-x-6 gap-y-8 sm:grid-cols-2 lg:grid-cols-3">
          {media.isPending &&
            PLACEHOLDERS.map((key) => (
              <li key={key} aria-hidden className="flex flex-col gap-3">
                <Skeleton className="aspect-video rounded-lg" />
                <Skeleton className="h-4 w-2/3" />
              </li>
            ))}
          {media.data?.map((item) => (
            <li key={item.id} className="flex min-w-0 flex-col gap-3">
              <div className="bg-muted outline-hairline grid aspect-video place-items-center overflow-hidden rounded-lg outline-1 -outline-offset-1">
                {item.contentType.startsWith("image/") ? (
                  <img
                    src={item.url}
                    alt={item.filename}
                    loading="lazy"
                    decoding="async"
                    className="size-full object-cover"
                  />
                ) : (
                  <span className="text-faint font-mono text-xs">
                    {item.contentType}
                  </span>
                )}
              </div>
              <div className="flex items-start gap-1">
                <div className="min-w-0 flex-1">
                  <p
                    className="truncate text-sm font-medium"
                    title={item.filename}
                  >
                    {item.filename}
                  </p>
                  <p className="text-faint text-xs tabular-nums">
                    {sizeFormat.format(item.size / 1024)} ·{" "}
                    {timeAgo(item.createdAt)}
                  </p>
                </div>
                <Button
                  variant="ghost"
                  // Wide enough for "Markdown", so "Copied" doesn't shift the row.
                  className="min-w-26 justify-start"
                  onClick={() => {
                    void copy(item);
                  }}
                >
                  {copied === item.id ? (
                    <Check data-icon="inline-start" />
                  ) : (
                    <Copy data-icon="inline-start" />
                  )}
                  {copied === item.id ? "Copied" : "Markdown"}
                </Button>
                <Tooltip>
                  <ConfirmButton
                    title={`Delete ${item.filename}?`}
                    description="Posts that use it will show a broken image or link."
                    onConfirm={() => {
                      remove.mutate({ id: item.id });
                    }}
                    trigger={
                      <TooltipTrigger
                        render={
                          <Button
                            variant="ghost"
                            size="icon"
                            aria-label={`Delete ${item.filename}`}
                            className="text-faint hover:bg-destructive/10 hover:text-destructive"
                            disabled={remove.isPending}
                          />
                        }
                      >
                        <Trash2 />
                      </TooltipTrigger>
                    }
                  />
                  <TooltipContent>Delete</TooltipContent>
                </Tooltip>
              </div>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
};

export const Route = createFileRoute("/media")({
  component: MediaPage,
});
