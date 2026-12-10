import type { QueryClient } from "@tanstack/react-query";
import {
  createRootRouteWithContext,
  Link,
  Outlet,
} from "@tanstack/react-router";
import { collections, postKinds, singletons } from "@www/contracts";
import { LogOut } from "lucide-react";
import type { ReactNode } from "react";

import { PublishPanel } from "@/components/publish-panel";
import { Button, Notice } from "@/components/ui";
import { authClient } from "@/lib/auth";
import { entriesOf } from "@/lib/entries";

const Root = () => {
  const session = authClient.useSession();

  if (session.isPending) {
    return null;
  }
  if (!session.data) {
    return <SignIn />;
  }
  return (
    <div className="md:grid md:min-h-dvh md:grid-cols-[15rem_1fr]">
      <Sidebar email={session.data.user.email} />
      <main className="min-w-0 px-4 py-6 md:px-10 md:py-8">
        <Outlet />
      </main>
    </div>
  );
};

const SignIn = () => {
  const error = new URLSearchParams(window.location.search).get("error");
  return (
    <main className="grid min-h-dvh place-items-center px-4">
      <div className="w-full max-w-xs space-y-4 text-center">
        <h1 className="text-lg font-semibold">ahargunyllib.dev CMS</h1>
        {error !== null && (
          <Notice tone="error">
            Sign-in failed. Only the site owner’s GitHub account can sign in
            here.
          </Notice>
        )}
        <Button
          variant="primary"
          className="w-full"
          onClick={() => {
            void authClient.signIn.social({
              provider: "github",
              callbackURL: window.location.origin,
              errorCallbackURL: window.location.origin,
            });
          }}
        >
          Sign in with GitHub
        </Button>
      </div>
    </main>
  );
};

const NavGroup = ({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) => (
  <div>
    <p className="mb-1 px-2 text-xs font-medium tracking-wide text-neutral-500 uppercase">
      {title}
    </p>
    <ul className="space-y-0.5">{children}</ul>
  </div>
);

const navLink =
  "block rounded-md px-2 py-1.5 text-sm text-neutral-700 hover:bg-neutral-100 dark:text-neutral-300 dark:hover:bg-neutral-900";
const activeNavLink = {
  className:
    "bg-neutral-100 font-medium text-neutral-900 dark:bg-neutral-900 dark:text-white",
};

const Sidebar = ({ email }: { email: string }) => (
  <aside className="flex flex-col gap-6 border-b border-neutral-200 p-4 md:sticky md:top-0 md:h-dvh md:overflow-y-auto md:border-r md:border-b-0 dark:border-neutral-800">
    <Link to="/" className="px-2 font-semibold">
      ahargunyllib.dev
    </Link>
    <nav aria-label="Content" className="space-y-5">
      <NavGroup title="Pages">
        {entriesOf(singletons).map(([key, { label }]) => (
          <li key={key}>
            <Link
              to="/singletons/$key"
              params={{ key }}
              className={navLink}
              activeProps={activeNavLink}
            >
              {label}
            </Link>
          </li>
        ))}
      </NavGroup>
      <NavGroup title="Lists">
        {entriesOf(collections).map(([key, { label }]) => (
          <li key={key}>
            <Link
              to="/collections/$collection"
              params={{ collection: key }}
              className={navLink}
              activeProps={activeNavLink}
            >
              {label}
            </Link>
          </li>
        ))}
      </NavGroup>
      <NavGroup title="Posts">
        {entriesOf(postKinds).map(([kind, { label }]) => (
          <li key={kind}>
            <Link
              to="/posts/$kind"
              params={{ kind }}
              className={navLink}
              activeProps={activeNavLink}
            >
              {label}
            </Link>
          </li>
        ))}
        <li>
          <Link to="/media" className={navLink} activeProps={activeNavLink}>
            Media
          </Link>
        </li>
      </NavGroup>
    </nav>
    <div className="mt-auto space-y-4">
      <PublishPanel />
      <div className="flex items-center justify-between gap-2 border-t border-neutral-200 pt-3 dark:border-neutral-800">
        <span className="truncate text-xs text-neutral-500">{email}</span>
        <Button
          variant="ghost"
          aria-label="Sign out"
          onClick={() => {
            void authClient.signOut();
          }}
        >
          <LogOut className="size-4" />
        </Button>
      </div>
    </div>
  </aside>
);

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()(
  {
    component: Root,
    notFoundComponent: () => <Notice>This page doesn’t exist.</Notice>,
  }
);
