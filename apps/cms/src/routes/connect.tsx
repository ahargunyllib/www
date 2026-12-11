import { useMutation, useQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { Button } from "@www/ui/components/button";
import { Skeleton } from "@www/ui/components/skeleton";
import type { ReactNode } from "react";

import { Notice } from "@/components/notice";
import { errorMessage } from "@/lib/api";
import { authClient } from "@/lib/auth";

// Where an agent's MCP client sends the admin to connect it. The api redirects here twice with a
// signed OAuth request in the query: once to sign in, then to allow or deny the client. The auth
// client sends that query along with both calls, and the api carries on with the OAuth flow.

const oauthRequest = () => {
  const params = new URLSearchParams(window.location.search);
  const clientId = params.get("client_id");
  if (clientId === null || params.get("sig") === null) {
    return null;
  }
  const redirectUri = params.get("redirect_uri");
  return {
    clientId,
    redirectHost: redirectUri === null ? null : new URL(redirectUri).host,
  };
};

const Layout = ({
  title,
  description,
  children,
}: {
  title: string;
  description: ReactNode;
  children?: ReactNode;
}) => (
  <main className="grid min-h-dvh place-items-center px-4">
    <div className="flex w-full max-w-sm flex-col gap-6">
      <div className="flex flex-col gap-2">
        <h1 className="text-title font-serif leading-tight font-semibold tracking-[-0.01em]">
          {title}
        </h1>
        <p className="text-muted-foreground text-sm">{description}</p>
      </div>
      {children}
    </div>
  </main>
);

const SignInToConnect = () => (
  <Layout
    title="Connect an agent"
    description="An app wants to work on your site’s content. Sign in to review what it can do."
  >
    <Button
      size="lg"
      className="w-full"
      onClick={() => {
        void authClient.signIn.social({
          provider: "github",
          callbackURL: window.location.origin,
          errorCallbackURL: window.location.href,
        });
      }}
    >
      Continue with GitHub
    </Button>
  </Layout>
);

const Consent = ({
  clientId,
  redirectHost,
}: {
  clientId: string;
  redirectHost: string | null;
}) => {
  const client = useQuery({
    queryKey: ["oauth-client", clientId],
    queryFn: async () => {
      const { data, error } = await authClient.oauth2.publicClient({
        query: { client_id: clientId },
      });
      if (error) {
        throw new Error(error.message ?? "This app isn’t registered");
      }
      return data;
    },
  });
  const answer = useMutation({
    mutationFn: async (accept: boolean) => {
      const { data, error } = await authClient.oauth2.consent({ accept });
      if (error) {
        throw new Error(error.message ?? "The request expired");
      }
      return data;
    },
    onSuccess: (data) => {
      window.location.assign(data.url);
    },
  });

  if (client.isPending) {
    return (
      <Layout title="Connect an agent" description="Loading the app’s details…">
        <Skeleton className="h-24 w-full" />
      </Layout>
    );
  }
  if (client.isError) {
    return (
      <Layout
        title="Can’t connect this app"
        description="Start connecting again from the app."
      >
        <Notice tone="error">{errorMessage(client.error)}</Notice>
      </Layout>
    );
  }

  const name = client.data.client_name ?? "An unnamed app";
  return (
    <Layout
      title={`Allow ${name}?`}
      description={
        redirectHost === null ? (
          "Only allow apps you set up yourself."
        ) : (
          <>
            Only allow apps you set up yourself. You’ll go back to{" "}
            <span className="text-foreground font-medium">{redirectHost}</span>{" "}
            next.
          </>
        )
      }
    >
      <div className="flex flex-col gap-2 text-sm">
        <p>It will be able to:</p>
        <ul className="text-muted-foreground list-disc space-y-1 pl-5">
          <li>Read and edit all of the site’s content, including drafts</li>
          <li>Upload and delete files</li>
          <li>Publish the site</li>
        </ul>
      </div>
      {answer.isError && (
        <Notice tone="error">{errorMessage(answer.error)}</Notice>
      )}
      <div className="flex gap-2">
        <Button
          variant="outline"
          size="lg"
          className="flex-1"
          disabled={answer.isPending}
          onClick={() => {
            answer.mutate(false);
          }}
        >
          Deny
        </Button>
        <Button
          size="lg"
          className="flex-1"
          disabled={answer.isPending}
          onClick={() => {
            answer.mutate(true);
          }}
        >
          Allow
        </Button>
      </div>
    </Layout>
  );
};

const Connect = () => {
  const session = authClient.useSession();
  const request = oauthRequest();

  if (request === null) {
    return (
      <Layout
        title="Nothing to connect"
        description="Open this page from an agent’s “connect” or “sign in” step."
      />
    );
  }
  if (session.isPending) {
    return null;
  }
  return session.data ? <Consent {...request} /> : <SignInToConnect />;
};

export const Route = createFileRoute("/connect")({ component: Connect });
