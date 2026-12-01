import { describe, it, expect } from "vitest";
import { backoffMs, classifyError } from "@/lib/email";

describe("deciding whether a failed send is retried", () => {
  it("a daily sending limit is retried later, not lost", () => {
    const e = classifyError({ message: "Daily user sending limit exceeded", responseCode: 550, response: "550 5.4.5 Daily user sending quota exceeded" });
    expect(e.retry).toBe(true);
  });
  it("Resend's quota message is also retried", () => {
    expect(classifyError(new Error("You have reached your daily email sending quota.")).retry).toBe(true);
  });
  it("temporary server errors (4xx) are retried", () => {
    expect(classifyError({ message: "Try again later", responseCode: 421 }).retry).toBe(true);
  });
  it("network problems are retried", () => {
    expect(classifyError({ message: "connect ETIMEDOUT", code: "ETIMEDOUT" }).retry).toBe(true);
    expect(classifyError({ message: "read ECONNRESET", code: "ECONNRESET" }).retry).toBe(true);
  });
  it("a wrong app password is permanent and says what to fix", () => {
    const e = classifyError({ message: "Invalid login: 535 5.7.8 Username and Password not accepted", code: "EAUTH", responseCode: 535 });
    expect(e.retry).toBe(false);
    expect(e.message).toMatch(/GMAIL_APP_PASSWORD/);
  });
  it("a non-existent recipient is permanent", () => {
    expect(classifyError({ message: "No such user here", responseCode: 550, response: "550 5.1.1 The email account does not exist" }).retry).toBe(false);
  });
});

describe("retry delays", () => {
  it("double each time from one minute, capped at one hour", () => {
    expect(backoffMs(1)).toBe(60_000);
    expect(backoffMs(2)).toBe(120_000);
    expect(backoffMs(3)).toBe(240_000);
    expect(backoffMs(7)).toBe(3_600_000);
    expect(backoffMs(20)).toBe(3_600_000);
  });
});
