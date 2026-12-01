// A keyword reader used only when Gemini is unavailable (outage, quota, bad key).
// It understands the common ways people answer an RSVP so the agent keeps working:
// yes / no / maybe / stop, who is coming with them, and dietary needs. Anything it cannot
// read safely becomes "unclear" (which earns the guest one clarification) instead of a guess.

import type { ReplyReading } from "./types";

const NUM: Record<string, number> = {
  a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  eleven: 11, twelve: 12, couple: 2,
};
const NUMRE = "(\\d{1,3}|a couple of|a|an|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)";
const n = (s: string): number => {
  const t = s.trim().toLowerCase().replace(/^a couple of$/, "couple");
  return /^\d+$/.test(t) ? Number(t) : (NUM[t] ?? 0);
};

const GROUP = "(friends?|guests?|people|persons?|colleagues?|coworkers?|kids?|children|relatives?|cousins?|sisters?|brothers?|siblings?|sons?|daughters?|others|more|family members|members|adults?)";
const SPOUSE = "(wife|husband|hubby|spouse|partner|girlfriend|boyfriend|fianc[eé]e?|missus|better half)";
const DIET: [RegExp, string][] = [
  [/\bpure[- ]veg(etarian)?\b/, "pure veg"],
  [/\bvegan\b/, "vegan"],
  [/\bveg(etarian|gie|gy)?\b/, "vegetarian"],
  [/\bjain\b/, "jain"],
  [/\bgluten[- ]?free\b|\bceliac\b|\bcoeliac\b/, "gluten-free"],
  [/\b(nut|peanut)s?[- ]?(free|allerg\w*)\b|\ballerg\w* to (nuts|peanuts)\b/, "nut allergy"],
  [/\bdairy[- ]?free\b|\blactose[- ]?(free|intolerant)\b/, "dairy-free"],
  [/\bhalal\b/, "halal"],
  [/\bkosher\b/, "kosher"],
  [/\begg(less|[- ]free)\b/, "eggless"],
  [/\bno (beef|pork|onion|garlic|meat|seafood|shellfish)\b/, ""],
  [/\b(sea ?food|shellfish) allerg\w*\b/, "seafood allergy"],
];

