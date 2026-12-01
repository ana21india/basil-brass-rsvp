// Seat map: turns the seating result into numbered seats and works out where to draw them.
// Seat N is simply the Nth seat in seating-priority order (VIP parties first, then reply
// order), so the picture always matches the headcount. It is not a real table plan.

export type SeatKind = "vip" | "vipplus" | "guest" | "plus" | "free";

export interface SeatParty {
  guest_id: string;
  name: string;
  vip: boolean;
  /** Seats the party takes: the guest plus their plus-ones. */
  seats: number;
}

export interface Seat {
  /** 1-based seat number in priority order. */
  n: number;
  guest_id: string | null;
  name: string | null;
  kind: SeatKind;
  /** True on the guest's own seat, false on their plus-ones' seats. */
  own: boolean;
}

/** Venues up to this many seats are drawn as one banquet table, larger ones as an open hall. */
export const TABLE_MAX = 20;

export const layoutFor = (capacity: number): "table" | "hall" => (capacity <= TABLE_MAX ? "table" : "hall");

/** Fill `capacity` seats with parties in the given order; a party that does not fit is left out whole. */
export function buildSeats(capacity: number, parties: SeatParty[]): Seat[] {
  const seats: Seat[] = [];
  for (const p of parties) {
    if (p.seats <= 0 || seats.length + p.seats > capacity) continue;
    for (let k = 0; k < p.seats; k++) {
      seats.push({
        n: seats.length + 1,
        guest_id: p.guest_id,
        name: p.name,
        kind: p.vip ? (k === 0 ? "vip" : "vipplus") : k === 0 ? "guest" : "plus",
        own: k === 0,
      });
    }
  }
  while (seats.length < capacity) seats.push({ n: seats.length + 1, guest_id: null, name: null, kind: "free", own: false });
  return seats;
}

export interface Point {
  x: number;
  y: number;
}

export const SEAT_R = 20;
const STEP = 54;

/**
 * Banquet table: seats run along the top from left to right, then back along the bottom
 * from right to left (clockwise), so seat 1 sits at the head of the table.
 */
export function tableLayout(capacity: number): { positions: Point[]; width: number; height: number; table: { x: number; y: number; w: number; h: number } } {
  const top = Math.ceil(capacity / 2);
  const bottom = capacity - top;
  const perRow = Math.max(top, bottom, 1);
  const pad = 40;
  const tableW = perRow * STEP + 12;
  const width = pad * 2 + tableW;
  const tableY = 70;
  const tableH = 70;
  const colX = (i: number) => pad + 6 + STEP / 2 + i * STEP;
  const positions: Point[] = [];
  for (let i = 0; i < top; i++) positions.push({ x: colX(i), y: tableY - 32 });
  for (let i = bottom - 1; i >= 0; i--) positions.push({ x: colX(i), y: tableY + tableH + 32 });
  return { positions, width, height: tableY + tableH + 32 + SEAT_R + 24, table: { x: pad, y: tableY, w: tableW, h: tableH } };
}

/** Open hall: rows of seats filled from the head of the hall, snaking so a party stays together. */
export function hallLayout(capacity: number): { positions: Point[]; width: number; height: number; cols: number; rows: number } {
  const cols = Math.min(16, Math.max(8, Math.ceil(Math.sqrt(capacity * 2))));
  const rows = Math.max(1, Math.ceil(capacity / cols));
  const pad = 34;
  const positions: Point[] = [];
  for (let i = 0; i < capacity; i++) {
    const row = Math.floor(i / cols);
    const k = i % cols;
    const col = row % 2 === 0 ? k : cols - 1 - k; // snake
    positions.push({ x: pad + col * STEP, y: 76 + row * STEP });
  }
  return { positions, width: pad * 2 + (cols - 1) * STEP, height: 76 + (rows - 1) * STEP + SEAT_R + 24, cols, rows };
}
