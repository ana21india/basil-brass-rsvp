import { describe, expect, it } from "vitest";
import { countDietary } from "@/lib/core/dietary";
import { partialDietaryCount, withPartialCount } from "@/lib/core/partial";
import { normalizeReading } from "@/lib/core/reply";
import { fallbackRead } from "@/lib/core/fallbackReader";

describe("a dietary need for only some of the group", () => {
  it("reads how many people have it from the guest's own words", () => {
    expect(partialDietaryCount("I'll come with my two sisters. One of them is vegan.")).toBe(1);
    expect(partialDietaryCount("bringing 3 friends, two of them are vegetarian")).toBe(2);
    expect(partialDietaryCount("2 of my cousins are gluten free")).toBe(2);
  });
  it("is null when it applies to everyone or there is no need", () => {
    expect(partialDietaryCount("all of us are vegan")).toBeNull();
    expect(partialDietaryCount("both of us are vegan")).toBeNull();
    expect(partialDietaryCount("yes, just me")).toBeNull();
    expect(partialDietaryCount("one of my friends is coming, we are vegan")).toBeNull();
  });
  it("counts only that many plus-ones, never more than the party has", () => {
    expect(countDietary([{ own: null, plus_ones: "vegan", plus_one_count: 2, pp_count: 1 }])).toEqual({ vegan: 1 });
    expect(countDietary([{ own: null, plus_ones: "vegan", plus_one_count: 2, pp_count: 5 }])).toEqual({ vegan: 2 });
    expect(countDietary([{ own: null, plus_ones: "vegan", plus_one_count: 2, pp_count: null }])).toEqual({ vegan: 2 });
    expect(countDietary([{ own: "vegan", plus_ones: "vegan", plus_one_count: 2 }])).toEqual({ vegan: 3 });
  });
  it("accepts a count from the AI, ignores nonsense, and drops it when there is no plus-one need", () => {
    expect(normalizeReading({ status: "yes", plus_ones: 2, dietary_plus_ones: "vegan", dietary_plus_ones_count: 1 }).dietary_plus_ones_count).toBe(1);
    expect(normalizeReading({ status: "yes", plus_ones: 2, dietary_plus_ones: "vegan", dietary_plus_ones_count: "2" }).dietary_plus_ones_count).toBe(2);
    expect(normalizeReading({ status: "yes", plus_ones: 2, dietary_plus_ones: "vegan", dietary_plus_ones_count: -3 }).dietary_plus_ones_count).toBeNull();
    expect(normalizeReading({ status: "yes", plus_ones: 2, dietary_plus_ones: null, dietary_plus_ones_count: 1 }).dietary_plus_ones_count).toBeNull();
  });
  it("fills a missing count from the text, but keeps one the AI gave", () => {
    const base = normalizeReading({ status: "yes", plus_ones: 2, dietary_plus_ones: "vegan" });
    expect(withPartialCount(base, "two sisters, one of them is vegan").dietary_plus_ones_count).toBe(1);
    const given = normalizeReading({ status: "yes", plus_ones: 2, dietary_plus_ones: "vegan", dietary_plus_ones_count: 2 });
    expect(withPartialCount(given, "one of them is vegan").dietary_plus_ones_count).toBe(2);
  });
  it("the keyword reader path gives 1 vegan for the failing real-world sentence", () => {
    const text = "I'll come with my two sisters. One of them is vegan.";
    const r = withPartialCount(normalizeReading(fallbackRead(text)), text);
    expect(r.plus_ones).toBe(2);
    expect(r.dietary_plus_ones).toMatch(/vegan/);
    expect(r.dietary_plus_ones_count).toBe(1);
  });
});
