import { readdir, readFile } from "node:fs/promises";
import path from "node:path";

import { convertV4MiniflareOptions, Miniflare } from "miniflare";

import { createDb } from "../db/index.ts";

const MIGRATIONS = path.join(import.meta.dirname, "../../migrations");

/** Every migration's statements, oldest first, as `vp run dev` and the deploy apply them. */
const migrationStatements = async () => {
  const items = await readdir(MIGRATIONS, { withFileTypes: true });
  const folders = items
    .filter((item) => item.isDirectory())
    .map((item) => item.name)
    .toSorted((a, b) => a.localeCompare(b));
  const files = await Promise.all(
    folders.map(
      async (folder) =>
        await readFile(path.join(MIGRATIONS, folder, "migration.sql"), "utf-8")
    )
  );
  return files.flatMap((sql) =>
    sql
      .split("--> statement-breakpoint")
      .map((statement) => statement.trim())
      .filter(Boolean)
  );
};

/**
 * A real D1 database, run by Miniflare in memory, with every migration applied. That includes
 * the seed migration, so it starts with the site's content as it was imported.
 */
export const createTestDb = async () => {
  const miniflare = new Miniflare(
    convertV4MiniflareOptions({
      modules: true,
      script: "export default {};",
      compatibilityDate: "2026-12-01",
      // Skips fetching request.cf data from Cloudflare, so tests never use the network.
      cf: false,
      d1Databases: { DB: "test" },
    })
  );
  const d1 = await miniflare.getD1Database("DB");
  const statements = await migrationStatements();
  await d1.batch(statements.map((statement) => d1.prepare(statement)));
  return {
    // Miniflare's D1 is a proxy to the one in workerd, typed from its own copy of workers-types.
    // oxlint-disable-next-line typescript/no-unsafe-class-instance-assignment
    db: createDb(d1),
    dispose: async () => {
      await miniflare.dispose();
    },
  };
};
