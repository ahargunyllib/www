import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { DeployRun, PublishStatus } from "@www/contracts";
import { ExternalLink, Rocket } from "lucide-react";

import { errorMessage, orpc } from "@/lib/api";
import { timeAgo } from "@/lib/time";

import { Button, Notice } from "./ui";

const isRunning = (run: DeployRun) => run.status !== "completed";

/** True when content changed after the newest deploy that finished well. */
const hasUnpublishedChanges = (status: PublishStatus) => {
  if (status.contentChangedAt === null) {
    return false;
  }
  const lastSuccess = status.runs.find((run) => run.conclusion === "success");
  return (
    !lastSuccess ||
    status.contentChangedAt > new Date(lastSuccess.createdAt).getTime()
  );
};

const runLabel = (run: DeployRun) => {
  if (isRunning(run)) {
    return "Publishing…";
  }
  return run.conclusion === "success"
    ? "Published"
    : `Deploy ${run.conclusion ?? "ended"}`;
};

/** Rebuilds the site with the current content. Polls while a deploy runs. */
export const PublishPanel = () => {
  const queryClient = useQueryClient();
  const status = useQuery({
    ...orpc.publish.status.queryOptions(),
    refetchInterval: (query) =>
      query.state.data?.runs.some(isRunning) === true ? 5000 : 60_000,
  });
  const publish = useMutation(
    orpc.publish.trigger.mutationOptions({
      // GitHub takes a moment to list the new run.
      onSuccess: () => {
        setTimeout(() => {
          void queryClient.invalidateQueries({ queryKey: orpc.publish.key() });
        }, 3000);
      },
    })
  );

  if (!status.data) {
    return status.error ? (
      <Notice tone="error">{errorMessage(status.error)}</Notice>
    ) : null;
  }
  if (!status.data.configured) {
    return <Notice>Publishing needs GITHUB_DEPLOY_TOKEN on the api.</Notice>;
  }

  const [latest] = status.data.runs;
  const running = latest !== undefined && isRunning(latest);
  const pending = hasUnpublishedChanges(status.data);

  return (
    <div className="space-y-2">
      <Button
        variant={pending ? "primary" : "secondary"}
        className="w-full"
        disabled={running || publish.isPending}
        onClick={() => {
          publish.mutate({});
        }}
      >
        <Rocket className="size-4" />
        {running ? "Publishing…" : "Publish site"}
      </Button>
      <p className="text-xs text-neutral-500">
        {pending
          ? "You have changes that aren't live yet."
          : "The site is up to date."}
      </p>
      {latest && (
        <a
          href={latest.url}
          target="_blank"
          rel="noreferrer"
          className="flex items-center gap-1 text-xs text-neutral-500 hover:underline"
        >
          {runLabel(latest)} {timeAgo(latest.createdAt)}
          <ExternalLink className="size-3" />
        </a>
      )}
      {publish.error && (
        <Notice tone="error">{errorMessage(publish.error)}</Notice>
      )}
    </div>
  );
};
