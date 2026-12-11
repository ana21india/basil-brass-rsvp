// Email wording. Every subject starts with the event ID, except the exact
// wording the case dictates: the VIP escalation subject is exactly "ESCALATION [G004]" (no event prefix);
// the event ID is the first line of that email's body.

export interface Ev {
  event_id: string;
  event_name: string;
}
export interface Gu {
  guest_id: string;
  name: string;
  vip: boolean;
}

export function fmtTime(ms: number): string {
  return new Date(ms).toLocaleString("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  }) + " IST";
}

const SIGN = "\nWarm regards,\nBasil & Brass Events";
const first = (n: string) => n.trim().split(/\s+/)[0];

const ASK = `Please reply to this email in your own words and tell us:
  1. Are you coming?
  2. Are you bringing anyone? If so, how many people?
  3. Any dietary requirements (for you and anyone with you)?`;

export function invitation(ev: Ev, g: Gu, closeMs: number) {
  if (g.vip) {
    return {
      subject: `[${ev.event_id}] A personal invitation to ${ev.event_name}`,
      body: `Dear ${first(g.name)},

It would mean a great deal to us to have you with us at ${ev.event_name}. We have kept a place for you.

${ASK}

We would love to hear from you by ${fmtTime(closeMs)}.${SIGN}`,
    };
  }
  return {
    subject: `[${ev.event_id}] You're invited: ${ev.event_name}`,
    body: `Hello ${first(g.name)},

You are invited to ${ev.event_name}.

${ASK}

Please reply by ${fmtTime(closeMs)}.${SIGN}`,
  };
}

export function reminder(ev: Ev, g: Gu, n: 1 | 2, closeMs: number) {
  const last = n === 2;
  if (g.vip) {
    return {
      subject: `[${ev.event_id}] ${last ? "A last, gentle reminder" : "A gentle reminder"}: ${ev.event_name}`,
      body: `Dear ${first(g.name)},

${last ? "Just one last nudge" : "A quick, gentle nudge"} about ${ev.event_name}. We would be so happy to see you there and haven't heard back yet.

${ASK}

We would be grateful for your reply by ${fmtTime(closeMs)}.${SIGN}`,
    };
  }
  return {
    subject: `[${ev.event_id}] ${last ? "Final reminder" : "Reminder"}: please RSVP for ${ev.event_name}`,
    body: `Hello ${first(g.name)},

${last ? "This is our final reminder." : "A friendly reminder."} We haven't heard from you about ${ev.event_name}.

${ASK}

Please reply by ${fmtTime(closeMs)}.${SIGN}`,
  };
}

export interface KnownDetails {
  plusOnes: number | null;
  dietaryOwn: string | null;
  dietaryPlusOnes: string | null;
}

/** "1 plus-one; dietary: Jain Food", or "" when the guest has not told us anything yet. */
export function describeKnown(k?: KnownDetails): string {
  if (!k) return "";
  const parts: string[] = [];
  if (k.plusOnes !== null && k.plusOnes !== undefined) parts.push(k.plusOnes === 0 ? "just you" : `${k.plusOnes} plus-one${k.plusOnes === 1 ? "" : "s"}`);
  const diet = [k.dietaryOwn && `yours: ${k.dietaryOwn}`, k.dietaryPlusOnes && `for your guest${k.plusOnes && k.plusOnes > 1 ? "s" : ""}: ${k.dietaryPlusOnes}`].filter(Boolean);
  if (diet.length) parts.push("dietary needs (" + diet.join("; ") + ")");
  return parts.join(", ");
}

/**
 * The one follow-up for a "maybe". It asks ONLY for a clear yes or no. Anything the guest
 * already told us (plus-ones, dietary needs) is acknowledged and kept, never asked for again.
 */
export function clarificationFallback(ev: Ev, g: Gu, closeMs: number, known?: KnownDetails) {
  const noted = describeKnown(known);
  return {
    subject: `[${ev.event_id}] Quick question about your RSVP`,
    body: `Hello ${first(g.name)},

Thank you for replying about ${ev.event_name}. We could not tell for sure whether you are coming, and a "maybe" cannot hold a seat.
${noted ? `
We have noted: ${noted}. We will keep that unless you tell us it has changed.
` : ""}
Could you simply reply YES or NO: are you attending?${noted ? "" : " (If yes, feel free to tell us who is coming with you and any dietary needs.)"}

This is our one follow-up, and we need a clear answer by ${fmtTime(closeMs)}.${SIGN}`,
  };
}

export function replyReceived(ev: Ev, g: Gu, opts: { late?: boolean; hostReview?: boolean } = {}) {
  let extra = "We will confirm your seat after the RSVP window closes.";
  if (opts.late) extra = "Your reply arrived after the RSVP window closed, so we have passed it to the host, who will decide. We will be in touch.";
  else if (opts.hostReview) extra = "Because of the size of your party, the host will review this personally and we will confirm after the RSVP window closes.";
  return {
    subject: `[${ev.event_id}] We've got your response`,
    body: `Hello ${first(g.name)},

Thank you, we've got your response for ${ev.event_name}. ${extra}${SIGN}`,
  };
}

export function seatConfirmed(ev: Ev, g: Gu, seats: number) {
  const plus = seats - 1;
  return {
    subject: `[${ev.event_id}] Your seat is confirmed`,
    body: `Hello ${first(g.name)},

Good news: your place at ${ev.event_name} is confirmed. We have reserved ${seats} seat${seats === 1 ? "" : "s"} for you${plus > 0 ? ` (you plus ${plus})` : ""}.

We look forward to seeing you.${SIGN}`,
  };
}

export function waitlistNotice(ev: Ev, g: Gu, opts: { partySize: number; heldForHost?: boolean }) {
  if (opts.heldForHost) {
    return {
      subject: `[${ev.event_id}] Your party size needs host confirmation`,
      body: `Hello ${first(g.name)},

Thank you for replying about ${ev.event_name}. Because your party is larger than we can confirm automatically, you are NOT confirmed yet: the host will review it and we will write to you with the outcome.${SIGN}`,
    };
  }
  return {
    subject: `[${ev.event_id}] You're on the waitlist`,
    body: `Hello ${first(g.name)},

Thank you for your reply about ${ev.event_name}. Unfortunately we are full and could not seat your whole party of ${opts.partySize}, so you are on the WAITLIST. You do not have a seat at the moment. If space opens up we will let you know straight away.${SIGN}`,
  };
}

export function finalHeadcountHostIntro(): string {
  return "";
}

export function vipEscalation(ev: Ev, g: Gu, reason: "no_reply" | "unclear", detail: string) {
  return {
    subject: `ESCALATION [${g.guest_id}]`, // exactly as the case writes it; the event ID is the first line of the body
    body: `Event: ${ev.event_id} (${ev.event_name})
VIP guest: ${g.name} (${g.guest_id})

${
  reason === "no_reply"
    ? "This VIP has not replied by the time the RSVP window closed. They are NOT counted in the headcount."
    : "This VIP is still unclear after our clarification email. They are NOT counted in the headcount."
}
${detail ? "\nDetail: " + detail + "\n" : ""}
Please decide: Accept (seat them), Decline, or Hold. Use the Host alerts tab on the dashboard.`,
  };
}

export function hostDecision(ev: Ev, title: string, detail: string) {
  return {
    subject: `[${ev.event_id}] Host decision needed: ${title}`,
    body: `Event: ${ev.event_id} (${ev.event_name})

${detail}

Open the Host alerts tab on the dashboard to Accept, Decline or Hold.`,
  };
}

export function vipSilenceHeadsUp(ev: Ev, g: Gu) {
  return {
    subject: `[${ev.event_id}] VIP heads-up: ${g.name} (${g.guest_id}) has not replied`,
    body: `Event: ${ev.event_id} (${ev.event_name})

VIP ${g.name} (${g.guest_id}) has still not replied after the first reminder. We will send one more reminder if time allows. If they have not replied when the window closes you will get an ESCALATION email to decide.`,
  };
}

export function vipOverCapacity(ev: Ev, demand: number, capacity: number) {
  return {
    subject: `[${ev.event_id}] Host decision needed: VIPs exceed capacity`,
    body: `Event: ${ev.event_id} (${ev.event_name})

VIP guests who said yes need ${demand} seats (including plus-ones) but the venue capacity is ${capacity}. Please raise the capacity or tell us how to proceed. Until then, VIPs are seated first by reply time and any VIP party that does not fit will be waitlisted whole.`,
  };
}

export function fileRejected(eventId: string, errors: string[], warnings: string[]) {
  return {
    subject: `[${eventId}] File rejected`,
    body: `We could not use the file you uploaded, so nothing has been sent to any guest.

Please fix the following and upload it again:

${errors.map((e) => "- " + e).join("\n")}${warnings.length ? "\n\nWarnings:\n" + warnings.map((w) => "- " + w).join("\n") : ""}`,
  };
}
