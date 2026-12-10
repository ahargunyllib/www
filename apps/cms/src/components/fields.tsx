import type { Field } from "@www/contracts";
import { ArrowUp, Plus, X } from "lucide-react";
import { useState } from "react";
import type * as z from "zod";

import type { FieldIssues } from "@/lib/api";

import { MarkdownEditor } from "./markdown-editor";
import { Button, FieldShell, Input, Select, Textarea } from "./ui";

export type Values = Record<string, unknown>;

/** Form state for one record, validated with the same schema the api uses. */
export const useRecordForm = (schema: z.ZodType<Values>, initial: Values) => {
  const [values, setValues] = useState<Values>(initial);
  const [errors, setErrors] = useState<FieldIssues>({});

  const setField = (name: string, value: unknown) => {
    setValues((current) => ({ ...current, [name]: value }));
    setErrors((current) =>
      Object.fromEntries(
        Object.entries(current).filter(
          ([path]) => path !== name && !path.startsWith(`${name}.`)
        )
      )
    );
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

  return { values, errors, setErrors, setField, setValues, validate };
};

interface FieldInputProps {
  field: Field;
  value: unknown;
  error?: string;
  onChange: (value: unknown) => void;
  idPrefix?: string;
}

// An empty input means "no value": undefined for optional fields, null for nullable ones.
const fromText = (field: Field, text: string) => {
  if (text !== "") {
    return text;
  }
  if (field.nullable) {
    return null;
  }
  return field.optional ? undefined : "";
};

export const FieldInput = ({
  field,
  value,
  error,
  onChange,
  idPrefix = "field",
}: FieldInputProps) => {
  const id = `${idPrefix}-${field.name}`;
  const common = {
    id,
    "aria-invalid": error === undefined ? undefined : true,
    "aria-describedby": error === undefined ? undefined : `${id}-error`,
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
            onChange={(event) => {
              onChange(fromText(field, event.target.value));
            }}
          />
        );
      }
      case "markdown": {
        return <MarkdownEditor {...common} value={text} onChange={onChange} />;
      }
      case "select": {
        return (
          <Select
            {...common}
            value={text}
            onChange={(event) => {
              onChange(fromText(field, event.target.value));
            }}
          >
            {field.optional ? <option value="">—</option> : null}
            {field.options?.map((option) => (
              <option key={option} value={option}>
                {option}
              </option>
            ))}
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
    <FieldShell
      id={id}
      label={field.title}
      description={field.description}
      error={error}
      optional={field.optional}
    >
      {control}
    </FieldShell>
  );
};

const ListInput = ({
  id,
  items,
  onChange,
}: {
  id: string;
  items: string[];
  onChange: (items: string[]) => void;
}) => {
  const update = (index: number, item: string) => {
    onChange(items.map((current, i) => (i === index ? item : current)));
  };
  const remove = (index: number) => {
    onChange(items.filter((_, i) => i !== index));
  };
  const moveUp = (index: number) => {
    const previous = items[index - 1];
    const item = items[index];
    if (previous !== undefined && item !== undefined) {
      onChange(items.toSpliced(index - 1, 2, item, previous));
    }
  };

  return (
    <div className="space-y-2">
      {items.map((item, index) => (
        // Items can repeat and have no ids, so the position is the key.
        // oxlint-disable-next-line react/no-array-index-key
        <div key={index} className="flex gap-1.5">
          <Input
            id={index === 0 ? id : undefined}
            aria-label={`Item ${index + 1}`}
            value={item}
            onChange={(event) => {
              update(index, event.target.value);
            }}
          />
          <Button
            variant="ghost"
            aria-label={`Move item ${index + 1} up`}
            disabled={index === 0}
            onClick={() => {
              moveUp(index);
            }}
          >
            <ArrowUp className="size-4" />
          </Button>
          <Button
            variant="ghost"
            aria-label={`Remove item ${index + 1}`}
            onClick={() => {
              remove(index);
            }}
          >
            <X className="size-4" />
          </Button>
        </div>
      ))}
      <Button
        variant="ghost"
        className="text-neutral-600 dark:text-neutral-400"
        onClick={() => {
          onChange([...items, ""]);
        }}
      >
        <Plus className="size-4" /> Add item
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
  fields: Field[];
  values: Values;
  errors: FieldIssues;
  onChange: (name: string, value: unknown) => void;
  /** Where these values sit in the record, such as "meta" for a post's extra fields. */
  path?: string;
}) => (
  <div className="space-y-5">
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
  </div>
);
