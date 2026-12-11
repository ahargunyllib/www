import { ORPCError } from "@orpc/server";
import type { DeployRun, PublishStatus } from "@www/contracts";

import * as content from "./content.ts";
import type { Database } from "./db/index.ts";

// Publishing rebuilds the static site: it runs the deploy workflow on GitHub Actions, which
// deploys the stack, and the web build reads the content again.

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
  await github(settings, `/actions/workflows/${WORKFLOW}/dispatches`, {
    method: "POST",
    body: JSON.stringify({ ref: BRANCH }),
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
  const [contentChangedAt, runs, scheduled] = await Promise.all([
    content.contentChangedAt(db),
    recentRuns(settings),
    content.listScheduled(db),
  ]);
  const since = lastLiveAt(runs);
  return {
    configured: isConfigured(settings),
    contentChangedAt,
    runs,
    changes: since === null ? null : await content.changesSince(db, since),
    scheduled,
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
};

/** Publishes scheduled posts whose time has come, and rebuilds the site if any did. */
export const publishDue = async (db: Database, settings: PublishSettings) => {
  const published = await content.publishDuePosts(db);
  if (published > 0 && isConfigured(settings)) {
    await publishSite(db, settings);
  }
  return published;
};
