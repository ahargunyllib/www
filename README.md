# www

The personal website of Nugraha Billy Viandy at [ahargunyllib.dev](https://ahargunyllib.dev), the CMS that edits it, and the API between them.

| App | What it is | Where |
| --- | --- | --- |
| [`apps/web`](apps/web) | The site. Astro, fully static. | ahargunyllib.dev |
| [`apps/cms`](apps/cms) | The editor. React, TanStack Router and Query. | cms.ahargunyllib.dev |
| [`apps/api`](apps/api) | Content, media, and sign-in. Hono and oRPC on a Cloudflare Worker, with D1, R2, and Better Auth. | www-api.ahargunyllib.dev |
| [`packages/contracts`](packages/contracts) | The content schemas and the API contract all three share. | |

One Alchemy stack, [`alchemy.run.ts`](alchemy.run.ts), deploys all of it to Cloudflare.

## How content gets to the site

1. You edit in the CMS. Every save goes straight to D1 through the api.
2. **Publish** in the CMS starts [`.github/workflows/deploy.yml`](.github/workflows/deploy.yml).
3. The deploy builds `apps/web`, which reads all published content from the api once and writes static pages.

So the site stays static and fast, and an edit is live about two minutes after Publish.

## Develop

Needs Node 24 and pnpm 12 (or [Vite+](https://viteplus.dev), `vp`).

```sh
vp install
cp .env.example .env   # fill in the values; see the comments in the file
vp run dev             # api :3000, cms :3001, web :4321, with a local D1 and R2
```

`vp run dev` runs `alchemy dev`. It needs no Cloudflare account. On the first run it applies the migrations in [`apps/api/migrations`](apps/api/migrations), which include the site's current content.

Before you push, `vp run ready` checks format, lint, unused code, and types.

## Deploy

Pushing to `main` deploys. To deploy from your machine: `vp run deploy` (needs `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`).

The deploy workflow needs these secrets in the GitHub environment `production`:

| Secret | Value |
| --- | --- |
| `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID` | Cloudflare access for Alchemy |
| `BETTER_AUTH_SECRET` | A long random string |
| `CMS_GITHUB_CLIENT_ID`, `CMS_GITHUB_CLIENT_SECRET` | A GitHub OAuth app with the callback `https://www-api.ahargunyllib.dev/api/auth/callback/github` |
| `ADMIN_EMAILS` | The GitHub email(s) allowed into the CMS |
| `CMS_DEPLOY_TOKEN` | A fine-grained token for this repository with Actions read and write, so Publish can start the deploy |

GitHub doesn't allow secret names that start with `GITHUB_`, hence the `CMS_` prefix.
