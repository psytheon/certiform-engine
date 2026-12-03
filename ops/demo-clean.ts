/**
 * Deletes all data of the demo event (submissions, certificates, members that
 * came from it, and any override row). Never touches other events.
 *
 * Usage: npm run ops:demo-clean            (dry run: shows counts)
 *        npm run ops:demo-clean -- --yes   (deletes)
 */
import { parseArgs } from "node:util";
import { getSupabaseClient } from "@/server/db";
import { ensureEnv } from "./_env";
import { fatal, ok, warn } from "./_ui";

const DEMO_SLUG = "demo";

async function count(table: string, column: string): Promise<number> {
  const { count: n, error } = await getSupabaseClient()
    .from(table)
    .select("*", { count: "exact", head: true })
    .eq(column, DEMO_SLUG);
  if (error) throw new Error(`${table}: ${error.message}`);
  return n ?? 0;
}

async function main(): Promise<void> {
  const { values } = parseArgs({ options: { yes: { type: "boolean", default: false } } });
  ensureEnv();

  const subs = await count("submissions", "event_slug");
  const members = await count("members", "source_event");
  console.log(`Demo kayıtları: ${subs} katılım/sertifika, ${members} üye.`);

  if (!values.yes) {
    console.log(warn("Deneme modu: hiçbir şey silinmedi. Silmek için --yes ekle."));
    return;
  }

  const db = getSupabaseClient();
  // certificates cascade from submissions
  for (const [table, column] of [
    ["submissions", "event_slug"],
    ["members", "source_event"],
    ["event_overrides", "slug"],
  ] as const) {
    const { error } = await db.from(table).delete().eq(column, DEMO_SLUG);
    if (error) fatal(`${table} silinemedi: ${error.message}`);
  }
  console.log(ok("Demo kayıtları silindi. Gerçek etkinlik verilerine dokunulmadı."));
}

main().catch((err) => fatal(err instanceof Error ? err.message : String(err)));
