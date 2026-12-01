import { ImapFlow } from "imapflow";
import { simpleParser } from "mailparser";
import { q } from "./db";
import { processReply, ReplyError } from "./agent";

// Reads guest replies that you send from Gmail.
//
// How it works: every email to a guest carries a hidden Reply-To such as
// you+rsvp1a2b3c4d@gmail.com. When you hit Reply in Gmail, the message lands in
// your own inbox. The app looks only at messages addressed to a "+rsvp<token>"
// address that were sent FROM your own Gmail account, finds the guest from the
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
}

export type InboundOutcome =
  | "processed" | "duplicate" | "ignored_sender" | "unknown_token" | "no_token" | "empty" | "rejected";

/** Decide what to do with one inbound email. Pure apart from the database. */
export async function handleInboundMessage(m: InboundMessage, ownAddress: string): Promise<{ outcome: InboundOutcome; detail?: string }> {
  const token = findToken(m.to);
  if (!token) return { outcome: "no_token" };

  // Claim the message id first so concurrent polls never process a reply twice.
  const claimed = await q(`INSERT INTO inbox_seen (message_id, seen_at) VALUES ($1,$2) ON CONFLICT (message_id) DO NOTHING RETURNING message_id`, [m.messageId, Date.now()]);
  if (claimed.length === 0) return { outcome: "duplicate" };
  const done = async (outcome: InboundOutcome, detail?: string) => {
    await q(`UPDATE inbox_seen SET outcome=$2 WHERE message_id=$1`, [m.messageId, outcome + (detail ? `: ${detail}` : "")]);
    return { outcome, detail };
  };

  // Only YOU can answer as a guest: anyone else mailing the address is ignored.
  if (m.from.trim().toLowerCase() !== ownAddress.trim().toLowerCase()) return done("ignored_sender", m.from);

  const guest = (await q<{ event_id: string; guest_id: string }>(`SELECT event_id, guest_id FROM guests WHERE reply_token=$1`, [token]))[0];
  if (!guest) return done("unknown_token", token);

  const text = extractReplyText(m.text);
  if (!text) return done("empty");
  try {
    await processReply(guest.event_id, guest.guest_id, text, { via: "email" });
    return done("processed", `${guest.event_id}/${guest.guest_id}`);
  } catch (e) {
    if (e instanceof ReplyError) return done("rejected", e.message);
    throw e;
  }
}

export interface PollResult {
  configured: boolean;
  checked: number;
  processed: number;
  skipped: number;
  error?: string;
}

/** Look at recent mail addressed to "+rsvp" addresses and feed new replies to the agent. */
export async function pollInbox(): Promise<PollResult> {
  if (!inboxConfigured()) return { configured: false, checked: 0, processed: 0, skipped: 0 };
  const user = process.env.GMAIL_USER!.trim();
  const res: PollResult = { configured: true, checked: 0, processed: 0, skipped: 0 };
  const client = new ImapFlow({
    host: "imap.gmail.com", port: 993, secure: true,
    auth: { user, pass: process.env.GMAIL_APP_PASSWORD!.replace(/\s+/g, "") },
    logger: false,
  });
  const run = async () => {
    await client.connect();
    const lock = await client.getMailboxLock("INBOX");
    try {
      const uids = (await client.search({ to: "+rsvp", since: new Date(Date.now() - 3 * 86_400_000) })) || [];
      for (const uid of uids.slice(-30)) {
        const msg = await client.fetchOne(String(uid), { source: true }, { uid: true });
        if (!msg || !msg.source) continue;
        res.checked++;
        const p = await simpleParser(msg.source);
        const addrs: string[] = [];
        for (const field of [p.to, p.cc]) {
          for (const f of Array.isArray(field) ? field : field ? [field] : []) for (const v of f.value) if (v.address) addrs.push(v.address);
        }
        const delivered = p.headers.get("delivered-to");
        if (typeof delivered === "string") addrs.push(delivered);
        else if (Array.isArray(delivered)) for (const d of delivered) if (typeof d === "string") addrs.push(d);
        const r = await handleInboundMessage(
          { messageId: p.messageId || `uid-${uid}`, from: p.from?.value?.[0]?.address || "", to: addrs, text: p.text || "" },
          user,
        );
        if (r.outcome === "processed") res.processed++;
        else res.skipped++;
      }
    } finally {
      lock.release();
    }
    await client.logout();
  };
  try {
    await Promise.race([run(), new Promise((_, rej) => setTimeout(() => rej(new Error("Gmail check timed out")), 25_000))]);
  } catch (e) {
    res.error = e instanceof Error ? e.message : String(e);
    try { client.close(); } catch { /* ignore */ }
  }
  return res;
}
