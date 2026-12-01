import { test, expect } from "@playwright/test";
import { advance, finalLines, goHome, makeFile, openTab, removeEvent, replyAs, selectEvent, uid, upload } from "./helpers";

test.describe("happy path in the real dashboard", () => {
  const id = uid("hp");
  test.afterAll(async ({ request }) => removeEvent(request, id));

  test("upload, reply as guests, close the window, read the final headcount", async ({ page, request }) => {
    await goHome(page);

    // 1. upload
    await upload(page, await makeFile(id, [["G001", "Asha Rao"], ["G002", "Bilal Khan"], ["G003", "Chitra Iyer", true], ["G004", "Dev Kapoor"]], { cap: 8, gap: 10, win: 60 }));
    await expect(page.locator(".okbox")).toContainText(`Started ${id}`);
    await expect(page.locator(".okbox")).toContainText("4 guests");

    // 2. the Events tab shows what the agent did and what is next
    await openTab(page, "Events");
    const card = page.locator(".card", { has: page.locator("h3", { hasText: id }) });
    await expect(card).toContainText("RSVP OPEN");
    await expect(card).toContainText("Invitations");
    await expect(card).toContainText("Reminder 1");
    await expect(card).toContainText("Final headcount email to the host");
    await expect(card).toContainText("Seat confirmations and waitlist notices");

    // 3. guests answer in their own words; the reading appears beside each reply
    const r1 = await replyAs(page, id, "G001", "Yes, bringing 2 friends. I'm vegetarian.");
    await expect(r1).toContainText("yes");
    await expect(r1).toContainText("2");
    await expect(r1).toContainText("vegetarian");
    await replyAs(page, id, "G002", "Sorry, I can't make it.");
    await expect(page.locator(".msg.in .reading").last()).toContainText("no");
    await replyAs(page, id, "G003", "Yes, just me.");

    // an acknowledgement went out for the yes, none for the decline
    await page.locator(".glist button", { hasText: "G001" }).click();
    await expect(page.locator(".msg.out", { hasText: "We've got your response" })).toHaveCount(1);
    await page.locator(".glist button", { hasText: "G002" }).click();
    await expect(page.locator(".msg.out", { hasText: "We've got your response" })).toHaveCount(0);

    // 4. nothing is confirmed before the window closes
    await openTab(page, "Headcount");
    await selectEvent(page, id);
    await expect(page.getByText("Not ready: the RSVP window is still open")).toBeVisible();

    // 5. the window closes
    await advance(request, id, { close: true });
    await page.reload();
    await expect(page.locator("nav.tabs")).toBeVisible();

    // 6. the exact final lines, on the Headcount tab
    const lines = await finalLines(page, id);
    expect(lines.slice(0, 4)).toEqual([
      "G001 | ATTENDING | 3",
      "G002 | DECLINED | 0",
      "G003 | ATTENDING | 1",
      "G004 | NO_REPLY | 0",
    ]);
    await expect(page.getByText("Ready to send to the caterer")).toBeVisible();

    // 7. the host got exactly one Final headcount email, with the exact lines, a total and dietary counts
    await openTab(page, "Mail threads");
    await selectEvent(page, id);
    await page.locator(".glist button", { hasText: "Host inbox" }).click();
    const final = page.locator(".msg.out", { hasText: "Final headcount" });
    await expect(final).toHaveCount(1);
    await expect(final).toContainText(`[${id}] Final headcount`);
    await expect(final).toContainText("G001 | ATTENDING | 3");
    await expect(final).toContainText("Total headcount (including plus-ones): 4");
    await expect(final).toContainText("Dietary requirements:");
    await expect(final).toContainText("vegetarian: 1");

    // 8. seat confirmations only to seated guests
    await page.locator(".glist button", { hasText: "G001" }).click();
    await expect(page.locator(".msg.out", { hasText: "Your seat is confirmed" })).toHaveCount(1);
    await page.locator(".glist button", { hasText: "G004" }).click();
    await expect(page.locator(".msg.out", { hasText: "Your seat is confirmed" })).toHaveCount(0);
  });
});
