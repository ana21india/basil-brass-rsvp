import { test, expect } from "@playwright/test";
import { goHome, makeFile, openTab, removeEvent, replyAs, selectEvent, uid, upload } from "./helpers";

test.describe("keyboard only", () => {
  const id = uid("kb");
  test.afterAll(async ({ request }) => removeEvent(request, id));

  test("the tabs, the seat map and the reply box can all be used without a mouse", async ({ page }) => {
    await goHome(page);
    await upload(page, await makeFile(id, [["G001", "Asha Rao"], ["G002", "Bilal Khan"]], { cap: 6 }));
    await expect(page.locator(".okbox")).toContainText(`Started ${id}`);
    await replyAs(page, id, "G001", "Yes, just me.");

    // 1. Tab reaches the tab bar in a sensible number of presses, and Enter opens a tab
    await page.locator("body").click({ position: { x: 5, y: 5 } });
    let reached = false;
    for (let i = 0; i < 15 && !reached; i++) {
      await page.keyboard.press("Tab");
      reached = await page.evaluate(() => (document.activeElement as HTMLElement | null)?.textContent?.trim() === "Events");
    }
    expect(reached, "the Events tab never received keyboard focus").toBe(true);
    await page.keyboard.press("Enter");
    await expect(page.locator("nav.tabs button.on")).toContainText("Events");

    // 2. a seat on the map is focusable and Enter opens that guest's thread
    await openTab(page, "Headcount");
    await selectEvent(page, id);
    const seat = page.locator('svg g[role="button"]', { hasText: "1" }).first();
    await seat.focus();
    await expect(seat).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page.locator("nav.tabs button.on")).toContainText("Mail threads");
    await expect(page.getByRole("heading", { name: /^Asha Rao ·/ })).toBeVisible();

    // 3. free seats are not buttons (nothing to tab to)
    await openTab(page, "Headcount");
    await selectEvent(page, id);
    await expect(page.locator('svg g[aria-label*="free"][role="img"]').first()).toBeVisible();
    await expect(page.locator('svg g[aria-label*="free"][role="button"]')).toHaveCount(0);

    // 4. the reply box can be filled and sent with the keyboard
    await openTab(page, "Mail threads");
    await selectEvent(page, id);
    await page.locator(".glist button", { hasText: "G002" }).focus();
    await page.keyboard.press("Enter");
    const box = page.getByRole("textbox");
    await box.focus();
    await page.keyboard.type("Sorry, I can't make it.");
    await page.getByRole("button", { name: /Send reply as guest/ }).focus();
    await page.keyboard.press("Enter");
    await expect(page.locator(".msg.in .reading").last()).toContainText("no");
  });

  test("every control has an accessible name", async ({ page }) => {
    await goHome(page);
    for (const name of ["Upload", "Events", "Guests", "Mail threads", "Host alerts", "Headcount", "Errors", "Test lab"]) {
      await openTab(page, name);
      const unnamed = await page.evaluate(() => {
        const bad: string[] = [];
        for (const el of document.querySelectorAll<HTMLElement>("button, a[href], input, select, textarea, [role=button]")) {
          const label = (el.getAttribute("aria-label") || el.textContent || "").trim() || (el as HTMLInputElement).placeholder || el.getAttribute("title") || "";
          const labelled = !!(el.id && document.querySelector(`label[for="${el.id}"]`)) || !!el.closest("label");
          if (!label && !labelled && el.getAttribute("type") !== "hidden" && !el.hasAttribute("hidden")) bad.push(el.outerHTML.slice(0, 90));
        }
        return bad;
      });
      expect(unnamed, `unnamed controls on the ${name} tab`).toEqual([]);
    }
  });
});
