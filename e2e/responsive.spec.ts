import { test, expect } from "@playwright/test";
import { goHome, makeFile, openTab, removeEvent, selectEvent, uid, upload } from "./helpers";

const TABS = ["Upload", "Events", "Guests", "Mail threads", "Host alerts", "Headcount", "Errors", "Test lab"];

test.describe("layout on a phone and a laptop", () => {
  const id = uid("rs");
  test.afterAll(async ({ request }) => removeEvent(request, id));

  test("no tab scrolls sideways on a 390px phone, and the attention panel stacks under the content", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await goHome(page);
    await upload(page, await makeFile(id, [["G001", "Asha Rao", true], ["G002", "Bilal Khan"], ["G003", "Chitra Iyer"]], { cap: 30 }));
    await expect(page.locator(".okbox")).toContainText(`Started ${id}`);

    for (const name of TABS) {
      await openTab(page, name);
      if (["Guests", "Mail threads", "Host alerts", "Headcount"].includes(name)) await selectEvent(page, id);
      const over = await page.evaluate(() => ({ scroll: document.documentElement.scrollWidth, inner: window.innerWidth }));
      const wide = over.scroll > over.inner + 1
        ? await page.evaluate(() => [...document.querySelectorAll<HTMLElement>("body *")].filter((e) => !e.closest("nav.tabs, .tblwrap, .scrollbox") && e.getBoundingClientRect().right > window.innerWidth + 1).slice(0, 4).map((e) => e.tagName.toLowerCase() + "." + e.className + " (" + Math.round(e.getBoundingClientRect().right) + "px)"))
        : [];
      expect(over.scroll, `the ${name} tab is wider than the screen (${over.scroll}px > ${over.inner}px); widest: ${wide.join(", ")}`).toBeLessThanOrEqual(over.inner + 1);
    }

    // the seat map's scroll box fits inside its card
    await openTab(page, "Headcount");
    await selectEvent(page, id);
    const card = await page.locator(".card", { has: page.locator("h3", { hasText: "Seat map" }) }).boundingBox();
    // the drawing keeps a readable minimum size inside its own horizontal scroll box, which fits the card
    const box = await page.locator(".card .scrollbox").first().boundingBox();
    expect(box!.width).toBeLessThanOrEqual(card!.width);

    // the panel is below the main column, full width
    const main = await page.locator(".mainCol").boundingBox();
    const panel = await page.locator("aside.attention").boundingBox();
    expect(panel!.y).toBeGreaterThan(main!.y);
    expect(panel!.x).toBeLessThan(40);
  });

  test("on a laptop the attention panel sits beside the content", async ({ page }) => {
    await page.setViewportSize({ width: 1366, height: 768 });
    await goHome(page);
    const main = await page.locator(".mainCol").boundingBox();
    const panel = await page.locator("aside.attention").boundingBox();
    expect(panel!.x).toBeGreaterThan(main!.x + main!.width - 5);
    expect(Math.abs(panel!.y - main!.y)).toBeLessThan(60);
    await openTab(page, "Test lab");
    await expect(page.locator("aside.attention")).toBeVisible(); // still there on every tab
  });
});
