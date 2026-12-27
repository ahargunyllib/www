import { cn } from "@www/ui/lib/utils";
import type { ReactNode } from "react";

export const PageHeader = ({
  title,
  description,
  back,
  actions,
  sticky = false,
}: {
  title: string;
  description?: ReactNode;
  /** A link back to the parent page, shown above the title. */
  back?: ReactNode;
  actions?: ReactNode;
  /** Keeps the header, and so its actions, in view while the page scrolls. */
  sticky?: boolean;
}) => (
  <header
    className={cn(
      "mb-8 flex flex-wrap items-end justify-between gap-x-6 gap-y-4 md:pt-10",
      // The shadow covers the focus rings of fields scrolling under it, which are wider than it is.
      sticky &&
        "md:bg-background md:sticky md:top-0 md:z-10 md:border-b md:pb-5 md:shadow-[-4px_0_var(--background),4px_0_var(--background)]"
    )}
  >
    <div className="min-w-0 grow basis-52">
      {back !== undefined && (
        <div className="mb-3 pointer-coarse:-mt-3 pointer-coarse:mb-0 pointer-coarse:[&_a]:py-3">
          {back}
        </div>
      )}
      <h1 className="text-title leading-tight font-medium text-balance break-words">
        {title}
      </h1>
      {description !== undefined && (
        <p className="text-muted-foreground mt-2 text-sm text-pretty">
          {description}
        </p>
      )}
    </div>
    {actions !== undefined && (
      <div className="flex shrink-0 items-center gap-2">{actions}</div>
    )}
  </header>
);

/** A gray label over a group, as the site labels its sections. */
export const SectionLabel = ({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) => (
  <h2 className={cn("text-muted-foreground text-sm", className)}>{children}</h2>
);

/** Rows separated by hairlines. */
export const List = ({ children }: { children: ReactNode }) => (
  <ul className="divide-y border-y">{children}</ul>
);
