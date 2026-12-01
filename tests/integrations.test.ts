import { describe, it, expect } from "vitest";
import { extractReplyText, findToken } from "@/lib/inbox";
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

