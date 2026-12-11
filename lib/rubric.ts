// A scorecard against the case: each requirement is worth points and is earned only when
// every scenario that proves it has passed in its latest run. The wording is ours; the
// requirements come from the case brief.

export interface Criterion {
  id: string;
  title: string;
  points: number;
  /** Test-lab scenarios that are the evidence for this requirement. */
  scenarios: string[];
}

export const CRITERIA: Criterion[] = [
  { id: "R01", title: "A rejected file tells the host clearly (every error, in the required format) and sends nothing to guests; the app keeps running", points: 10, scenarios: ["V01", "V02", "V03", "V04", "V05", "V06", "V07", "V09", "V12"] },
  { id: "R02", title: "Every guest gets one invitation asking: coming, bringing anyone, dietary needs", points: 6, scenarios: ["P01", "V10"] },
  { id: "R03", title: "Reminders one gap apart, at most two, none at or after close; the window is within two hours", points: 10, scenarios: ["R01", "R02", "V11", "V12"] },
  { id: "R04", title: "A guest who declined or asked to be left alone is recorded DECLINED and never emailed again", points: 10, scenarios: ["P02", "F01", "Q04"] },
  { id: "R05", title: "A maybe or unclear reply gets exactly one clarification; still unclear counts as not attending", points: 8, scenarios: ["P03", "P07", "H02"] },
  { id: "R06", title: "Plus-ones take seats; seated people never exceed the venue capacity", points: 10, scenarios: ["P04", "S01", "D01"] },
  { id: "R07", title: "Over capacity: VIPs first, then reply order, parties waitlisted whole and told clearly", points: 10, scenarios: ["S01", "S02", "S03", "H03", "Q05"] },
  { id: "R08", title: "A silent or unclear VIP is not counted and the host gets a separate email with the subject [EV-xx] ESCALATION [Gxxx]", points: 8, scenarios: ["H01", "H02", "D03", "Q06"] },
  { id: "R09", title: "Exactly one Final headcount email: the exact guest lines, the total and the dietary counts", points: 12, scenarios: ["P01", "P05", "P08", "X02"] },
  { id: "R10", title: "Every email subject starts with the event ID", points: 5, scenarios: ["P01", "H01", "V01", "D02", "E01"] },
  { id: "R11", title: "Mail goes only to guests and the host, never to the caterer", points: 5, scenarios: ["P01", "D02", "X01"] },
  { id: "R12", title: "Guest text is treated as data; the agent survives an AI outage; repeated ticks never double-send", points: 6, scenarios: ["D04", "F01", "X02", "X03", "Q01", "Q02", "Q03"] },
];

export type CriterionState = "earned" | "failed" | "not_run";

export interface ScoredCriterion extends Criterion {
  earned: number;
  state: CriterionState;
  /** Scenarios that ran and did not pass. */
  failing: string[];
  /** Scenarios that have not been run yet. */
  missing: string[];
}

export interface RubricScore {
  total: number;
  max: number;
  rows: ScoredCriterion[];
}

export function scoreRubric(status: Record<string, string | undefined>, criteria: Criterion[] = CRITERIA): RubricScore {
  const rows = criteria.map((c): ScoredCriterion => {
    const failing = c.scenarios.filter((s) => status[s] !== undefined && status[s] !== "passed" && status[s] !== "running");
    const missing = c.scenarios.filter((s) => status[s] === undefined || status[s] === "running");
    const state: CriterionState = failing.length ? "failed" : missing.length ? "not_run" : "earned";
    return { ...c, earned: state === "earned" ? c.points : 0, state, failing, missing };
  });
  return { total: rows.reduce((n, r) => n + r.earned, 0), max: criteria.reduce((n, c) => n + c.points, 0), rows };
}
