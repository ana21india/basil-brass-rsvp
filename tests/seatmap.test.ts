import { describe, it, expect } from "vitest";
import { buildSeats, hallLayout, layoutFor, tableLayout, SEAT_R, TABLE_MAX } from "@/lib/core/seatmap";

const P = (guest_id: string, seats: number, vip = false) => ({ guest_id, name: guest_id, vip, seats });

describe("filling seats", () => {
  it("always returns exactly `capacity` seats, numbered 1..n", () => {
    const s = buildSeats(8, [P("A", 2), P("B", 1)]);
    expect(s).toHaveLength(8);
    expect(s.map((x) => x.n)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    expect(s.filter((x) => x.kind === "free")).toHaveLength(5);
  });
  it("a party sits together, with the guest's own seat first", () => {
    const s = buildSeats(6, [P("A", 3)]);
    expect(s.slice(0, 3).map((x) => [x.guest_id, x.own])).toEqual([["A", true], ["A", false], ["A", false]]);
    expect(s.slice(0, 3).map((x) => x.kind)).toEqual(["guest", "plus", "plus"]);
  });
  it("VIP parties are marked, with a lighter tone for their plus-ones", () => {
    const s = buildSeats(4, [P("V", 2, true)]);
    expect(s.slice(0, 2).map((x) => x.kind)).toEqual(["vip", "vipplus"]);
  });
  it("parties are seated in the order given (VIPs first when the caller sorts them so)", () => {
    const s = buildSeats(3, [P("V", 1, true), P("A", 1), P("B", 1)]);
    expect(s.map((x) => x.guest_id)).toEqual(["V", "A", "B"]);
  });
  it("a party that does not fit is left out whole, a later smaller one still sits", () => {
    const s = buildSeats(3, [P("A", 2), P("Big", 3), P("S", 1)]);
    expect(s.map((x) => x.guest_id)).toEqual(["A", "A", "S"]);
  });
  it("never seats more than the capacity", () => {
    const s = buildSeats(5, [P("A", 4), P("B", 4)]);
    expect(s.filter((x) => x.guest_id).length).toBeLessThanOrEqual(5);
  });
});

describe("where to draw them", () => {
  it("small venues are a table, big ones a hall", () => {
    expect(layoutFor(TABLE_MAX)).toBe("table");
    expect(layoutFor(TABLE_MAX + 1)).toBe("hall");
  });
  it.each([1, 2, 7, 14, 20])("table with %i seats has one position per seat, none overlapping", (cap) => {
    const { positions } = tableLayout(cap);
    expect(positions).toHaveLength(cap);
    for (let i = 0; i < positions.length; i++)
      for (let j = i + 1; j < positions.length; j++) {
        const d = Math.hypot(positions[i].x - positions[j].x, positions[i].y - positions[j].y);
        expect(d).toBeGreaterThanOrEqual(SEAT_R * 2);
      }
  });
  it("seat 1 is at the head (top-left) of the table", () => {
    const { positions } = tableLayout(8);
    expect(positions[0].y).toBeLessThan(positions[7].y);
    expect(positions[0].x).toBeLessThanOrEqual(positions[3].x);
  });
  it.each([21, 60, 120, 200])("hall with %i seats has one non-overlapping position per seat", (cap) => {
    const { positions, cols } = hallLayout(cap);
    expect(positions).toHaveLength(cap);
    expect(cols).toBeLessThanOrEqual(16);
    const keys = new Set(positions.map((p) => `${p.x},${p.y}`));
    expect(keys.size).toBe(cap);
  });
  it("the hall snakes so consecutive seats are always neighbours", () => {
    const { positions } = hallLayout(60);
    for (let i = 1; i < positions.length; i++) {
      const d = Math.hypot(positions[i].x - positions[i - 1].x, positions[i].y - positions[i - 1].y);
      expect(d).toBeLessThanOrEqual(54 + 0.001);
    }
  });
  it("everything fits inside the drawing", () => {
    for (const cap of [6, 20]) {
      const { positions, width, height } = tableLayout(cap);
      for (const p of positions) {
        expect(p.x - SEAT_R).toBeGreaterThanOrEqual(0);
        expect(p.x + SEAT_R).toBeLessThanOrEqual(width);
        expect(p.y + SEAT_R).toBeLessThanOrEqual(height);
      }
    }
    const h = hallLayout(120);
    for (const p of h.positions) {
      expect(p.x + SEAT_R).toBeLessThanOrEqual(h.width);
      expect(p.y + SEAT_R).toBeLessThanOrEqual(h.height);
    }
  });
});
