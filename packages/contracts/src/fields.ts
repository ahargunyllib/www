import type * as z from "zod";

// Turns a content schema into the list of form fields the CMS renders.

export type FieldWidget =
  | "text"
  | "textarea"
  | "markdown"
  | "url"
  | "email"
  | "month"
  | "date"
  | "datetime"
  | "number"
  | "select"
  | "list"
  | "switch";

export interface Field {
  name: string;
  title: string;
  description?: string;
  widget: FieldWidget;
  /** The field may be left empty: it is optional or nullable. */
  optional: boolean;
  /** Set when the value is `null` rather than missing while empty. */
  nullable: boolean;
  options?: readonly string[];
}

interface Meta {
  title?: string;
  description?: string;
  widget?: FieldWidget;
}

interface Def {
  type: string;
  innerType?: z.ZodType;
  format?: string;
  entries?: Record<string, string>;
  shape?: Record<string, z.ZodType>;
  element?: z.ZodType;
}

// zod keeps each type's settings on `def`, with a different shape per type; Def lists the parts
// read here.
// oxlint-disable-next-line typescript/no-unsafe-type-assertion
const defOf = (schema: z.ZodType) => (schema as unknown as { def: Def }).def;

const metaOf = (schema: z.ZodType): Meta =>
  (schema.meta() as Meta | undefined) ?? {};

const inferWidget = (def: Def): FieldWidget => {
  switch (def.type) {
    case "number": {
      return "number";
    }
    case "boolean": {
      return "switch";
    }
    case "enum": {
      return "select";
    }
    case "array": {
      return "list";
    }
    case "string": {
      if (def.format === "url") {
        return "url";
      }
      if (def.format === "email") {
        return "email";
      }
      return "text";
    }
    default: {
      throw new Error(`The CMS has no form field for a "${def.type}" value`);
    }
  }
};

/** A field's own title, from its metadata or a wrapped schema's. */
const describeTitle = (schema: z.ZodType): string | undefined => {
  const { title } = metaOf(schema);
  const def = defOf(schema);
  if (title !== undefined || !isWrapper(def) || def.innerType === undefined) {
    return title;
  }
  return describeTitle(def.innerType);
};

const describeField = (name: string, schema: z.ZodType): Field => {
  let meta = metaOf(schema);
  let optional = false;
  let nullable = false;
  let current = schema;
  let def = defOf(current);

  while (isWrapper(def) && def.innerType) {
    optional ||= def.type !== "default";
    nullable ||= def.type === "nullable";
    current = def.innerType;
    def = defOf(current);
    // The outer schema's metadata wins over the inner one's.
    const inner = metaOf(current);
    meta = {
      title: meta.title ?? inner.title,
      description: meta.description ?? inner.description,
      widget: meta.widget ?? inner.widget,
    };
  }

  return {
    name,
    title: meta.title ?? name,
    description: meta.description,
    widget: meta.widget ?? inferWidget(def),
    optional,
    nullable,
    options:
      def.type === "enum" && def.entries
        ? Object.values(def.entries)
        : undefined,
  };
};

export const describeFields = (
  schema: z.ZodObject<Record<string, z.ZodType>>
): Field[] =>
  Object.entries(schema.shape).map(([name, field]) =>
    describeField(name, field)
  );

const isWrapper = (def: Def) =>
  def.type === "optional" || def.type === "nullable" || def.type === "default";

/** The child a path key leads to: an object's field or an array's item. */
const childOf = (schema: z.ZodType, key: PropertyKey) => {
  let def = defOf(schema);
  while (isWrapper(def) && def.innerType) {
    def = defOf(def.innerType);
  }
  if (def.type === "object") {
    return def.shape?.[String(key)];
  }
  return def.type === "array" ? def.element : undefined;
};

/** The label of the field a validation path points into, such as "GitHub URL" for `githubUrl`. */
export const fieldTitle = (
  schema: z.ZodType,
  path: readonly PropertyKey[]
): string | undefined => {
  let current = schema;
  let title: string | undefined;
  for (const key of path) {
    const child = childOf(current, key);
    if (child === undefined) {
      break;
    }
    current = child;
    if (typeof key === "string") {
      title = describeTitle(current) ?? title;
    }
  }
  return title;
};

/** The empty value a new record starts with, for each field. */
export const emptyValue = (field: Field): unknown => {
  if (field.widget === "list") {
    return [];
  }
  if (field.widget === "switch") {
    return field.optional ? undefined : false;
  }
  if (field.widget === "select") {
    return field.optional ? undefined : field.options?.[0];
  }
  if (field.nullable) {
    return null;
  }
  if (field.optional || field.widget === "number") {
    return undefined;
  }
  return "";
};
