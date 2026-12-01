import { describe, it, expect } from "vitest";
import { buildSample } from "@/lib/samples";
import { hostEmail, guestEmail } from "@/lib/recipient";
import { parseAndValidate } from "@/lib/core/readWorkbook";

const load = async (f: string) => (await buildSample(f))!;

describe("shipped sample files", () => {
  it.each(["sample_valid_dinner.xlsx", "sample_waitlist_demo.xlsx", "sample_vips_over_capacity.xlsx", "sample_party_over_4.xlsx"])("%s is valid", async (f) => {
    const r = await parseAndValidate(await load(f));
    expect(r.errors).toEqual([]);
    expect(r.ok).toBe(true);
  });
  it("vips-over-capacity sample warns", async () => {
    const r = await parseAndValidate(await load("sample_vips_over_capacity.xlsx"));
    expect(r.warnings.join()).toMatch(/VIPs alone exceed/);
  });
  it("bad_capacity gives the exact example error", async () => {
    const r = await parseAndValidate(await load("bad_capacity.xlsx"));
    expect(r.errors).toEqual(['Invalid field found: venue_capacity (Event, row 2): got "asbd", expected a whole number of 1 or more']);
    expect(r.hostEmail).toBe(hostEmail());
  });
  it("bad_missing_sheet", async () => {
    expect((await parseAndValidate(await load("bad_missing_sheet.xlsx"))).errors[0]).toMatch(/"Event" sheet is missing/);
  });
  it("bad_empty_guests", async () => {
    expect((await parseAndValidate(await load("bad_empty_guests.xlsx"))).errors[0]).toMatch(/no guest rows/);
  });
  it("bad_duplicate_emails", async () => {
    const r = await parseAndValidate(await load("bad_duplicate_emails.xlsx"));
    expect(r.errors.some((e) => e.includes("email (Guests"))).toBe(true);
    expect(r.errors.some((e) => e.includes("guest_id (Guests"))).toBe(true);
  });
  it("bad_many_errors reports everything and never sends", async () => {
    const r = await parseAndValidate(await load("bad_many_errors.xlsx"));
    expect(r.ok).toBe(false);
    expect(r.errors.length).toBeGreaterThanOrEqual(8);
    console.log(r.errors.join("\n"));
  });
});

describe("addresses derive from MOCK_RECIPIENT", () => {
  it("guests are unique plus-addresses of one inbox, host is the plain address", async () => {
    process.env.MOCK_RECIPIENT = "someone@gmail.com";
    expect(hostEmail()).toBe("someone@gmail.com");
    expect(guestEmail("G001")).toBe("someone+g001@gmail.com");
    const r = await parseAndValidate((await buildSample("sample_valid_dinner.xlsx"))!);
    expect(r.ok).toBe(true);
    expect(r.guests![0].email).toBe("someone+g001@gmail.com");
    expect(new Set(r.guests!.map((g) => g.email)).size).toBe(r.guests!.length);
    delete process.env.MOCK_RECIPIENT;
  });
});
