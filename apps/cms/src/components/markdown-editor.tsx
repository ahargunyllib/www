import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { Media } from "@www/contracts";
import { ImagePlus } from "lucide-react";
import { marked } from "marked";
import { useRef, useState } from "react";
import type { ComponentProps } from "react";

import { errorMessage, orpc } from "@/lib/api";

import { Button, cx, Notice, Textarea } from "./ui";

type Props = Omit<ComponentProps<"textarea">, "value" | "onChange"> & {
  value: string;
  onChange: (value: string) => void;
};

const FILE_EXTENSION = /\.[^.]+$/u;

const tabClass = (active: boolean) =>
  cx(
    "rounded-md px-2.5 py-1 text-sm",
    active
      ? "bg-neutral-100 font-medium dark:bg-neutral-800"
      : "text-neutral-500 hover:text-neutral-900 dark:hover:text-neutral-100"
  );

const markdownFor = (media: Media) =>
  media.contentType.startsWith("image/")
    ? `![${media.filename.replace(FILE_EXTENSION, "")}](${media.url})`
    : `[${media.filename}](${media.url})`;

/** Markdown with a preview, and image uploads that land at the cursor. */
export const MarkdownEditor = ({
  value,
  onChange,
  className,
  ...props
}: Props) => {
  const [tab, setTab] = useState<"write" | "preview">("write");
  const textarea = useRef<HTMLTextAreaElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const queryClient = useQueryClient();

  const upload = useMutation(
    orpc.media.upload.mutationOptions({
      onSuccess: () => {
        void queryClient.invalidateQueries({ queryKey: orpc.media.key() });
      },
    })
  );

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <div className="flex gap-1" role="tablist" aria-label="Editor mode">
          <button
            type="button"
            role="tab"
            aria-selected={tab === "write"}
            className={tabClass(tab === "write")}
            onClick={() => {
              setTab("write");
            }}
          >
            Write
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === "preview"}
            className={tabClass(tab === "preview")}
            onClick={() => {
              setTab("preview");
            }}
          >
            Preview
          </button>
        </div>
        <Button
          variant="ghost"
          disabled={upload.isPending}
          onClick={() => fileInput.current?.click()}
        >
          <ImagePlus className="size-4" />
          {upload.isPending ? "Uploading…" : "Insert file"}
        </Button>
        <input
          ref={fileInput}
          type="file"
          className="hidden"
          aria-label="File to insert"
          onChange={(event) => {
            const file = event.target.files?.[0];
            if (file) {
              // The file goes where the cursor was when it was picked.
              const at = textarea.current?.selectionStart ?? value.length;
              upload.mutate(
                { file },
                {
                  onSuccess: (media) => {
                    onChange(
                      `${value.slice(0, at)}${markdownFor(media)}${value.slice(at)}`
                    );
                  },
                }
              );
            }
            event.target.value = "";
          }}
        />
      </div>
      {upload.error && (
        <Notice tone="error">{errorMessage(upload.error)}</Notice>
      )}
      {tab === "write" ? (
        <Textarea
          ref={textarea}
          value={value}
          onChange={(event) => {
            onChange(event.target.value);
          }}
          className={cx(
            "min-h-[60vh] font-mono text-sm leading-relaxed",
            className
          )}
          spellCheck
          {...props}
        />
      ) : (
        <div
          className="prose-preview min-h-[60vh] rounded-md border border-neutral-200 p-4 dark:border-neutral-800"
          // The author's own Markdown, rendered only in their CMS session.
          // oxlint-disable-next-line react/no-danger
          dangerouslySetInnerHTML={{
            __html: marked.parse(value, { async: false }),
          }}
        />
      )}
    </div>
  );
};
