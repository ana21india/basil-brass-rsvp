export type SchedulerStatus = "ok" | "stale" | "never";
export interface SchedulerHealth {
  status: SchedulerStatus;
  last_run_at: number | null;
  age_seconds: number | null;
}

/** The scheduler (cron job or open dashboard) is expected to run at least every few minutes. */
export const STALE_AFTER_MS = 10 * 60_000;

export function schedulerHealth(lastRunAt: number | null, now: number): SchedulerHealth {
  if (lastRunAt === null || !Number.isFinite(lastRunAt)) return { status: "never", last_run_at: null, age_seconds: null };
  const age = Math.max(0, now - lastRunAt);
  return { status: age > STALE_AFTER_MS ? "stale" : "ok", last_run_at: lastRunAt, age_seconds: Math.floor(age / 1000) };
}
