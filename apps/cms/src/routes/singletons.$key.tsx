import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import {
  describeFields,
  emptyValue,
  SingletonKey,
  singletons,
} from "@www/contracts";
import type { ConflictData } from "@www/contracts";
import { useState } from "react";
import { toast } from "sonner";

import { ConflictNotice } from "@/components/conflict-notice";
import { EditorForm } from "@/components/editor-form";
import { FieldList, useRecordForm } from "@/components/fields";
import type { Values } from "@/components/fields";
import { HistoryButton, titlesOf } from "@/components/history-sheet";
import { Notice } from "@/components/notice";
import { PageHeader } from "@/components/page-header";
import { FormSkeleton } from "@/components/skeletons";
import { conflictFrom, errorMessage, issuesFrom, orpc } from "@/lib/api";

const SingletonPage = () => {
  const { key } = Route.useParams();
  const query = useQuery(orpc.singletons.get.queryOptions({ input: { key } }));

  if (query.error) {
    return <Notice tone="error">{errorMessage(query.error)}</Notice>;
  }
  if (!query.data) {
    return (
      <div className="max-w-(--content-width)">
        <PageHeader title={singletons[key].label} />
        <FormSkeleton />
      </div>
    );
  }
  // Remount when the key changes, so the form starts from that record.
  return (
    <SingletonForm
      key={key}
      singletonKey={key}
      initial={query.data.data}
      initialUpdatedAt={query.data.updatedAt}
    />
  );
};

const SingletonForm = ({
  singletonKey,
  initial,
  initialUpdatedAt,
}: {
  singletonKey: SingletonKey;
  initial: Values | null;
  initialUpdatedAt: number | null;
}) => {
  const { label, schema } = singletons[singletonKey];
  const fields = describeFields(schema);
  const form = useRecordForm(
    schema,
    initial ??
      Object.fromEntries(fields.map((field) => [field.name, emptyValue(field)]))
  );
  // The version this form's edits build on, sent with each save.
  const [updatedAt, setUpdatedAt] = useState(initialUpdatedAt);
  const [conflict, setConflict] = useState<ConflictData | null>(null);
  const queryClient = useQueryClient();
  const getOptions = orpc.singletons.get.queryOptions({
    input: { key: singletonKey },
  });

  const save = useMutation(
    orpc.singletons.save.mutationOptions({
      onSuccess: (result) => {
        setUpdatedAt(result.updatedAt);
        setConflict(null);
        void queryClient.invalidateQueries({ queryKey: orpc.key() });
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
  const submit = (expectedUpdatedAt: number | null) => {
    const data = form.validate();
    if (!data) {
      return;
    }
    const version = form.startSave();
    save.mutate(
      { key: singletonKey, data, expectedUpdatedAt },
      {
        onSuccess: () => {
          form.markSaved(version);
        },
      }
    );
  };

  const loadNewer = async () => {
    const fresh = await queryClient.query({ ...getOptions, staleTime: 0 });
    form.reset(fresh.data ?? form.values);
    setUpdatedAt(fresh.updatedAt);
    setConflict(null);
  };

  return (
    <EditorForm
      className="max-w-(--content-width)"
      title={label}
      description="One page on the site. Publish to put changes live."
      status={form.status}
      isDirty={form.isDirty}
      saving={save.isPending}
      actions={
        initialUpdatedAt !== null && (
          <HistoryButton
            record={{ type: "singleton", key: singletonKey }}
            current={form.values}
            fieldTitles={titlesOf(fields)}
            onLoad={(revision) => {
              form.load(revision.data);
              toast.success("Loaded the earlier version. Save to keep it.");
            }}
          />
        )
      }
      onSubmit={() => {
        submit(updatedAt);
      }}
    >
      <div className="flex flex-col gap-6">
        {conflict ? (
          <ConflictNotice
            conflict={conflict}
            busy={save.isPending}
            onLoad={() => {
              void loadNewer();
            }}
            onOverwrite={() => {
              submit(conflict.changedAt);
            }}
          />
        ) : (
          save.error && <Notice tone="error">{errorMessage(save.error)}</Notice>
        )}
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

export const Route = createFileRoute("/singletons/$key")({
  params: { parse: (params) => ({ key: SingletonKey.parse(params.key) }) },
  component: SingletonPage,
});
