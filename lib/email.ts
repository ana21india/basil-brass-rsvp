import nodemailer, { type Transporter } from "nodemailer";
import { Resend } from "resend";
import { q, getSetting, type MessageRow } from "./db";
import { replyAddress } from "./recipient";

export interface OutMail {
  event_id: string;
  guest_id: string | null; // null = host
  kind: string;
  to: string; // recipient
  subject: string;
  body: string;
}

/** Store an email in the thread and queue it for delivery. */
export async function enqueue(m: OutMail): Promise<number> {
  const rows = await q<{ id: number }>(
    `INSERT INTO messages (event_id, guest_id, direction, kind, to_addr, subject, body, created_at, delivery)
     VALUES ($1,$2,'out',$3,$4,$5,$6,$7,'queued') RETURNING id`,
    [m.event_id, m.guest_id, m.kind, m.to, m.subject, m.body, Date.now()],
  );
  return rows[0].id;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Mail is sent from your Gmail (app password) to the real recipient. */
export const gmailSendConfigured = () => !!(process.env.GMAIL_USER && process.env.GMAIL_APP_PASSWORD);

// Older fallback: Resend in dev mode, which can only deliver to MOCK_RECIPIENT.
let resend: Resend | null = null;
export function mockRecipient(): string | null {
  return process.env.MOCK_RECIPIENT || null;
}

let smtp: Transporter | null = null;
function transporter(): Transporter {
  smtp ??= nodemailer.createTransport({
    host: "smtp.gmail.com",
    port: 465,
    secure: true,
    auth: { user: process.env.GMAIL_USER!.trim(), pass: process.env.GMAIL_APP_PASSWORD!.replace(/\s+/g, "") },
    pool: true,
    maxConnections: 2,
    socketTimeout: 30_000,
    connectionTimeout: 15_000,
  });
  return smtp;
}

export class SendError extends Error {
  constructor(message: string, public retry: boolean) {
    super(message);
  }
}

/** Decide whether a failure is worth retrying later (quota, network, rate limit) or permanent (bad address, bad login). */
export function classifyError(e: unknown): SendError {
  const err = e as { message?: string; code?: string; responseCode?: number; response?: string };
  const text = `${err.message ?? ""} ${err.response ?? ""}`;
  if (err.code === "EAUTH" || /invalid login|username and password not accepted|535/i.test(text)) {
    return new SendError("Gmail rejected the login. Check GMAIL_USER and GMAIL_APP_PASSWORD.", false);
  }
  if (/daily|quota|limit exceeded|rate|too many|5\.4\.5|429/i.test(text)) return new SendError(`Sending limit reached, will retry later: ${text.trim().slice(0, 160)}`, true);
  if (typeof err.responseCode === "number" && err.responseCode >= 400 && err.responseCode < 500) return new SendError(text.trim().slice(0, 200), true);
  if (["ETIMEDOUT", "ECONNRESET", "ECONNECTION", "ESOCKET", "ECONNREFUSED", "EDNS"].includes(err.code ?? "") || /timed? ?out|network|socket/i.test(text)) {
    return new SendError(`Network problem, will retry: ${text.trim().slice(0, 160)}`, true);
  }
  return new SendError(text.trim().slice(0, 240) || "send failed", false);
}

const MAX_ATTEMPTS = 8;
/** Wait before the n-th retry: 1 min, 2, 4, ... capped at 1 hour. */
export const backoffMs = (attempts: number) => Math.min(60_000 * 2 ** Math.max(0, attempts - 1), 3_600_000);

async function sendOne(m: MessageRow): Promise<{ note: string; pace: number }> {
  const tok = m.guest_id ? (await q<{ reply_token: string | null }>(`SELECT reply_token FROM guests WHERE event_id=$1 AND guest_id=$2`, [m.event_id, m.guest_id]))[0]?.reply_token : null;
  const replyTo = tok ? replyAddress(tok) : undefined;

  if (gmailSendConfigured()) {
    if (!m.to_addr) throw new SendError("no recipient address", false);
    const user = process.env.GMAIL_USER!.trim();
    await transporter().sendMail({
      from: `"Basil & Brass" <${user}>`,
      to: m.to_addr,
      subject: m.subject,
      text: m.body,
      ...(replyTo ? { replyTo } : {}),
    });
    return { note: `sent from Gmail to ${m.to_addr}`, pace: 250 };
  }

  const key = process.env.RESEND_API_KEY;
  const mock = mockRecipient();
  if (key && mock) {
    resend ??= new Resend(key);
    const header = `[Intended recipient: ${m.to_addr}]\n\n`;
    const { error } = await resend.emails.send({
      from: process.env.RESEND_FROM || "Basil & Brass <onboarding@resend.dev>",
      to: [mock],
      subject: m.subject,
      text: header + m.body,
      ...(replyTo ? { replyTo } : {}),
    });
    if (error) throw new Error(error.message);
    return { note: `delivered to ${mock} via Resend (dev mode)`, pace: 600 };
  }
  throw new SendError("No mail account connected (set GMAIL_USER and GMAIL_APP_PASSWORD)", false);
}

/**
 * Deliver queued mail. Test events (TEST-...) are stored but never sent unless the
 * Test lab switch is on. A failed send that may succeed later (daily limit, network)
 * stays queued and is retried with growing delays instead of being lost.
 */
export async function flushOutbox(budgetMs = 45_000): Promise<{ sent: number; failed: number; left: number }> {
  const deadline = Date.now() + budgetMs;
  let sent = 0;
  let failed = 0;
  let testLive: boolean | undefined;

  // Recover rows stuck in "sending" (e.g. a function was killed mid-send).
  await q(`UPDATE messages SET delivery='queued' WHERE delivery='sending' AND created_at < $1`, [Date.now() - 5 * 60_000]);

  while (Date.now() < deadline) {
    // Host mail first, then oldest first; skip mail that is waiting out a retry delay.
    const rows = await q<MessageRow>(
      `UPDATE messages SET delivery='sending'
       WHERE id = (SELECT id FROM messages WHERE direction='out' AND delivery='queued' AND (next_try IS NULL OR next_try <= $1) AND (NOT $2::boolean OR event_id LIKE 'TEST-%')
                   ORDER BY (guest_id IS NULL) DESC, id ASC LIMIT 1)
         AND delivery='queued'
       RETURNING *`,
      [Date.now(), process.env.E2E_TEST_EVENTS_ONLY === "1"],
    );
    if (rows.length === 0) break;
    const m = rows[0];
    if (m.event_id.startsWith("TEST-")) {
      if (testLive === undefined) testLive = (await getSetting("test_live_mail")) === "1";
      if (!testLive) {
        await q(`UPDATE messages SET delivery='simulated', delivery_note=$2 WHERE id=$1`, [m.id, "Test event: stored in the thread, not sent to anyone"]);
        continue;
      }
    }
    let pace = 300;
    try {
      const r = await sendOne(m);
      pace = r.pace;
      await q(`UPDATE messages SET delivery='sent', delivery_note=$2, next_try=NULL WHERE id=$1`, [m.id, r.note]);
      sent++;
    } catch (e) {
      const se = e instanceof SendError ? e : classifyError(e);
      const attempts = (m.attempts ?? 0) + 1;
      if (se.retry && attempts < MAX_ATTEMPTS) {
        await q(`UPDATE messages SET delivery='queued', attempts=$2, next_try=$3, delivery_note=$4 WHERE id=$1`, [
          m.id, attempts, Date.now() + backoffMs(attempts), `Attempt ${attempts} failed, retrying later: ${se.message}`.slice(0, 300),
        ]);
      } else {
        failed++;
        await q(`UPDATE messages SET delivery='failed', attempts=$2, next_try=NULL, delivery_note=$3 WHERE id=$1`, [m.id, attempts, se.message.slice(0, 300)]);
      }
    }
    await sleep(pace);
  }
  const left = await q<{ n: number }>(`SELECT count(*)::int AS n FROM messages WHERE direction='out' AND delivery='queued'`);
  return { sent, failed, left: left[0]?.n ?? 0 };
}
