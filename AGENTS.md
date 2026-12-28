# AGENTS.md

The site's content lives in D1, not in files. `apps/web` is static and reads it from the api at build time, so a web build needs a running api (`vp run dev` at the root starts everything).

## Content model

`packages/contracts/src/content.ts` is the single source of truth. Each schema field's `.meta({ title, description, widget })` is what the CMS form shows, through `describeFields` in `fields.ts`.

- **Adding a field** needs no migration: records are JSON validated against these schemas. Make it optional, or give existing records a value, because `site.content` validates every record and a record that no longer fits fails the web build.
- **Adding a section**: add its schema to `singletons` or `collections` and to `SiteContent`. The CMS picks it up from the registry; the web page reads it from `getContent()` in `apps/web/src/lib/content.ts`.
- **Checks across records** go in `CheckedSiteContent` in `intro.ts`, which the build and the publish check both use. It fails on a home page Intro link such as `project:tuntas` that matches no record, so renaming or deleting a mentioned project or job blocks publishing until the Intro is fixed.
- **Short links** (`shortLinks`) make `ahargunyllib.dev/l/<slug>` redirect. The site build writes them to `dist/_redirects` (`apps/web/src/lib/short-links.ts`), which Alchemy sends to Cloudflare as redirect rules, so they change on publish like any content. Two links with one slug fail the check.
- **Posts** (blog, solution, writeup) are Markdown with kind-specific `meta`. `apps/web/src/content.config.ts` loads them into Astro collections so pages keep `getCollection()` and `render()`. A `scheduled` post goes live at `publishAt`: the api's cron (every 5 minutes, `scheduled` in `apps/api/src/index.ts`) marks it published and, when publishing is set up, rebuilds the site.

## Writing content

Every write goes through `apps/api/src/content.ts`, which the oRPC router and MCP both call. Keep new writes on the same pattern:

- **Revisions**: each update and delete saves the record's previous version in the `revision` table, in the same batch as the write. That table backs History, Recently deleted, and the "not live yet" list, so a write that skips it disappears from all three.
- **Conflicts**: saves take `expectedUpdatedAt` and fail with `CONFLICT` when the record changed after the editor opened it. Changes that aren't edits, such as reordering, keep `updatedAt` as it was.
- **Site changes**: call `touch()` only when the change affects the built site. Saving a draft post doesn't, so it doesn't mark the site as behind.
- **Publishing**: `publish.trigger` runs `checkContent` first and refuses if any record would fail the build. It starts `deploy.yml` with target `site`, which deploys only `apps/web` (`pnpm run deploy:site`); a push to `main` deploys everything.

## Design tokens

`packages/ui` (`@www/ui`) holds the design tokens and Markdown styles that web and cms share, plus the cms's shadcn/ui components (Base UI flavor, under `src/components`). Web imports `tokens.css` and `prose.css` from `site.css`. The cms imports `tailwind.css`, which clears Tailwind's palette and points shadcn's variables (`--background`, `--muted-foreground`, `--border`, `--ring`, …) at the tokens, so use shadcn's utilities (`bg-background`, `text-muted-foreground`, `border`, `text-destructive`) plus `text-faint`, `text-success`, `text-title`, and `max-w-page`; a raw Tailwind color like `neutral-500` doesn't exist there. Add a value to `tokens.css` first, then map it in `tailwind.css`. `apps/web/docs/DESIGN_SYSTEM.md` explains the system.

Add a shadcn component from `packages/ui` with `pnpm dlx shadcn@latest add <name>`; `components.json` there sets the Base UI style and the `@www/ui/*` aliases. Lint skips the generated components. The cms builds on them: Tiptap (with `@tiptap/markdown`, so bodies stay Markdown) for post bodies, react-dnd for reordering, and cmdk for the ⌘K menu.

## Database

Schema: `apps/api/src/db/schema.ts`. After changing it, run `vp run db:generate` and commit the new folder in `apps/api/migrations`. Alchemy applies migrations on `dev` and `deploy`.

The api's tests (`apps/api/src/*.test.ts`) run against a real D1: `createTestDb` in `apps/api/src/test/d1.ts` starts Miniflare in memory and applies every migration, seed included. Test a new write rule there, not with mocks.

## Sign-in

GitHub only, limited to `ADMIN_EMAILS`, checked when a user or session is created (`apps/api/src/auth.ts`). Any session is an admin. To try the CMS locally without a GitHub OAuth app, insert a `user` and `session` row into the local D1 file under `.alchemy/local/d1/` and set the cookie `better-auth.session_token=<token>.<base64 HMAC-SHA256 of the token keyed by BETTER_AUTH_SECRET>` (URL-encoded).

## MCP

`/mcp` on the api (`apps/api/src/mcp.ts`) exposes the content as MCP tools that call the same functions as the oRPC router, so add a tool there when you add a CMS action. Better Auth's `mcp` plugin makes the api the OAuth server for it: clients register themselves, the admin signs in and allows them on the CMS's `/connect` page, and tokens are bound to the `/mcp` URL. Discovery lives at `/.well-known/*`, which Hono routes to Better Auth. The OAuth tables come from `auth generate`, with arrays and JSON as plain text because the adapter serializes them on SQLite.

The CMS's Agents page lists the clients the admin allowed and disconnects them through `apps/api/src/agents.ts`, not Better Auth's endpoints: deleting a consent there leaves refresh tokens working, and deleting a self-registered client is refused. Disconnecting deletes the admin's consent and tokens, and the client once nobody else has it connected. Access tokens are JWTs that live an hour, so `/mcp` also checks that the token's consent still exists and is older than the token. Agents can't list or disconnect agents over MCP.

## Domains

`api.ahargunyllib.dev` and `cdn.ahargunyllib.dev` belong to another project (home), which is why the api is `www-api`. Domains attach only when `ALCHEMY_STAGE=prod`, which the `deploy` script sets.

## Agent skills

### Issue tracker

Issues live in this repo's GitHub Issues (`ahargunyllib/www`), managed with the `gh` CLI. See `docs/agents/issue-tracker.md`.

### Triage labels

The five default triage labels: `needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: one `GLOSSARY.md` and `docs/adr/` at the repo root, created as needed. See `docs/agents/domain.md`.
