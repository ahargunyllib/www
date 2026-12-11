import { Skeleton } from "@www/ui/components/skeleton";

const ROWS = ["a", "b", "c", "d", "e"];

/** Rows the size of a loaded list, so nothing jumps when it arrives. */
export const ListSkeleton = () => (
  <div aria-busy className="divide-y border-y">
    {ROWS.map((row) => (
      <div key={row} className="flex flex-col gap-2 py-3.5">
        <Skeleton className="h-4 w-2/5" />
        <Skeleton className="h-3 w-1/4" />
      </div>
    ))}
  </div>
);

/** Labels and inputs the size of a loaded form. */
export const FormSkeleton = () => (
  <div aria-busy className="flex flex-col gap-6">
    {ROWS.slice(0, 4).map((row) => (
      <div key={row} className="flex flex-col gap-2">
        <Skeleton className="h-4 w-24" />
        <Skeleton className="h-9 w-full" />
      </div>
    ))}
  </div>
);
