import { q, type AlertRow, type EventRow, type GuestDb, type MessageRow } from "./db";
import { toSeatingGuests } from "./agent";
import { computeSeating } from "./core/seating";
import { countDietary, type DietaryPerson } from "./core/dietary";
import { totalHeadcount } from "./core/headcount";
import { inboxConfigured } from "./inbox";
import { calendlyConfigured } from "./calendly";
import type { SeatingLine } from "./core/types";

const MIN = 60_000;
const okDelivery = (d: string) => d === "sent" || d === "simulated";
const waiting = (d: string) => d === "queued" || d === "sending";

function guestStatus(ev: EventRow, g: GuestDb): string {
  if (ev.status === "closed" && g.final_status) return g.final_status;
  if (g.stopped || g.answer === "no") return "DECLINED";
  if (g.answer === "yes") return g.needs_host ? "HOLD (host review)" : "YES (seat decided at close)";
  if (g.replied) return g.clarification_sent ? "UNCLEAR (after clarification)" : "REPLIED (unclear)";
  return "NO REPLY YET";
}

export type StepState = "done" | "pending" | "progress" | "skipped" | "failed";
export interface PipelineStep {
  key: string;
  label: string;
  state: StepState;
  detail: string;
  /** When this step is (or was) due, in ms since epoch. */
  dueAt: number | null;
}

function calendarText(ev: EventRow, g: GuestDb): string {
  if (!ev.event_start) return "";
  switch (g.calendly_status) {
    case "booked": return " · calendar blocked in Calendly";
    case "dry_run": return " · calendar booking simulated (test event)";
    case "failed": return " · calendar booking FAILED (see Host alerts)";
    default: return " · calendar booking pending";
  }
}

/** What happens next for one guest, with a due time when it is time-driven. */
export function nextStep(ev: EventRow, g: GuestDb, gap: number, gouts: MessageRow[]): { label: string; dueAt: number | null } {
  if (ev.status === "closed") {
    const conf = [...gouts].reverse().find((m) => m.kind === "seat_confirmed" || m.kind === "waitlist_notice");
    const st = conf ? (okDelivery(conf.delivery) ? "sent" : waiting(conf.delivery) ? "waiting to send" : conf.delivery) : null;
    switch (g.final_status) {
      case "ATTENDING": return { label: (conf ? `Seat confirmed (${g.final_seats} seat${g.final_seats === 1 ? "" : "s"}); confirmation email ${st}` : `Seat confirmed (${g.final_seats})`) + calendarText(ev, g), dueAt: null };
      case "WAITLISTED": return { label: conf ? `Waitlisted; notice email ${st}` : "Waitlisted", dueAt: null };
      case "DECLINED": return { label: "Closed: declined, no more emails", dueAt: null };
      default: return { label: "Closed: never gave a clear answer (not attending)", dueAt: null };
    }
  }
  if (g.stopped || g.answer === "no") return { label: "Declined: no more emails will be sent", dueAt: null };
  if (g.needs_host) return { label: "Waiting for the host to Accept / Decline (see Host alerts)", dueAt: null };
  if (g.answer === "yes") return { label: "Reply received. Seat confirmation is sent after the window closes", dueAt: ev.close_at };
  if (g.replied) {
    return g.clarification_sent
      ? { label: "Clarification sent: waiting for a clear answer (no answer = not attending)", dueAt: ev.close_at }
      : { label: "Clarification email about to be sent", dueAt: null };
  }
  const base = g.last_chase_at ?? ev.started_at;
  const due = base + gap;
  if (g.reminders_sent < 2 && due < ev.close_at) {
    return { label: `Reminder ${g.reminders_sent + 1} of 2 due`, dueAt: due };
  }
  return { label: "No more reminders: waiting for a reply until the window closes", dueAt: ev.close_at };
}

