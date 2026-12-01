import ExcelJS from "exceljs";
import { guestEmail, hostEmail } from "./recipient";

type Row = (string | number | null)[];

const GH = ["guest_id", "name", "email", "vip"];
const EH = ["event_id", "event_name", "venue_capacity", "host_email", "reminder_gap_minutes", "rsvp_window_minutes"];

const NAMES = [
  "Aarav Mehta", "Bhavna Shah", "Charu Nair", "Dev Kapoor", "Esha Joshi", "Farhan Qureshi",
  "Gauri Patil", "Harsh Vora", "Ishita Rao", "Jay Deshmukh", "Kavya Menon", "Lakshya Bose",
  "Meera Iyer", "Neil D'Souza", "Ojas Kulkarni", "Pooja Sinha",
];

const guests = (n: number, vips: number[]): Row[] => [
  GH,
  ...NAMES.slice(0, n).map((nm, i) => {
    const id = "G" + String(i + 1).padStart(3, "0");
    return [id, nm, guestEmail(id), vips.includes(i + 1) ? "Yes" : "No"] as Row;
  }),
];
const ev = (id: string, name: string, cap: number | string, gap: number | string, win: number | string): Row[] => [
  EH,
  [id, name, cap, hostEmail(), gap, win],
];

export const SAMPLE_LIST: [string, string][] = [
  ["sample_valid_dinner.xlsx", "Valid: 12 guests, 2 VIPs, capacity 14"],
  ["sample_waitlist_demo.xlsx", "Small venue (capacity 6): shows waitlisting"],
  ["sample_vips_over_capacity.xlsx", "VIPs alone exceed capacity"],
  ["sample_party_over_4.xlsx", "Includes guests likely to bring over 4 plus-ones"],
  ["bad_capacity.xlsx", "Invalid: venue_capacity is text"],
  ["bad_missing_sheet.xlsx", "Invalid: Event sheet missing"],
  ["bad_empty_guests.xlsx", "Invalid: Guests sheet has no rows"],
  ["bad_duplicate_emails.xlsx", "Invalid: duplicate emails and ids"],
  ["bad_many_errors.xlsx", "Invalid: many problems at once"],
];

function spec(name: string): { guests: Row[] | null; event: Row[] | null } | null {
  // Demo timings are short on purpose: 2 minute gap, 10 minute window.
  switch (name) {
    case "sample_valid_dinner.xlsx": return { guests: guests(12, [3, 4]), event: ev("EV-01", "Sharma Anniversary Dinner", 14, 2, 10) };
    case "sample_waitlist_demo.xlsx": return { guests: guests(8, [2]), event: ev("EV-02", "Chef's Table Evening", 6, 2, 10) };
    case "sample_vips_over_capacity.xlsx": return { guests: guests(6, [1, 2, 3, 4, 5]), event: ev("EV-03", "Board Dinner", 3, 2, 10) };
    case "sample_party_over_4.xlsx": return { guests: guests(6, [1]), event: ev("EV-04", "Wedding Welcome Dinner", 30, 2, 10) };
    case "bad_capacity.xlsx": return { guests: guests(5, [1]), event: ev("EV-91", "Bad Capacity", "asbd", 2, 10) };
    case "bad_missing_sheet.xlsx": return { guests: guests(5, [1]), event: null };
    case "bad_empty_guests.xlsx": return { guests: [GH], event: ev("EV-93", "Empty Guest List", 10, 2, 10) };
    case "bad_duplicate_emails.xlsx": {
      const dup = guests(4, [1]);
      dup[2][2] = dup[1][2]; // duplicate email
      dup[4][0] = dup[3][0]; // duplicate guest_id
      return { guests: dup, event: ev("EV-94", "Duplicates", 10, 2, 10) };
    }
    case "bad_many_errors.xlsx": {
      const many = guests(4, []);
      many[1][3] = "Maybe";
      many[2][2] = "not-an-email";
      many[3][1] = null;
      return { guests: many, event: [EH, ["EV 95", "", 0, hostEmail(), "soon", -5]] };
    }
    default: return null;
  }
}

/** Build one of the named sample workbooks (addresses derived from MOCK_RECIPIENT). */
export async function buildSample(name: string): Promise<Buffer | null> {
  const s = spec(name);
  if (!s) return null;
  return buildWorkbook(s.guests, s.event);
}

export async function buildWorkbook(
  guestRows: Row[] | null,
  eventRows: Row[] | null,
  names: { guests?: string; event?: string } = {},
): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  for (const [name, rows] of [[names.guests ?? "Guests", guestRows], [names.event ?? "Event", eventRows]] as const) {
    if (!rows) continue;
    const ws = wb.addWorksheet(name);
    rows.forEach((r) => ws.addRow(r));
    ws.getRow(1).font = { bold: true };
    ws.columns.forEach((c) => (c.width = 28));
  }
  if (!guestRows && !eventRows) wb.addWorksheet("Other");
  return Buffer.from(await wb.xlsx.writeBuffer());
}
