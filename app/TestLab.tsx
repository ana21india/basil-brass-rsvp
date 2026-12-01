"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

type Entry = { t: number; kind: "step" | "info" | "check" | "exception"; text: string; pass?: boolean; detail?: string };
type Run = {
  id: number; scenario_id: string; started_at: number; finished_at: number | null;
  status: "running" | "passed" | "failed" | "error"; checks_total: number; checks_passed: number;
  log: Entry[]; exceptions: { kind: string; detail: string }[]; event_ids: string[];
};
type Scn = { id: string; category: string; name: string; description: string };
type ScoredRow = { id: string; title: string; points: number; earned: number; state: "earned" | "failed" | "not_run"; scenarios: string[]; failing: string[]; missing: string[] };
type Rubric = { total: number; max: number; rows: ScoredRow[] };
type Data = { scenarios: Scn[]; runs: Record<string, Run>; liveMail: boolean; rubric?: Rubric };
type OpenTab = "Guests" | "Mail threads" | "Headcount" | "Host alerts";

const CATS = ["Validation", "Reminders", "Replies", "Seating", "VIP", "Host decisions", "Robustness", "Integrations"];

export default function TestLab({ onOpen }: { onOpen: (eventId: string, tab: OpenTab) => void }) {
  const [data, setData] = useState<Data | null>(null);
  const [err, setErr] = useState("");
  const [running, setRunning] = useState<Record<string, "queued" | "running">>({});
  const [open, setOpen] = useState<string | null>(null);
  const [filter, setFilter] = useState<"all" | "problems">("all");
  const busy = useRef(false);

  const load = useCallback(async () => {
    try {
      const r = await fetch("/api/tests", { cache: "no-store" });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || "failed");
      setData(j);
      setErr("");
    } catch (e) {
      setErr(e instanceof Error ? e.message : "failed");
    }
  }, []);
  useEffect(() => {
    load();
    const i = setInterval(load, 3000);
    return () => clearInterval(i);
  }, [load]);

  async function runMany(ids: string[]) {
    if (busy.current || ids.length === 0) return;
    busy.current = true;
    setRunning((r) => ({ ...r, ...Object.fromEntries(ids.map((i) => [i, "queued" as const])) }));
    const queue = [...ids];
    const worker = async () => {
      while (queue.length) {
        const id = queue.shift()!;
        setRunning((r) => ({ ...r, [id]: "running" }));
        try {
          await fetch("/api/tests/run", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id }) });
        } catch {
          /* the next refresh shows the stored result */
        }
        setRunning((r) => {
          const n = { ...r };
          delete n[id];
          return n;
        });
        load();
      }
    };
    await Promise.all([worker(), worker(), worker()]);
    busy.current = false;
    load();
  }

  async function setLive(v: boolean) {
    await fetch("/api/tests/settings", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ liveMail: v }) });
    load();
  }
  async function wipe() {
    if (!confirm("Delete all TEST events, their emails and alerts? Your real events are not touched.")) return;
    await fetch("/api/tests", { method: "DELETE" });
    load();
  }

  const scenarios = data?.scenarios ?? [];
  const runs = data?.runs ?? {};
  const stats = useMemo(() => {
    const done = scenarios.filter((s) => runs[s.id] && runs[s.id].status !== "running");
    const passed = done.filter((s) => runs[s.id].status === "passed").length;
    const checks = done.reduce((n, s) => n + runs[s.id].checks_total, 0);
    const checksOk = done.reduce((n, s) => n + runs[s.id].checks_passed, 0);
    const tally: Record<string, { n: number; where: string[] }> = {};
    for (const s of done)
      for (const x of runs[s.id].exceptions) {
        (tally[x.kind] ||= { n: 0, where: [] }).n++;
        if (!tally[x.kind].where.includes(s.id)) tally[x.kind].where.push(s.id);
      }
    return { done: done.length, passed, checks, checksOk, tally };
  }, [scenarios, runs]);
  const nRunning = Object.keys(running).length;

  return (
    <>
      <div className="card">
        <h3>Test lab</h3>
        <p className="muted">
          Each scenario creates a real test event (named <b>TEST-…</b>) and drives the real agent: real database, real Gemini reading of the replies. Time is simulated (reminder gaps and the window are skipped forward), so a scenario takes seconds, not hours. Every step, every check (✓ / ✗) and every exception handled is listed below. Open any test event in Guests, Mail threads or Headcount to see exactly what the system did.
        </p>
        <div className="row">
          <button className="btn" disabled={nRunning > 0 || !data} onClick={() => runMany(scenarios.map((s) => s.id))}>
            {nRunning > 0 ? `Running… ${nRunning} left` : `Run all ${scenarios.length} scenarios`}
          </button>
          <button
            className="btn ghost"
            disabled={nRunning > 0 || !data}
            onClick={() => runMany(scenarios.filter((s) => runs[s.id] && runs[s.id].status !== "passed").map((s) => s.id))}
          >
            Re-run failed only
          </button>
          <button className="btn ghost danger" disabled={nRunning > 0} onClick={wipe}>Delete test events</button>
          <label className="muted" style={{ display: "flex", gap: 6, alignItems: "center" }}>
            <input type="checkbox" checked={!!data?.liveMail} onChange={(e) => setLive(e.target.checked)} />
            Also really send test emails (to the test guests' addresses). Off = stored and shown here only
          </label>
        </div>
        {err && <div className="errbox">{err}</div>}
      </div>

      {data?.rubric && (
        <div className="card tblwrap" tabIndex={0} role="region" aria-label="Scrollable table">
          <div className="row" style={{ justifyContent: "space-between" }}>
            <div>
              <div className="muted">Case score: each requirement of the case, earned only when every scenario that proves it has passed</div>
              <div className="stat">{data.rubric.total} <span className="muted" style={{ fontSize: 15 }}>/ {data.rubric.max}</span></div>
            </div>
            <div className="bar" style={{ width: 220 }}><div style={{ width: `${(data.rubric.total / data.rubric.max) * 100}%` }} /></div>
          </div>
          <table>
            <thead><tr><th></th><th>Requirement</th><th>Points</th><th>Evidence (scenarios)</th></tr></thead>
            <tbody>
              {data.rubric.rows.map((r) => (
                <tr key={r.id}>
                  <td><span className={"pill " + (r.state === "earned" ? "ok" : r.state === "failed" ? "bad" : "warn")}>{r.state === "earned" ? "✓" : r.state === "failed" ? "✗" : "–"}</span></td>
                  <td><b>{r.id}</b> {r.title}</td>
                  <td>{r.earned} / {r.points}</td>
                  <td className="muted">
                    {r.scenarios.map((s) => (
                      <span key={s} style={{ marginRight: 6, fontWeight: r.failing.includes(s) ? 700 : 400, color: r.failing.includes(s) ? "var(--red)" : r.missing.includes(s) ? "var(--muted)" : "var(--green-d)" }}>{s}</span>
                    ))}
                    {r.state === "not_run" && <span> (not run yet)</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <div className="grid">
        <div className="card">
          <div className="muted">Scenarios passed</div>
          <div className="stat">
            {stats.passed} <span className="muted" style={{ fontSize: 15 }}>of {stats.done} run ({scenarios.length} total)</span>
          </div>
          <div className="bar" style={{ marginTop: 8 }}><div style={{ width: `${stats.done ? (stats.passed / stats.done) * 100 : 0}%` }} /></div>
        </div>
        <div className="card">
          <div className="muted">Checks passed</div>
          <div className="stat">
            {stats.checksOk} <span className="muted" style={{ fontSize: 15 }}>of {stats.checks}</span>
          </div>
          <div className="bar" style={{ marginTop: 8 }}><div style={{ width: `${stats.checks ? (stats.checksOk / stats.checks) * 100 : 0}%` }} /></div>
        </div>
        <div className="card">
          <div className="muted">Exceptions handled (counted by type)</div>
          {Object.keys(stats.tally).length === 0 ? (
            <div className="muted">None yet. Run the scenarios.</div>
          ) : (
            <table>
              <tbody>
                {Object.entries(stats.tally)
                  .sort((a, b) => b[1].n - a[1].n)
                  .map(([k, v]) => (
                    <tr key={k}>
                      <td>{k}</td>
                      <td><b>{v.n}</b></td>
                      <td className="muted">{v.where.join(", ")}</td>
                    </tr>
                  ))}
              </tbody>
            </table>
          )}
        </div>
      </div>

      <div className="row" style={{ margin: "6px 0 10px" }}>
        <span className="muted">Show:</span>
        <select aria-label="Show scenarios" value={filter} onChange={(e) => setFilter(e.target.value as "all" | "problems")}>
          <option value="all">All scenarios</option>
          <option value="problems">Only failed or errors</option>
        </select>
      </div>

      {CATS.map((cat) => {
        const list = scenarios.filter((s) => s.category === cat && (filter === "all" || (runs[s.id] && runs[s.id].status !== "passed")));
        if (!list.length) return null;
        return (
          <div className="card tblwrap" tabIndex={0} role="region" aria-label="Scrollable table" key={cat}>
            <h3>{cat}</h3>
            <table>
              <thead>
                <tr><th>ID</th><th>Scenario</th><th>Result</th><th>Checks</th><th>Took</th><th></th></tr>
              </thead>
              <tbody>
                {list.map((s) => (
                  <ScenarioRow
                    key={s.id}
                    s={s}
                    r={runs[s.id]}
                    state={running[s.id]}
                    open={open === s.id}
                    onToggle={() => setOpen(open === s.id ? null : s.id)}
                    onRun={() => runMany([s.id])}
                    onOpen={onOpen}
                    disabled={nRunning > 0}
                  />
                ))}
              </tbody>
            </table>
          </div>
        );
      })}
    </>
  );
}

function ScenarioRow({ s, r, state, open, onToggle, onRun, onOpen, disabled }: {
  s: Scn; r?: Run; state?: "queued" | "running"; open: boolean; onToggle: () => void; onRun: () => void; disabled: boolean;
  onOpen: (id: string, tab: OpenTab) => void;
}) {
  const pill = state ? <span className="pill warn">{state}</span>
    : !r ? <span className="pill">not run</span>
    : r.status === "passed" ? <span className="pill ok">PASSED</span>
    : r.status === "failed" ? <span className="pill bad">FAILED</span>
    : r.status === "error" ? <span className="pill bad">ERROR</span>
    : <span className="pill warn">running</span>;
  return (
    <>
      <tr style={{ cursor: "pointer" }} onClick={onToggle}>
        <td><b>{s.id}</b></td>
        <td>{s.name}<div className="muted">{s.description}</div></td>
        <td>{pill}</td>
        <td>{r ? `${r.checks_passed}/${r.checks_total}` : "—"}</td>
        <td>{r?.finished_at ? `${Math.round((r.finished_at - r.started_at) / 1000)}s` : "—"}</td>
        <td onClick={(e) => e.stopPropagation()}>
          <button className="btn ghost" disabled={disabled} onClick={onRun}>Run</button>
        </td>
      </tr>
      {open && r && (
        <tr>
          <td colSpan={6} style={{ background: "var(--card)" }}>
            {r.event_ids.length > 0 && (
              <div className="row" style={{ marginBottom: 8 }}>
                <span className="muted">See what happened in the dashboard:</span>
                {r.event_ids.map((id) => (
                  <span key={id} className="row" style={{ gap: 4 }}>
                    <b>{id}</b>
                    <button className="btn ghost" onClick={() => onOpen(id, "Guests")}>Guests</button>
                    <button className="btn ghost" onClick={() => onOpen(id, "Mail threads")}>Mail</button>
                    <button className="btn ghost" onClick={() => onOpen(id, "Host alerts")}>Alerts</button>
                    <button className="btn ghost" onClick={() => onOpen(id, "Headcount")}>Headcount</button>
                  </span>
                ))}
              </div>
            )}
            <div style={{ fontFamily: "ui-monospace, Consolas, monospace", fontSize: 13, lineHeight: 1.55 }}>
              {r.log.map((e, i) => {
                const t = `${(e.t / 1000).toFixed(1).padStart(5)}s `;
                if (e.kind === "step")
                  return (
                    <div key={i} style={{ marginTop: 8, fontWeight: 700, fontFamily: "system-ui" }}>
                      <span className="muted">{t}</span>▶ {e.text}
                    </div>
                  );
                if (e.kind === "info")
                  return <div key={i} className="muted" style={{ whiteSpace: "pre-wrap" }}>{t} {e.text}</div>;
                if (e.kind === "exception")
                  return <div key={i} style={{ color: "#8a6a12", whiteSpace: "pre-wrap" }}>{t} ⚠ {e.text}</div>;
                return (
                  <div key={i} style={{ color: e.pass ? "var(--green-d)" : "var(--red)", whiteSpace: "pre-wrap" }}>
                    {t} {e.pass ? "✓" : "✗"} {e.text}
                    {!e.pass && e.detail ? `\n          ${e.detail}` : ""}
                  </div>
                );
              })}
            </div>
            {r.exceptions.length > 0 && (
              <div className="warnbox" style={{ marginTop: 10 }}>
                <b>Exceptions handled in this scenario</b>
                <ul>{r.exceptions.map((x, i) => <li key={i}>{x.kind}: {x.detail}</li>)}</ul>
              </div>
            )}
          </td>
        </tr>
      )}
    </>
  );
}
