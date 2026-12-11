import { useQuery } from "@tanstack/react-query";
import type { Media } from "@www/contracts";
import { Button } from "@www/ui/components/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@www/ui/components/dialog";
import { Field, FieldDescription, FieldLabel } from "@www/ui/components/field";
import { Input } from "@www/ui/components/input";
import { Skeleton } from "@www/ui/components/skeleton";
import { cn } from "@www/ui/lib/utils";
import { ArrowLeft, Search, Upload } from "lucide-react";
import { useRef, useState } from "react";

import { errorMessage, orpc } from "@/lib/api";
import { isImage, useUpload } from "@/lib/upload";

import { Notice } from "./notice";

const PLACEHOLDERS = ["a", "b", "c", "d", "e", "f"];

/** A square preview of a file: the image itself, or its type. */
export const MediaThumb = ({
  item,
  className,
}: {
  item: Media;
  className?: string;
}) => (
  <div
    className={cn(
      "bg-muted outline-hairline grid place-items-center overflow-hidden rounded-md outline-1 -outline-offset-1",
      className
    )}
  >
    {isImage(item) ? (
      <img
        src={item.url}
        alt=""
        loading="lazy"
        decoding="async"
        className="size-full object-cover"
      />
    ) : (
      <span className="text-faint px-1 text-center font-mono text-[0.65rem] break-all">
        {item.contentType}
      </span>
    )}
  </div>
);

const AltStep = ({
  item,
  onBack,
  onInsert,
}: {
  item: Media;
  onBack: () => void;
  onInsert: (alt: string) => void;
}) => {
  const [alt, setAlt] = useState("");
  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        event.stopPropagation();
        onInsert(alt.trim());
      }}
    >
      <MediaThumb item={item} className="aspect-video w-full" />
      <Field>
        <FieldLabel htmlFor="media-alt">Alt text</FieldLabel>
        <Input
          id="media-alt"
          value={alt}
          autoFocus
          placeholder="What the image shows"
          onChange={(event) => {
            setAlt(event.target.value);
          }}
        />
        <FieldDescription className="text-xs">
          Read out by screen readers, and shown if the image doesn’t load. Leave
          it empty only for a purely decorative image.
        </FieldDescription>
      </Field>
      <DialogFooter>
        <Button variant="ghost" onClick={onBack}>
          <ArrowLeft data-icon="inline-start" /> Back
        </Button>
        <Button type="submit">Insert image</Button>
      </DialogFooter>
    </form>
  );
};

/**
 * Picks a file for a post: one already uploaded, or a new upload. Images ask
 * for alt text before they're inserted.
 */
export const MediaPicker = ({
  open,
  onOpenChange,
  onPick,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** `alt` is empty for files that aren't images. */
  onPick: (item: Media, alt: string) => void;
}) => {
  const media = useQuery({ ...orpc.media.list.queryOptions(), enabled: open });
  const upload = useUpload();
  const fileInput = useRef<HTMLInputElement>(null);
  const [search, setSearch] = useState("");
  const [chosen, setChosen] = useState<Media | null>(null);

  const close = () => {
    onOpenChange(false);
    setChosen(null);
    setSearch("");
  };
  const choose = (item: Media) => {
    if (isImage(item)) {
      setChosen(item);
    } else {
      onPick(item, "");
      close();
    }
  };

  const query = search.trim().toLowerCase();
  const shown = media.data?.filter((item) =>
    item.filename.toLowerCase().includes(query)
  );

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (next) {
          onOpenChange(true);
        } else {
          close();
        }
      }}
    >
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>
            {chosen ? "Describe the image" : "Insert a file"}
          </DialogTitle>
          <DialogDescription>
            {chosen
              ? chosen.filename
              : "Pick an uploaded file, or upload a new one. You can also paste or drop images straight into the post."}
          </DialogDescription>
        </DialogHeader>
        {chosen ? (
          <AltStep
            item={chosen}
            onBack={() => {
              setChosen(null);
            }}
            onInsert={(alt) => {
              onPick(chosen, alt);
              close();
            }}
          />
        ) : (
          <div className="flex min-w-0 flex-col gap-4">
            <div className="flex gap-2">
              <div className="relative flex-1">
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
              <Button
                variant="outline"
                disabled={upload.isPending}
                onClick={() => fileInput.current?.click()}
              >
                <Upload data-icon="inline-start" />
                {upload.isPending ? "Uploading…" : "Upload new"}
              </Button>
              <input
                ref={fileInput}
                type="file"
                tabIndex={-1}
                aria-hidden
                className="sr-only"
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  if (file) {
                    upload.mutate(file, { onSuccess: choose });
                  }
                  event.target.value = "";
                }}
              />
            </div>
            {media.error && (
              <Notice tone="error">{errorMessage(media.error)}</Notice>
            )}
            {shown?.length === 0 && (
              <Notice>
                {query === ""
                  ? "No files yet. Upload one to insert it."
                  : "No file names match."}
              </Notice>
            )}
            <ul className="grid max-h-[50vh] grid-cols-3 gap-3 overflow-y-auto p-0.5 sm:grid-cols-4">
              {media.isPending &&
                PLACEHOLDERS.map((key) => (
                  <li key={key} aria-hidden>
                    <Skeleton className="aspect-square rounded-md" />
                  </li>
                ))}
              {shown?.map((item) => (
                <li key={item.id} className="min-w-0">
                  <button
                    type="button"
                    className="focus-visible:ring-ring/50 hover:bg-muted flex w-full flex-col gap-1.5 rounded-md p-1 text-left transition-colors duration-150 outline-none focus-visible:ring-3"
                    onClick={() => {
                      choose(item);
                    }}
                  >
                    <MediaThumb item={item} className="aspect-square w-full" />
                    <span className="truncate text-xs">{item.filename}</span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
};
