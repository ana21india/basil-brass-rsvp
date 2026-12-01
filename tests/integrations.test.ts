import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { extractReplyText, findToken } from "@/lib/inbox";
import { buildPayload, createBooking, resolveEventType } from "@/lib/calendly";
import { replyAddress } from "@/lib/recipient";

describe("finding the guest in an inbound address", () => {
  it("reads the token from a plus-address", () => {
    expect(findToken(["someone@gmail.com", "you+rsvp1a2b3c4d@gmail.com"])).toBe("1a2b3c4d");
    expect(findToken(["You+RSVP1A2B3C4D@Gmail.com"])).toBe("1a2b3c4d");
  });
  it("ignores ordinary addresses and malformed tokens", () => {
    expect(findToken(["you@gmail.com", "you+news@gmail.com", "you+rsvp123@gmail.com", "you+rsvpzzzzzzzz@gmail.com"])).toBeNull();
  });
  it("the address we generate is the address we parse", () => {
    process.env.MOCK_RECIPIENT = "me@gmail.com";
    expect(replyAddress("0a1b2c3d")).toBe("me+rsvp0a1b2c3d@gmail.com");
    expect(findToken([replyAddress("0a1b2c3d")])).toBe("0a1b2c3d");
    delete process.env.MOCK_RECIPIENT;
  });
});

describe("keeping only what the guest typed", () => {
  it("plain reply", () => expect(extractReplyText("Yes, I'll come.")).toBe("Yes, I'll come."));
  it("cuts Gmail's 'On ... wrote:' and the quote", () => {
    expect(extractReplyText("Maybe.\n\nOn Mon, 1 Dec 2026 at 10:00, Basil & Brass <o@r.dev> wrote:\n> Hello\n> bye")).toBe("Maybe.");
  });
  it("cuts a wrapped 'On ... wrote:' line", () => {
    expect(extractReplyText("Yes!\n\nOn Mon, 1 Dec 2026 at 10:00 AM, Basil & Brass\n<o@r.dev> wrote:\n> Hello")).toBe("Yes!");
  });
  it("cuts Outlook style separators", () => {
    expect(extractReplyText("No thanks\n\n-----Original Message-----\nFrom: x\nSent: y")).toBe("No thanks");
    expect(extractReplyText("No thanks\n\nFrom: Basil & Brass\nSent: Monday\nTo: me")).toBe("No thanks");
  });
  it("cuts our own mock header if it is echoed back", () => {
    expect(extractReplyText("Yes\n[MOCK MODE] Intended recipient: a@b.com\nHello")).toBe("Yes");
  });
  it("a message that is only a quote becomes empty", () => {
    expect(extractReplyText("> a\n> b")).toBe("");
  });
  it("keeps multi-line answers", () => {
    expect(extractReplyText("Yes.\nWith my wife.\nShe is vegan.\n\n> old")).toBe("Yes.\nWith my wife.\nShe is vegan.");
  });
});

describe("Calendly booking request", () => {
  const OLD = { ...process.env };
  beforeEach(() => { process.env.CALENDLY_TOKEN = "tok"; process.env.CALENDLY_EVENT_TYPE = "https://api.calendly.com/event_types/ET1"; });
  afterEach(() => { process.env = { ...OLD }; vi.restoreAllMocks(); vi.unstubAllGlobals(); });

  it("builds the documented body with a UTC start time", () => {
    const p = buildPayload("https://api.calendly.com/event_types/ET1", Date.UTC(2026, 11, 5, 13, 30), "Asha Rao", "asha@x.com");
    expect(p).toEqual({
      event_type: "https://api.calendly.com/event_types/ET1",
      start_time: "2026-12-05T13:30:00.000Z",
      invitee: { name: "Asha Rao", email: "asha@x.com", timezone: "Asia/Kolkata" },
    });
  });
  it("posts to /invitees with the bearer token and reports a booking", async () => {
    const f = vi.fn(async () => new Response(JSON.stringify({ resource: { uri: "https://api.calendly.com/scheduled_events/E/invitees/I" } }), { status: 201 }));
    vi.stubGlobal("fetch", f);
    const r = await createBooking({ startMs: Date.UTC(2026, 11, 5, 13, 30), name: "Asha Rao", email: "asha@x.com", dryRun: false });
    expect(r.status).toBe("booked");
    expect(r.uri).toContain("/invitees/I");
    const [url, init] = f.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://api.calendly.com/invitees");
    expect(init.method).toBe("POST");
    expect((init.headers as Record<string, string>).Authorization).toBe("Bearer tok");
    expect(JSON.parse(init.body as string).invitee.email).toBe("asha@x.com");
  });
  it("turns a Calendly error into a clear failure instead of throwing", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ title: "Invalid Argument", message: "The supplied parameters are invalid.", details: [{ message: "start_time is not available" }] }), { status: 400 })));
    const r = await createBooking({ startMs: 1, name: "A", email: "a@x.com", dryRun: false });
    expect(r.status).toBe("failed");
    expect(r.note).toMatch(/Calendly 400/);
    expect(r.note).toMatch(/start_time is not available/);
  });
  it("survives a network error", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => { throw new Error("network down"); }));
    const r = await createBooking({ startMs: 1, name: "A", email: "a@x.com", dryRun: false });
    expect(r).toMatchObject({ status: "failed", note: "network down" });
  });
  it("does nothing when no token is set", async () => {
    delete process.env.CALENDLY_TOKEN;
    const f = vi.fn();
    vi.stubGlobal("fetch", f);
    expect((await createBooking({ startMs: 1, name: "A", email: "a@x.com", dryRun: false })).status).toBe("not_configured");
    expect(f).not.toHaveBeenCalled();
  });
  it("a dry run never calls Calendly", async () => {
    const f = vi.fn();
    vi.stubGlobal("fetch", f);
    const r = await createBooking({ startMs: Date.UTC(2026, 11, 5, 13, 30), name: "Asha", email: "a@x.com", dryRun: true });
    expect(r.status).toBe("dry_run");
    expect(r.note).toContain("2026-12-05T13:30:00.000Z");
    expect(f).not.toHaveBeenCalled();
  });
  it("finds your first active event type when none is configured", async () => {
    delete process.env.CALENDLY_EVENT_TYPE;
    const f = vi.fn(async (u: string) =>
      u.includes("/users/me")
        ? new Response(JSON.stringify({ resource: { uri: "https://api.calendly.com/users/U1" } }), { status: 200 })
        : new Response(JSON.stringify({ collection: [{ uri: "https://api.calendly.com/event_types/FIRST" }] }), { status: 200 }));
    vi.stubGlobal("fetch", f);
    expect(await resolveEventType()).toBe("https://api.calendly.com/event_types/FIRST");
    expect(String(f.mock.calls[1][0])).toContain("/event_types?user=https%3A%2F%2Fapi.calendly.com%2Fusers%2FU1&active=true");
  });
});
