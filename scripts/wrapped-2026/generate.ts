// 2026 Wrapped generator. Read-only: SELECTs only (enforced in data.ts).
//   npm run wrapped        → public/reports/wrapped-<last logged day>.html + scripts/wrapped-2026/out/{cards,stories}.html
// Brief: docs/wrapped-2026.md
import fs from "node:fs";
import path from "node:path";

process.loadEnvFile(path.join(__dirname, "../../.env.local"));

async function main() {
  const { loadWrapped, loadBannedTerms, closeDb } = await import("./data");
  const { reportHtml, cardsHtml } = await import("./template");

  const w = await loadWrapped();
  const banned = await loadBannedTerms();
  await closeDb();

  const report = reportHtml(w);
  const cards = cardsHtml(w);
  const stories = cardsHtml(w, "story");

  // Privacy guard: fail if a person's name, a private place or a banned word appears anywhere in the output
  // (page source included). Allowed public strings (padel venues, the milk tea shops shown, my own byline) are
  // removed first so they can't false-match a name.
  const escRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const decode = (s: string) => s.replace(/&amp;/g, "&").replace(/&#39;/g, "'").replace(/&quot;/g, '"');
  const problems: string[] = [];
  for (const [file, html] of [["report", report], ["cards", cards], ["stories", stories]] as const) {
    let text = decode(html);
    const allowed = [...banned.venues, ...w.tea.shops.top.map((s) => s.shop), "Nigel Rimando"];
    for (const v of allowed) text = text.replace(new RegExp(escRe(v), "gi"), " ");
    for (const [kind, terms] of [["name", banned.names], ["place", banned.places], ["word", banned.words]] as const)
      for (const t of terms) {
        const m = text.match(new RegExp(`(?<![\\p{L}\\d])${escRe(t)}(?![\\p{L}\\d])`, "iu"));
        if (m) problems.push(`${file}: ${kind} #${terms.indexOf(t)} found near "…${text.slice(Math.max(0, m.index! - 30), m.index! + t.length + 30).replace(/\s+/g, " ")}…"`);
      }
  }
  if (problems.length) {
    console.error(`[wrapped] privacy guard FAILED (${problems.length}). Nothing written.\n` + problems.join("\n"));
    process.exit(1);
  }

  const reportsDir = path.join(__dirname, "../../public/reports");
  const name = `wrapped-${w.lastLogged.replace(/-/g, "")}.html`;
  for (const f of fs.readdirSync(reportsDir))
    if (/^wrapped-\d{8}\.html$/.test(f) && f !== name) {
      fs.unlinkSync(path.join(reportsDir, f));
      console.log(`[wrapped] removed older ${f}`);
    }
  fs.writeFileSync(path.join(reportsDir, name), report);

  const outDir = path.join(__dirname, "out");
  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(path.join(outDir, "cards.html"), cards);
  fs.writeFileSync(path.join(outDir, "stories.html"), stories);

  console.log(`[wrapped] privacy guard passed (${banned.names.length} names, ${banned.places.length} places checked)`);
  console.log(`[wrapped] wrote public/reports/${name} (${(report.length / 1024).toFixed(0)} KB) and scripts/wrapped-2026/out/{cards,stories}.html`);
  console.log(`[wrapped] data through ${w.lastLogged}: ${w.tea.cups} cups · ${w.bike.rides} rides · ${w.pad.sets} sets · ${w.g.workouts} workouts`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
