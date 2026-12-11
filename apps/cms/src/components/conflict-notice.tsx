import type { ConflictData } from "@www/contracts";
import { Button } from "@www/ui/components/button";
import { CircleAlert } from "lucide-react";

import { timeAgo } from "@/lib/time";

/** Shown when a save was refused because the record changed since this page loaded it. */
export const ConflictNotice = ({
  conflict,
  busy,
  onLoad,
  onOverwrite,
}: {
  conflict: ConflictData;
  busy: boolean;
  /** Throws away the edits here and loads the newer version. */
  onLoad: () => void;
  /** Saves the edits here over the newer version. */
  onOverwrite: () => void;
}) => (
  <div
    role="alert"
    className="bg-destructive/10 text-destructive flex flex-wrap items-center gap-x-4 gap-y-3 rounded-lg px-3 py-2.5 text-sm leading-normal"
  >
    <p className="flex min-w-0 flex-1 basis-64 items-start gap-2">
      <CircleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
      <span>
        This was saved somewhere else{" "}
        {conflict.changedAt === null ? "just now" : timeAgo(conflict.changedAt)}
        , in another tab or by an agent. Your changes here aren’t saved yet.
      </span>
    </p>
    <div className="flex shrink-0 gap-2">
      <Button variant="outline" disabled={busy} onClick={onLoad}>
        Load the newer version
      </Button>
      <Button variant="destructive" disabled={busy} onClick={onOverwrite}>
        Overwrite with mine
      </Button>
    </div>
  </div>
);