export function buildPipeline(ev: EventRow, gs: GuestDb[], outs: MessageRow[], calendlyOn = true): PipelineStep[] {
  const gap = ev.gap_min * MIN;
  const closed = ev.status === "closed";
  const steps: PipelineStep[] = [];
  const kind = (k: string) => outs.filter((m) => m.kind === k);

  // 1. Invitations
  const inv = kind("invitation");
  const invOk = inv.filter((m) => okDelivery(m.delivery)).length;
  const invWait = inv.filter((m) => waiting(m.delivery)).length;
  const invFail = inv.filter((m) => m.delivery === "failed").length;
  steps.push({
    key: "invite",
    label: "Invitations",
    state: invFail ? "failed" : invWait ? "progress" : "done",
    detail: `${invOk} of ${inv.length} delivered${invWait ? `, ${invWait} waiting to send` : ""}${invFail ? `, ${invFail} failed` : ""}`,
    dueAt: ev.started_at,
  });

  // 2 + 3. Reminders (projected for guests who are still silent)
  const silent = gs.filter((g) => !g.replied && !g.stopped && g.answer === "none");
  for (const n of [1, 2] as const) {
    const sent = kind(`reminder_${n}`);
    const sentOk = sent.filter((m) => okDelivery(m.delivery)).length;
    const due: number[] = [];
    if (!closed) {
      for (const g of silent) {
        const base = g.last_chase_at ?? ev.started_at;
        const rs = g.reminders_sent;
        if (rs >= n) continue;
        const d = base + (n - rs) * gap;
        if (d < ev.close_at) due.push(d);
      }
    }
    const label = `Reminder ${n} (one gap after ${n === 1 ? "the invitation" : "reminder 1"})`;
    if (due.length > 0) {
      steps.push({
        key: `r${n}`, label, state: "pending", dueAt: Math.min(...due),
        detail: `${due.length} guest${due.length === 1 ? "" : "s"} still silent${sent.length ? `; ${sentOk} of ${sent.length} already delivered` : ""}`,
      });
    } else if (sent.length > 0) {
      const w = sent.filter((m) => waiting(m.delivery)).length;
      steps.push({ key: `r${n}`, label, state: w ? "progress" : "done", dueAt: null, detail: `${sentOk} of ${sent.length} delivered${w ? `, ${w} waiting to send` : ""}` });
    } else {
      steps.push({ key: `r${n}`, label, state: "skipped", dueAt: null, detail: "Not sent: nobody was left to remind, or it would fall after the window closes" });
    }
  }

  // 4. Window closes
  steps.push({
    key: "close",
    label: "RSVP window closes (seats decided in one pass)",
    state: closed ? "done" : "pending",
    dueAt: closed ? ev.closed_at : ev.close_at,
    detail: closed ? "Closed" : "Seats are decided now; nothing is confirmed before this",
  });

  // 5. Final headcount to host
  const fin = kind("final_headcount")[0];
  steps.push({
    key: "final",
    label: "Final headcount email to the host",
    state: !closed ? "pending" : !fin ? "pending" : okDelivery(fin.delivery) ? "done" : waiting(fin.delivery) ? "progress" : "failed",
    dueAt: closed ? (fin?.created_at ?? null) : ev.close_at,
    detail: !closed ? "Sent the moment the window closes" : !fin ? "Being prepared" : okDelivery(fin.delivery) ? `Delivered (${fin.delivery})` : waiting(fin.delivery) ? "Waiting to send" : `Not delivered: ${fin.delivery}`,
  });

  // 6. Seat confirmations / waitlist notices
  const conf = outs.filter((m) => m.kind === "seat_confirmed" || m.kind === "waitlist_notice");
  const confOk = conf.filter((m) => okDelivery(m.delivery)).length;
  const confWait = conf.filter((m) => waiting(m.delivery)).length;
  steps.push({
    key: "confirm",
    label: "Seat confirmations and waitlist notices to guests",
    state: !closed ? "pending" : conf.length === 0 ? "skipped" : confWait ? "progress" : confOk === conf.length ? "done" : "failed",
    dueAt: closed ? null : ev.close_at,
    detail: !closed ? "Sent only after the window closes" : conf.length === 0 ? "No seated or waitlisted guests to notify" : `${confOk} of ${conf.length} delivered${confWait ? `, ${confWait} waiting to send` : ""}`,
  });

  // 7. Calendar blocks through Calendly
  const seated = gs.filter((g) => g.final_status === "ATTENDING");
  const cb = (k: string) => seated.filter((g) => g.calendly_status === k).length;
  const label = "Calendar blocks for seated guests (Calendly)";
  if (!ev.event_start) {
    steps.push({ key: "calendar", label, state: "skipped", dueAt: null, detail: "No event date and time set. Set it on this card to block calendars." });
  } else if (!closed) {
    steps.push({ key: "calendar", label, state: "pending", dueAt: ev.close_at, detail: `Seated guests are booked for ${new Date(ev.event_start + 330 * MIN).toISOString().slice(0, 16).replace("T", " ")} IST right after the window closes${calendlyOn ? "" : " (Calendly is not connected yet)"}` });
  } else {
    const done = cb("booked") + cb("dry_run");
    const failed = cb("failed");
    const open = seated.length - done - failed;
    steps.push({
      key: "calendar", label, dueAt: null,
      state: failed ? "failed" : open > 0 ? (calendlyOn ? "progress" : "pending") : seated.length === 0 ? "skipped" : "done",
      detail: seated.length === 0 ? "No seated guests" : `${done} of ${seated.length} booked${cb("dry_run") ? " (simulated, test event)" : ""}${failed ? `, ${failed} failed` : ""}${open > 0 ? `, ${open} waiting${calendlyOn ? "" : " (Calendly is not connected yet)"}` : ""}`,
    });
  }
  return steps;
}

