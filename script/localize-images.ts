/**
 * Point planet/fleet image fields at the self-hosted copies in
 * client/public/images instead of the original external URLs (mostly imgbb).
 * An entry with `"to": null` clears a field that holds an invalid value.
 *
 *   npx tsx script/localize-images.ts           # dry run: report only
 *   npx tsx script/localize-images.ts --apply   # write changes
 *
 * A row is only updated while its field still holds the exact original URL,
 * so the script is safe to re-run and never overwrites a newer edit.
 * Uses DATABASE_URL / CUSTOM_DATABASE_URL like the app.
 */
import { readFile, access } from "node:fs/promises";
import { resolve } from "node:path";
import { and, eq } from "drizzle-orm";
import { db, pool } from "../server/db";
import { planets, fleets } from "@shared/schema";

type Mapping = {
  table: "planets" | "fleets";
  id: string;
  name: string;
  field: "markerImage" | "image";
  from: string;
  to: string | null;
};

const apply = process.argv.includes("--apply");

async function main() {
  const mappings: Mapping[] = JSON.parse(
    await readFile(resolve(import.meta.dirname, "image-map.json"), "utf-8"),
  );

  // Never point the database at a file that doesn't exist.
  for (const to of new Set(mappings.map(m => m.to).filter((t): t is string => t !== null))) {
    await access(resolve(import.meta.dirname, "../client/public", `.${to}`));
  }

  let pending = 0, done = 0, alreadyLocal = 0, changedSince = 0, missing = 0;
  for (const m of mappings) {
    const table = m.table === "planets" ? planets : fleets;
    const column = m.field === "image" && m.table === "planets" ? planets.image : table.markerImage;
    const [row] = await db.select({ value: column }).from(table).where(eq(table.id, m.id));
    if (!row) { missing++; continue; }
    if (row.value === m.to) { alreadyLocal++; continue; }
    if (row.value !== m.from) {
      changedSince++;
      console.log(`skip ${m.table} "${m.name}" ${m.field}: changed since mapping was made`);
      continue;
    }
    pending++;
    if (apply) {
      await db.update(table).set({ [m.field]: m.to }).where(and(eq(table.id, m.id), eq(column, m.from)));
      done++;
    }
  }

  console.log(
    `${mappings.length} mappings: ${apply ? `${done} updated` : `${pending} would be updated`}, ` +
    `${alreadyLocal} already local, ${changedSince} changed since, ${missing} rows missing` +
    (apply ? "" : "  (dry run; pass --apply to write)"),
  );
}

main()
  .catch(err => { console.error(err); process.exitCode = 1; })
  .finally(() => pool.end());
