import { Button } from "@www/ui/components/button";
import { Kbd } from "@www/ui/components/kbd";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@www/ui/components/tooltip";
import { cn } from "@www/ui/lib/utils";
import { ArrowLeft, Check } from "lucide-react";
import { useEffect, useRef } from "react";
import type { ReactNode } from "react";

import { MOD } from "@/lib/keys";

import { ConfirmButton } from "./confirm-button";
import type { SaveStatus } from "./fields";
import { PageHeader } from "./page-header";

/** Styles for the quiet link to the page above this one. Put <BackArrow /> first in it. */
export const backLinkClass =
  "inline-flex items-center gap-1.5 rounded-sm text-sm text-faint transition-colors duration-150 hover:text-foreground";

export const BackArrow = () => <ArrowLeft aria-hidden className="size-3.5" />;

const SaveStatusText = ({ status }: { status: SaveStatus }) => (
  <p
    aria-live="polite"
    className={cn(
      "flex items-center gap-1.5 text-sm",
      status === "saved" ? "text-success" : "text-faint"
    )}
  >
    {status === "dirty" && "Unsaved changes"}
    {status === "saved" && (
      <>
        <Check aria-hidden className="size-4" /> Saved
      </>
    )}
  </p>
);

/**
 * An editing page: a header that keeps Save in view, the fields, and a delete
 * action set apart at the end. ⌘S or Ctrl+S saves from anywhere on the page.
 */
export const EditorForm = ({
  title,
  description,
  back,
  status,
  saving,
  onSubmit,
  onDelete,
  deleting = false,
  deleteTitle = "Delete this?",
  deleteHint = "This can’t be undone.",
  className,
  children,
}: {
  title: string;
  description?: ReactNode;
  back?: ReactNode;
  status: SaveStatus;
  saving: boolean;
  onSubmit: () => void;
  /** Leave out for records that can't be deleted, such as a new one. */
  onDelete?: () => void;
  deleting?: boolean;
  deleteTitle?: string;
  deleteHint?: string;
  className?: string;
  children: ReactNode;
}) => {
  const form = useRef<HTMLFormElement>(null);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "s") {
        event.preventDefault();
        form.current?.requestSubmit();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
    };
  }, []);

  return (
    <form
      ref={form}
      noValidate
      className={className}
      onSubmit={(event) => {
        event.preventDefault();
        onSubmit();
      }}
    >
      <PageHeader
        sticky
        back={back}
        title={title}
        description={description}
        actions={
          <>
            <SaveStatusText status={status} />
            <Tooltip>
              <TooltipTrigger
                render={<Button type="submit" size="lg" disabled={saving} />}
              >
                {saving ? "Saving…" : "Save"}
              </TooltipTrigger>
              <TooltipContent>
                Save <Kbd>{MOD}S</Kbd>
              </TooltipContent>
            </Tooltip>
          </>
        }
      />
      {children}
      {onDelete !== undefined && (
        <footer className="mt-14 flex flex-wrap items-center justify-between gap-4 border-t pt-6">
          <p className="text-muted-foreground text-sm">{deleteHint}</p>
          <ConfirmButton
            title={deleteTitle}
            description={deleteHint}
            onConfirm={onDelete}
            trigger={
              <Button variant="destructive" disabled={deleting}>
                {deleting ? "Deleting…" : "Delete"}
              </Button>
            }
          />
        </footer>
      )}
    </form>
  );
};
