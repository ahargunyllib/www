import { Link, useRouterState } from "@tanstack/react-router";
import type { LinkProps } from "@tanstack/react-router";
import { collections, postKinds, singletons } from "@www/contracts";
import { Button } from "@www/ui/components/button";
import { Kbd } from "@www/ui/components/kbd";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from "@www/ui/components/sidebar";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@www/ui/components/tooltip";
import { LogOut, Search } from "lucide-react";
import type { ReactNode } from "react";

import { authClient } from "@/lib/auth";
import { entriesOf } from "@/lib/entries";
import { MOD } from "@/lib/keys";

import { PublishPanel } from "./publish-panel";

export const Brand = () => (
  <Link
    to="/"
    className="text-heading text-foreground flex items-baseline gap-2 rounded-sm font-serif leading-tight font-semibold tracking-[-0.01em]"
  >
    ahargunyllib.dev
    <span className="text-faint font-sans text-xs font-medium tracking-[0.05em] uppercase">
      CMS
    </span>
  </Link>
);

const Group = ({ label, children }: { label: string; children: ReactNode }) => (
  <SidebarGroup>
    <SidebarGroupLabel className="text-faint text-xs font-medium tracking-[0.05em] uppercase">
      {label}
    </SidebarGroupLabel>
    <SidebarGroupContent>
      <SidebarMenu>{children}</SidebarMenu>
    </SidebarGroupContent>
  </SidebarGroup>
);

const NavItem = ({
  href,
  label,
  link,
}: {
  /** The path this item and the pages under it live at. */
  href: string;
  label: string;
  link: LinkProps;
}) => {
  const pathname = useRouterState({
    select: (state) => state.location.pathname,
  });
  const active = pathname === href || pathname.startsWith(`${href}/`);
  // On a phone the sidebar is a sheet over the page; picking a page closes it.
  const { setOpenMobile } = useSidebar();
  return (
    <SidebarMenuItem>
      <SidebarMenuButton
        isActive={active}
        render={<Link {...link} />}
        className="text-sidebar-foreground"
        onClick={() => {
          setOpenMobile(false);
        }}
      >
        {label}
      </SidebarMenuButton>
    </SidebarMenuItem>
  );
};

export const AppSidebar = ({
  email,
  onSearch,
}: {
  email: string;
  onSearch: () => void;
}) => {
  const { setOpenMobile } = useSidebar();
  return (
    <Sidebar>
      <SidebarHeader className="gap-4 px-4 pt-7">
        <div className="px-2">
          <Brand />
        </div>
        <Button
          variant="outline"
          className="bg-card text-faint w-full justify-start gap-2 font-normal"
          onClick={() => {
            setOpenMobile(false);
            onSearch();
          }}
        >
          <Search />
          Search
          <Kbd className="ml-auto">{MOD}K</Kbd>
        </Button>
      </SidebarHeader>
      <SidebarContent className="px-2 pt-2">
        <Group label="Pages">
          {entriesOf(singletons).map(([key, { label }]) => (
            <NavItem
              key={key}
              href={`/singletons/${key}`}
              label={label}
              link={{ to: "/singletons/$key", params: { key } }}
            />
          ))}
        </Group>
        <Group label="Lists">
          {entriesOf(collections).map(([key, { label }]) => (
            <NavItem
              key={key}
              href={`/collections/${key}`}
              label={label}
              link={{
                to: "/collections/$collection",
                params: { collection: key },
              }}
            />
          ))}
        </Group>
        <Group label="Posts">
          {entriesOf(postKinds).map(([kind, { label }]) => (
            <NavItem
              key={kind}
              href={`/posts/${kind}`}
              label={label}
              link={{ to: "/posts/$kind", params: { kind } }}
            />
          ))}
          <NavItem href="/media" label="Media" link={{ to: "/media" }} />
        </Group>
        <Group label="History">
          <NavItem
            href="/deleted"
            label="Recently deleted"
            link={{ to: "/deleted" }}
          />
        </Group>
        <Group label="Access">
          <NavItem href="/agents" label="Agents" link={{ to: "/agents" }} />
        </Group>
      </SidebarContent>
      <SidebarFooter className="gap-5 px-4 pb-6">
        <PublishPanel />
        <div className="flex items-center justify-between gap-2 border-t pt-3">
          <span className="text-faint truncate px-2 text-xs">{email}</span>
          <Tooltip>
            <TooltipTrigger
              render={
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label="Sign out"
                  className="text-faint"
                  onClick={() => {
                    void authClient.signOut();
                  }}
                />
              }
            >
              <LogOut />
            </TooltipTrigger>
            <TooltipContent>Sign out</TooltipContent>
          </Tooltip>
        </div>
      </SidebarFooter>
    </Sidebar>
  );
};
