import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import {
  CollectionKey as CollectionKeySchema,
  collections,
  describeFields,
  emptyValue,
} from "@www/contracts";
import type { CollectionKey } from "@www/contracts";

import { BackArrow, backLinkClass, EditorForm } from "@/components/editor-form";
import { FieldList, useRecordForm } from "@/components/fields";
import type { Values } from "@/components/fields";
import { Notice } from "@/components/notice";
import { PageHeader } from "@/components/page-header";
import { FormSkeleton } from "@/components/skeletons";
import { errorMessage, issuesFrom, orpc } from "@/lib/api";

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
      onSuccess: () => {
        form.markSaved();
        void queryClient.invalidateQueries({ queryKey: orpc.key() });
      },
      onError: (error) => {
        form.setErrors(issuesFrom(error));
      },
    })
  );
  const remove = useMutation(
    orpc.collections.remove.mutationOptions({ onSuccess: backToList })
  );
  const error = create.error ?? update.error ?? remove.error;
  const title =
    typeof initial?.[titleField] === "string" && initial[titleField] !== ""
      ? initial[titleField]
      : `New ${label.toLowerCase()} entry`;

  return (
    <EditorForm
      className="max-w-(--content-width)"
      back={<BackToList collection={collection} />}
      title={title}
      status={form.status}
      saving={create.isPending || update.isPending}
      onSubmit={() => {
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
      onDelete={
        id === undefined
          ? undefined
          : () => {
              remove.mutate({ collection, id });
            }
      }
      deleting={remove.isPending}
      deleteTitle={`Delete “${title}”?`}
      deleteHint="Removes this entry from the list and, once published, from the site."
    >
      <div className="flex flex-col gap-6">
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
