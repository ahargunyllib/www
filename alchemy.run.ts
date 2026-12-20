import * as Cloudflare from "@alchemy.run/cloudflare";
import * as Alchemy from "alchemy";
import * as Output from "alchemy/Output";
import * as Config from "effect/Config";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Redacted from "effect/Redacted";

// The whole product in one stack: the api (Worker + D1 + R2), the CMS, and the static site.
// `vp run dev` runs every piece locally; `vp run deploy` ships the prod stage.

// Set by the deploy and destroy scripts in package.json.
const isProd = process.env.ALCHEMY_STAGE === "prod";

// home already serves api.ahargunyllib.dev and cdn.ahargunyllib.dev.
const DOMAINS = {
  web: "ahargunyllib.dev",
  cms: "cms.ahargunyllib.dev",
  api: "www-api.ahargunyllib.dev",
};

const DEV_PORTS = { api: 3000, cms: 3001 };

const cmsOrigin = isProd
  ? `https://${DOMAINS.cms}`
  : `http://localhost:${DEV_PORTS.cms}`;

// The api's public URL. In prod it must be the custom domain, not workers.dev: the GitHub OAuth
// callback is registered there, and the session cookie has to share ahargunyllib.dev with the CMS.
const publicApiUrl = isProd ? `https://${DOMAINS.api}` : Cloudflare.Worker.URL;

export const Database = Cloudflare.D1.Database("Database", {
  migrations: "./apps/api/migrations",
});

// Images and files used in posts. The api serves them at /media/<key>.
export const Media = Cloudflare.R2.Bucket("Media");

export const Api = Cloudflare.Worker("Api", {
  main: "./apps/api/src/index.ts",
  domain: isProd ? DOMAINS.api : undefined,
  compatibility: {
    flags: ["nodejs_compat"],
  },
  observability: {
    enabled: true,
  },
  // Publishes scheduled posts whose time has come. See `scheduled` in apps/api/src/index.ts.
  crons: ["*/5 * * * *"],
  env: {
    DB: Database,
    MEDIA: Media,
    API_URL: publicApiUrl,
    CMS_ORIGIN: cmsOrigin,
    BETTER_AUTH_SECRET: Config.Redacted("BETTER_AUTH_SECRET"),
    // A GitHub OAuth app; its callback is <API_URL>/api/auth/callback/github.
    GITHUB_CLIENT_ID: Config.String("GITHUB_CLIENT_ID"),
    GITHUB_CLIENT_SECRET: Config.Redacted("GITHUB_CLIENT_SECRET"),
    // Comma-separated. Only these GitHub accounts (by primary email) can sign in to the CMS.
    ADMIN_EMAILS: Config.String("ADMIN_EMAILS"),
    // Publish runs .github/workflows/deploy.yml. A fine-grained token with Actions read and write
    // on this repository. Optional: while it's empty, the CMS shows Publish as not set up.
    GITHUB_DEPLOY_TOKEN: Config.Redacted("GITHUB_DEPLOY_TOKEN").pipe(
      Config.withDefault(Redacted.make(""))
    ),
    GITHUB_REPOSITORY: Config.String("GITHUB_REPOSITORY").pipe(
      Config.withDefault("ahargunyllib/www")
    ),
  },
  dev: {
    port: DEV_PORTS.api,
  },
});

export type ApiEnv = Cloudflare.InferEnv<typeof Api>;

export default Alchemy.Stack(
  "www",
  {
    providers: Cloudflare.providers(),
    // `alchemy dev` keeps state in .alchemy/ next to the local D1 data.
    state: Layer.unwrap(
      Effect.gen(function* () {
        const { dev } = yield* Alchemy.AlchemyContext;
        return dev ? Alchemy.localState() : Cloudflare.state();
      })
    ),
  },
  Effect.gen(function* () {
    const api = yield* Api;
    const apiUrl = isProd ? `https://${DOMAINS.api}` : api.url.as<string>();

    const cms = yield* Cloudflare.Website.Vite("Cms", {
      rootDir: "./apps/cms",
      domain: isProd ? DOMAINS.cms : undefined,
      assets: {
        htmlHandling: "auto-trailing-slash",
        notFoundHandling: "single-page-application",
      },
      env: {
        VITE_API_URL: apiUrl,
      },
      dev: {
        port: DEV_PORTS.cms,
      },
    });

    // The build reads published content from the api, so it runs on every deploy: a Publish in
    // the CMS changes the content without changing any file here.
    //
    // Publish deploys only this resource (`deploy:site`, `--include Web`), and Alchemy includes
    // whatever it depends on. Reading the api's URL from `api.urls` makes the api one of those,
    // so in prod SITE_API_URL, when set, gives the URL instead and the site stands alone.
    const siteApiUrl = isProd ? process.env.SITE_API_URL : undefined;
    const web = yield* Cloudflare.Website.StaticSite("Web", {
      command: "pnpm build",
      cwd: "./apps/web",
      outdir: "dist",
      memo: false,
      domain: isProd ? DOMAINS.web : undefined,
      assets: {
        notFoundHandling: "404-page",
      },
      env: {
        // workers.dev, not the custom domain: Bot Fight Mode on ahargunyllib.dev answers 403 to
        // GitHub's runners, and the build only reads public content, so it needs no cookie.
        // Under `alchemy dev` there's no workers.dev URL, so it falls back to localhost.
        API_URL:
          siteApiUrl !== undefined && siteApiUrl !== ""
            ? siteApiUrl
            : api.urls.pipe(
                Output.map((urls: string[]) => {
                  const url =
                    urls.find((candidate) =>
                      candidate.endsWith(".workers.dev")
                    ) ?? urls[0];
                  if (url === undefined) {
                    throw new Error("The api has no URL for the site build");
                  }
                  return url;
                })
              ),
      },
      dev: {
        command: "pnpm dev",
      },
    });

    return {
      api: apiUrl,
      cms: cms.url,
      web: web.url,
    };
  })
);
