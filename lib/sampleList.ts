// Plain data (safe to import from the browser): every downloadable / runnable sample file.
// [file name, what you should see after uploading it]
export const SAMPLE_LIST: [string, string][] = [
  ["TC01_valid_event.xlsx", "TC01 Valid: 6 guests, 1 VIP, capacity 8 → ACCEPTED, invitations go out"],
  ["TC02_invalid_capacity_text.xlsx", "TC02 venue_capacity is text → REJECTED with the exact capacity error"],
  ["TC03_missing_event_sheet.xlsx", "TC03 No Event sheet → REJECTED, says the Event sheet is missing"],
  ["TC04_missing_guests_sheet.xlsx", "TC04 No Guests sheet → REJECTED, says the Guests sheet is missing"],
  ["TC05_empty_guest_list.xlsx", "TC05 Guests sheet has only headers → REJECTED, no guest rows"],
  ["TC06_duplicate_email_and_id.xlsx", "TC06 Repeated email and repeated guest_id → REJECTED, 2 errors"],
  ["TC07_bad_vip_values.xlsx", "TC07 VIP = Maybe and VIP blank → REJECTED, 2 errors"],
  ["TC08_invalid_host_email.xlsx", "TC08 Host email invalid → REJECTED, dashboard only (host cannot be emailed)"],
  ["TC09_many_errors_at_once.xlsx", "TC09 Seven different problems → REJECTED, all 7 listed together"],
  ["TC10_vips_exceed_capacity.xlsx", "TC10 4 VIPs, capacity 2 → ACCEPTED with 2 warnings"],
  ["TC11_odd_headers_extra_column.xlsx", "TC11 Headers in odd case/spaces + extra column → ACCEPTED with a warning"],
  ["TC12_bad_gap_and_window.xlsx", "TC12 Gap is negative, window is zero → REJECTED, 2 errors"],
  ["TC13_window_over_two_hours.xlsx", "TC13 RSVP window is 180 minutes → REJECTED, the window may be at most 120"],
  ["sample_valid_dinner.xlsx", "Demo: 12 guests, 2 VIPs, capacity 14 (full walkthrough)"],
  ["sample_waitlist_demo.xlsx", "Demo: capacity 6, shows waitlisting"],
  ["sample_vips_over_capacity.xlsx", "Demo: VIPs alone exceed capacity"],
  ["sample_party_over_4.xlsx", "Demo: guests who may bring over 4 plus-ones"],
  ["sample_large_hall.xlsx", "Demo: 110 guests, 8 VIPs, capacity 120 → open-hall seat map (sends 110 emails)"],
];

/** Expected response for each TC file (used by the index and by the unit tests). */
export const EXPECTED: Record<string, string> = {
  "TC01_valid_event.xlsx": "Accepted. “Started EV-TC01”, 6 guests, invitations sent (VIP gets the warmer wording). No warnings.",
  "TC02_invalid_capacity_text.xlsx": "Rejected. Exactly: Invalid field found: venue_capacity (Event, row 2): got \"asbd\", expected a whole number of 1 or more. Host emailed “[EV-TC02] File rejected”. Nothing to guests.",
  "TC03_missing_event_sheet.xlsx": "Rejected. Invalid file: the \"Event\" sheet is missing. No host email is known, so dashboard only.",
  "TC04_missing_guests_sheet.xlsx": "Rejected. Invalid file: the \"Guests\" sheet is missing. Host emailed “[EV-TC04] File rejected” (the host address is read from the Event sheet).",
  "TC05_empty_guest_list.xlsx": "Rejected. Invalid file: the \"Guests\" sheet has no guest rows. Host emailed.",
  "TC06_duplicate_email_and_id.xlsx": "Rejected, 2 errors: email (Guests, row 4) already used in row 3, and guest_id (Guests, row 5) already used in row 4.",
  "TC07_bad_vip_values.xlsx": "Rejected, 2 errors: vip (Guests, row 2) got \"Maybe\", and vip (Guests, row 3) got \"\" , both expected Yes or No.",
  "TC08_invalid_host_email.xlsx": "Rejected. host_email (Event, row 2): got \"not-an-email\". No email is sent anywhere (no valid host address). Shown on Upload and Errors tabs only.",
  "TC09_many_errors_at_once.xlsx": "Rejected with exactly 7 errors listed together (3 in Guests, 4 in Event). The app keeps running.",
  "TC10_vips_exceed_capacity.xlsx": "Accepted with 2 warnings: VIPs alone exceed the capacity, and fewer than two reminder gaps fit (only one reminder will go out).",
  "TC11_odd_headers_extra_column.xlsx": "Accepted. Headers match ignoring case and spaces; a warning says the extra column “notes” is ignored.",
  "TC13_window_over_two_hours.xlsx": "Rejected. rsvp_window_minutes (Event, row 2): got \"180\", expected a whole number from 1 to 120 (the final headcount is due within two hours of upload).",
  "TC12_bad_gap_and_window.xlsx": "Rejected, 2 errors: reminder_gap_minutes got \"-1\" and rsvp_window_minutes got \"0\", both expected a whole number of 1 or more.",
};
