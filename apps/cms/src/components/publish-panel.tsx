import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type {
  ContentProblem,
  DeployRun,
  PostSummary,
  PublishStatus,
  ScheduledPublishFailure,
  SiteChange,
} from "@www/contracts";
import { postKinds } from "@www/contracts";
import { Button } from "@www/ui/components/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@www/ui/components/dialog";
import { useSidebar } from "@www/ui/components/sidebar";
import { cn } from "@www/ui/lib/utils";
import { ArrowUpRight } from "lucide-react";
import { useState } from "react";
import type { ReactNode } from "react";
import { toast } from "sonner";

import { errorMessage, orpc, problemsFrom } from "@/lib/api";
import { timeAgo } from "@/lib/time";

import { SectionLabel } from "./page-header";
import { RecordLink } from "./record-link";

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

const CHANGE_LABELS: Record<SiteChange["kind"], string> = {
  created: "Added",
  updated: "Edited",
  deleted: "Deleted",
  reordered: "Reordered",
  published: "Published",
  unpublished: "Taken off the site",
};

const linkClass = "underline-offset-4 hover:underline";

const Row = ({ meta, children }: { meta: ReactNode; children: ReactNode }) => (
  <li className="flex flex-col gap-0.5 py-2.5">
    <span className="truncate text-sm">{children}</span>
    <span className="text-faint text-xs">{meta}</span>
  </li>
);

const Problems = ({
  problems,
  onNavigate,
}: {
  problems: ContentProblem[];
  onNavigate: () => void;
}) => (
  <section className="flex flex-col gap-1">
    <SectionLabel className="text-destructive">
      Fix before publishing
    </SectionLabel>
    <ul className="divide-y">
      {problems.map((problem) => (
        <Row
          key={`${problem.section}-${problem.title}-${problem.path}`}
          meta={
            <span className="text-destructive">
              {(problem.field ?? problem.path) === ""
                ? ""
                : `${problem.field ?? problem.path}: `}
              {problem.message}
            </span>
          }
        >
          {problem.section} ·{" "}
          {problem.ref ? (
            <RecordLink
              record={problem.ref}
              className={linkClass}
              onClick={onNavigate}
            >
              {problem.title}
            </RecordLink>
          ) : (
            problem.title
          )}
        </Row>
      ))}
    </ul>
  </section>
);

const Changes = ({
  changes,
  onNavigate,
}: {
  changes: SiteChange[] | null;
  onNavigate: () => void;
}) => (
  <section className="flex flex-col gap-1">
    <SectionLabel>Not live yet</SectionLabel>
    {changes === null && (
      <p className="text-muted-foreground py-2 text-sm">
        The site hasn’t been published from here yet, so there’s nothing to
        compare with.
      </p>
    )}
    {changes?.length === 0 && (
      <p className="text-muted-foreground py-2 text-sm">
        Nothing. The site shows the current content.
      </p>
    )}
    {changes !== null && changes.length > 0 && (
      <ul className="divide-y">
        {changes.map((change) => (
          <Row
            key={`${change.kind}-${change.section}-${change.title}-${change.at}`}
            meta={`${CHANGE_LABELS[change.kind]} ${timeAgo(change.at)}`}
          >
            {change.section}
            {change.kind !== "reordered" && (
              <>
                {" · "}
                {change.ref ? (
                  <RecordLink
                    record={change.ref}
                    className={linkClass}
                    onClick={onNavigate}
                  >
                    {change.title}
                  </RecordLink>
                ) : (
                  change.title
                )}
              </>
            )}
          </Row>
        ))}
      </ul>
    )}
  </section>
);

const Scheduled = ({
  posts,
  onNavigate,
}: {
  posts: PostSummary[];
  onNavigate: () => void;
}) => (
  <section className="flex flex-col gap-1">
    <SectionLabel>Scheduled</SectionLabel>
    <ul className="divide-y">
      {posts.map((post) => (
        <Row
          key={post.id}
          meta={
            post.publishAt === undefined
              ? "No time set"
              : `Goes live ${timeAgo(post.publishAt)}`
          }
        >
          {postKinds[post.kind].label} ·{" "}
          <RecordLink
            record={{ type: "post", kind: post.kind, id: post.id }}
            className={linkClass}
            onClick={onNavigate}
          >
            {post.title}
          </RecordLink>
        </Row>
      ))}
    </ul>
  </section>
);

const postsLabel = (count: number) =>
  count === 1 ? "1 scheduled post" : `${count} scheduled posts`;

/** Scheduled posts that went live in the CMS while the site couldn't rebuild. */
const NotLive = ({
  failure,
  onNavigate,
}: {
  failure: ScheduledPublishFailure;
  onNavigate: () => void;
}) => (
  <section className="flex flex-col gap-1">
    <SectionLabel className="text-destructive">
      Scheduled, but not on the site
    </SectionLabel>
    <p className="text-muted-foreground py-2 text-sm">
      These went live in the CMS, but the site couldn’t rebuild{" "}
      {timeAgo(failure.at)}: {failure.message}. It tries again every 5 minutes,
      and publishing clears this.
    </p>
    {failure.posts.length > 0 && (
      <ul className="divide-y">
        {failure.posts.map((post) => (
          <Row
            key={post.id}
            meta={
              post.publishAt === undefined
                ? "Published"
                : `Due ${timeAgo(post.publishAt)}`
            }
          >
            {postKinds[post.kind].label} ·{" "}
            <RecordLink
              record={{ type: "post", kind: post.kind, id: post.id }}
              className={linkClass}
              onClick={onNavigate}
            >
              {post.title}
            </RecordLink>
          </Row>
        ))}
      </ul>
    )}
  </section>
);

