import { useBlocker } from "@tanstack/react-router";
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

const SaveStatusText = ({
  status,
  dirtyText = "Unsaved changes",
}: {
  status: SaveStatus;
  dirtyText?: string;
}) => (
  <p
    aria-live="polite"
    className={cn(
      "flex items-center gap-1.5 text-sm",
      status === "saved" ? "text-success" : "text-faint"
    )}
  >
    {status === "dirty" && dirtyText}
    {status === "saved" && (
      <>
        <Check aria-hidden className="size-4" /> Saved
      </>
    )}
  </p>
);

/** Asks before leaving a page with unsaved changes, in the CMS or by closing the tab. */
const LeaveGuard = ({ isDirty }: { isDirty: () => boolean }) => {
  const blocker = useBlocker({
    shouldBlockFn: isDirty,
    enableBeforeUnload: isDirty,
    withResolver: true,
  });
  return (
    <AlertDialog
      open={blocker.status === "blocked"}
      onOpenChange={(open) => {
        if (!open) {
          blocker.reset?.();
        }
      }}
    >
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Leave without saving?</AlertDialogTitle>
          <AlertDialogDescription>
            Your changes on this page aren’t saved. Leaving throws them away.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Keep editing</AlertDialogCancel>
          <AlertDialogAction
            variant="destructive"
            onClick={() => {
              blocker.proceed?.();
            }}
          >
            Leave
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
};

/**
 * An editing page: a header that keeps Save in view, the fields, and a delete
 * action set apart at the end. ⌘S or Ctrl+S saves from anywhere on the page,
 * and leaving with unsaved changes asks first.
 */
export const EditorForm = ({
  title,
  description,
  back,
  status,
  dirtyText,
  isDirty,
  saving,
  actions,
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
  /** What to say while there are unsaved edits, such as that they're about to save themselves. */
  dirtyText?: string | undefined;
  /** Whether there are unsaved edits. Read when leaving, so it must be current. */
  isDirty: () => boolean;
  saving: boolean;
  /** More header actions, before Save. */
  actions?: ReactNode;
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
            <SaveStatusText status={status} dirtyText={dirtyText} />
            {actions}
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
      <LeaveGuard isDirty={isDirty} />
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
