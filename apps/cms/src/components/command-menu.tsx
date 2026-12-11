import { useMutation, useQueries, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import type { NavigateOptions } from "@tanstack/react-router";
import { collections, postKinds, singletons } from "@www/contracts";
import {
  Command,
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
  CommandShortcut,
} from "@www/ui/components/command";
import {
  ArchiveRestore,
  Bot,
  FileText,
  Image as ImageIcon,
  LayoutList,
  LogOut,
  PanelsTopLeft,
  Plus,
  Rocket,
} from "lucide-react";
import { useEffect } from "react";
import type { ReactNode } from "react";
import { toast } from "sonner";

import { errorMessage, orpc, problemsFrom } from "@/lib/api";
import { authClient } from "@/lib/auth";
import { entriesOf } from "@/lib/entries";

const display = (value: unknown) =>
  typeof value === "string" || typeof value === "number" ? String(value) : "";

/** Opens and closes the menu with ⌘K or Ctrl+K. */
export const useCommandMenuShortcut = (toggle: () => void) => {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        toggle();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [toggle]);
};

// As a shortcut slot, so the item hides its check mark and the hint sits at the end.
const Hint = ({ children }: { children: ReactNode }) => (
  <CommandShortcut className="text-faint truncate pl-3 tracking-normal">
    {children}
  </CommandShortcut>
);

/**
 * Search everything the CMS edits and jump to it, start a new entry or post, or
 * publish. Entries and posts load when the menu first opens.
 */
export const CommandMenu = ({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) => {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const collectionKeys = entriesOf(collections);
  const kinds = entriesOf(postKinds);

  const entryLists = useQueries({
    queries: collectionKeys.map(([collection]) => ({
      ...orpc.collections.list.queryOptions({ input: { collection } }),
      enabled: open,
    })),
  });
  const postLists = useQueries({
    queries: kinds.map(([kind]) => ({
      ...orpc.posts.list.queryOptions({ input: { kind } }),
      enabled: open,
    })),
  });

  const publish = useMutation(
    orpc.publish.trigger.mutationOptions({
      onSuccess: () => {
        toast.success("Publishing. The site updates in a few minutes.");
        setTimeout(() => {
          void queryClient.invalidateQueries({ queryKey: orpc.publish.key() });
        }, 3000);
      },
      onError: (error) => {
        const problems = problemsFrom(error);
        toast.error(
          problems.length > 0
            ? `${errorMessage(error)}. See the problems under Publish in the sidebar.`
            : errorMessage(error)
        );
        void queryClient.invalidateQueries({ queryKey: orpc.publish.key() });
      },
    })
  );

  const go = (options: NavigateOptions) => {
    onOpenChange(false);
    void navigate(options);
  };

  return (
    <CommandDialog
      open={open}
      onOpenChange={onOpenChange}
      title="Search the CMS"
      description="Find a page, entry, or post, or run an action."
      className="sm:max-w-lg"
    >
      <Command>
        <CommandInput placeholder="Search pages, entries, and posts…" />
        <CommandList className="max-h-96">
          <CommandEmpty>
            Nothing matches. Try a title or a section.
          </CommandEmpty>
          <CommandGroup heading="Go to">
            {entriesOf(singletons).map(([key, { label }]) => (
              <CommandItem
                key={key}
                value={`page ${label}`}
                onSelect={() => {
                  go({ to: "/singletons/$key", params: { key } });
                }}
              >
                <PanelsTopLeft /> {label}
              </CommandItem>
            ))}
            {collectionKeys.map(([key, { label }]) => (
              <CommandItem
                key={key}
                value={`list ${label}`}
                onSelect={() => {
                  go({
                    to: "/collections/$collection",
                    params: { collection: key },
                  });
                }}
              >
                <LayoutList /> {label}
              </CommandItem>
            ))}
            {kinds.map(([kind, { label }]) => (
              <CommandItem
                key={kind}
                value={`posts ${label}`}
                onSelect={() => {
                  go({ to: "/posts/$kind", params: { kind } });
                }}
              >
                <FileText /> {label}
              </CommandItem>
            ))}
            <CommandItem
              value="media files images"
              onSelect={() => {
                go({ to: "/media" });
              }}
            >
              <ImageIcon /> Media
            </CommandItem>
            <CommandItem
              value="recently deleted trash restore undo"
              onSelect={() => {
                go({ to: "/deleted" });
              }}
            >
              <ArchiveRestore /> Recently deleted
            </CommandItem>
            <CommandItem
              value="agents mcp connected apps disconnect access"
              onSelect={() => {
                go({ to: "/agents" });
              }}
            >
              <Bot /> Agents
            </CommandItem>
          </CommandGroup>
          <CommandSeparator />
          <CommandGroup heading="Create">
            {kinds.map(([kind, { label }]) => (
              <CommandItem
                key={kind}
                value={`new post ${label}`}
                onSelect={() => {
                  go({ to: "/posts/$kind/$id", params: { kind, id: "new" } });
                }}
              >
                <Plus /> New post in {label}
              </CommandItem>
            ))}
            {collectionKeys.map(([key, { label }]) => (
              <CommandItem
                key={key}
                value={`new entry ${label}`}
                onSelect={() => {
                  go({
                    to: "/collections/$collection/$id",
                    params: { collection: key, id: "new" },
                  });
                }}
              >
                <Plus /> New entry in {label}
              </CommandItem>
            ))}
          </CommandGroup>
          <CommandSeparator />
          <CommandGroup heading="Posts">
            {postLists.flatMap(({ data }, index) => {
              const [kind, info] = kinds[index] ?? [];
              if (kind === undefined || info === undefined) {
                return [];
              }
              return (data ?? []).map((post) => (
                <CommandItem
                  key={post.id}
                  value={`${post.title} ${post.slug} ${post.id}`}
                  onSelect={() => {
                    go({
                      to: "/posts/$kind/$id",
                      params: { kind, id: post.id },
                    });
                  }}
                >
                  <FileText />
                  <span className="truncate">{post.title}</span>
                  <Hint>
                    {info.label}
                    {post.status === "draft" && " · Draft"}
                  </Hint>
                </CommandItem>
              ));
            })}
          </CommandGroup>
          <CommandGroup heading="Entries">
            {entryLists.flatMap(({ data }, index) => {
              const [collection, info] = collectionKeys[index] ?? [];
              if (collection === undefined || info === undefined) {
                return [];
              }
              return (data ?? []).map((entry) => {
                const title =
                  display(entry.data[info.titleField]) || "Untitled";
                return (
                  <CommandItem
                    key={entry.id}
                    value={`${title} ${display(entry.data[info.subtitleField])} ${entry.id}`}
                    onSelect={() => {
                      go({
                        to: "/collections/$collection/$id",
                        params: { collection, id: entry.id },
                      });
                    }}
                  >
                    <LayoutList />
                    <span className="truncate">{title}</span>
                    <Hint>{info.label}</Hint>
                  </CommandItem>
                );
              });
            })}
          </CommandGroup>
          <CommandSeparator />
          <CommandGroup heading="Actions">
            <CommandItem
              value="publish site deploy"
              disabled={publish.isPending}
              onSelect={() => {
                onOpenChange(false);
                publish.mutate({});
              }}
            >
              <Rocket /> Publish site
            </CommandItem>
            <CommandItem
              value="sign out log out"
              onSelect={() => {
                onOpenChange(false);
                void authClient.signOut();
              }}
            >
              <LogOut /> Sign out
            </CommandItem>
          </CommandGroup>
        </CommandList>
      </Command>
    </CommandDialog>
  );
};
