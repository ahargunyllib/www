import { ORPCError } from "@orpc/server";
import type { DeployRun } from "@www/contracts";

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

export { isConfigured as isPublishConfigured };
