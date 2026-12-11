import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import {
  describeFields,
  emptyValue,
  SingletonKey,
  singletons,
} from "@www/contracts";

import { EditorForm } from "@/components/editor-form";
import { FieldList, useRecordForm } from "@/components/fields";
import type { Values } from "@/components/fields";
import { Notice } from "@/components/notice";
import { PageHeader } from "@/components/page-header";
import { FormSkeleton } from "@/components/skeletons";
import { errorMessage, issuesFrom, orpc } from "@/lib/api";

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
    <SingletonForm key={key} singletonKey={key} initial={query.data.data} />
  );
};

const SingletonForm = ({
  singletonKey,
  initial,
}: {
  singletonKey: SingletonKey;
  initial: Values | null;
}) => {
  const { label, schema } = singletons[singletonKey];
  const fields = describeFields(schema);
  const form = useRecordForm(
    schema,
    initial ??
      Object.fromEntries(fields.map((field) => [field.name, emptyValue(field)]))
  );
  const queryClient = useQueryClient();

  const save = useMutation(
    orpc.singletons.save.mutationOptions({
      onSuccess: () => {
        form.markSaved();
        void queryClient.invalidateQueries({ queryKey: orpc.key() });
      },
      onError: (error) => {
        form.setErrors(issuesFrom(error));
      },
    })
  );

  return (
    <EditorForm
      className="max-w-(--content-width)"
      title={label}
      description="One page on the site. Publish to put changes live."
      status={form.status}
      saving={save.isPending}
      onSubmit={() => {
        const data = form.validate();
        if (data) {
          save.mutate({ key: singletonKey, data });
        }
      }}
    >
      <div className="flex flex-col gap-6">
        {save.error && <Notice tone="error">{errorMessage(save.error)}</Notice>}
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
