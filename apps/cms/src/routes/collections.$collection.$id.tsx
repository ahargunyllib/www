import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import {
  CollectionKey as CollectionKeySchema,
  collections,
  describeFields,
  emptyValue,
} from "@www/contracts";
import type { CollectionKey } from "@www/contracts";
import { ArrowLeft } from "lucide-react";

import { FieldList, useRecordForm } from "@/components/fields";
import type { Values } from "@/components/fields";
import { Button, Notice, PageHeader } from "@/components/ui";
import { errorMessage, issuesFrom, orpc } from "@/lib/api";
import { confirmAction } from "@/lib/confirm";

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
    return null;
  }
  const entry = entries.data.find((item) => item.id === id);
  if (!entry) {
    return <Notice>This entry was deleted.</Notice>;
  }
  return (
    <EntryForm key={id} collection={collection} id={id} initial={entry.data} />
  );
};

const EntryForm = ({
  collection,
  id,
  initial,
}: {
  collection: CollectionKey;
  id?: string;
  initial?: Values;
}) => {
  const { label, schema, titleField } = collections[collection];
  const fields = describeFields(schema);
  const form = useRecordForm(
    schema,
    initial ??
      Object.fromEntries(fields.map((field) => [field.name, emptyValue(field)]))
  );
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const backToList = () => {
    void queryClient.invalidateQueries({ queryKey: orpc.key() });
    void navigate({ to: "/collections/$collection", params: { collection } });
  };

  const create = useMutation(
    orpc.collections.create.mutationOptions({
      onSuccess: backToList,
      onError: (error) => {
        form.setErrors(issuesFrom(error));
      },
    })
  );
  const update = useMutation(
    orpc.collections.update.mutationOptions({
      onSuccess: backToList,
      onError: (error) => {
        form.setErrors(issuesFrom(error));
      },
    })
  );
  const remove = useMutation(
    orpc.collections.remove.mutationOptions({ onSuccess: backToList })
  );
  const saving = create.isPending || update.isPending;
  const error = create.error ?? update.error ?? remove.error;
  const title =
    typeof initial?.[titleField] === "string"
      ? initial[titleField]
      : `New ${label.toLowerCase()} entry`;

  return (
    <form
      className="max-w-2xl"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        const data = form.validate();
        if (!data) {
          return;
        }
        if (id === undefined) {
          create.mutate({ collection, data });
        } else {
          update.mutate({ collection, id, data });
        }
      }}
    >
      <Link
        to="/collections/$collection"
        params={{ collection }}
        className="mb-3 inline-flex items-center gap-1 text-sm text-neutral-500 hover:text-neutral-900 dark:hover:text-neutral-100"
      >
        <ArrowLeft className="size-4" /> {label}
      </Link>
      <PageHeader
        title={title}
        actions={
          <>
            {id !== undefined && (
              <Button
                variant="danger"
                disabled={remove.isPending}
                onClick={() => {
                  if (
                    confirmAction(`Delete "${title}"? This can’t be undone.`)
                  ) {
                    remove.mutate({ collection, id });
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
      <div className="space-y-5">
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
    </form>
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
