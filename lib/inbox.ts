import { senderAllowed } from "./core/sender";
import { ImapFlow } from "imapflow";
import { simpleParser } from "mailparser";
import { q } from "./db";
import { processReply, ReplyError } from "./agent";

// Reads guest replies that you send from Gmail.
//
// How it works: every email to a guest carries a hidden Reply-To such as
// you+rsvp1a2b3c4d@gmail.com. When you hit Reply in Gmail, the message lands in
// your own inbox. The app looks only at messages addressed to a "+rsvp<token>"
// address that came from the guest's own address on file (or from you), finds the guest from the
// token, and treats the text as that guest's reply.

export const inboxConfigured = () => !!(process.env.GMAIL_USER && process.env.GMAIL_APP_PASSWORD);

const TOKEN_RE = /\+rsvp([0-9a-f]{8})@/i;

/** Find the guest token in any of the addresses a message was sent to. */
export function findToken(addresses: string[]): string | null {
  for (const a of addresses) {
    const m = TOKEN_RE.exec(a);
    if (m) return m[1].toLowerCase();
  }
  return null;
}

/**
 * Keep only what the guest typed: cut quoted history and signatures of the
 * usual forms ("On ... wrote:", "> quoted", "-----Original Message-----", "From: ...").
 */
export function extractReplyText(text: string): string {
  const lines = text.replace(/\r\n/g, "\n").split("\n");
  const out: string[] = [];
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    const t = l.trim();
    if (/^>/.test(t)) break;
    if (/^-{2,}\s*original message\s*-{2,}$/i.test(t)) break;
    if (/^on .+wrote:\s*$/i.test(t)) break;
    // "On Mon, 1 Dec 2025 at 10:00, Name <x@y> wrote:" can wrap onto the next line
    if (/^on .+/i.test(t) && /wrote:\s*$/i.test((lines[i + 1] ?? "").trim())) break;
    if (/^from:\s.+/i.test(t) && /^(sent|date|to|subject):/i.test((lines[i + 1] ?? "").trim())) break;
    if (/^\[mock mode\]/i.test(t)) break;
    out.push(l);
  }
  return out.join("\n").trim();
}

export interface InboundMessage {
  messageId: string;
  from: string;
  to: string[];
  text: string;
  subject?: string;
  /** When the email reached the mailbox (ms). A reply counts by this time, not by when it is read. */
  date?: number;
  /** Out-of-office / bounce / other automatic mail: never a guest's answer. */
  auto?: boolean;
}

/** Out-of-office replies, bounces and other robot mail. They must never count as a guest's answer. */
export function looksAutomatic(m: { subject?: string; from?: string; headers?: Record<string, string> }): boolean {
  const h = m.headers ?? {};
  const v = (k: string) => (h[k] ?? "").toLowerCase().trim();
  if (v("auto-submitted") && v("auto-submitted") !== "no") return true;
  if (v("x-autoreply") || v("x-autorespond") || v("x-auto-response-suppress")) return true;
  if (["bulk", "auto_reply", "auto-reply", "junk", "list"].includes(v("precedence"))) return true;
  if (/^\s*(automatic reply|auto[- ]?reply|autoreply|out of (the )?office|away from (my )?(desk|office)|undeliverable|delivery status notification|mail delivery (failed|subsystem)|returned mail|failure notice)/i.test(m.subject ?? "")) return true;
  if (/(mailer-daemon|postmaster)@/i.test(m.from ?? "")) return true;
  return false;
}

/** "Re: ...", "RE: ...", "Aw: ..." : a reply, as opposed to mail the app itself sent. */
export const isReplySubject = (s: string) => /^\s*(re|aw|sv)\s*:/i.test(s);
/** Event ids written in square brackets in a subject, e.g. "Re: [EV-01] You're invited". */
export const subjectEventIds = (s: string): string[] => [...s.matchAll(/\[([^\]\s]+)\]/g)].map((m) => m[1]);

export type InboundOutcome =
  | "processed" | "duplicate" | "ignored_sender" | "unknown_token" | "no_token" | "empty" | "rejected" | "auto_reply";

const STALE_MS = 2 * 60_000;

/**
 * Claim a message so two polls never handle the same reply. A claim that was
 * abandoned mid-way (timeout, crash) can be taken over after two minutes, so a
 * reply is never silently lost.
 */
async function claim(messageId: string): Promise<boolean> {
  const ins = await q(`INSERT INTO inbox_seen (message_id, seen_at, outcome) VALUES ($1,$2,'processing') ON CONFLICT (message_id) DO NOTHING RETURNING message_id`, [messageId, Date.now()]);
  if (ins.length) return true;
  const taken = await q(`UPDATE inbox_seen SET seen_at=$2 WHERE message_id=$1 AND outcome='processing' AND seen_at < $3 RETURNING message_id`, [messageId, Date.now(), Date.now() - STALE_MS]);
  return taken.length > 0;
}

