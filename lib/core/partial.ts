import type { ReplyReading } from "./types";

// "One of them is vegan" means ONE vegan person, not every plus-one. The AI is asked for the count
// itself; this reads the guest's own words as a second opinion so a missing count is never silently
// turned into "all of them".

const NUMW: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 };
const DIETWORD = /\b(vegan|veg|vegetarian|veggie|jain|gluten|celiac|coeliac|nuts?|peanuts?|dairy|lactose|halal|kosher|eggless|allerg\w*|no (beef|pork|onion|garlic|meat|seafood|shellfish))\b/;
const PARTIAL = new RegExp("\\b(\\d{1,2}|one|two|three|four|five|six|seven|eight|nine|ten) of (?:them|those|these|the \\w+|my \\w+)\\b");
const WHOLE = /\b(all of (them|us)|both|everyone|we are|we're|we all|each)\b/;

/** How many of the plus-ones a dietary need applies to, when the guest said only some of them; otherwise null. */
export function partialDietaryCount(text: string): number | null {
  let best: number | null = null;
  for (const clause of text.toLowerCase().split(/[.;!?\n]|,| but /)) {
    if (!DIETWORD.test(clause) || WHOLE.test(clause)) continue;
    const m = PARTIAL.exec(clause);
    if (!m) continue;
    const n = /^\d+$/.test(m[1]) ? Number(m[1]) : NUMW[m[1]];
    if (n >= 1 && (best === null || n > best)) best = n;
  }
  return best;
}

/** Fill in dietary_plus_ones_count from the reply text when the reader did not give one. */
export function withPartialCount<T extends ReplyReading>(reading: T, replyText: string): T {
  if (!reading.dietary_plus_ones) return { ...reading, dietary_plus_ones_count: null };
  if (reading.dietary_plus_ones_count != null) return reading;
  return { ...reading, dietary_plus_ones_count: partialDietaryCount(replyText) };
}
