import AxeBuilder from "@axe-core/playwright";
import { test, expect } from "@playwright/test";
import { goHome, makeFile, openTab, removeEvent, replyAs, selectEvent, uid, upload } from "./helpers";

const TABS = ["Upload", "Events", "Guests", "Mail threads", "Host alerts", "Headcount", "Errors", "Test lab"];

test.describe("accessibility (WCAG 2 A and AA, serious and critical issues)", () => {
  const id = uid("ax");
  test.afterAll(async ({ request }) => removeEvent(request, id));

  test("every tab, with real data on it, has no serious or critical issue", async ({ page }) => {
    await goHome(page);
    await upload(page, await makeFile(id, [["G001", "Asha Rao", true], ["G002", "Bilal Khan"], ["G003", "Chitra Iyer"]], { cap: 8 }));
    await expect(page.locator(".okbox")).toContainText(`Started ${id}`);
    await replyAs(page, id, "G002", "Yes, bringing 1 friend. Vegetarian please.");

    const problems: string[] = [];
    for (const name of TABS) {
      await openTab(page, name);
      if (["Guests", "Mail threads", "Host alerts", "Headcount"].includes(name)) await selectEvent(page, id);
      await page.waitForTimeout(500);
      const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
      for (const v of results.violations.filter((x) => x.impact === "serious" || x.impact === "critical")) {
        problems.push(`[${name}] ${v.id} (${v.impact}): ${v.help} — ${v.nodes.slice(0, 3).map((n) => n.target.join(" ")).join(" | ")}`);
      }
    }
    expect(problems).toEqual([]);
  });

  test("the dark theme passes too", async ({ page }) => {
    await page.emulateMedia({ colorScheme: "dark" });
    await goHome(page);
    const problems: string[] = [];
    for (const name of TABS) {
      await openTab(page, name);
      if (["Guests", "Mail threads", "Host alerts", "Headcount"].includes(name)) await selectEvent(page, id);
      await page.waitForTimeout(400);
      const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze();
      for (const v of results.violations.filter((x) => x.impact === "serious" || x.impact === "critical")) {
        problems.push(`[${name}, dark theme] ${v.id}: ${v.help} — ${v.nodes.slice(0, 3).map((n) => n.target.join(" ")).join(" | ")}`);
      }
    }
    expect(problems).toEqual([]);
  });

  test("the pages have a language, a title and a main landmark", async ({ page }) => {
    await goHome(page);
    expect(await page.getAttribute("html", "lang")).toBeTruthy();
    expect(await page.title()).toMatch(/Basil/);
    await expect(page.locator("main")).toHaveCount(1);
  });
});