type GuestRef = { event_id: string; guest_id: string; email: string };

/**
 * Find the guest when the reply did NOT come to the hidden address. Gmail answers the
 * original recipient (not the Reply-To) when you reply to mail you sent to yourself, and
 * some mail programs ignore Reply-To. So also accept a reply whose subject is "Re: [event id] ..." and which is
 *   (a) sent by the guest from the address on file, or
 *   (b) sent by you to the guest's address (testing with your own mailbox).
 * Mail the app sent itself has no "Re:" in the subject, so it is never mistaken for a reply.
 */
async function resolveByAddress(m: InboundMessage, ownAddress: string): Promise<GuestRef | null> {
  const subject = m.subject ?? "";
  if (!isReplySubject(subject)) return null;
  const ids = subjectEventIds(subject);
  if (!ids.length) return null;
  const from = m.from.trim().toLowerCase();
  let rows = await q<GuestRef>(`SELECT event_id, guest_id, email FROM guests WHERE lower(email)=$1 AND event_id = ANY($2) ORDER BY ord`, [from, ids]);
  if (rows.length) return rows[0];
  if (from === ownAddress.trim().toLowerCase()) {
    // Mail from the app's own mailbox is only ever accepted for TEST events (see senderAllowed).
    for (const a of m.to) {
      rows = await q<GuestRef>(`SELECT event_id, guest_id, email FROM guests WHERE lower(email)=$1 AND event_id = ANY($2) AND event_id LIKE 'TEST-%' ORDER BY ord`, [a.trim().toLowerCase(), ids]);
      if (rows.length) return rows[0];
    }
  }
  return null;
}

/** Decide what to do with one inbound email. Pure apart from the database. */
export async function handleInboundMessage(m: InboundMessage, ownAddress: string): Promise<{ outcome: InboundOutcome; detail?: string }> {
  const token = findToken(m.to);
  let guest: GuestRef | null = null;
  if (!token) {
    guest = await resolveByAddress(m, ownAddress);
    if (!guest) return { outcome: "no_token" };
  }

  if (!(await claim(m.messageId))) return { outcome: "duplicate" };
  const done = async (outcome: InboundOutcome, detail?: string) => {
    await q(`UPDATE inbox_seen SET outcome=$2 WHERE message_id=$1`, [m.messageId, outcome + (detail ? `: ${detail}` : "")]);
    return { outcome, detail };
  };

  if (token) {
    guest = (await q<GuestRef>(`SELECT event_id, guest_id, email FROM guests WHERE reply_token=$1`, [token]))[0] ?? null;
    if (!guest) return done("unknown_token", token);
  }
  const g = guest!;

  // Out-of-office replies and bounces are not answers.
  if (m.auto) return done("auto_reply", m.subject ?? "");

  // The reply must come from the guest's own address on file (or from you, for testing).
  // Anyone else mailing the hidden address is ignored.
  if (!senderAllowed({ from: m.from, guestEmail: g.email, ownAddress, eventId: g.event_id })) return done("ignored_sender", m.from);

  const text = extractReplyText(m.text);
  if (!text) return done("empty");
  try {
    await processReply(g.event_id, g.guest_id, text, { via: "email", receivedAt: m.date });
    return done("processed", `${g.event_id}/${g.guest_id}`);
  } catch (e) {
    if (e instanceof ReplyError) return done("rejected", e.message);
    // Unexpected failure: release the claim so the next poll retries this reply.
    await q(`DELETE FROM inbox_seen WHERE message_id=$1`, [m.messageId]);
    throw e;
  }
}

export interface PollResult {
  configured: boolean;
  /** Messages for guests found in the inbox and downloaded this time. */
  checked: number;
  processed: number;
  skipped: number;
  /** Found but left for the next check (time budget used up). */
  pending: number;
  error?: string;
}

