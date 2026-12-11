import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { Button } from "@www/ui/components/button";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@www/ui/components/empty";
import { ArchiveRestore } from "lucide-react";
import { toast } from "sonner";

import { Notice } from "@/components/notice";
import { List, PageHeader } from "@/components/page-header";
import { BY, sectionOf, useOpenRecord } from "@/components/record-link";
import { ListSkeleton } from "@/components/skeletons";
import { errorMessage, orpc } from "@/lib/api";
import { timeAgo } from "@/lib/time";

const DeletedPage = () => {
  const deleted = useQuery(orpc.revisions.deleted.queryOptions());
  const queryClient = useQueryClient();
  const open = useOpenRecord();
  const restore = useMutation(
    orpc.revisions.restore.mutationOptions({
      onSuccess: (record) => {
        void queryClient.invalidateQueries({ queryKey: orpc.key() });
        toast.success("Restored");
        open(record);
      },
      onError: (error) => {
        toast.error(errorMessage(error));
      },
    })
  );

  return (
    <div className="max-w-(--content-width)">
      <PageHeader
        title="Recently deleted"
        description="Entries and posts deleted from the CMS or by an agent. Restoring one puts it back as it was; a list entry goes to the end of its list."
      />
      <div className="flex flex-col gap-4">
        {deleted.error && (
          <Notice tone="error">{errorMessage(deleted.error)}</Notice>
        )}
        {deleted.isPending && <ListSkeleton />}
        {deleted.data?.length === 0 && (
          <Empty className="border">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <ArchiveRestore />
              </EmptyMedia>
              <EmptyTitle>Nothing deleted</EmptyTitle>
              <EmptyDescription>
                Deleted entries and posts show up here, so you can bring them
                back.
              </EmptyDescription>
            </EmptyHeader>
          </Empty>
        )}
        {deleted.data && deleted.data.length > 0 && (
          <List>
            {deleted.data.map((revision) => (
              <li key={revision.id} className="flex items-center gap-4 py-3">
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-base">
                    {revision.title}
                  </span>
                  <span className="text-faint block truncate text-sm">
                    {sectionOf(revision.ref)} · Deleted{" "}
                    {timeAgo(revision.createdAt)} {BY[revision.source]}
                  </span>
                </span>
                <Button
                  variant="outline"
                  disabled={restore.isPending}
                  onClick={() => {
                    restore.mutate({ id: revision.id });
                  }}
                >
                  Restore
                </Button>
              </li>
            ))}
          </List>
        )}
      </div>
    </div>
  );
};

export const Route = createFileRoute("/deleted")({
  component: DeletedPage,
});
