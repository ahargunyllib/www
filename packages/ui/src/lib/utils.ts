import { clsx } from "clsx";
import type { ClassValue } from "clsx";
import { extendTailwindMerge } from "tailwind-merge";

// The theme adds font sizes Tailwind doesn't have. Without this, tailwind-merge
// reads text-title as a color and drops it next to text-foreground.
const twMerge = extendTailwindMerge({
  extend: { theme: { text: ["display", "title", "heading"] } },
});

/** Joins class names and lets later Tailwind classes override earlier ones. */
export const cn = (...inputs: ClassValue[]) => twMerge(clsx(inputs));
