import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { DeployRun, PublishStatus } from "@www/contracts";
import { Button } from "@www/ui/components/button";
import { cn } from "@www/ui/lib/utils";
import { ArrowUpRight } from "lucide-react";
import { toast } from "sonner";

import { errorMessage, orpc } from "@/lib/api";
import { timeAgo } from "@/lib/time";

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
    return "Deploy started";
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
        toast.success("Publishing. The site updates in a few minutes.");
        setTimeout(() => {
          void queryClient.invalidateQueries({ queryKey: orpc.publish.key() });
        }, 3000);
      },
    })
  );

  if (!status.data) {
    return status.error ? (
      <p role="alert" className="text-destructive text-xs">
        {errorMessage(status.error)}
      </p>
    ) : (
      // Holds the panel's height while the status loads.
      <div className="h-[4.75rem]" />
    );
  }
  if (!status.data.configured) {
    return (
      <p className="text-faint text-xs leading-normal">
        Publishing is off. Set GITHUB_DEPLOY_TOKEN on the api to turn it on.
      </p>
    );
  }

  const [latest] = status.data.runs;
  const running = latest !== undefined && isRunning(latest);
  const pending = hasUnpublishedChanges(status.data);

  return (
    <div className="flex flex-col gap-2.5">
      <p className="text-muted-foreground flex items-center gap-2 text-xs">
        <span
          aria-hidden
          className={cn(
            "size-1.5 shrink-0 rounded-full",
            pending ? "bg-foreground" : "bg-success"
          )}
        />
        {pending ? "Changes not live yet" : "Site is up to date"}
      </p>
      <Button
        variant={pending ? "default" : "outline"}
        size="lg"
        className="w-full"
        disabled={running || publish.isPending}
        onClick={() => {
          publish.mutate({});
        }}
      >
        {running ? "Publishing…" : "Publish site"}
      </Button>
      {latest && (
        <a
          href={latest.url}
          target="_blank"
          rel="noreferrer"
          className="text-faint hover:text-foreground inline-flex items-center gap-1 self-start rounded-sm text-xs transition-colors duration-150"
        >
          {runLabel(latest)} {timeAgo(latest.createdAt)}
          <ArrowUpRight aria-hidden className="size-3" />
        </a>
      )}
      {publish.error && (
        <p role="alert" className="text-destructive text-xs">
          {errorMessage(publish.error)}
        </p>
      )}
    </div>
  );
};
