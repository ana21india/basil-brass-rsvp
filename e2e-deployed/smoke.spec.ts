import { test, expect } from "@playwright/test";

// These never create an event and never send mail: they only look, and run one file that is rejected
// before any event exists (a workbook with no Event sheet, so no host address to email either).
const XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

test("the link opens with no login wall and shows every tab", async ({ page }) => {
  const res = await page.goto("/");
  expect(res!.status()).toBe(200);
  await expect(page).toHaveTitle(/Basil/);
  await expect(page.locator("nav.tabs")).toBeVisible();
  for (const name of ["Upload", "Events", "Guests", "Mail threads", "Host alerts", "Headcount", "Errors", "Test lab"]) {
    await expect(page.locator("nav.tabs button", { hasText: name }).first()).toBeVisible();
  }
  await expect(page).not.toHaveURL(/login|auth|sign/i);
});

test("the API answers and the dashboard's data loads", async ({ request, page }) => {
  const r = await request.get("/api/state");
  expect(r.status()).toBe(200);
  const j = await r.json();
  expect(Array.isArray(j.events)).toBe(true);
  expect(j.integrations).toBeDefined();
  await page.goto("/");
  await expect(page.getByText("Could not load data")).toHaveCount(0);
});

test("a file with no Event sheet is rejected clearly, and the app keeps running", async ({ page }) => {
  await page.goto("/");
  await page.locator("nav.tabs button", { hasText: "Events" }).click();
  await page.locator("nav.tabs button", { hasText: "Upload" }).click();
  const ExcelJS = (await import("exceljs")).default;
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Guests");
  ws.addRow(["guest_id", "name", "email", "vip"]);
  ws.addRow(["G001", "Smoke Test", "smoke@example.com", "No"]);
  const buffer = Buffer.from(await wb.xlsx.writeBuffer());
  await page.locator('input[type="file"]').setInputFiles({ name: "smoke-no-event-sheet.xlsx", mimeType: XLSX, buffer });
  await expect(page.locator(".errbox")).toContainText('the "Event" sheet is missing');
  await expect(page.locator(".errbox")).toContainText("Nothing was sent to guests");
  await page.locator("nav.tabs button", { hasText: "Errors" }).click();
  await expect(page.locator("nav.tabs button.on")).toContainText("Errors");
});

test("the sample picker and downloads work", async ({ page, request }) => {
  await page.goto("/");
  const options = await page.locator("main select option").evaluateAll((os) => os.map((o) => (o as HTMLOptionElement).value).filter(Boolean));
  expect(options.length).toBeGreaterThanOrEqual(17);
  const r = await request.get(`/api/samples/${options[0]}`);
  expect(r.status()).toBe(200);
  expect((await r.body()).subarray(0, 2).toString()).toBe("PK");
});

test("the Test lab shows the case scorecard", async ({ page }) => {
  await page.goto("/");
  await page.locator("nav.tabs button", { hasText: "Test lab" }).click();
  await expect(page.getByText(/Case score/)).toBeVisible();
  await expect(page.getByText("Run all", { exact: false }).first()).toBeVisible();
});

test("the test-only clock route is switched off in production", async ({ request }) => {
  const r = await request.post("/api/test/advance", { data: { eventId: "TEST-nothing", close: true } });
  expect(r.status()).toBe(404);
});
