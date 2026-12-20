import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import {
  describeFields,
  emptyValue,
  PostInput,
  PostKind,
  postKinds,
} from "@www/contracts";
import type { ConflictData, Field, Post } from "@www/contracts";
import { Skeleton } from "@www/ui/components/skeleton";
import { Toggle } from "@www/ui/components/toggle";
import { Copy, Eye } from "lucide-react";
import { lazy, Suspense, useEffect, useEffectEvent, useState } from "react";
import { toast } from "sonner";

import { ConflictNotice } from "@/components/conflict-notice";
import { BackArrow, backLinkClass, EditorForm } from "@/components/editor-form";
import { FieldInput, FieldList, useRecordForm } from "@/components/fields";
import type { RecordForm, Values } from "@/components/fields";
import { HistoryButton, titlesOf } from "@/components/history-sheet";
import { MoreMenu } from "@/components/more-menu";
import { Notice } from "@/components/notice";
import { PageHeader, SectionLabel } from "@/components/page-header";
import { FormSkeleton } from "@/components/skeletons";
import { conflictFrom, errorMessage, issuesFrom, orpc } from "@/lib/api";

// Markdown rendering is only needed once the preview opens.
const PostPreview = lazy(async () => {
  const module = await import("@/components/post-preview");
  return { default: module.PostPreview };
});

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

const stringsOf = (value: unknown) =>
  Array.isArray(value)
    ? value.filter((item): item is string => typeof item === "string")
    : [];

const isValues = (value: unknown): value is Values =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const today = () => new Date().toISOString().slice(0, 10);

const MORNING_HOUR = 9;

/** Tomorrow at 9:00 here: where a newly scheduled post starts. */
const tomorrowMorning = () => {
  const time = new Date();
  time.setDate(time.getDate() + 1);
  time.setHours(MORNING_HOUR, 0, 0, 0);
  return time.toISOString();
};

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

/** Drafts save themselves this long after the last edit. */
const AUTOSAVE_AFTER_MS = 2000;

/** Saves `draft` once it has stayed the same for a moment. Null means there's nothing to save. */
const useAutosave = (
  draft: PostInput | null,
  save: (draft: PostInput) => void
) => {
  const key = draft === null ? null : JSON.stringify(draft);
  const saveDraft = useEffectEvent(() => {
    if (draft !== null) {
      save(draft);
    }
  });
  useEffect(() => {
    const timer =
      key === null ? undefined : setTimeout(saveDraft, AUTOSAVE_AFTER_MS);
    return () => {
      clearTimeout(timer);
    };
  }, [key]);
};

const PostActions = ({
  kind,
  id,
  form,
  fieldTitles,
  previewing,
  onPreviewChange,
}: {
  kind: PostKind;
  id: string | undefined;
  form: RecordForm;
  fieldTitles: Record<string, string>;
  previewing: boolean;
  onPreviewChange: (previewing: boolean) => void;
}) => {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const duplicate = useMutation(
    orpc.posts.duplicate.mutationOptions({
      onSuccess: (copy) => {
        void queryClient.invalidateQueries({ queryKey: orpc.posts.key() });
        toast.success("Duplicated as a draft. You’re editing the copy.");
        void navigate({
          to: "/posts/$kind/$id",
          params: { kind, id: copy.id },
        });
      },
      onError: (error) => {
        toast.error(errorMessage(error));
      },
    })
  );

  return (
    <>
      <Toggle
        variant="outline"
        size="lg"
        pressed={previewing}
        onPressedChange={onPreviewChange}
      >
        <Eye /> Preview
      </Toggle>
      {id !== undefined && (
        <>
          <HistoryButton
            record={{ type: "post", kind, id }}
            current={form.values}
            fieldTitles={fieldTitles}
            onLoad={(revision) => {
              form.load(revision.data);
              toast.success("Loaded the earlier version. Save to keep it.");
            }}
          />
          <MoreMenu
            label={textOf(form.values.title, "this post")}
            items={[
              {
                label: "Duplicate",
                icon: <Copy />,
                disabled: duplicate.isPending,
                onSelect: () => {
                  duplicate.mutate({ id });
                },
              },
            ]}
          />
        </>
      )}
    </>
  );
};