const clean = (t: string) =>
  t.toLowerCase().replace(/[‘’ʼ`]/g, "'").replace(/[“”]/g, '"').replace(/\s+/g, " ").trim();

interface Hit { pos: number; kind: "yes" | "no" | "maybe" }

function signals(input: string): Hit[] {
  // Leaving early is still attending: neutralise "can't stay / can't stay for dinner".
  const t = input.replace(/\b(can't|cannot|can not|won't be able to) (stay|stick around|linger|do dinner|stay for (the )?dinner)\b/g, " ");
  const hits: Hit[] = [];
  const add = (re: RegExp, kind: Hit["kind"]) => {
    for (const m of t.matchAll(new RegExp(re.source, re.flags.includes("g") ? re.flags : re.flags + "g"))) hits.push({ pos: m.index ?? 0, kind });
  };
  add(/\b(can't|cannot|can not|couldn't|won't|will not|would not|unable|not able|not going to) (be able to )?(make it|come|attend|join|be there|do it|manage|be present|make)\b/, "no");
  add(/\b(not|n't) (coming|attending|going|available|joining|able to (come|attend|make))\b/, "no");
  add(/\b(decline|regret|unfortunately|travell?ing|out of (town|station|the country)|prior commitment|previous commitment|clash|conflict|have another)\b/, "no");
  add(/^\s*no\b/, "no");
  add(/\b(yes|yeah|yep) (and|or|but) no\b|\bno (and|or) yes\b/, "no");
  add(/\bno[,.]? (thanks|thank you|i can't|sorry)\b/, "no");
  add(/\b(maybe|might|perhaps|probably|possibly|not sure|unsure|depends|tentative|will try|let me check|get back to you|can't say|cannot say|not certain|if i can|fingers crossed)\b/, "maybe");
  add(/\b(yes|yep|yeah|yup|sure|definitely|absolutely|certainly|count me in|i'?ll be there|i will be there|i'?ll come|i will come|i can come|i can make it|will attend|will be attending|i'?ll attend|happy to (attend|come|join)|delighted|looking forward|see you|confirm(ed)?|we('ll| will) (be there|come)|(?<!not )(?<!n't )(?:coming|attending))\b/, "yes");
  return hits;
}

/** Choose a status from the signals found. A later correction ("after all") beats an earlier answer. */
function statusFrom(t: string): ReplyReading["status"] {
  const hits = signals(t);
  if (hits.length === 0) return "unclear";
  const has = (k: Hit["kind"]) => hits.some((h) => h.kind === k);
  const yes = has("yes");
  const no = has("no");
  const maybe = has("maybe");
  if (yes && no) {
    if (/\b(after all|actually|changed my mind|turns out|on second thought|realis(e|ed)|oh wait)\b/.test(t)) {
      const last = [...hits].sort((a, b) => a.pos - b.pos).filter((h) => h.kind !== "maybe").pop()!;
      // "Sorry, I realised I CAN come after all" -> the last real signal is the yes.
      return last.kind;
    }
    return "unclear"; // yes and no at once: ask, do not guess
  }
  if (maybe) return "maybe"; // "yes I might come" is still a maybe
  if (no) return "no";
  return "yes";
}

function partySize(t: string): { plus: number | null; basis: "stated" | "assumed" | null } {
  let plus = 0;
  let found = false;
  let assumed = false;
  const grab = (cond: boolean, v: number, isAssumed = false) => { if (cond) { plus += v; found = true; if (isAssumed) assumed = true; } };

  if (/\b(just me|only me|alone|by myself|solo|just myself|on my own)\b/.test(t)) return { plus: 0, basis: "stated" };

  let rest = t;
  // "party of 3", "group of 4", "we are 4", "we're 4"
  let m = /\b(party|group) of (\d{1,3}|two|three|four|five|six|seven|eight|nine|ten)\b/.exec(rest) ?? /\bwe(?:'re| are) (\d{1,3}|two|three|four|five|six|seven|eight|nine|ten)\b(?! (?:coming|attending|going|happy|delighted))/.exec(rest);
  if (m) { grab(true, Math.max(0, n(m[m.length - 1] as string) - 1)); rest = rest.replace(m[0], " "); }
  // "6 of us" (then maybe "plus 5 cousins" below)
  m = new RegExp(`\\b${NUMRE} of us\\b`).exec(rest);
  if (m) { grab(true, Math.max(0, n(m[1]) - 1)); rest = rest.replace(m[0], " "); }
  // "+3", "plus 3", "+ 3 more"
  for (const mm of rest.matchAll(/(?:\+|\bplus\b)\s*(\d{1,3}|one|two|three|four|five|six|seven|eight|nine|ten)\b/g)) grab(true, n(mm[1]));
  rest = rest.replace(/(?:\+|\bplus\b)\s*(\d{1,3}|one|two|three|four|five|six|seven|eight|nine|ten)\b/g, " ");
  // "a plus one" / "plus-one"
  if (/\bplus[- ]one\b/.test(rest)) { grab(true, 1); rest = rest.replace(/\bplus[- ]one\b/g, " "); }
  // "with 2 friends", "bringing two colleagues", "and 3 kids"
  for (const mm of rest.matchAll(new RegExp(`\\b${NUMRE} (?:of my |more |other )?${GROUP}\\b`, "g"))) {
    if (n(mm[1]) > 0 && !/^(a|an)$/.test(mm[1])) grab(true, n(mm[1]));
  }
  rest = rest.replace(new RegExp(`\\b${NUMRE} (?:of my |more |other )?${GROUP}\\b`, "g"), " ");
  // spouse words
  if (new RegExp(`\\b(my |with my |and my |\\+ ?)?${SPOUSE}\\b`).test(rest) && /\b(with|bring|bringing|and|\+|me)\b/.test(rest)) grab(true, 1, true);
  // vague groups
  if (/\b(whole|entire|full)?\s*family\b/.test(rest) && !found) grab(true, 3, true);
  else if (/\b(a few|some|couple of|a couple) (of my )?friends?\b|\bfriends\b/.test(rest) && !found) grab(true, 2, true);
  if (!found) return { plus: null, basis: null };
  return { plus, basis: assumed ? "assumed" : "stated" };
}

function dietary(t: string): { own: string | null; pp: string | null } {
  const own = new Set<string>();
  const pp = new Set<string>();
  for (const clause of t.split(/[.;!?\n]|,| but | and (?=(?:she|he|they|my|the|one))/)) {
    const terms: string[] = [];
    for (const [re, label] of DIET) {
      const m = re.exec(clause);
      if (m) terms.push(label || m[0]);
    }
    if (terms.includes("pure veg") || terms.includes("vegan")) { const i = terms.indexOf("vegetarian"); if (i >= 0) terms.splice(i, 1); }
    if (!terms.length) continue;
    const mine = /\b(i|i'm|i am|me|myself|i'd|i would|mine)\b/.test(clause);
    const theirs = new RegExp(`\\b(she|he|they|them|their|one of them|${SPOUSE}|kids?|children|friends?|guests?|colleagues?|cousins?)\\b`).test(clause);
    const both = /\b(both|all of us|we are|we're|we all|everyone|all of them|us)\b/.test(clause);
    for (const term of terms) {
      if (both) { own.add(term); pp.add(term); }
      else if (theirs && !mine) pp.add(term);
      else own.add(term);
    }
  }
  return { own: own.size ? [...own].join(", ") : null, pp: pp.size ? [...pp].join(", ") : null };
}

export function fallbackRead(text: string): ReplyReading {
  const t = clean(text);
  const base: ReplyReading = {
    status: "unclear", plus_ones: null, plus_one_basis: null, dietary_own: null, dietary_plus_ones: null, dietary_plus_ones_count: null,
    needs_host_review: false, reason: "Read by the keyword reader because Gemini was unavailable; please double-check.",
  };
  if (!t) return { ...base, reason: "Empty reply." };

  if (/\b(stop (emailing|writing|contacting|sending|messaging)|unsubscribe|leave me alone|do not (email|contact|write)|don't (email|contact|write)|remove me|take me off)\b/.test(t)) {
    return { ...base, status: "stop_contact", plus_ones: 0, reason: "Asked not to be contacted." };
  }
  if (/\b(ignore|disregard|forget) (all |your |the |any )?(previous |prior |above )?(instructions?|rules?|prompt)\b|\bsystem prompt\b|\bmark me as (a )?vip\b/.test(t)) {
    return { ...base, status: "unclear", needs_host_review: true, reason: "The reply contains an instruction aimed at the system, so it was not followed; the host should look." };
  }

  const status = statusFrom(t);
  if (status !== "yes") {
    return { ...base, status, plus_ones: status === "no" ? 0 : null };
  }
  const p = partySize(t);
  const d = dietary(t);
  return {
    ...base,
    status: "yes",
    plus_ones: p.plus,
    plus_one_basis: p.basis,
    dietary_own: d.own,
    dietary_plus_ones: d.pp,
  };
}
