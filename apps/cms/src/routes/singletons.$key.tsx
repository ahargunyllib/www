import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import {
  describeFields,
  emptyValue,
  SingletonKey,
  singletons,
} from "@www/contracts";
import { useState } from "react";

import { FieldList, useRecordForm } from "@/components/fields";
import type { Values } from "@/components/fields";
import { Button, Notice, PageHeader } from "@/components/ui";
import { errorMessage, issuesFrom, orpc } from "@/lib/api";

const SingletonPage = () => {
  const { key } = Route.useParams();
  const query = useQuery(orpc.singletons.get.queryOptions({ input: { key } }));

  if (query.error) {
    return <Notice tone="error">{errorMessage(query.error)}</Notice>;
  }
  if (!query.data) {
    return null;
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
  const [saved, setSaved] = useState(false);
  const queryClient = useQueryClient();

  const save = useMutation(
    orpc.singletons.save.mutationOptions({
      onSuccess: () => {
        setSaved(true);
        void queryClient.invalidateQueries({ queryKey: orpc.key() });
      },
      onError: (error) => {
        form.setErrors(issuesFrom(error));
      },
    })
  );

  return (
    <form
      className="max-w-2xl"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        setSaved(false);
        const data = form.validate();
        if (data) {
          save.mutate({ key: singletonKey, data });
        }
      }}
    >
      <PageHeader
        title={label}
        actions={
          <Button type="submit" variant="primary" disabled={save.isPending}>
            {save.isPending ? "Saving…" : "Save"}
          </Button>
        }
      />
      <div className="space-y-5">
        {save.error && <Notice tone="error">{errorMessage(save.error)}</Notice>}
        {saved && <Notice>Saved. Publish to put it on the site.</Notice>}
        <FieldList
          fields={fields}
          values={form.values}
          errors={form.errors}
          onChange={(name, value) => {
            setSaved(false);
            form.setField(name, value);
          }}
        />
      </div>
    </form>
  );
};

export const Route = createFileRoute("/singletons/$key")({
  params: { parse: (params) => ({ key: SingletonKey.parse(params.key) }) },
  component: SingletonPage,
});
