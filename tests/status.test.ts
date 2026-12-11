import { describe, it, expect } from "vitest";
import { buildPipeline, nextStep } from "@/lib/state";
import type { EventRow, GuestDb, MessageRow } from "@/lib/db";

const MIN = 60_000;
const T0 = 1_000_000_000_000;

const ev = (over: Partial<EventRow> = {}): EventRow => ({
  event_id: "EV-1", event_name: "Dinner", capacity: 10, host_email: "h@x.com", gap_min: 10, window_min: 60,
  status: "running", started_at: T0, close_at: T0 + 60 * MIN, closed_at: null, vip_over_alerted: false,
  final_body: null, final_dietary: null, warnings: [], ...over,
});
const guest = (over: Partial<GuestDb> = {}): GuestDb => ({
  event_id: "EV-1", guest_id: "G001", ord: 0, name: "A", email: "a@x.com", vip: false, answer: "none", stopped: false,
  replied: false, plus_ones: 0, plus_basis: null, dietary_own: null, dietary_pp: null, dietary_pp_count: null, needs_host: false, host_declined: false,
  clear_at: null, last_reply_at: null, reminders_sent: 0, reminder1_at: null, last_chase_at: T0, clarification_sent: false,
  vip_silence_alerted: false, vip_noreply_escalated: false, vip_unclear_escalated: false, final_status: null, final_seats: null, reply_token: null, ...over,
});
let id = 0;
const msg = (kind: string, delivery = "sent", guest_id: string | null = "G001"): MessageRow => ({
  id: ++id, event_id: "EV-1", guest_id, direction: "out", kind, to_addr: "a@x.com", from_addr: null, subject: "s", body: "b",
  created_at: T0, reading: null, delivery, delivery_note: null, next_try: null, attempts: 0, message_id: null, claimed_at: null,
});

describe("per-guest next step", () => {
  const e = ev();
  const gap = 10 * MIN;
  it("silent guest: reminder 1 is due one gap after the invitation", () => {
    expect(nextStep(e, guest(), gap, [])).toEqual({ label: "Reminder 1 of 2 due", dueAt: T0 + gap });
  });
  it("after reminder 1: reminder 2 is due one gap after it", () => {
    const g = guest({ reminders_sent: 1, last_chase_at: T0 + gap });
    expect(nextStep(e, g, gap, [])).toEqual({ label: "Reminder 2 of 2 due", dueAt: T0 + 2 * gap });
  });
  it("after reminder 2: no more reminders, waits for close", () => {
    const g = guest({ reminders_sent: 2, last_chase_at: T0 + 2 * gap });
    const n = nextStep(e, g, gap, []);
    expect(n.label).toMatch(/No more reminders/);
    expect(n.dueAt).toBe(e.close_at);
  });
  it("a reminder that would land after close is not promised", () => {
    const short = ev({ close_at: T0 + 5 * MIN });
    expect(nextStep(short, guest(), gap, []).label).toMatch(/No more reminders/);
  });
  it("replied yes: confirmation comes after close", () => {
    expect(nextStep(e, guest({ answer: "yes", replied: true }), gap, []).label).toMatch(/Seat confirmation is sent after the window closes/);
  });
  it("maybe: clarification pending or sent", () => {
    expect(nextStep(e, guest({ replied: true }), gap, []).label).toMatch(/Clarification email about to be sent/);
    expect(nextStep(e, guest({ replied: true, clarification_sent: true }), gap, []).label).toMatch(/waiting for a clear answer/);
  });
  it("declined and host-hold", () => {
    expect(nextStep(e, guest({ answer: "no", replied: true }), gap, []).label).toMatch(/no more emails/);
    expect(nextStep(e, guest({ answer: "yes", needs_host: true }), gap, []).label).toMatch(/host to Accept/);
  });
  it("after close, shows the confirmation delivery state", () => {
    const closed = ev({ status: "closed", closed_at: T0 + 61 * MIN });
    const g = guest({ final_status: "ATTENDING", final_seats: 2 });
    expect(nextStep(closed, g, gap, [msg("seat_confirmed", "sent")]).label).toMatch(/Seat confirmed \(2 seats\); confirmation email sent/);
    expect(nextStep(closed, g, gap, [msg("seat_confirmed", "queued")]).label).toMatch(/waiting to send/);
    expect(nextStep(closed, guest({ final_status: "WAITLISTED" }), gap, [msg("waitlist_notice")]).label).toMatch(/Waitlisted; notice email sent/);
  });
});

describe("event pipeline", () => {
  const step = (steps: ReturnType<typeof buildPipeline>, k: string) => steps.find((s) => s.key === k)!;

  it("right after upload: invitations delivered, reminders pending with due times, close pending", () => {
    const gs = [guest({ guest_id: "G001" }), guest({ guest_id: "G002" })];
    const outs = [msg("invitation", "sent", "G001"), msg("invitation", "queued", "G002")];
    const p = buildPipeline(ev(), gs, outs);
    expect(step(p, "invite").state).toBe("progress");
    expect(step(p, "invite").detail).toMatch(/1 of 2 delivered, 1 waiting to send/);
    expect(step(p, "r1")).toMatchObject({ state: "pending", dueAt: T0 + 10 * MIN });
    expect(step(p, "r1").detail).toMatch(/2 guests still silent/);
    expect(step(p, "r2")).toMatchObject({ state: "pending", dueAt: T0 + 20 * MIN });
    expect(step(p, "close")).toMatchObject({ state: "pending", dueAt: T0 + 60 * MIN });
    expect(step(p, "final").state).toBe("pending");
    expect(step(p, "confirm").state).toBe("pending");
  });
  it("after reminder 1 goes out, reminder 1 is done and reminder 2 is next", () => {
    const gs = [guest({ reminders_sent: 1, last_chase_at: T0 + 10 * MIN })];
    const p = buildPipeline(ev(), gs, [msg("invitation"), msg("reminder_1")]);
    expect(step(p, "r1")).toMatchObject({ state: "done" });
    expect(step(p, "r2")).toMatchObject({ state: "pending", dueAt: T0 + 20 * MIN });
  });
  it("everyone replied: no reminders needed", () => {
    const p = buildPipeline(ev(), [guest({ replied: true, answer: "yes" })], [msg("invitation")]);
    expect(step(p, "r1").state).toBe("skipped");
    expect(step(p, "r2").state).toBe("skipped");
  });
  it("window too short for any reminder", () => {
    const p = buildPipeline(ev({ close_at: T0 + 5 * MIN }), [guest()], [msg("invitation")]);
    expect(step(p, "r1").state).toBe("skipped");
  });
  it("after close: final email and confirmations show delivery progress", () => {
    const closed = ev({ status: "closed", closed_at: T0 + 61 * MIN });
    const gs = [guest({ final_status: "ATTENDING", final_seats: 1 })];
    const p = buildPipeline(closed, gs, [msg("invitation"), msg("final_headcount", "sent", null), msg("seat_confirmed", "queued")]);
    expect(step(p, "close").state).toBe("done");
    expect(step(p, "final").state).toBe("done");
    expect(step(p, "confirm").state).toBe("progress");
    expect(step(p, "confirm").detail).toMatch(/0 of 1 delivered, 1 waiting to send/);
  });
  it("a failed send is flagged", () => {
    const p = buildPipeline(ev(), [guest()], [msg("invitation", "failed")]);
    expect(step(p, "invite").state).toBe("failed");
  });
});
