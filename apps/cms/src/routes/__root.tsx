import type { QueryClient } from "@tanstack/react-query";
import {
  createRootRouteWithContext,
  Outlet,
  useLocation,
} from "@tanstack/react-router";
import { Button } from "@www/ui/components/button";
import {
  SidebarInset,
  SidebarProvider,
  SidebarTrigger,
} from "@www/ui/components/sidebar";
import { Toaster } from "@www/ui/components/sonner";
import { TooltipProvider } from "@www/ui/components/tooltip";
import { lazy, Suspense, useCallback, useState } from "react";

import { AppSidebar, Brand } from "@/components/app-sidebar";
import { Notice } from "@/components/notice";
import { PageHeader } from "@/components/page-header";
import { authClient } from "@/lib/auth";
import { useCommandMenuShortcut } from "@/lib/command-menu-shortcut";

// cmdk and the menu's dialog load the first time it opens, not with every page.
const CommandMenu = lazy(async () => {
  const module = await import("@/components/command-menu");
  return { default: module.CommandMenu };
});

const Root = () => {
  const session = authClient.useSession();
  const pathname = useLocation({ select: (location) => location.pathname });

  // Connecting an agent has its own sign-in, and no editor around it.
  if (pathname === "/connect") {
    return <Outlet />;
  }
  if (session.isPending) {
    return null;
  }
  return (
    <TooltipProvider delay={400}>
      {session.data ? <App email={session.data.user.email} /> : <SignIn />}
      <Toaster position="bottom-right" />
    </TooltipProvider>
  );
};

const App = ({ email }: { email: string }) => {
  const [searchOpen, setSearchOpen] = useState(false);
  // Stays mounted after the first open, so closing it animates.
  const [searchUsed, setSearchUsed] = useState(false);
  const openSearch = useCallback((open: boolean) => {
    setSearchOpen(open);
    if (open) {
      setSearchUsed(true);
    }
  }, []);
  const toggleSearch = useCallback(() => {
    setSearchOpen((open) => !open);
    setSearchUsed(true);
  }, []);
  useCommandMenuShortcut(toggleSearch);

  return (
    <>
      <SidebarProvider>
        <a
          href="#main"
          className="bg-primary text-primary-foreground sr-only rounded-md px-3 py-2 text-sm focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50"
        >
          Skip to content
        </a>
        <AppSidebar
          email={email}
          onSearch={() => {
            openSearch(true);
          }}
        />
        <SidebarInset id="main" className="min-w-0">
          <div className="flex h-14 items-center justify-between gap-3 border-b px-4 md:hidden">
            <Brand />
            <SidebarTrigger aria-label="Open menu" />
          </div>
          <div className="px-4 pt-6 pb-16 md:px-10 md:pt-0">
            <Outlet />
          </div>
        </SidebarInset>
      </SidebarProvider>
      {searchUsed && (
        <Suspense>
          <CommandMenu open={searchOpen} onOpenChange={openSearch} />
        </Suspense>
      )}
    </>
  );
};

const SignIn = () => {
  const error = new URLSearchParams(window.location.search).get("error");
  return (
    <main className="grid min-h-dvh place-items-center px-4">
      <div className="flex w-full max-w-xs flex-col items-center gap-6 text-center">
        <div className="flex flex-col items-center gap-2">
          <h1 className="text-title font-serif leading-tight font-semibold tracking-[-0.01em]">
            ahargunyllib.dev
          </h1>
          <p className="text-muted-foreground text-sm">
            Sign in to edit the site’s content.
          </p>
        </div>
        {error !== null && (
          <Notice tone="error">
            Sign-in failed. Only the site owner’s GitHub account can sign in
            here.
          </Notice>
        )}
        <Button
          size="lg"
          className="w-full"
          onClick={() => {
            void authClient.signIn.social({
              provider: "github",
              callbackURL: window.location.origin,
              errorCallbackURL: window.location.origin,
            });
          }}
        >
          Continue with GitHub
        </Button>
      </div>
    </main>
  );
};

const NotFound = () => (
  <div className="max-w-(--content-width)">
    <PageHeader
      title="Page not found"
      description="This page doesn’t exist. Pick something from the menu, or press ⌘K to search."
    />
  </div>
);

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()(
  {
    component: Root,
    notFoundComponent: NotFound,
  }
);
