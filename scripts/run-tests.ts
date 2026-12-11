import { SCENARIOS, runScenario } from "../lib/testlab";

const only = process.argv.slice(2);
const skip = (process.env.EXCLUDE ?? "").split(",").filter(Boolean);
const list = SCENARIOS.filter((s) => (only.length === 0 || only.some((o) => s.id.startsWith(o))) && !skip.includes(s.id));
// The mail-order scenarios (Q01, Q02) point the whole process at a fake mail server, so run them on their own: CONC=1.
const conc = Number(process.env.CONC ?? 4);

async function main() {
  const results: Awaited<ReturnType<typeof runScenario>>[] = [];
  let i = 0;
  await Promise.all(
    Array.from({ length: conc }, async () => {
      while (i < list.length) {
        const s = list[i++];
        const t = Date.now();
        try {
          const r = await runScenario(s.id);
          results.push(r);
          console.log(`${r.status.toUpperCase().padEnd(6)} ${s.id} ${s.name} — ${r.checks_passed}/${r.checks_total} checks, ${((Date.now() - t) / 1000).toFixed(0)}s`);
        } catch (e) {
          console.log(`CRASH  ${s.id} ${e instanceof Error ? e.message : e}`);
        }
      }
    }),
  );
  console.log("\n=== FAILURES ===");
  for (const r of results.sort((a, b) => a.scenario_id.localeCompare(b.scenario_id))) {
    const bad = r.log.filter((e) => (e.kind === "check" && !e.pass) || (e.kind === "exception" && /unexpected error/.test(e.text)));
    if (!bad.length) continue;
    console.log(`\n## ${r.scenario_id}`);
    for (const e of bad) console.log(`  ✗ ${e.text}${e.detail ? "\n      " + e.detail.slice(0, 400) : ""}`);
  }
  const tot = results.reduce((s, r) => s + r.checks_total, 0);
  const ok = results.reduce((s, r) => s + r.checks_passed, 0);
  console.log(`\nSUMMARY: ${results.filter((r) => r.status === "passed").length}/${results.length} scenarios passed, ${ok}/${tot} checks`);
  process.exit(0);
}
main();
