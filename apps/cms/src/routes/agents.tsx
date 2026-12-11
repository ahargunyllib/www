import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import type { Agent } from "@www/contracts";
import { Button } from "@www/ui/components/button";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@www/ui/components/empty";
import { Bot } from "lucide-react";
import { toast } from "sonner";

import { ConfirmButton } from "@/components/confirm-button";
import { Notice } from "@/components/notice";
import { List, PageHeader } from "@/components/page-header";
import { ListSkeleton } from "@/components/skeletons";
import { API_URL, errorMessage, orpc } from "@/lib/api";
import { timeAgo } from "@/lib/time";

const MCP_URL = new URL("/mcp", API_URL).href;

const nameOf = (agent: Agent) => agent.name ?? "Unnamed agent";

const hostOf = (uri: string | null) => {
  if (uri === null) {
    return null;
  }
  try {
    return new URL(uri).host;
  } catch {
    return null;
  }
};

const details = (agent: Agent) =>
  [
    hostOf(agent.uri),
    `Connected ${timeAgo(agent.connectedAt)}`,
    agent.lastActiveAt === null
      ? null
      : `Active ${timeAgo(agent.lastActiveAt)}`,
  ]
    .filter((part) => part !== null)
    .join(" · ");

const AgentsPage = () => {
  const agents = useQuery(orpc.agents.list.queryOptions());
  const queryClient = useQueryClient();
  const disconnect = useMutation(
    orpc.agents.disconnect.mutationOptions({
      onSuccess: () => {
        toast.success("Disconnected");
      },
      onError: (error) => {
        toast.error(errorMessage(error));
      },
      onSettled: () => {
        void queryClient.invalidateQueries({ queryKey: orpc.agents.key() });
      },
    })
  );

  return (
    <div className="max-w-(--content-width)">
      <PageHeader
        title="Agents"
        description={
          <>
            Apps you allowed to work on the site’s content through{" "}
            <span className="text-foreground font-mono text-xs break-all">
              {MCP_URL}
            </span>
            . Disconnecting one stops it right away; it would have to ask you
            again.
          </>
        }
      />
      <div className="flex flex-col gap-4">
        {agents.error && (
          <Notice tone="error">{errorMessage(agents.error)}</Notice>
        )}
        {agents.isPending && <ListSkeleton />}
        {agents.data?.length === 0 && (
          <Empty className="border">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <Bot />
              </EmptyMedia>
              <EmptyTitle>No agents connected</EmptyTitle>
              <EmptyDescription>
                Add the MCP address above to an agent such as Claude Code. It
                will send you here to allow it, and then it shows up in this
                list.
              </EmptyDescription>
            </EmptyHeader>
          </Empty>
        )}
        {agents.data && agents.data.length > 0 && (
          <List>
            {agents.data.map((agent) => (
              <li key={agent.clientId} className="flex items-center gap-4 py-3">
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-base">
                    {nameOf(agent)}
                  </span>
                  <span className="text-faint block truncate text-sm">
                    {details(agent)}
                  </span>
                </span>
                <ConfirmButton
                  trigger={
                    <Button
                      variant="outline"
                      disabled={
                        disconnect.isPending &&
                        disconnect.variables.clientId === agent.clientId
                      }
                    >
                      Disconnect
                    </Button>
                  }
                  title={`Disconnect ${nameOf(agent)}?`}
                  description="It loses access to the site’s content at once. To use it again, connect it from the app and allow it here."
                  confirmLabel="Disconnect"
                  onConfirm={() => {
                    disconnect.mutate({ clientId: agent.clientId });
                  }}
                />
              </li>
            ))}
          </List>
        )}
      </div>
    </div>
  );
};

export const Route = createFileRoute("/agents")({
  component: AgentsPage,
});
