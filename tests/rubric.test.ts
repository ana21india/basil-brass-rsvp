import { describe, it, expect } from "vitest";
import { CRITERIA, scoreRubric } from "@/lib/rubric";
import { SCENARIOS } from "@/lib/testlab";

describe("case scorecard", () => {
  it("is worth exactly 100 points", () => {
    expect(CRITERIA.reduce((n, c) => n + c.points, 0)).toBe(100);
  });
  it("every criterion has evidence, and every piece of evidence is a real scenario", () => {
    const ids = new Set(SCENARIOS.map((s) => s.id));
    for (const c of CRITERIA) {
      expect(c.scenarios.length, c.id).toBeGreaterThan(0);
      for (const s of c.scenarios) expect(ids.has(s), `${c.id} -> ${s}`).toBe(true);
    }
  });
  it("criterion ids are unique", () => {
    expect(new Set(CRITERIA.map((c) => c.id)).size).toBe(CRITERIA.length);
  });
  it("scores 100 when every scenario passed", () => {
    const all = Object.fromEntries(SCENARIOS.map((s) => [s.id, "passed"]));
    const r = scoreRubric(all);
    expect(r.total).toBe(100);
    expect(r.rows.every((x) => x.state === "earned")).toBe(true);
  });
  it("scores 0 and says 'not run' before anything has run", () => {
    const r = scoreRubric({});
    expect(r.total).toBe(0);
    expect(r.rows.every((x) => x.state === "not_run")).toBe(true);
  });
  it("one failing scenario loses only the criteria it backs, and names it", () => {
    const all = Object.fromEntries(SCENARIOS.map((s) => [s.id, "passed"]));
    all.P02 = "failed";
    const r = scoreRubric(all);
    const lost = r.rows.filter((x) => x.state === "failed").map((x) => x.id);
    expect(lost).toEqual(["R04"]);
    expect(r.total).toBe(90);
    expect(r.rows.find((x) => x.id === "R04")!.failing).toEqual(["P02"]);
  });
  it("a criterion is not earned while any of its scenarios has not run", () => {
    const all = Object.fromEntries(SCENARIOS.map((s) => [s.id, "passed"]));
    delete (all as Record<string, string>).V09;
    const r = scoreRubric(all);
    expect(r.rows.find((x) => x.id === "R01")!.state).toBe("not_run");
    expect(r.total).toBe(90);
  });
  it("an error counts as a failure", () => {
    const all = Object.fromEntries(SCENARIOS.map((s) => [s.id, "passed"]));
    all.H01 = "error";
    expect(scoreRubric(all).rows.find((x) => x.id === "R08")!.state).toBe("failed");
  });
});