/** The body: the editor, or the post as the site shows it. */
const PostBody = ({
  form,
  bodyField,
  previewing,
  onChange,
}: {
  form: RecordForm;
  bodyField: Field | undefined;
  previewing: boolean;
  onChange: (name: string, value: unknown) => void;
}) => (
  <div className="min-w-0">
    {previewing && (
      <Suspense fallback={<Skeleton className="min-h-[60vh] rounded-lg" />}>
        <PostPreview
          title={textOf(form.values.title, "")}
          date={textOf(form.values.date, today())}
          tags={stringsOf(form.values.tags)}
          body={textOf(form.values.body, "")}
        />
      </Suspense>
    )}
    {/* Hidden rather than unmounted while previewing, so the editor keeps its undo history. */}
    {bodyField && (
      <div className={previewing ? "hidden" : undefined}>
        <FieldInput
          field={bodyField}
          value={form.values.body}
          error={form.errors.body}
          onChange={(value) => {
            onChange("body", value);
          }}
        />
      </div>
    )}
  </div>
);

/** The fields beside the body: the common ones, then the ones for this kind of post. */
const PostDetails = ({
  kind,
  form,
  settingsFields,
  metaFields,
  onChange,
}: {
  kind: PostKind;
  form: RecordForm;
  settingsFields: Field[];
  metaFields: Field[];
  onChange: (name: string, value: unknown) => void;
}) => {
  const meta = isValues(form.values.meta) ? form.values.meta : {};
  const scheduled = form.values.status === "scheduled";
  return (
    <aside className="flex flex-col gap-6 xl:border-l xl:pl-10">
      <SectionLabel>Details</SectionLabel>
      <FieldList
        fields={settingsFields.filter(
          (field) => field.name !== "publishAt" || scheduled
        )}
        values={form.values}
        errors={form.errors}
        onChange={onChange}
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
              onChange("meta", { ...meta, [name]: value });
            }}
          />
        </>
      )}
    </aside>
  );
};

/** The form fields of one kind of post, in the groups the editor shows them. */
const postFields = (kind: PostKind) => {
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
  const fieldTitles = {
    ...titlesOf([...settingsFields, ...(bodyField ? [bodyField] : [])]),
    meta: `${postKinds[kind].label} details`,
  };
  return { settingsFields, bodyField, metaFields, fieldTitles };
};

/** What the form starts from: the saved post, or an empty one. */
const startingPoint = (kind: PostKind, metaFields: Field[], post?: Post) => {
  if (!post) {
    return {
      id: undefined,
      updatedAt: undefined,
      initial: newPost(kind, metaFields),
    };
  }
  const { id, updatedAt, ...initial } = post;
  return { id, updatedAt, initial };
};

