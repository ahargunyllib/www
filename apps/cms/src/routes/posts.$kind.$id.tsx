import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import {
  describeFields,
  emptyValue,
  PostInput,
  PostKind,
  postKinds,
} from "@www/contracts";
import type { Field, Post } from "@www/contracts";
import { ArrowLeft } from "lucide-react";
import { useState } from "react";

import { FieldInput, FieldList, useRecordForm } from "@/components/fields";
import type { Values } from "@/components/fields";
import { Button, Notice, PageHeader } from "@/components/ui";
import { errorMessage, issuesFrom, orpc } from "@/lib/api";
import { confirmAction } from "@/lib/confirm";

const PostPage = () => {
  const { kind, id } = Route.useParams();
  const post = useQuery({
    ...orpc.posts.get.queryOptions({ input: { id } }),
    enabled: id !== "new",
  });

  if (id === "new") {
    return <PostForm key="new" kind={kind} />;
  }
  if (post.error) {
    return <Notice tone="error">{errorMessage(post.error)}</Notice>;
  }
  if (!post.data) {
    return null;
  }
  return <PostForm key={id} kind={kind} post={post.data} />;
};

const NON_SLUG_CHARACTERS = /[^a-z0-9]+/gu;
const EDGE_DASHES = /^-+|-+$/gu;

const slugify = (title: string) =>
  title
    .toLowerCase()
    .normalize("NFKD")
    .replaceAll(NON_SLUG_CHARACTERS, "-")
    .replaceAll(EDGE_DASHES, "");

/** A form value as text, or the fallback when it is empty or not a string. */
const textOf = (value: unknown, fallback: string) =>
  typeof value === "string" && value !== "" ? value : fallback;

const isValues = (value: unknown): value is Values =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const today = () => new Date().toISOString().slice(0, 10);

const newPost = (kind: PostKind, metaFields: Field[]): Values => ({
  kind,
  slug: "",
  title: "",
  date: today(),
  tags: [],
  status: "draft",
  body: "",
  meta: Object.fromEntries(
    metaFields.map((field) => [field.name, emptyValue(field)])
  ),
});

const PostForm = ({ kind, post }: { kind: PostKind; post?: Post }) => {
  const schema = PostInput.options.find(
    (option) => option.shape.kind.value === kind
  );
  if (!schema) {
    throw new Error(`No schema for ${kind} posts`);
  }
  const settingsFields = describeFields(
    schema.omit({ kind: true, meta: true, body: true })
  );
  const [bodyField] = describeFields(schema.pick({ body: true }));
  const metaFields = describeFields(postKinds[kind].meta);

  const {
    id,
    updatedAt: _updatedAt,
    ...initial
  } = post ?? {
    id: undefined,
    updatedAt: undefined,
    ...newPost(kind, metaFields),
  };
  const form = useRecordForm(schema, initial);
  // A new post's slug follows its title until the slug is edited by hand.
  const [slugFollowsTitle, setSlugFollowsTitle] = useState(!post);
  const [saved, setSaved] = useState(false);

  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: orpc.key() });
  };

  const create = useMutation(
    orpc.posts.create.mutationOptions({
      onSuccess: (created) => {
        refresh();
        void navigate({
          to: "/posts/$kind/$id",
          params: { kind, id: created.id },
          replace: true,
        });
      },
      onError: (error) => {
        form.setErrors(issuesFrom(error));
      },
    })
  );
  const update = useMutation(
    orpc.posts.update.mutationOptions({
      onSuccess: () => {
        setSaved(true);
        refresh();
      },
      onError: (error) => {
        form.setErrors(issuesFrom(error));
      },
    })
  );
  const remove = useMutation(
    orpc.posts.remove.mutationOptions({
      onSuccess: () => {
        refresh();
        void navigate({ to: "/posts/$kind", params: { kind } });
      },
    })
  );

  const saving = create.isPending || update.isPending;
  const error = create.error ?? update.error ?? remove.error;
  const meta = isValues(form.values.meta) ? form.values.meta : {};

  const setField = (name: string, value: unknown) => {
    setSaved(false);
    if (name === "slug") {
      setSlugFollowsTitle(false);
    }
    if (name === "title" && slugFollowsTitle) {
      form.setField("slug", slugify(textOf(value, "")));
    }
    form.setField(name, value);
  };

  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        setSaved(false);
        const values = form.validate();
        if (values === null) {
          return;
        }
        // The form schema is one of PostInput's options, so this always passes.
        const data = PostInput.parse(values);
        if (id === undefined) {
          create.mutate(data);
        } else {
          update.mutate({ id, post: data });
        }
      }}
    >
      <Link
        to="/posts/$kind"
        params={{ kind }}
        className="mb-3 inline-flex items-center gap-1 text-sm text-neutral-500 hover:text-neutral-900 dark:hover:text-neutral-100"
      >
        <ArrowLeft className="size-4" /> {postKinds[kind].label}
      </Link>
      <PageHeader
        title={textOf(form.values.title, "Untitled post")}
        description={`/${postKinds[kind].path}/${textOf(form.values.slug, "…")}`}
        actions={
          <>
            {id !== undefined && (
              <Button
                variant="danger"
                disabled={remove.isPending}
                onClick={() => {
                  if (
                    confirmAction("Delete this post? This can't be undone.")
                  ) {
                    remove.mutate({ id });
                  }
                }}
              >
                Delete
              </Button>
            )}
            <Button type="submit" variant="primary" disabled={saving}>
              {saving ? "Saving…" : "Save"}
            </Button>
          </>
        }
      />
      <div className="mb-5 space-y-2">
        {error && <Notice tone="error">{errorMessage(error)}</Notice>}
        {saved && <Notice>Saved. Publish to put it on the site.</Notice>}
      </div>
      <div className="grid gap-8 xl:grid-cols-[minmax(0,1fr)_20rem]">
        {bodyField && (
          <FieldInput
            field={bodyField}
            value={form.values.body}
            error={form.errors.body}
            onChange={(value) => {
              setField("body", value);
            }}
          />
        )}
        <aside className="space-y-5">
          <FieldList
            fields={settingsFields}
            values={form.values}
            errors={form.errors}
            onChange={setField}
          />
          <FieldList
            fields={metaFields}
            values={meta}
            errors={form.errors}
            path="meta"
            onChange={(name, value) => {
              setField("meta", { ...meta, [name]: value });
            }}
          />
        </aside>
      </div>
    </form>
  );
};

export const Route = createFileRoute("/posts/$kind/$id")({
  params: {
    parse: (params) => ({ kind: PostKind.parse(params.kind), id: params.id }),
  },
  component: PostPage,
});
