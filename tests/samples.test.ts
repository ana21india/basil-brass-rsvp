import { describe, it, expect } from "vitest";
import { buildSample } from "@/lib/samples";
import { EXPECTED, SAMPLE_LIST } from "@/lib/sampleList";
import { hostEmail, guestEmail } from "@/lib/recipient";
import { parseAndValidate } from "@/lib/core/readWorkbook";

const run = async (f: string) => parseAndValidate((await buildSample(f))!);

describe("upload-ready test case files", () => {
  it("every listed file exists and has an expected response", async () => {
    for (const [f] of SAMPLE_LIST) {
      expect(await buildSample(f), f).not.toBeNull();
      if (f.startsWith("TC")) expect(EXPECTED[f], f).toBeTruthy();
    }
  });
  it("TC01 valid", async () => {
    const r = await run("TC01_valid_event.xlsx");
    expect(r.errors).toEqual([]);
    expect(r.ok).toBe(true);
    expect(r.warnings).toEqual([]);
    expect(r.guests).toHaveLength(6);
  });
  it("TC02 exact capacity error", async () => {
    const r = await run("TC02_invalid_capacity_text.xlsx");
    expect(r.errors).toEqual(['Invalid field found: venue_capacity (Event, row 2): got "asbd", expected a whole number of 1 or more']);
    expect(r.hostEmail).toBe(hostEmail());
  });
  it("TC03 missing Event sheet", async () => {
    expect((await run("TC03_missing_event_sheet.xlsx")).errors[0]).toMatch(/"Event" sheet is missing/);
  });
  it("TC04 missing Guests sheet (host email unknown because it lives on the Event sheet only if readable)", async () => {
    const r = await run("TC04_missing_guests_sheet.xlsx");
    expect(r.errors[0]).toMatch(/"Guests" sheet is missing/);
    expect(r.hostEmail).toBe(hostEmail());
  });
  it("TC05 empty guest list", async () => {
    expect((await run("TC05_empty_guest_list.xlsx")).errors[0]).toMatch(/no guest rows/);
  });
  it("TC06 duplicates", async () => {
    const r = await run("TC06_duplicate_email_and_id.xlsx");
    expect(r.errors).toHaveLength(2);
    expect(r.errors.some((e) => /email \(Guests, row 4\).*already used in row 3/.test(e))).toBe(true);
    expect(r.errors.some((e) => /guest_id \(Guests, row 5\).*already used in row 4/.test(e))).toBe(true);
  });
  it("TC07 bad vip values", async () => {
    const r = await run("TC07_bad_vip_values.xlsx");
    expect(r.errors).toEqual([
      'Invalid field found: vip (Guests, row 2): got "Maybe", expected Yes or No',
      'Invalid field found: vip (Guests, row 3): got "", expected Yes or No',
    ]);
  });
  it("TC08 invalid host email", async () => {
    const r = await run("TC08_invalid_host_email.xlsx");
    expect(r.errors).toHaveLength(1);
    expect(r.errors[0]).toMatch(/host_email \(Event, row 2\): got "not-an-email"/);
    expect(r.hostEmail).toBeUndefined();
  });
  it("TC09 seven errors", async () => {
    const r = await run("TC09_many_errors_at_once.xlsx");
    expect(r.ok).toBe(false);
    expect(r.errors).toHaveLength(7);
  });
  it("TC10 accepted with two warnings", async () => {
    const r = await run("TC10_vips_exceed_capacity.xlsx");
    expect(r.errors).toEqual([]);
    expect(r.ok).toBe(true);
    expect(r.warnings).toHaveLength(2);
    expect(r.warnings.join()).toMatch(/VIPs alone exceed/);
    expect(r.warnings.join()).toMatch(/only one reminder/);
  });
  it("TC11 odd headers accepted with an extra-column warning", async () => {
    const r = await run("TC11_odd_headers_extra_column.xlsx");
    expect(r.errors).toEqual([]);
    expect(r.ok).toBe(true);
    expect(r.warnings.join()).toMatch(/notes/);
    expect(r.guests![0].vip).toBe(true);
    expect(r.guests![1].vip).toBe(false);
  });
  it("TC13 window over two hours", async () => {
    const r = await run("TC13_window_over_two_hours.xlsx");
    expect(r.errors).toEqual(['Invalid field found: rsvp_window_minutes (Event, row 2): got "180", expected a whole number from 1 to 120 (the final headcount is due within two hours of upload)']);
  });
  it("TC12 bad gap and window", async () => {
    const r = await run("TC12_bad_gap_and_window.xlsx");
    expect(r.errors).toEqual([
      'Invalid field found: reminder_gap_minutes (Event, row 2): got "-1", expected a whole number of 1 or more',
      'Invalid field found: rsvp_window_minutes (Event, row 2): got "0", expected a whole number of 1 or more',
    ]);
  });
});

describe("demo samples", () => {
  it.each(["sample_valid_dinner.xlsx", "sample_waitlist_demo.xlsx", "sample_vips_over_capacity.xlsx", "sample_party_over_4.xlsx", "sample_large_hall.xlsx"])("%s is valid", async (f) => {
    const r = await run(f);
    expect(r.errors).toEqual([]);
    expect(r.ok).toBe(true);
  });
  it("vips-over-capacity sample warns", async () => {
    expect((await run("sample_vips_over_capacity.xlsx")).warnings.join()).toMatch(/VIPs alone exceed/);
  });
});

describe("addresses derive from MOCK_RECIPIENT", () => {
  it("guests are unique plus-addresses of one inbox, host is the plain address", async () => {
    process.env.MOCK_RECIPIENT = "someone@gmail.com";
    expect(hostEmail()).toBe("someone@gmail.com");
    expect(guestEmail("G001")).toBe("someone+g001@gmail.com");
    const r = await run("sample_valid_dinner.xlsx");
    expect(r.ok).toBe(true);
    expect(r.guests![0].email).toBe("someone+g001@gmail.com");
    expect(new Set(r.guests!.map((g) => g.email)).size).toBe(r.guests!.length);
    delete process.env.MOCK_RECIPIENT;
  });
});