const PostForm = ({ kind, post }: { kind: PostKind; post?: Post }) => {
  const { settingsFields, bodyField, metaFields, fieldTitles } =
    postFields(kind);
  const {
    id,
    updatedAt: initialUpdatedAt,
    initial,
  } = startingPoint(kind, metaFields, post);
  // The whole union, so its rules across fields, such as a scheduled post needing a time, apply.
  const form = useRecordForm(PostInput, initial);
  // A new post's slug follows its title until the slug is edited by hand.
  const [slugFollowsTitle, setSlugFollowsTitle] = useState(!post);
  // The version this form's edits build on, sent with each save.
  const [updatedAt, setUpdatedAt] = useState(initialUpdatedAt);
  // The status as saved, which decides whether edits save themselves.
  const [savedStatus, setSavedStatus] = useState(post?.status);
  const [conflict, setConflict] = useState<ConflictData | null>(null);
  const [previewing, setPreviewing] = useState(false);

  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const create = useMutation(
    orpc.posts.create.mutationOptions({
      onError: (error) => {
        form.setErrors(issuesFrom(error));
      },
    })
  );
  const update = useMutation(
    orpc.posts.update.mutationOptions({
      onSuccess: (saved) => {
        // Drafts save often and aren't on the site, so they leave the publish status alone.
        const touchesSite = saved.status !== "draft" || savedStatus !== "draft";
        setUpdatedAt(saved.updatedAt);
        setSavedStatus(saved.status);
        setConflict(null);
        void queryClient.invalidateQueries({
          queryKey: touchesSite ? orpc.key() : orpc.posts.key(),
        });
        void queryClient.invalidateQueries({ queryKey: orpc.revisions.key() });
      },
      onError: (error) => {
        const changed = conflictFrom(error);
        if (changed) {
          setConflict(changed);
          return;
        }
        form.setErrors(issuesFrom(error));
      },
    })
  );
  const remove = useMutation(
    orpc.posts.remove.mutationOptions({
      onSuccess: () => {
        // The post is gone, so its unsaved edits are too.
        form.reset(form.values);
        void queryClient.invalidateQueries({ queryKey: orpc.key() });
        toast.success("Deleted. Find it under Recently deleted to restore it.");
        void navigate({ to: "/posts/$kind", params: { kind } });
      },
    })
  );

  const error =
    create.error ?? (conflict ? null : update.error) ?? remove.error;

  /** `expectedUpdatedAt` is the version the edit started from, undefined for a new post. */
  const save = (
    data: PostInput,
    expectedUpdatedAt: number | null | undefined
  ) => {
    const version = form.startSave();
    if (id === undefined) {
      create.mutate(data, {
        onSuccess: (created) => {
          form.markSaved(version);
          void queryClient.invalidateQueries({ queryKey: orpc.key() });
          void navigate({
            to: "/posts/$kind/$id",
            params: { kind, id: created.id },
            replace: true,
          });
        },
      });
      return;
    }
    update.mutate(
      { id, post: data, expectedUpdatedAt: expectedUpdatedAt ?? null },
      {
        onSuccess: () => {
          form.markSaved(version);
        },
      }
    );
  };

  const submit = (expectedUpdatedAt: number | null | undefined) => {
    if (form.validate() !== null) {
      // validate() just passed with PostInput, so this does too.
      save(PostInput.parse(form.values), expectedUpdatedAt);
    }
  };

  const loadNewer = async () => {
    if (id === undefined) {
      return;
    }
    const {
      id: _id,
      updatedAt: fresh,
      ...values
    } = await queryClient.query({
      ...orpc.posts.get.queryOptions({ input: { id } }),
      staleTime: 0,
    });
    form.reset(values);
    setUpdatedAt(fresh);
    setSavedStatus(values.status);
    setConflict(null);
  };

  // A saved draft that stays a draft saves itself shortly after each edit. Publishing,
  // scheduling, and first saves stay explicit.
  const autosaves =
    id !== undefined &&
    savedStatus === "draft" &&
    form.values.status === "draft" &&
    conflict === null;
  const parsed = PostInput.safeParse(form.values);
  const draft =
    autosaves && form.status === "dirty" && parsed.success ? parsed.data : null;
  useAutosave(update.isPending ? null : draft, (data) => {
    save(data, updatedAt);
  });

  const setField = (name: string, value: unknown) => {
    if (name === "slug") {
      setSlugFollowsTitle(false);
    }
    if (name === "title" && slugFollowsTitle) {
      form.setField("slug", slugify(textOf(value, "")));
    }
    if (name === "status") {
      // A time only means something for a scheduled post.
      form.setField(
        "publishAt",
        value === "scheduled"
          ? (form.values.publishAt ?? tomorrowMorning())
          : undefined
      );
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
      dirtyText={draft === null ? undefined : "Saving draft…"}
      isDirty={form.isDirty}
      saving={create.isPending || update.isPending}
      actions={
        <PostActions
          kind={kind}
          id={id}
          form={form}
          fieldTitles={fieldTitles}
          previewing={previewing}
          onPreviewChange={setPreviewing}
        />
      }
      onSubmit={() => {
        submit(updatedAt);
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
      deleteHint="Deletes the post. Once published, its page goes away too. You can restore it from Recently deleted."
    >
      {(conflict ?? error) && (
        <div className="mb-6 flex flex-col gap-3">
          {conflict && (
            <ConflictNotice
              conflict={conflict}
              busy={update.isPending}
              onLoad={() => {
                void loadNewer();
              }}
              onOverwrite={() => {
                // Saves over the version the conflict reported, and fails again if it changed since.
                submit(conflict.changedAt);
              }}
            />
          )}
          {error && <Notice tone="error">{errorMessage(error)}</Notice>}
        </div>
      )}
      <div className="grid gap-10 xl:grid-cols-[minmax(0,1fr)_19rem]">
        <PostBody
          form={form}
          bodyField={bodyField}
          previewing={previewing}
          onChange={setField}
        />
        <PostDetails
          kind={kind}
          form={form}
          settingsFields={settingsFields}
          metaFields={metaFields}
          onChange={setField}
        />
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
