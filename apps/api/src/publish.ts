import { ORPCError } from "@orpc/server";
import { ProblemsData } from "@www/contracts";
import type { DeployRun, PublishStatus } from "@www/contracts";

import * as content from "./content.ts";
import type { Database } from "./db/index.ts";

// Publishing rebuilds the static site: it runs the deploy workflow on GitHub Actions with
// target "site", which builds and deploys only apps/web, and the build reads the content again.

export interface PublishSettings {
  token: string;
  repository: string;
}

const WORKFLOW = "deploy.yml";
const BRANCH = "main";

interface WorkflowRunsResponse {
  workflow_runs: {
    id: number;
    status: string;
    conclusion: string | null;
    html_url: string;
    created_at: string;
  }[];
}

const isConfigured = (settings: PublishSettings) => settings.token !== "";

const github = async (
  settings: PublishSettings,
  path: string,
  init?: RequestInit
) => {
  const response = await fetch(
    `https://api.github.com/repos/${settings.repository}${path}`,
    {
      ...init,
      headers: {
        accept: "application/vnd.github+json",
        authorization: `Bearer ${settings.token}`,
        "content-type": "application/json",
        "user-agent": "www-api",
        "x-github-api-version": "2022-11-28",
      },
    }
  );
  if (!response.ok) {
    throw new ORPCError("BAD_GATEWAY", {
      message: `GitHub answered ${response.status}: ${await response.text()}`,
    });
  }
  return response;
};

export const recentRuns = async (
  settings: PublishSettings
): Promise<DeployRun[]> => {
  if (!isConfigured(settings)) {
    return [];
  }
  const response = await github(
    settings,
    `/actions/workflows/${WORKFLOW}/runs?per_page=5`
  );
  const body = await response.json<WorkflowRunsResponse>();
  return body.workflow_runs.map((run) => ({
    id: run.id,
    status: run.status,
    conclusion: run.conclusion,
    url: run.html_url,
    createdAt: run.created_at,
  }));
};

export const triggerDeploy = async (settings: PublishSettings) => {
  if (!isConfigured(settings)) {
    throw new ORPCError("PRECONDITION_FAILED", {
      message: "Publishing isn't set up: the api has no GITHUB_DEPLOY_TOKEN",
    });
  }
  // "site" rebuilds only the static site; a push to main deploys the rest.
  await github(settings, `/actions/workflows/${WORKFLOW}/dispatches`, {
    method: "POST",
    body: JSON.stringify({ ref: BRANCH, inputs: { target: "site" } }),
  });
};

/** When the newest build that went live started, which is about when it read the content. */
const lastLiveAt = (runs: DeployRun[]) => {
  const run = runs.find((candidate) => candidate.conclusion === "success");
  return run ? new Date(run.createdAt).getTime() : null;
};

export const publishStatus = async (
  db: Database,
  settings: PublishSettings
): Promise<PublishStatus> => {
  const [contentChangedAt, runs, scheduled, scheduledFailure] =
    await Promise.all([
      content.contentChangedAt(db),
      recentRuns(settings),
      content.listScheduled(db),
      content.scheduledFailure(db),
    ]);
  const since = lastLiveAt(runs);
  return {
    configured: isConfigured(settings),
    contentChangedAt,
    runs,
    changes: since === null ? null : await content.changesSince(db, since),
    scheduled,
    scheduledFailure,
  };
};

/** Rebuilds the site, after checking that its content would build. */
export const publishSite = async (db: Database, settings: PublishSettings) => {
  const problems = await content.checkContent(db);
  if (problems.length > 0) {
    throw new ORPCError("PRECONDITION_FAILED", {
      message: `The site wouldn't build: ${problems.length === 1 ? "1 record needs" : `${problems.length} records need`} fixing first`,
      data: { problems },
    });
  }
  await triggerDeploy(settings);
  await content.clearScheduledFailure(db);
};

/** Why a rebuild didn't start, in the words the CMS shows. */
const describeFailure = (error: unknown) => {
  if (error instanceof ORPCError) {
    const data = ProblemsData.safeParse(error.data);
    return {
      message: error.message,
      problems: data.success ? data.data.problems : [],
    };
  }
  return {
    message: error instanceof Error ? error.message : String(error),
    problems: [],
  };
};

/**
 * Publishes scheduled posts whose time has come, and rebuilds the site if any did. When the
 * rebuild can't start, it records why for the CMS and tries again on the next run.
 */
export const publishDue = async (db: Database, settings: PublishSettings) => {
  const published = await content.publishDuePosts(db);
  if (!isConfigured(settings)) {
    return published;
  }
  if (published.length === 0 && !(await content.hasScheduledFailure(db))) {
    return published;
  }
  try {
    await publishSite(db, settings);
  } catch (error) {
    await content.recordScheduledFailure(db, {
      ...describeFailure(error),
      postIds: published,
    });
    throw error;
  }
  return published;
};
