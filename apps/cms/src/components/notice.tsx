import { cn } from "@www/ui/lib/utils";
import { CircleAlert } from "lucide-react";
import type { ReactNode } from "react";

/** A short message inline with the page: a hint, or an error with an icon. */
export const Notice = ({
  tone = "neutral",
  children,
}: {
  tone?: "neutral" | "error";
  children: ReactNode;
}) => (
  <p
    role={tone === "error" ? "alert" : "status"}
    className={cn(
      "flex items-start gap-2 rounded-lg px-3 py-2.5 text-sm leading-normal",
      tone === "error"
        ? "bg-destructive/10 text-destructive"
        : "bg-muted text-muted-foreground"
    )}
  >
    {tone === "error" && (
      <CircleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
    )}
    {children}
  </p>
);
