"use client";

import { buildSeats, hallLayout, layoutFor, tableLayout, SEAT_R, type SeatKind, type SeatParty } from "@/lib/core/seatmap";

export interface HeldParty {
  guest_id: string;
  name: string;
  seats: number;
  /** Waiting for the host to decide (over 4 plus-ones, unusual reply) rather than out of room. */
  hostHold: boolean;
}

const FILL: Record<SeatKind, { fill: string; stroke: string; text: string }> = {
  vip: { fill: "var(--brass)", stroke: "var(--brass)", text: "#fff" },
  vipplus: { fill: "var(--brass-l)", stroke: "var(--brass)", text: "var(--ink)" },
  guest: { fill: "var(--green)", stroke: "var(--green)", text: "#fff" },
  plus: { fill: "var(--ok-l)", stroke: "var(--green)", text: "var(--ink)" },
  free: { fill: "transparent", stroke: "var(--line)", text: "var(--muted)" },
};

export default function SeatMap({
  capacity, parties, held, isFinal, onOpenGuest,
}: {
  capacity: number;
  parties: SeatParty[];
  held: HeldParty[];
  isFinal: boolean;
  onOpenGuest: (guestId: string) => void;
}) {
  const layout = layoutFor(capacity);
  const seats = buildSeats(capacity, parties);
  const geo = layout === "table" ? tableLayout(capacity) : hallLayout(capacity);
  const filled = seats.filter((s) => s.guest_id).length;
  const tbl = layout === "table" ? tableLayout(capacity) : null;

  return (
    <div>
      <div className="muted" style={{ marginBottom: 6 }}>
        {isFinal ? "Final seating" : "Provisional seating (decided at close)"}: <b style={{ color: "var(--ink)" }}>{filled}</b> of {capacity} seats filled.
        Seats are numbered in priority order (VIP parties first, then reply order); this is not a real table plan. Click a seat to open that guest's thread.
      </div>
      <div className="scrollbox" style={{ overflowX: "auto" }} tabIndex={0} role="region" aria-label="Seat map drawing">
        <svg viewBox={`0 0 ${geo.width} ${geo.height}`} style={{ width: "100%", maxWidth: Math.max(geo.width, 520), minWidth: Math.min(geo.width, 520), display: "block", margin: "0 auto" }} role="group" aria-label={`Seat map, ${filled} of ${capacity} seats filled`}>
          {tbl ? (
            <>
              <rect x={tbl.table.x} y={tbl.table.y} width={tbl.table.w} height={tbl.table.h} rx={14} fill="var(--brass-l)" stroke="var(--brass)" />
              <text x={tbl.table.x + tbl.table.w / 2} y={tbl.table.y + tbl.table.h / 2 + 4} textAnchor="middle" fontSize="12" fill="var(--muted)">Banquet table · seat 1 at the head</text>
            </>
          ) : (
            <>
              <rect x={10} y={8} width={geo.width - 20} height={22} rx={6} fill="var(--brass-l)" stroke="var(--brass)" />
              <text x={geo.width / 2} y={23} textAnchor="middle" fontSize="12" fill="var(--muted)">Head of the hall</text>
            </>
          )}
          {seats.map((s, i) => {
            const p = geo.positions[i];
            const c = FILL[s.kind];
            const clickable = !!s.guest_id;
            const label = s.guest_id ? `Seat ${s.n}: ${s.name} (${s.guest_id})${s.kind.startsWith("vip") ? ", VIP" : ""}${s.own ? "" : ", plus-one"}` : `Seat ${s.n}: free`;
            return (
              <g
                key={s.n}
                transform={`translate(${p.x} ${p.y})`}
                role={clickable ? "button" : "img"}
                aria-label={label}
                tabIndex={clickable ? 0 : -1}
                style={{ cursor: clickable ? "pointer" : "default", outline: "none" }}
                onClick={() => s.guest_id && onOpenGuest(s.guest_id)}
                onKeyDown={(e) => { if (s.guest_id && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); onOpenGuest(s.guest_id); } }}
              >
                <title>{label}</title>
                <circle r={SEAT_R} fill={c.fill} stroke={c.stroke} strokeWidth={s.own && s.guest_id ? 3 : 1.5} strokeDasharray={s.kind === "free" ? "4 3" : undefined} />
                <text textAnchor="middle" y={4} fontSize={s.n > 99 ? 10 : 12} fontWeight={700} fill={c.text}>{s.n}</text>
                {s.kind === "vip" && <text textAnchor="middle" y={-SEAT_R - 3} fontSize="13" fill="var(--brass)" aria-hidden="true">♛</text>}
              </g>
            );
          })}
        </svg>
      </div>

      <div className="row" style={{ marginTop: 10, gap: 14 }} aria-label="Legend">
        {([["vip", "VIP guest"], ["vipplus", "VIP's plus-one"], ["guest", "Guest"], ["plus", "Plus-one"], ["free", "Free"]] as [SeatKind, string][]).map(([k, label]) => (
          <span key={k} className="muted" style={{ display: "inline-flex", gap: 6, alignItems: "center" }}>
            <svg width="16" height="16" viewBox="-9 -9 18 18" aria-hidden="true"><circle r="7" fill={FILL[k].fill} stroke={FILL[k].stroke} strokeWidth="1.5" strokeDasharray={k === "free" ? "3 2" : undefined} /></svg>
            {label}
          </span>
        ))}
      </div>

      {held.length > 0 && (
        <div style={{ marginTop: 10 }}>
          <div style={{ fontWeight: 700, marginBottom: 4 }}>Waiting outside the seats</div>
          <div className="row" style={{ gap: 8 }}>
            {held.map((h) => (
              <button
                key={h.guest_id}
                className="btn ghost"
                style={{ borderStyle: "dashed" }}
                onClick={() => onOpenGuest(h.guest_id)}
                title={h.hostHold ? "Waiting for the host's decision" : "Waitlisted: the whole party does not fit"}
              >
                {h.name} ({h.guest_id}) · party of {h.seats} · {h.hostHold ? "host to decide" : "waitlisted"}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
