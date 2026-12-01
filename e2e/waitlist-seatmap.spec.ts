import { test, expect } from "@playwright/test";
import { advance, finalLines, goHome, makeFile, openTab, removeEvent, replyAs, selectEvent, uid, upload } from "./helpers";

test.describe("waitlist and the seat map", () => {
  const id = uid("wl");
  test.afterAll(async ({ request }) => removeEvent(request, id));

  test("a party that does not fit is waitlisted whole, shown outside the seats, and told so", async ({ page, request }) => {
    await goHome(page);
    await upload(page, await makeFile(id, [["G001", "Asha Rao"], ["G002", "Bilal Khan"], ["G003", "Chitra Iyer"], ["G004", "Dev Kapoor"], ["G005", "Esha Joshi"]], { cap: 6 }));
    await expect(page.locator(".okbox")).toContainText(`Started ${id}`);

    await replyAs(page, id, "G001", "Yes, with 1 friend.");
    await replyAs(page, id, "G002", "Yes, with 2 friends.");
    await replyAs(page, id, "G003", "Yes, with 2 friends.");
    await replyAs(page, id, "G004", "Yes, just me.");
    await replyAs(page, id, "G005", "Yes, just me.");

    // before the window closes the map is provisional, and already shows the same six seats
    await openTab(page, "Headcount");
    await selectEvent(page, id);
    const live = page.locator(".card", { has: page.locator("h3", { hasText: "Seat map" }) });
    await expect(live).toContainText("Provisional seating");
    await expect(live).toContainText("6 of 6 seats filled");

    await advance(request, id, { close: true });
    await page.reload();
    await expect(page.locator("nav.tabs")).toBeVisible();

    // the exact lines: 2 + 3 seated, the party of 3 waitlisted whole, the next single takes the last seat
    expect((await finalLines(page, id)).slice(0, 5)).toEqual([
      "G001 | ATTENDING | 2",
      "G002 | ATTENDING | 3",
      "G003 | WAITLISTED | 0",
      "G004 | ATTENDING | 1",
      "G005 | WAITLISTED | 0",
    ]);

    // the seat map: six seats, all filled, nobody in a free seat
    const map = page.locator(".card", { has: page.locator("h3", { hasText: "Seat map" }) });
    await expect(map).toContainText("Final seating");
    await expect(map).toContainText("6 of 6 seats filled");
    await expect(map.locator('svg g[aria-label^="Seat"]')).toHaveCount(6);
    await expect(map.locator('svg g[aria-label*="free"]')).toHaveCount(0);
    await expect(map.locator('svg g[aria-label*="Asha Rao (G001)"]')).toHaveCount(2); // the guest and the plus-one
    await expect(map.locator('svg g[aria-label*="Bilal Khan (G002)"]')).toHaveCount(3);

    // the waitlisted parties wait outside the seats
    await expect(map).toContainText("Waiting outside the seats");
    await expect(map.getByRole("button", { name: /Chitra Iyer \(G003\) · party of 3 · waitlisted/ })).toBeVisible();
    await expect(map.getByRole("button", { name: /Esha Joshi \(G005\) · party of 1 · waitlisted/ })).toBeVisible();

    // clicking a seat opens that guest's thread
    await map.locator('svg g[aria-label*="Dev Kapoor (G004)"]').first().click();
    await expect(page.locator("nav.tabs button.on")).toContainText("Mail threads");
    await expect(page.getByRole("heading", { name: /^Dev Kapoor ·/ })).toBeVisible();

    // the waitlisted guest was told clearly; they got no seat confirmation
    await selectEvent(page, id);
    await page.locator(".glist button", { hasText: "G003" }).click();
    const notice = page.locator(".msg.out", { hasText: "on the waitlist" });
    await expect(notice).toHaveCount(1);
    await expect(notice).toContainText("WAITLIST");
    await expect(page.locator(".msg.out", { hasText: "Your seat is confirmed" })).toHaveCount(0);
    // and a seated guest got a confirmation
    await page.locator(".glist button", { hasText: "G001" }).click();
    await expect(page.locator(".msg.out", { hasText: "Your seat is confirmed" })).toHaveCount(1);
  });
});