export async function buildState() {
  const events = await q<EventRow>(`SELECT * FROM events ORDER BY started_at DESC`);
  const guests = await q<GuestDb>(`SELECT * FROM guests ORDER BY event_id, ord`);
  const alerts = await q<AlertRow>(`SELECT * FROM alerts ORDER BY id DESC`);
  const messages = await q<MessageRow>(`SELECT * FROM messages ORDER BY id`);
  const uploads = await q(`SELECT * FROM upload_log ORDER BY id DESC LIMIT 30`);

  const now = Date.now();
  const out = events.map((ev) => {
    const gs = guests.filter((g) => g.event_id === ev.event_id);
    const outs = messages.filter((m) => m.event_id === ev.event_id && m.direction === "out");
    let lines: SeatingLine[];
    if (ev.status === "closed") {
      lines = gs.map((g) => ({
        guest_id: g.guest_id, name: g.name,
        status: (g.final_status ?? "NO_REPLY") as SeatingLine["status"],
        seats: g.final_status === "ATTENDING" ? (g.final_seats ?? 0) : 0,
      }));
    } else {
      lines = computeSeating(toSeatingGuests(gs), ev.capacity).lines;
    }
    const seatsUsed = totalHeadcount(lines);
    let dietary = ev.final_dietary;
    if (!dietary || ev.status !== "closed") {
      const people: DietaryPerson[] = [];
      for (const l of lines) {
        if (l.status !== "ATTENDING") continue;
        const g = gs.find((x) => x.guest_id === l.guest_id)!;
        people.push({ own: g.dietary_own, plus_ones: g.dietary_pp, plus_one_count: l.seats - 1 });
      }
      dietary = countDietary(people);
    }
    const pending = alerts.filter((a) => a.event_id === ev.event_id && a.needs_decision && (a.status === "pending" || a.status === "held")).length;
    const count = (s: string) => lines.filter((l) => l.status === s).length;
    const gap = ev.gap_min * MIN;
    return {
      event: ev,
      msLeft: ev.status === "running" ? Math.max(0, ev.close_at - now) : 0,
      seatsUsed,
      counts: {
        invited: gs.length,
        replied: gs.filter((g) => g.replied).length,
        attending: count("ATTENDING"),
        waitlisted: count("WAITLISTED"),
        declined: count("DECLINED"),
        noReply: count("NO_REPLY"),
      },
      mail: {
        total: outs.length,
        sent: outs.filter((m) => m.delivery === "sent").length,
        simulated: outs.filter((m) => m.delivery === "simulated").length,
        waiting: outs.filter((m) => waiting(m.delivery)).length,
        failed: outs.filter((m) => m.delivery === "failed").length,
        notDelivered: outs.filter((m) => m.delivery === "not_delivered").length,
      },
      pipeline: buildPipeline(ev, gs, outs, calendlyConfigured()),
      lines,
      dietary,
      isFinal: ev.status === "closed",
      pendingDecisions: pending,
      ready:
        ev.status !== "closed"
          ? "Not ready: the RSVP window is still open"
          : pending > 0
            ? `Ready to send (note: ${pending} host decision${pending === 1 ? "" : "s"} still pending and will not change this list)`
            : "Ready to send to the caterer",
      guests: gs.map((g) => {
        const gouts = outs.filter((m) => m.guest_id === g.guest_id);
        const last = gouts[gouts.length - 1];
        return {
          guest_id: g.guest_id, name: g.name, email: g.email, vip: g.vip,
          status: guestStatus(ev, g),
          plus_ones: g.plus_ones, answered: g.answer,
          dietary_own: g.dietary_own, dietary_pp: g.dietary_pp,
          reminders_sent: g.reminders_sent, last_reply_at: g.last_reply_at,
          seats: g.final_seats,
          emails: {
            total: gouts.length,
            delivered: gouts.filter((m) => okDelivery(m.delivery)).length,
            waiting: gouts.filter((m) => waiting(m.delivery)).length,
            failed: gouts.filter((m) => m.delivery === "failed").length,
            last: last ? { kind: last.kind, delivery: last.delivery, at: last.created_at } : null,
          },
          next: nextStep(ev, g, gap, gouts),
          calendar: g.calendly_status,
        };
      }),
    };
  });

  return { now, events: out, alerts, messages, uploads, integrations: { gmail: inboxConfigured(), calendly: calendlyConfigured() } };
}
