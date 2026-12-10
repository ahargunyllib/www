import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import type { Media } from "@www/contracts";
import { Upload } from "lucide-react";
import { useState } from "react";

import { Button, buttonClass, Notice, PageHeader } from "@/components/ui";
import { errorMessage, orpc } from "@/lib/api";
import { confirmAction } from "@/lib/confirm";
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

const MediaPage = () => {
  const queryClient = useQueryClient();
  const media = useQuery(orpc.media.list.queryOptions());
  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: orpc.media.key() });
  };
  const upload = useMutation(
    orpc.media.upload.mutationOptions({ onSuccess: refresh })
  );
  const remove = useMutation(
    orpc.media.remove.mutationOptions({ onSuccess: refresh })
  );
  const [copied, setCopied] = useState<string | null>(null);

  const copy = async (item: Media) => {
    await navigator.clipboard.writeText(markdownFor(item));
    setCopied(item.id);
  };

  return (
    <div className="max-w-5xl">
      <PageHeader
        title="Media"
        description="Files for posts. Insert them from the post editor, or copy their Markdown here."
        actions={
          <label
            className={buttonClass(
              "primary",
              upload.isPending
                ? "pointer-events-none opacity-50"
                : "cursor-pointer"
            )}
          >
            <Upload className="size-4" />
            {upload.isPending ? "Uploading…" : "Upload"}
            <input
              type="file"
              className="sr-only"
              onChange={(event) => {
                const file = event.target.files?.[0];
                if (file) {
                  upload.mutate({ file });
                }
                event.target.value = "";
              }}
            />
          </label>
        }
      />
      <div className="mb-4 space-y-2">
        {media.error && (
          <Notice tone="error">{errorMessage(media.error)}</Notice>
        )}
        {upload.error && (
          <Notice tone="error">{errorMessage(upload.error)}</Notice>
        )}
        {remove.error && (
          <Notice tone="error">{errorMessage(remove.error)}</Notice>
        )}
      </div>
      {media.data?.length === 0 && <Notice>No files yet.</Notice>}
      <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {media.data?.map((item) => (
          <li
            key={item.id}
            className="overflow-hidden rounded-lg border border-neutral-200 dark:border-neutral-800"
          >
            <div className="grid aspect-video place-items-center bg-neutral-50 dark:bg-neutral-900">
              {item.contentType.startsWith("image/") ? (
                <img
                  src={item.url}
                  alt={item.filename}
                  loading="lazy"
                  className="size-full object-cover"
                />
              ) : (
                <span className="font-mono text-xs text-neutral-500">
                  {item.contentType}
                </span>
              )}
            </div>
            <div className="space-y-2 p-3">
              <p className="truncate text-sm font-medium" title={item.filename}>
                {item.filename}
              </p>
              <p className="text-xs text-neutral-500 tabular-nums">
                {sizeFormat.format(item.size / 1024)} ·{" "}
                {timeAgo(item.createdAt)}
              </p>
              <div className="flex gap-2">
                <Button
                  className="flex-1"
                  onClick={() => {
                    void copy(item);
                  }}
                >
                  {copied === item.id ? "Copied" : "Copy Markdown"}
                </Button>
                <Button
                  variant="danger"
                  disabled={remove.isPending}
                  onClick={() => {
                    if (
                      confirmAction(
                        `Delete ${item.filename}? Posts that use it will show a broken image.`
                      )
                    ) {
                      remove.mutate({ id: item.id });
                    }
                  }}
                >
                  Delete
                </Button>
              </div>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
};

export const Route = createFileRoute("/media")({
  component: MediaPage,
});
