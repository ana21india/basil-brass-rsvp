// Books a seated guest into Calendly so a calendar block is created.
//
// Uses Calendly's Scheduling API: POST https://api.calendly.com/invitees
// (token scope: scheduled_events:write). Calendly books the slot on the host's
// calendar and sends the invitee a calendar invitation, which blocks their calendar.

const API = "https://api.calendly.com";

export const calendlyConfigured = () => !!process.env.CALENDLY_TOKEN;
const timezone = () => process.env.CALENDLY_TIMEZONE || "Asia/Kolkata";

export interface BookingInput {
  startMs: number;
  name: string;
  email: string;
  /** Do not call Calendly; just record what would be sent (used by TEST events). */
  dryRun: boolean;
}
export interface BookingResult {
  status: "booked" | "failed" | "dry_run" | "not_configured";
  note: string;
  uri?: string | null;
}

export function buildPayload(eventType: string, startMs: number, name: string, email: string) {
  return {
    event_type: eventType,
    start_time: new Date(startMs).toISOString(), // UTC, e.g. 2026-12-05T13:30:00.000Z
    invitee: { name, email, timezone: timezone() },
  };
}

async function call(path: string, init: RequestInit = {}): Promise<{ ok: boolean; status: number; json: Record<string, unknown> }> {
  const res = await fetch(API + path, {
    ...init,
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${process.env.CALENDLY_TOKEN}`, ...(init.headers ?? {}) },
    signal: AbortSignal.timeout(20_000),
  });
  let json: Record<string, unknown> = {};
  try { json = (await res.json()) as Record<string, unknown>; } catch { /* empty body */ }
  return { ok: res.ok, status: res.status, json };
}

let cachedType: string | null = null;
/** The event type to book: CALENDLY_EVENT_TYPE if set, otherwise your first active one. */
export async function resolveEventType(): Promise<string> {
  if (process.env.CALENDLY_EVENT_TYPE) return process.env.CALENDLY_EVENT_TYPE;
  if (cachedType) return cachedType;
  const me = await call("/users/me");
  const user = (me.json.resource as { uri?: string } | undefined)?.uri;
  if (!me.ok || !user) throw new Error(`Calendly rejected the token (${me.status}). Check CALENDLY_TOKEN.`);
  const types = await call(`/event_types?user=${encodeURIComponent(user)}&active=true`);
  const first = (types.json.collection as { uri?: string }[] | undefined)?.[0]?.uri;
  if (!types.ok || !first) throw new Error("No active Calendly event type found. Create one in Calendly, or set CALENDLY_EVENT_TYPE.");
  cachedType = first;
  return first;
}

function errorText(json: Record<string, unknown>): string {
  const details = Array.isArray(json.details) ? (json.details as { message?: string }[]).map((d) => d.message).filter(Boolean).join("; ") : "";
  return [json.title, json.message, details].filter(Boolean).join(" - ") || "no detail";
}

export async function createBooking(i: BookingInput): Promise<BookingResult> {
  if (i.dryRun) {
    // Test hook: a guest whose name contains FAILTEST simulates a Calendly rejection.
    if (/FAILTEST/.test(i.name)) return { status: "failed", note: "Simulated Calendly failure (test): that time is not an open slot" };
    const payload = buildPayload(process.env.CALENDLY_EVENT_TYPE || "https://api.calendly.com/event_types/EXAMPLE", i.startMs, i.name, i.email);
    return { status: "dry_run", note: "Dry run (test event), nothing sent to Calendly: " + JSON.stringify(payload) };
  }
  if (!calendlyConfigured()) return { status: "not_configured", note: "CALENDLY_TOKEN is not set" };
  try {
    const eventType = await resolveEventType();
    const r = await call("/invitees", { method: "POST", body: JSON.stringify(buildPayload(eventType, i.startMs, i.name, i.email)) });
    if (r.status === 201 || r.ok) {
      const uri = (r.json.resource as { uri?: string } | undefined)?.uri ?? null;
      return { status: "booked", note: "Booked in Calendly; the guest received a calendar invitation", uri };
    }
    return { status: "failed", note: `Calendly ${r.status}: ${errorText(r.json)}` };
  } catch (e) {
    return { status: "failed", note: e instanceof Error ? e.message : String(e) };
  }
}
