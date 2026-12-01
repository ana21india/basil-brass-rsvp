import { describe, it, expect } from "vitest";
import { extractReplyText, findToken, isReplySubject, looksAutomatic, subjectEventIds } from "@/lib/inbox";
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


describe("subject rules for replies", () => {
  it("recognises replies but not the app's own mail", () => {
    expect(isReplySubject("Re: [EV-01] You're invited")).toBe(true);
    expect(isReplySubject("RE: [EV-01] hi")).toBe(true);
    expect(isReplySubject("  re : [EV-01] hi")).toBe(true);
    expect(isReplySubject("[EV-01] You're invited: Dinner")).toBe(false);
    expect(isReplySubject("ESCALATION [G004]")).toBe(false);
    expect(isReplySubject("Fwd: [EV-01] hi")).toBe(false);
  });
  it("reads the event ids in a subject", () => {
    expect(subjectEventIds("Re: [EV-01] Quick question about your RSVP")).toEqual(["EV-01"]);
    expect(subjectEventIds("Re: [TEST-E01] hi [EV-02]")).toEqual(["TEST-E01", "EV-02"]);
    expect(subjectEventIds("Re: lunch")).toEqual([]);
  });
});

describe("automatic mail is never an answer", () => {
  it("recognises out-of-office replies and bounces", () => {
    expect(looksAutomatic({ subject: "Automatic reply: Re: [EV-01] You're invited" })).toBe(true);
    expect(looksAutomatic({ subject: "Out of Office: back on Monday" })).toBe(true);
    expect(looksAutomatic({ subject: "Undeliverable: [EV-01] You're invited" })).toBe(true);
    expect(looksAutomatic({ subject: "Re: hi", headers: { "auto-submitted": "auto-replied" } })).toBe(true);
    expect(looksAutomatic({ subject: "Re: hi", headers: { precedence: "bulk" } })).toBe(true);
    expect(looksAutomatic({ subject: "Re: hi", headers: { "x-autoreply": "yes" } })).toBe(true);
    expect(looksAutomatic({ subject: "Re: hi", from: "MAILER-DAEMON@googlemail.com" })).toBe(true);
  });
  it("lets real replies through", () => {
    expect(looksAutomatic({ subject: "Re: [EV-01] You're invited: Dinner" })).toBe(false);
    expect(looksAutomatic({ subject: "Re: hi", headers: { "auto-submitted": "no" } })).toBe(false);
    expect(looksAutomatic({ subject: "Re: hi", from: "asha@example.com" })).toBe(false);
  });
});