/** Phase 1 (quick): read the newest inbox mail and download only unhandled guest replies (hidden address, or "Re: [event id]" from a guest / you). */
async function collect(user: string): Promise<{ messages: InboundMessage[]; error?: string }> {
  const out: InboundMessage[] = [];
  const client = new ImapFlow({
    host: "imap.gmail.com", port: 993, secure: true,
    auth: { user, pass: process.env.GMAIL_APP_PASSWORD!.replace(/\s+/g, "") },
    logger: false,
  });
  const run = async () => {
    await client.connect();
    const lock = await client.getMailboxLock("INBOX");
    try {
      // Gmail's own search cannot match a '+tag' inside an address, so we do not use it: look at the
      // recipients of the newest inbox messages locally and open only those sent to a hidden +rsvp address.
      const known = new Set((await q<{ e: string }>(`SELECT DISTINCT lower(email) e FROM guests`)).map((r) => r.e));
      const ownL = user.toLowerCase();
      const total = (client.mailbox as { exists: number }).exists;
      const matches: { seq: number; messageId: string }[] = [];
      if (total > 0) {
        for await (const m of client.fetch(`${Math.max(1, total - 299)}:${total}`, { envelope: true })) {
          const addrs = [...(m.envelope?.to ?? []), ...(m.envelope?.cc ?? [])].map((x) => x.address || "");
          const from = (m.envelope?.from?.[0]?.address || "").toLowerCase();
          const subject = m.envelope?.subject || "";
          const byToken = !!findToken(addrs);
          const byReply = isReplySubject(subject) && subjectEventIds(subject).length > 0 && (known.has(from) || (from === ownL && addrs.some((a) => known.has(a.toLowerCase()))));
          if (byToken || byReply) matches.push({ seq: m.seq, messageId: m.envelope?.messageId || "" });
        }
      }
      // Skip mail that was already handled without downloading it again.
      const ids = matches.map((m) => m.messageId).filter(Boolean);
      const handled = ids.length
        ? new Set((await q<{ message_id: string }>(`SELECT message_id FROM inbox_seen WHERE message_id = ANY($1) AND outcome <> 'processing'`, [ids])).map((r) => r.message_id))
        : new Set<string>();
      const todo = matches.filter((m) => !m.messageId || !handled.has(m.messageId)).slice(0, 12); // oldest first
      for (const m of todo) {
        const msg = await client.fetchOne(String(m.seq), { source: true });
        if (!msg || !msg.source) continue;
        const p = await simpleParser(msg.source);
        const addrs: string[] = [];
        for (const field of [p.to, p.cc]) {
          for (const f of Array.isArray(field) ? field : field ? [field] : []) for (const v of f.value) if (v.address) addrs.push(v.address);
        }
        const delivered = p.headers.get("delivered-to");
        if (typeof delivered === "string") addrs.push(delivered);
        else if (Array.isArray(delivered)) for (const d of delivered) if (typeof d === "string") addrs.push(d);
        const hdr: Record<string, string> = {};
        for (const k of ["auto-submitted", "x-autoreply", "x-autorespond", "x-auto-response-suppress", "precedence"]) {
          const val = p.headers.get(k);
          if (typeof val === "string") hdr[k] = val;
        }
        const fromAddr = p.from?.value?.[0]?.address || "";
        out.push({
          messageId: p.messageId || m.messageId || `seq-${m.seq}`, from: fromAddr, to: addrs, text: p.text || "", subject: p.subject || "",
          date: p.date?.getTime(), auto: looksAutomatic({ subject: p.subject, from: fromAddr, headers: hdr }),
        });
      }
    } finally {
      lock.release();
    }
    await client.logout();
  };
  let error: string | undefined;
  try {
    await Promise.race([run(), new Promise((_, rej) => setTimeout(() => rej(new Error("Gmail check timed out")), 20_000))]);
  } catch (e) {
    error = e instanceof Error ? e.message : String(e);
    try { client.close(); } catch { /* ignore */ }
  }
  return { messages: out, error };
}

/**
 * Look at recent mail addressed to hidden "+rsvp" addresses and feed new replies to the agent.
 * Phase 1 reads Gmail quickly; phase 2 handles each reply (Gemini takes a few seconds each)
 * inside its own time budget, so a slow reply never loses the others.
 */
export async function pollInbox(budgetMs = 40_000): Promise<PollResult> {
  if (!inboxConfigured()) return { configured: false, checked: 0, processed: 0, skipped: 0, pending: 0 };
  const user = process.env.GMAIL_USER!.trim();
  const { messages, error } = await collect(user);
  const res: PollResult = { configured: true, checked: messages.length, processed: 0, skipped: 0, pending: 0, error };
  const start = Date.now();
  for (let i = 0; i < messages.length; i++) {
    if (Date.now() - start > budgetMs) { res.pending = messages.length - i; break; }
    try {
      const r = await handleInboundMessage(messages[i], user);
      if (r.outcome === "processed") res.processed++;
      else res.skipped++;
    } catch (e) {
      res.error = (res.error ? res.error + "; " : "") + (e instanceof Error ? e.message : String(e));
      res.skipped++;
    }
  }
  return res;
}
