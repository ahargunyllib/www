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
import { useState } from "react";

import { BackArrow, backLinkClass, EditorForm } from "@/components/editor-form";
import { FieldInput, FieldList, useRecordForm } from "@/components/fields";
import type { Values } from "@/components/fields";
import { Notice } from "@/components/notice";
import { PageHeader, SectionLabel } from "@/components/page-header";
import { FormSkeleton } from "@/components/skeletons";
import { errorMessage, issuesFrom, orpc } from "@/lib/api";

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
    return (
      <div className="max-w-(--content-width)">
        <PageHeader back={<BackToPosts kind={kind} />} title="Loading…" />
        <FormSkeleton />
      </div>
    );
  }
  return <PostForm key={id} kind={kind} post={post.data} />;
};

const BackToPosts = ({ kind }: { kind: PostKind }) => (
  <Link to="/posts/$kind" params={{ kind }} className={backLinkClass}>
    <BackArrow /> {postKinds[kind].label}
  </Link>
);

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
        form.markSaved();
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

  const error = create.error ?? update.error ?? remove.error;
  const meta = isValues(form.values.meta) ? form.values.meta : {};

  const setField = (name: string, value: unknown) => {
    if (name === "slug") {
      setSlugFollowsTitle(false);
    }
    if (name === "title" && slugFollowsTitle) {
      form.setField("slug", slugify(textOf(value, "")));
    }
    form.setField(name, value);
  };

  return (
    <EditorForm
      back={<BackToPosts kind={kind} />}
      title={textOf(form.values.title, "Untitled post")}
      description={
        <span className="font-mono text-xs">
          /{postKinds[kind].path}/{textOf(form.values.slug, "…")}
        </span>
      }
      status={form.status}
      saving={create.isPending || update.isPending}
      onSubmit={() => {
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
      onDelete={
        id === undefined
          ? undefined
          : () => {
              remove.mutate({ id });
            }
      }
      deleting={remove.isPending}
      deleteTitle="Delete this post?"
      deleteHint="Deletes the post. Once published, its page goes away too."
    >
      {error && (
        <div className="mb-6">
          <Notice tone="error">{errorMessage(error)}</Notice>
        </div>
      )}
      <div className="grid gap-10 xl:grid-cols-[minmax(0,1fr)_19rem]">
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
        <aside className="flex flex-col gap-6 xl:border-l xl:pl-10">
          <SectionLabel>Details</SectionLabel>
          <FieldList
            fields={settingsFields}
            values={form.values}
            errors={form.errors}
            onChange={setField}
          />
          {metaFields.length > 0 && (
            <>
              <SectionLabel className="mt-4 border-t pt-6">
                {postKinds[kind].label}
              </SectionLabel>
              <FieldList
                fields={metaFields}
                values={meta}
                errors={form.errors}
                path="meta"
                onChange={(name, value) => {
                  setField("meta", { ...meta, [name]: value });
                }}
              />
            </>
          )}
        </aside>
      </div>
    </EditorForm>
  );
};

export const Route = createFileRoute("/posts/$kind/$id")({
  params: {
    parse: (params) => ({ kind: PostKind.parse(params.kind), id: params.id }),
  },
  component: PostPage,
});
