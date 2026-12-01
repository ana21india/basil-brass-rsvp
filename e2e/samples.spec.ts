import { test, expect } from "@playwright/test";
import { goHome } from "./helpers";

// Only files that cannot start an event or email anyone are RUN here; every file is DOWNLOADED and checked.
test.describe("sample files", () => {
  test("the picker lists every test case, and each file downloads as a real workbook", async ({ page, request }) => {
    await goHome(page);
    const options = await page.locator("main select option").evaluateAll((os) => os.map((o) => (o as HTMLOptionElement).value).filter(Boolean));
    expect(options.length).toBeGreaterThanOrEqual(17);
    for (let i = 1; i <= 13; i++) expect(options.some((o) => o.startsWith("TC" + String(i).padStart(2, "0") + "_")), `TC${i} missing`).toBe(true);
    for (const f of options) {
      const r = await request.get(`/api/samples/${f}`);
      expect(r.status(), f).toBe(200);
      expect(r.headers()["content-type"], f).toContain("spreadsheetml");
      const body = await r.body();
      expect(body.subarray(0, 2).toString(), `${f} is not a zip/xlsx`).toBe("PK");
    }
  });

  test("Download points at the chosen file; Run sample is off until one is chosen", async ({ page }) => {
    await goHome(page);
    await expect(page.getByRole("button", { name: "Run sample" })).toBeDisabled();
    await page.locator("main select").first().selectOption("TC13_window_over_two_hours.xlsx");
    await expect(page.getByRole("button", { name: "Run sample" })).toBeEnabled();
    await expect(page.getByRole("link", { name: "Download" })).toHaveAttribute("href", "/api/samples/TC13_window_over_two_hours.xlsx");
  });

  test("running the 'no Event sheet' case shows its error and emails nobody", async ({ page }) => {
    await goHome(page);
    await page.locator("main select").first().selectOption("TC03_missing_event_sheet.xlsx");
    await page.getByRole("button", { name: "Run sample" }).click();
    await expect(page.locator(".errbox")).toContainText('the "Event" sheet is missing');
    await expect(page.locator(".errbox")).toContainText("only this dashboard shows the problem");
  });

  test("an unknown sample is a clear 404, not a crash", async ({ request }) => {
    const r = await request.get("/api/samples/nope.xlsx");
    expect(r.status()).toBe(404);
  });
});
