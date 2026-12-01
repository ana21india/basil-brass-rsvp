"use client";

import { useState } from "react";
import type { buildState } from "@/lib/state";

type State = Awaited<ReturnType<typeof buildState>>;
type Alert = State["alerts"][number];
type EventView = State["events"][number];

const when = (ms: number) =>
  new Date(ms).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hour12: true });

/** Test-lab events never ask for your attention. */
export const isTestAlert = (a: Alert) => a.event_id.startsWith("TEST-");
export const isOpenDecision = (a: Alert) => a.needs_decision && (a.status === "pending" || a.status === "held");

export function vipKeys(events: EventView[]): Set<string> {
  return new Set(events.flatMap((e) => e.guests.filter((g) => g.vip).map((g) => `${e.event.event_id}|${g.guest_id}`)));
}
export const alertIsVip = (a: Alert, vips: Set<string>) =>
  a.type === "escalation" || a.type === "vip_over_capacity" || a.type === "vip_silence" || (!!a.guest_id && vips.has(`${a.event_id}|${a.guest_id}`));

const DAY = 24 * 60 * 60 * 1000;

/**
 * A panel that follows you across every tab: the host decisions waiting on you (VIPs first),
 * with Accept / Hold / Decline in place, and a short list of heads-ups below.
 * Decisions older than a day (events long over) are kept reachable under a collapsed heading.
 */
export default function Attention({
  alerts, events, onChange, onOpen,
}: {
  alerts: Alert[];
  events: EventView[];
  onChange: () => void;
  onOpen: (eventId: string, guestId: string | null) => void;
}) {
  const [msg, setMsg] = useState<Record<number, string>>({});
  const [busy, setBusy] = useState<number | null>(null);
  const [withTests, setWithTests] = useState(false);
  const vips = vipKeys(events);
  const real = alerts.filter((a) => withTests || !isTestAlert(a));
  const decisions = real
    .filter(isOpenDecision)
    .sort((a, b) => Number(alertIsVip(b, vips)) - Number(alertIsVip(a, vips)) || b.created_at - a.created_at);
  const notes = real.filter((a) => !a.needs_decision).slice(0, 4);
  const nowMs = Date.now();
  const fresh = decisions.filter((a) => nowMs - a.created_at < DAY);
  const older = decisions.filter((a) => nowMs - a.created_at >= DAY);

  async function decide(id: number, decision: "accept" | "decline" | "hold") {
    setBusy(id);
    try {
      const r = await fetch(`/api/alerts/${id}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ decision }) });
      const j = await r.json();
      setMsg((m) => ({ ...m, [id]: j.message ?? "" }));
    } finally {
      setBusy(null);
      onChange();
    }
  }

  const item = (a: Alert) => {
    const vip = alertIsVip(a, vips);
    return (
      <div key={a.id} className={"attn-item" + (vip ? " vip" : "")}>
        <div className="row" style={{ gap: 6, justifyContent: "space-between" }}>
          <span>
            {vip && <span className="pill vip">VIP</span>} <b>{a.event_id}</b>
            {a.status === "held" && <span className="pill warn" style={{ marginLeft: 6 }}>held</span>}
          </span>
          <span className="muted">{when(a.created_at)}</span>
        </div>
        <div style={{ margin: "4px 0 6px" }}>{a.title}</div>
        <div className="row" style={{ gap: 6 }}>
          <button className="btn" disabled={busy === a.id} onClick={() => decide(a.id, "accept")}>Accept</button>
          {a.status !== "held" && <button className="btn ghost" disabled={busy === a.id} onClick={() => decide(a.id, "hold")}>Hold</button>}
          <button className="btn ghost" style={{ color: "var(--red)" }} disabled={busy === a.id} onClick={() => decide(a.id, "decline")}>Decline</button>
          <button className="btn ghost" onClick={() => onOpen(a.event_id, a.guest_id)}>Open</button>
        </div>
        {msg[a.id] && <div className="muted" style={{ marginTop: 4 }}>{msg[a.id]}</div>}
      </div>
    );
  };

  return (
    <aside className="attention" aria-label="Needs your attention">
      <div className="card" style={{ marginBottom: 0 }}>
        <div className="row" style={{ justifyContent: "space-between" }}>
          <h3 style={{ margin: 0 }}>Needs your attention</h3>
          <span className={"pill " + (fresh.length ? "bad" : "ok")}>{fresh.length}</span>
        </div>
        <p className="muted" style={{ margin: "4px 0 8px" }}>
          Host decisions across all events, VIPs first.
        </p>
        <label className="muted" style={{ display: "flex", gap: 6, alignItems: "center", marginBottom: 8 }}>
          <input type="checkbox" checked={withTests} onChange={(e) => setWithTests(e.target.checked)} />
          Include Test-lab events
        </label>
        {fresh.length === 0 && (
          <div className="muted">{older.length ? "Nothing recent is waiting on you." : "Nothing is waiting on you right now."}</div>
        )}
        {fresh.map(item)}
        {older.length > 0 && (
          <details style={{ marginTop: 8 }}>
            <summary style={{ cursor: "pointer", fontWeight: 700 }}>Older than a day ({older.length})</summary>
            {older.map(item)}
          </details>
        )}
        {notes.length > 0 && (
          <>
            <div style={{ fontWeight: 700, margin: "12px 0 4px" }}>Heads-ups</div>
            {notes.map((a) => (
              <div key={a.id} className="muted" style={{ padding: "4px 0", borderTop: "1px solid var(--line)" }}>
                <b style={{ color: "var(--ink)" }}>{a.event_id}</b> · {a.title}
              </div>
            ))}
          </>
        )}
      </div>
    </aside>
  );
}
