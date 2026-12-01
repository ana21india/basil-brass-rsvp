import { expect, type APIRequestContext, type Page } from "@playwright/test";
import { buildWorkbook } from "../lib/samples";

type Row = (string | number | null)[];
const GH = ["guest_id", "name", "email", "vip"];
const EH = ["event_id", "event_name", "venue_capacity", "host_email", "reminder_gap_minutes", "rsvp_window_minutes"];

/** A unique TEST- event id, so a test never meets another test's data (and mail is never sent). */
export const uid = (tag: string) => `TEST-E2E-${tag}-${Date.now().toString(36)}${Math.floor(Math.random() * 36).toString(36)}`;

export type G = [id: string, name: string, vip?: boolean];

export async function makeFile(
  eventId: string,
  guests: G[],
  opts: { cap?: number | string; gap?: number | string; win?: number | string } = {},
): Promise<{ name: string; mimeType: string; buffer: Buffer }> {
  const g: Row[] = [GH, ...guests.map(([id, name, vip]) => [id, name, `${id.toLowerCase()}@e2e.example.com`, vip ? "Yes" : "No"] as Row)];
  const e: Row[] = [EH, [eventId, `E2E ${eventId}`, opts.cap ?? 10, "host@e2e.example.com", opts.gap ?? 10, opts.win ?? 60]];
  return {
    name: `${eventId}.xlsx`,
    mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    buffer: await buildWorkbook(g, e),
  };
}

export const tab = (page: Page, name: string) => page.locator("nav.tabs button", { hasText: name }).first();

export async function openTab(page: Page, name: string) {
  await tab(page, name).click();
  await expect(page.locator("nav.tabs button.on")).toContainText(name);
}

export async function goHome(page: Page) {
  await page.goto("/");
  await expect(page.locator("nav.tabs")).toBeVisible();
  // the page hydrates after the first paint: wait until a tab click works
  await openTab(page, "Events");
  await openTab(page, "Upload");
}

export async function upload(page: Page, file: { name: string; mimeType: string; buffer: Buffer }) {
  await openTab(page, "Upload");
  await page.locator('input[type="file"]').setInputFiles(file);
}

/** Pick an event in the shared "Event" drop-down (Guests / Mail threads / Host alerts / Headcount). */
export async function selectEvent(page: Page, eventId: string) {
  const select = page.locator("main select").first();
  await expect(select.locator(`option[value="${eventId}"]`)).toHaveCount(1, { timeout: 30_000 });
  await select.selectOption(eventId);
}

/** Type a reply as a guest in the Mail threads tab and wait for Gemini's reading box. */
export async function replyAs(page: Page, eventId: string, guestId: string, text: string) {
  await openTab(page, "Mail threads");
  await selectEvent(page, eventId);
  await page.locator(".glist button", { hasText: guestId }).first().click();
  const before = await page.locator(".msg.in").count();
  await page.getByPlaceholder(/Yes, I will come/).fill(text);
  await page.getByRole("button", { name: /Send reply as guest/ }).click();
  await expect(page.locator(".msg.in")).toHaveCount(before + 1, { timeout: 30_000 });
  return page.locator(".msg.in .reading").last();
}

export async function advance(request: APIRequestContext, eventId: string, opts: { minutes?: number; close?: boolean }) {
  const r = await request.post("/api/test/advance", { data: { eventId, ...opts } });
  expect(r.ok(), await r.text()).toBe(true);
}

export async function removeEvent(request: APIRequestContext, eventId: string) {
  await request.delete(`/api/events/${encodeURIComponent(eventId)}`);
}

/** The Final headcount lines of the selected event (Headcount tab). */
export async function finalLines(page: Page, eventId: string): Promise<string[]> {
  await openTab(page, "Headcount");
  await selectEvent(page, eventId);
  const pre = page.locator("pre.mono").first();
  await expect(pre).toBeVisible();
  return (await pre.innerText()).split("\n").map((l) => l.trim()).filter(Boolean);
}