const summary = (
  problems: ContentProblem[],
  status: PublishStatus,
  pending: boolean
) => {
  if (problems.length > 0) {
    return problems.length === 1
      ? "1 problem to fix"
      : `${problems.length} problems to fix`;
  }
  if (status.scheduledFailure) {
    return `${postsLabel(status.scheduledFailure.posts.length)} not live`;
  }
  if (!pending) {
    return "Site is up to date";
  }
  const count = status.changes?.length ?? 0;
  if (count === 0) {
    return "Changes not live yet";
  }
  return count === 1 ? "1 change not live" : `${count} changes not live`;
};

/** Says whether the site is behind, or broken; opens the review. */
const StatusLine = ({
  problems,
  status,
  pending,
  onClick,
}: {
  problems: ContentProblem[];
  status: PublishStatus;
  pending: boolean;
  onClick: () => void;
}) => {
  const broken = problems.length > 0 || status.scheduledFailure !== null;
  let dot = "bg-success";
  if (broken) {
    dot = "bg-destructive";
  } else if (pending) {
    dot = "bg-foreground";
  }
  return (
    <button
      type="button"
      className={cn(
        "hover:text-foreground flex items-center gap-2 self-start rounded-sm text-left text-xs transition-colors duration-150",
        broken ? "text-destructive" : "text-muted-foreground"
      )}
      onClick={onClick}
    >
      <span aria-hidden className={cn("size-1.5 shrink-0 rounded-full", dot)} />
      <span className="underline-offset-4 hover:underline">
        {summary(problems, status, pending)}
      </span>
    </button>
  );
};

/** What publishing would change, and what has to be fixed first. */
const ReviewDialog = ({
  open,
  onOpenChange,
  problems,
  status,
  onNavigate,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  problems: ContentProblem[];
  status: PublishStatus;
  onNavigate: () => void;
}) => (
  <Dialog open={open} onOpenChange={onOpenChange}>
    <DialogContent className="max-h-[85dvh] overflow-y-auto sm:max-w-lg">
      <DialogHeader>
        <DialogTitle>Before you publish</DialogTitle>
        <DialogDescription>
          What publishing would put on the site, compared with the last build
          that went live.
        </DialogDescription>
      </DialogHeader>
      <div className="flex flex-col gap-6">
        {status.scheduledFailure && (
          <NotLive failure={status.scheduledFailure} onNavigate={onNavigate} />
        )}
        {problems.length > 0 && (
          <Problems problems={problems} onNavigate={onNavigate} />
        )}
        <Changes changes={status.changes} onNavigate={onNavigate} />
        {status.scheduled.length > 0 && (
          <Scheduled posts={status.scheduled} onNavigate={onNavigate} />
        )}
      </div>
    </DialogContent>
  </Dialog>
);

/** Rebuilds the site with the current content. Polls while a deploy runs. */
export const PublishPanel = () => {
  const queryClient = useQueryClient();
  const { setOpenMobile } = useSidebar();
  const [reviewing, setReviewing] = useState(false);
  const status = useQuery({
    ...orpc.publish.status.queryOptions(),
    refetchInterval: (query) =>
      query.state.data?.runs.some(isRunning) === true ? 5000 : 60_000,
  });
  const check = useQuery(orpc.publish.check.queryOptions());
  const publish = useMutation(
    orpc.publish.trigger.mutationOptions({
      // GitHub takes a moment to list the new run.
      onSuccess: () => {
        toast.success("Publishing. The site updates in a few minutes.");
        setTimeout(() => {
          void queryClient.invalidateQueries({ queryKey: orpc.publish.key() });
        }, 3000);
      },
      onError: (error) => {
        if (problemsFrom(error).length > 0) {
          void check.refetch();
          setReviewing(true);
        }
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
  const problems = check.data ?? [];
  const [nextScheduled] = status.data.scheduled;
  const closeAll = () => {
    setReviewing(false);
    setOpenMobile(false);
  };

  return (
    <div className="flex flex-col gap-2.5">
      <StatusLine
        problems={problems}
        status={status.data}
        pending={pending}
        onClick={() => {
          setReviewing(true);
        }}
      />
      <Button
        variant={pending && problems.length === 0 ? "default" : "outline"}
        size="lg"
        className="w-full"
        disabled={running || publish.isPending || problems.length > 0}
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
      {nextScheduled?.publishAt !== undefined && (
        <p className="text-faint truncate text-xs">
          Next: {nextScheduled.title}, {timeAgo(nextScheduled.publishAt)}
        </p>
      )}
      {publish.error && problemsFrom(publish.error).length === 0 && (
        <p role="alert" className="text-destructive text-xs">
          {errorMessage(publish.error)}
        </p>
      )}
      <ReviewDialog
        open={reviewing}
        onOpenChange={setReviewing}
        problems={problems}
        status={status.data}
        onNavigate={closeAll}
      />
    </div>
  );
};
