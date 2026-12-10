import type { ComponentProps, ReactNode } from "react";

const cx = (...classes: (string | false | null | undefined)[]) =>
  classes.filter(Boolean).join(" ");

const buttonVariants = {
  primary:
    "bg-neutral-900 text-white hover:bg-neutral-700 dark:bg-white dark:text-neutral-900 dark:hover:bg-neutral-200",
  secondary:
    "border border-neutral-300 hover:bg-neutral-100 dark:border-neutral-700 dark:hover:bg-neutral-800",
  ghost: "hover:bg-neutral-100 dark:hover:bg-neutral-800",
  danger:
    "text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950",
};

/** Button styles, also for links that look like buttons. */
export const buttonClass = (
  variant: keyof typeof buttonVariants = "secondary",
  className?: string
) =>
  cx(
    "inline-flex h-9 items-center justify-center gap-2 rounded-md px-3 text-sm font-medium transition-colors",
    "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-neutral-500",
    "disabled:pointer-events-none disabled:opacity-50",
    buttonVariants[variant],
    className
  );

export const Button = ({
  variant = "secondary",
  className,
  type = "button",
  ...props
}: ComponentProps<"button"> & { variant?: keyof typeof buttonVariants }) => (
  // oxlint-disable-next-line react/button-has-type -- callers pass "submit" where they need it
  <button type={type} className={buttonClass(variant, className)} {...props} />
);

const controlClass = cx(
  "w-full rounded-md border border-neutral-300 bg-transparent px-3 py-2 text-base sm:text-sm",
  "focus:border-neutral-500 focus:outline-none dark:border-neutral-700",
  "aria-invalid:border-red-500"
);

export const Input = ({ className, ...props }: ComponentProps<"input">) => (
  <input className={cx(controlClass, "h-9 py-0", className)} {...props} />
);

export const Textarea = ({
  className,
  ...props
}: ComponentProps<"textarea">) => (
  <textarea className={cx(controlClass, "min-h-24", className)} {...props} />
);

export const Select = ({ className, ...props }: ComponentProps<"select">) => (
  <select className={cx(controlClass, "h-9 py-0", className)} {...props} />
);

export const FieldShell = ({
  id,
  label,
  description,
  error,
  optional,
  children,
}: {
  id: string;
  label: string;
  description?: string;
  error?: string;
  optional?: boolean;
  children: ReactNode;
}) => (
  <div className="space-y-1.5">
    <label htmlFor={id} className="block text-sm font-medium">
      {label}
      {optional === true && (
        <span className="ml-1 font-normal text-neutral-500">(optional)</span>
      )}
    </label>
    {children}
    {description !== undefined && error === undefined && (
      <p className="text-xs text-neutral-500">{description}</p>
    )}
    {error !== undefined && (
      <p id={`${id}-error`} className="text-xs text-red-600 dark:text-red-400">
        {error}
      </p>
    )}
  </div>
);

export const PageHeader = ({
  title,
  description,
  actions,
}: {
  title: string;
  description?: ReactNode;
  actions?: ReactNode;
}) => (
  <header className="mb-6 flex flex-wrap items-start justify-between gap-4">
    <div className="min-w-0">
      <h1 className="text-xl font-semibold text-balance">{title}</h1>
      {description !== undefined && (
        <p className="mt-1 text-sm text-neutral-500">{description}</p>
      )}
    </div>
    {actions !== undefined && (
      <div className="flex shrink-0 gap-2">{actions}</div>
    )}
  </header>
);

export const Notice = ({
  tone = "neutral",
  children,
}: {
  tone?: "neutral" | "error";
  children: ReactNode;
}) => (
  <p
    role={tone === "error" ? "alert" : "status"}
    className={cx(
      "rounded-md px-3 py-2 text-sm",
      tone === "error"
        ? "bg-red-50 text-red-700 dark:bg-red-950 dark:text-red-300"
        : "bg-neutral-100 text-neutral-700 dark:bg-neutral-900 dark:text-neutral-300"
    )}
  >
    {children}
  </p>
);

export const List = ({ children }: { children: ReactNode }) => (
  <ul className="divide-y divide-neutral-200 rounded-lg border border-neutral-200 dark:divide-neutral-800 dark:border-neutral-800">
    {children}
  </ul>
);

export { cx };
