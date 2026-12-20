import { emptyValue } from "@www/contracts";
import type { Field as FieldInfo } from "@www/contracts";
import { Button } from "@www/ui/components/button";
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@www/ui/components/field";
import { Input } from "@www/ui/components/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@www/ui/components/select";
import { Skeleton } from "@www/ui/components/skeleton";
import { Switch } from "@www/ui/components/switch";
import { Textarea } from "@www/ui/components/textarea";
import { Plus, X } from "lucide-react";
import { lazy, Suspense, useEffect, useRef, useState } from "react";
import type * as z from "zod";

import type { FieldIssues } from "@/lib/api";

import { DragHandle, SortableList, useSortable } from "./sortable";

// Tiptap is most of the editor's weight; load it only on pages with a Markdown field.
const RichTextEditor = lazy(async () => {
  const module = await import("./rich-text-editor");
  return { default: module.RichTextEditor };
});

export type Values = Record<string, unknown>;

export type SaveStatus = "clean" | "dirty" | "saved";

/**
 * Form state for one record, validated with the same schema the api uses.
 *
 * Edits are counted, so a save that finishes after another edit doesn't mark that edit saved:
 * take `startSave()` when a save begins and pass it to `markSaved` when it succeeds.
 */
export const useRecordForm = (schema: z.ZodType<Values>, initial: Values) => {
  const [values, setValues] = useState<Values>(initial);
  const [errors, setErrors] = useState<FieldIssues>({});
  // "saved" lasts until the next edit, so the header can say the save went through.
  const [status, setStatus] = useState<SaveStatus>("clean");
  const version = useRef(0);
  const savedVersion = useRef(0);

  const edit = (next: (current: Values) => Values) => {
    version.current += 1;
    setStatus("dirty");
    setValues(next);
  };

  const setField = (name: string, value: unknown) => {
    edit((current) => ({ ...current, [name]: value }));
    setErrors((current) =>
      Object.fromEntries(
        Object.entries(current).filter(
          ([path]) => path !== name && !path.startsWith(`${name}.`)
        )
      )
    );
  };

  /** Replaces every value as an edit, such as when loading an earlier version. */
  const load = (next: Values) => {
    edit(() => next);
    setErrors({});
  };

  /** Starts over from values that are already saved, such as a newer version from the api. */
  const reset = (next: Values) => {
    version.current += 1;
    savedVersion.current = version.current;
    setValues(next);
    setErrors({});
    setStatus("clean");
  };

  /** The parsed record, or null after showing what to fix. */
  const validate = () => {
    const result = schema.safeParse(values);
    if (result.success) {
      setErrors({});
      return result.data;
    }
    setErrors(
      Object.fromEntries(
        result.error.issues
          .toReversed()
          .map((issue) => [issue.path.join("."), issue.message])
      )
    );
    return null;
  };

  const startSave = () => version.current;

  const markSaved = (saved: number) => {
    savedVersion.current = Math.max(savedVersion.current, saved);
    if (saved === version.current) {
      setStatus("saved");
    }
  };

  /** Read when leaving the page, so it's current even right after a save. */
  const isDirty = () => version.current !== savedVersion.current;

  return {
    values,
    errors,
    setErrors,
    setField,
    load,
    reset,
    validate,
    status,
    startSave,
    markSaved,
    isDirty,
  };
};

export type RecordForm = ReturnType<typeof useRecordForm>;

const TIME_ZONE = Intl.DateTimeFormat().resolvedOptions().timeZone;

/** An ISO time as the value of a datetime-local input, in this browser's time zone. */
const toLocalInput = (iso: string) => {
  const time = new Date(iso);
  if (iso === "" || Number.isNaN(time.getTime())) {
    return "";
  }
  return new Date(time.getTime() - time.getTimezoneOffset() * 60_000)
    .toISOString()
    .slice(0, 16);
};

interface FieldInputProps {
  field: FieldInfo;
  value: unknown;
  error?: string;
  onChange: (value: unknown) => void;
  idPrefix?: string;
}

// An empty input means "no value": undefined for optional fields, null for nullable ones.
const fromText = (field: FieldInfo, text: string) => {
  if (text !== "") {
    return text;
  }
  if (field.nullable) {
    return null;
  }
  return field.optional ? undefined : "";
};

// Base UI's Select clears with a null value, which this item stands for.
const NONE = { value: null, label: "None" };

