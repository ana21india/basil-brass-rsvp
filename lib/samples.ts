import ExcelJS from "exceljs";
import { guestEmail, hostEmail } from "./recipient";

export { SAMPLE_LIST, EXPECTED } from "./sampleList";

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
const FIRST = ["Aarav", "Bhavna", "Charu", "Dev", "Esha", "Farhan", "Gauri", "Harsh", "Ishita", "Jay", "Kavya", "Lakshya", "Meera", "Neil", "Ojas", "Pooja"];
const LAST = ["Mehta", "Shah", "Nair", "Kapoor", "Joshi", "Qureshi", "Patil", "Vora", "Rao", "Deshmukh", "Menon", "Bose", "Iyer", "Sinha", "Kulkarni", "Desai"];
/** Many guests with distinct names, for the open-hall demo. */
const bigGuests = (n: number, vips: number[]): Row[] => [
  GH,
  ...Array.from({ length: n }, (_, i) => {
    const id = "G" + String(i + 1).padStart(3, "0");
    return [id, `${FIRST[i % 16]} ${LAST[(i * 5 + Math.floor(i / 16)) % 16]}`, guestEmail(id), vips.includes(i + 1) ? "Yes" : "No"] as Row;
  }),
];
const ev = (
  id: string, name: string, cap: number | string, gap: number | string, win: number | string, host: string | null = hostEmail(),
): Row[] => [EH, [id, name, cap, host, gap, win]];

type Spec = { guests: Row[] | null; event: Row[] | null };

function spec(name: string): Spec | null {
  // Demo timings are short on purpose: 2 minute gap, 10 minute window.
  switch (name) {
    // ---- upload-ready test cases ------------------------------------------------
    case "TC01_valid_event.xlsx": return { guests: guests(6, [3]), event: ev("EV-TC01", "Test Case 1 Dinner", 8, 2, 10) };
    case "TC02_invalid_capacity_text.xlsx": return { guests: guests(5, [1]), event: ev("EV-TC02", "Bad Capacity", "asbd", 2, 10) };
    case "TC03_missing_event_sheet.xlsx": return { guests: guests(5, [1]), event: null };
    case "TC04_missing_guests_sheet.xlsx": return { guests: null, event: ev("EV-TC04", "No Guests Sheet", 8, 2, 10) };
    case "TC05_empty_guest_list.xlsx": return { guests: [GH], event: ev("EV-TC05", "Empty Guest List", 8, 2, 10) };
    case "TC06_duplicate_email_and_id.xlsx": {
      const g = guests(4, [1]);
      g[3][2] = g[2][2]; // row 4 repeats row 3's email
      g[4][0] = g[3][0]; // row 5 repeats row 4's guest_id
      return { guests: g, event: ev("EV-TC06", "Duplicates", 8, 2, 10) };
    }
    case "TC07_bad_vip_values.xlsx": {
      const g = guests(4, []);
      g[1][3] = "Maybe";
      g[2][3] = null;
      return { guests: g, event: ev("EV-TC07", "Bad VIP Values", 8, 2, 10) };
    }
    case "TC08_invalid_host_email.xlsx": return { guests: guests(5, [1]), event: ev("EV-TC08", "Invalid Host", 8, 2, 10, "not-an-email") };
    case "TC09_many_errors_at_once.xlsx": {
      const g = guests(4, []);
      g[1][3] = "Maybe"; // vip
      g[2][2] = "not-an-email"; // email
      g[3][1] = null; // blank name
      return { guests: g, event: [EH, ["EV-TC09", "", 0, hostEmail(), "soon", -5]] };
    }
    case "TC10_vips_exceed_capacity.xlsx": return { guests: guests(4, [1, 2, 3, 4]), event: ev("EV-TC10", "VIP Overload", 2, 4, 6) };
    case "TC11_odd_headers_extra_column.xlsx": {
      const g: Row[] = [
        ["Guest ID", " NAME ", "Email", "VIP", "notes"],
        ["G001", "Aarav Mehta", guestEmail("G001"), "yes", "likes jazz"],
        ["G002", "Bhavna Shah", guestEmail("G002"), "NO", ""],
        ["G003", "Charu Nair", guestEmail("G003"), "No", "window seat"],
      ];
      const e: Row[] = [
        ["Event_ID", "event name", "Venue Capacity", "HOST_EMAIL", "reminder gap minutes", "RSVP_window_minutes"],
        ["EV-TC11", "Odd Headers Evening", 8, hostEmail(), 2, 10],
      ];
      return { guests: g, event: e };
    }
    case "TC13_window_over_two_hours.xlsx": return { guests: guests(4, [1]), event: ev("EV-TC13", "Long Window", 8, 5, 180) };
    case "TC12_bad_gap_and_window.xlsx": return { guests: guests(4, [1]), event: ev("EV-TC12", "Bad Timings", 8, -1, 0) };

    // ---- demo events --------------------------------------------------------------
    case "sample_valid_dinner.xlsx": return { guests: guests(12, [3, 4]), event: ev("EV-01", "Sharma Anniversary Dinner", 14, 2, 10) };
    case "sample_waitlist_demo.xlsx": return { guests: guests(8, [2]), event: ev("EV-02", "Chef's Table Evening", 6, 2, 10) };
    case "sample_vips_over_capacity.xlsx": return { guests: guests(6, [1, 2, 3, 4, 5]), event: ev("EV-03", "Board Dinner", 3, 2, 10) };
    case "sample_large_hall.xlsx": return { guests: bigGuests(110, [2, 9, 17, 31, 44, 58, 73, 90]), event: ev("EV-05", "Annual Partner Gala", 120, 2, 10) };
    case "sample_party_over_4.xlsx": return { guests: guests(6, [1]), event: ev("EV-04", "Wedding Welcome Dinner", 30, 2, 10) };
    default: return null;
  }
}

/** Build one of the named workbooks (addresses derived from MOCK_RECIPIENT). */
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
