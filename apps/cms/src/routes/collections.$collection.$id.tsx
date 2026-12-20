import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import {
  CollectionKey as CollectionKeySchema,
  collections,
  describeFields,
  emptyValue,
} from "@www/contracts";
import type { CollectionKey, ConflictData } from "@www/contracts";
import { Copy } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { ConflictNotice } from "@/components/conflict-notice";
import { BackArrow, backLinkClass, EditorForm } from "@/components/editor-form";
import { FieldList, useRecordForm } from "@/components/fields";
import type { Values } from "@/components/fields";
import { HistoryButton, titlesOf } from "@/components/history-sheet";
import { MoreMenu } from "@/components/more-menu";
import { Notice } from "@/components/notice";
import { PageHeader } from "@/components/page-header";
import { FormSkeleton } from "@/components/skeletons";
import { conflictFrom, errorMessage, issuesFrom, orpc } from "@/lib/api";

const BackToList = ({ collection }: { collection: CollectionKey }) => (
  <Link
    to="/collections/$collection"
    params={{ collection }}
    className={backLinkClass}
  >
    <BackArrow /> {collections[collection].label}
  </Link>
);

const EntryPage = () => {
  const { collection, id } = Route.useParams();
  const entries = useQuery(
    orpc.collections.list.queryOptions({ input: { collection } })
  );

  if (id === "new") {
    return <EntryForm key="new" collection={collection} />;
  }
  if (entries.error) {
    return <Notice tone="error">{errorMessage(entries.error)}</Notice>;
  }
  if (!entries.data) {
    return (
      <div className="max-w-(--content-width)">
        <PageHeader
          back={<BackToList collection={collection} />}
          title="Loading…"
        />
        <FormSkeleton />
      </div>
    );
  }
  const entry = entries.data.find((item) => item.id === id);
  if (!entry) {
    return (
      <div className="max-w-(--content-width)">
        <PageHeader
          back={<BackToList collection={collection} />}
          title="Entry not found"
        />
        <Notice>This entry was deleted, or the link is wrong.</Notice>
      </div>
    );
  }
  return (
    <EntryForm
      key={id}
      collection={collection}
      id={id}
      initial={entry.data}
      initialUpdatedAt={entry.updatedAt}
    />
  );
};

const EntryForm = ({
  collection,
  id,
  initial,
  initialUpdatedAt,
}: {
  collection: CollectionKey;
  id?: string;
  initial?: Values;
  initialUpdatedAt?: number;
}) => {
  const { label, schema, titleField } = collections[collection];
  const fields = describeFields(schema);
  const form = useRecordForm(
    schema,
    initial ??
      Object.fromEntries(fields.map((field) => [field.name, emptyValue(field)]))
  );
  // The version this form's edits build on, sent with each save.
  const [updatedAt, setUpdatedAt] = useState(initialUpdatedAt);
  const [conflict, setConflict] = useState<ConflictData | null>(null);
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: orpc.key() });
  };
  const backToList = () => {
    refresh();
    void navigate({ to: "/collections/$collection", params: { collection } });
  };

  const create = useMutation(
    orpc.collections.create.mutationOptions({
      onError: (error) => {
        form.setErrors(issuesFrom(error));
      },
    })
  );
  const update = useMutation(
    orpc.collections.update.mutationOptions({
      onSuccess: (saved) => {
        setUpdatedAt(saved.updatedAt);
        setConflict(null);
        refresh();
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
  const duplicate = useMutation(
    orpc.collections.duplicate.mutationOptions({
      onSuccess: (copy) => {
        refresh();
        toast.success("Duplicated. You’re editing the copy.");
        void navigate({
          to: "/collections/$collection/$id",
          params: { collection, id: copy.id },
        });
      },
      onError: (error) => {
        toast.error(errorMessage(error));
      },
    })
  );
  const remove = useMutation(
    orpc.collections.remove.mutationOptions({
      onSuccess: () => {
        // The entry is gone, so its unsaved edits are too.
        form.reset(form.values);
        toast.success("Deleted. Find it under Recently deleted to restore it.");
        backToList();
      },
    })
  );
  const error =
    create.error ?? (conflict ? null : update.error) ?? remove.error;
  const title =
    typeof initial?.[titleField] === "string" && initial[titleField] !== ""
      ? initial[titleField]
      : `New ${label.toLowerCase()} entry`;

  /** `expectedUpdatedAt` is the version the edit started from, undefined for a new entry. */
  const submit = (expectedUpdatedAt: number | null | undefined) => {
    const data = form.validate();
    if (!data) {
      return;
    }
    const version = form.startSave();
    const onSuccess = () => {
      form.markSaved(version);
    };
    if (id === undefined) {
      create.mutate(
        { collection, data },
        {
          onSuccess: () => {
            onSuccess();
            backToList();
          },
        }
      );
    } else {
      update.mutate(
        { collection, id, data, expectedUpdatedAt: expectedUpdatedAt ?? null },
        { onSuccess }
      );
    }
  };

  const loadNewer = async () => {
    if (id === undefined) {
      return;
    }
    const entries = await queryClient.query({
      ...orpc.collections.list.queryOptions({ input: { collection } }),
      staleTime: 0,
    });
    const fresh = entries.find((item) => item.id === id);
    if (fresh) {
      form.reset(fresh.data);
      setUpdatedAt(fresh.updatedAt);
    }
    setConflict(null);
  };

  return (
    <EditorForm
      className="max-w-(--content-width)"
      back={<BackToList collection={collection} />}
      title={title}
      status={form.status}
      isDirty={form.isDirty}
      saving={create.isPending || update.isPending}
      actions={
        id !== undefined && (
          <>
            <HistoryButton
              record={{ type: "entry", collection, id }}
              current={form.values}
              fieldTitles={titlesOf(fields)}
              onLoad={(revision) => {
                form.load(revision.data);
                toast.success("Loaded the earlier version. Save to keep it.");
              }}
            />
            <MoreMenu
              label={title}
              items={[
                {
                  label: "Duplicate",
                  icon: <Copy />,
                  disabled: duplicate.isPending,
                  onSelect: () => {
                    duplicate.mutate({ collection, id });
                  },
                },
              ]}
            />
          </>
        )
      }
      onSubmit={() => {
        submit(updatedAt);
      }}
      onDelete={
        id === undefined
          ? undefined
          : () => {
              remove.mutate({ collection, id });
            }
      }
      deleting={remove.isPending}
      deleteTitle={`Delete “${title}”?`}
      deleteHint="Removes this entry from the list and, once published, from the site. You can restore it from Recently deleted."
    >
      <div className="flex flex-col gap-6">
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
        <FieldList
          fields={fields}
          values={form.values}
          errors={form.errors}
          onChange={(name, value) => {
            form.setField(name, value);
          }}
        />
      </div>
    </EditorForm>
  );
};

export const Route = createFileRoute("/collections/$collection/$id")({
  params: {
    parse: (params) => ({
      collection: CollectionKeySchema.parse(params.collection),
      id: params.id,
    }),
  },
  component: EntryPage,
});