export const FieldInput = ({
  field,
  value,
  error,
  onChange,
  idPrefix = "field",
}: FieldInputProps) => {
  const id = `${idPrefix}-${field.name}`;
  const invalid = error !== undefined;
  const common = {
    id,
    "aria-invalid": invalid ? true : undefined,
    "aria-describedby": invalid ? `${id}-error` : undefined,
  };
  const text =
    typeof value === "string" || typeof value === "number" ? String(value) : "";

  const control = (() => {
    switch (field.widget) {
      case "textarea": {
        return (
          <Textarea
            {...common}
            value={text}
            rows={3}
            className="leading-relaxed"
            onChange={(event) => {
              onChange(fromText(field, event.target.value));
            }}
          />
        );
      }
      case "markdown": {
        return (
          <Suspense
            fallback={
              <Skeleton className="min-h-[calc(60vh+2.75rem)] rounded-lg" />
            }
          >
            <RichTextEditor {...common} value={text} onChange={onChange} />
          </Suspense>
        );
      }
      case "select": {
        const items = [
          ...(field.optional ? [NONE] : []),
          ...(field.options ?? []).map((option) => ({
            value: option,
            label: option,
          })),
        ];
        return (
          <Select
            items={items}
            value={text === "" ? null : text}
            onValueChange={(next) => {
              onChange(fromText(field, typeof next === "string" ? next : ""));
            }}
          >
            <SelectTrigger {...common} className="w-full">
              <SelectValue placeholder="None" />
            </SelectTrigger>
            <SelectContent>
              {items.map((item) => (
                <SelectItem key={item.label} value={item.value}>
                  {item.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        );
      }
      case "number": {
        return (
          <Input
            {...common}
            type="number"
            inputMode="numeric"
            value={text}
            onChange={(event) => {
              onChange(
                event.target.value === ""
                  ? undefined
                  : Number(event.target.value)
              );
            }}
          />
        );
      }
      case "list": {
        return (
          <ListInput
            id={id}
            label={field.title}
            items={
              Array.isArray(value)
                ? value.filter(
                    (item): item is string => typeof item === "string"
                  )
                : []
            }
            onChange={onChange}
          />
        );
      }
      case "switch": {
        return (
          <Switch
            {...common}
            checked={value === true}
            onCheckedChange={(checked) => {
              // Off is the field's empty value, so records that never set it look the same.
              onChange(checked ? true : emptyValue(field));
            }}
          />
        );
      }
      case "datetime": {
        return (
          <Input
            {...common}
            type="datetime-local"
            value={toLocalInput(text)}
            onChange={(event) => {
              const local = event.target.value;
              onChange(
                local === ""
                  ? fromText(field, "")
                  : new Date(local).toISOString()
              );
            }}
          />
        );
      }
      case "text":
      case "url":
      case "email":
      case "month":
      case "date": {
        return (
          <Input
            {...common}
            type={field.widget}
            value={text}
            onChange={(event) => {
              onChange(fromText(field, event.target.value));
            }}
          />
        );
      }
      default: {
        const widget: never = field.widget;
        throw new Error(`Unknown widget: ${String(widget)}`);
      }
    }
  })();

  return (
    <Field data-invalid={invalid ? true : undefined}>
      <FieldLabel htmlFor={id} className="justify-between">
        {field.title}
        {field.optional && field.widget !== "switch" && (
          <span className="text-faint text-xs font-normal">Optional</span>
        )}
      </FieldLabel>
      {control}
      {invalid ? (
        <FieldError id={`${id}-error`}>{error}</FieldError>
      ) : (
        (field.description !== undefined || field.widget === "datetime") && (
          <FieldDescription className="text-xs">
            {field.description}
            {field.widget === "datetime" && ` In your time zone, ${TIME_ZONE}.`}
          </FieldDescription>
        )
      )}
    </Field>
  );
};

const LIST_ITEM = "list-item";

let nextKey = 0;
const newKey = () => {
  nextKey += 1;
  return `item-${nextKey}`;
};

const ListRow = ({
  rowKey,
  index,
  count,
  id,
  label,
  item,
  onMove,
  onChange,
  onEnter,
  onRemove,
}: {
  rowKey: string;
  index: number;
  count: number;
  id: string;
  label: string;
  item: string;
  onMove: (from: number, to: number) => void;
  onChange: (item: string) => void;
  onEnter: () => void;
  onRemove: () => void;
}) => {
  const { row, handle, isDragging } = useSortable({
    type: `${LIST_ITEM}-${id}`,
    index,
    onMove,
  });
  return (
    <div
      ref={row}
      data-key={rowKey}
      className="flex items-center gap-1 data-[dragging=true]:opacity-40"
      data-dragging={isDragging}
    >
      <DragHandle
        ref={handle}
        label={`${label} ${index + 1}`}
        index={index}
        count={count}
        onMove={onMove}
      />
      <Input
        id={index === 0 ? id : undefined}
        aria-label={`${label} ${index + 1}`}
        value={item}
        onChange={(event) => {
          onChange(event.target.value);
        }}
        onKeyDown={(event) => {
          // Enter adds the next item instead of submitting the form.
          if (event.key === "Enter" && !event.nativeEvent.isComposing) {
            event.preventDefault();
            onEnter();
          }
        }}
      />
      <Button
        variant="ghost"
        size="icon"
        aria-label={`Remove ${label.toLowerCase()} ${index + 1}`}
        className="text-faint"
        onClick={onRemove}
      >
        <X />
      </Button>
    </div>
  );
};

/** A list of short texts, such as tags: drag to reorder, Enter to add the next. */
const ListInput = ({
  id,
  label,
  items,
  onChange,
}: {
  id: string;
  label: string;
  items: string[];
  onChange: (items: string[]) => void;
}) => {
  const list = useRef<HTMLDivElement>(null);
  // Items can repeat, so each row gets its own key that moves with it.
  const [keys, setKeys] = useState(() => items.map(newKey));
  const rowKeys =
    keys.length === items.length
      ? keys
      : items.map((_, i) => keys[i] ?? newKey());
  // The row to focus once the list re-renders, such as one just added.
  const focusKey = useRef<string | null>(null);

  useEffect(() => {
    if (focusKey.current !== null) {
      list.current
        ?.querySelector<HTMLInputElement>(
          `[data-key="${focusKey.current}"] input`
        )
        ?.focus();
      focusKey.current = null;
    }
  });

  const insertAfter = (index: number) => {
    const key = newKey();
    focusKey.current = key;
    setKeys(rowKeys.toSpliced(index + 1, 0, key));
    onChange(items.toSpliced(index + 1, 0, ""));
  };
  const remove = (index: number) => {
    setKeys(rowKeys.toSpliced(index, 1));
    onChange(items.toSpliced(index, 1));
  };
  const move = (from: number, to: number) => {
    const item = items[from];
    const key = rowKeys[from];
    if (item === undefined || key === undefined) {
      return;
    }
    setKeys(rowKeys.toSpliced(from, 1).toSpliced(to, 0, key));
    onChange(items.toSpliced(from, 1).toSpliced(to, 0, item));
  };

  return (
    <div ref={list} className="flex flex-col gap-2">
      <SortableList>
        {items.map((item, index) => {
          const key = rowKeys[index] ?? String(index);
          return (
            <ListRow
              key={key}
              rowKey={key}
              index={index}
              count={items.length}
              id={id}
              label={label}
              item={item}
              onMove={move}
              onChange={(next) => {
                onChange(
                  items.map((current, i) => (i === index ? next : current))
                );
              }}
              onEnter={() => {
                insertAfter(index);
              }}
              onRemove={() => {
                remove(index);
              }}
            />
          );
        })}
      </SortableList>
      <Button
        variant="ghost"
        className="text-muted-foreground self-start"
        onClick={() => {
          insertAfter(items.length - 1);
        }}
      >
        <Plus /> Add item
      </Button>
    </div>
  );
};

/** The first error for a field or anything inside it, such as one item of a list. */
const errorFor = (errors: FieldIssues, path: string) =>
  errors[path] ??
  Object.entries(errors).find(([key]) => key.startsWith(`${path}.`))?.[1];

export const FieldList = ({
  fields,
  values,
  errors,
  onChange,
  path,
}: {
  fields: FieldInfo[];
  values: Values;
  errors: FieldIssues;
  onChange: (name: string, value: unknown) => void;
  /** Where these values sit in the record, such as "meta" for a post's extra fields. */
  path?: string;
}) => (
  <FieldGroup className="gap-6">
    {fields.map((field) => (
      <FieldInput
        key={field.name}
        field={field}
        value={values[field.name]}
        error={errorFor(
          errors,
          path === undefined ? field.name : `${path}.${field.name}`
        )}
        onChange={(value) => {
          onChange(field.name, value);
        }}
        idPrefix={path}
      />
    ))}
  </FieldGroup>
);
