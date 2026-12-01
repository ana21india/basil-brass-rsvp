import { test, expect } from "@playwright/test";
import { advance, finalLines, goHome, makeFile, openTab, removeEvent, replyAs, selectEvent, uid, upload } from "./helpers";

test.describe("conversation flows in the dashboard", () => {
  const ids: string[] = [];
  const mk = (tag: string) => { const id = uid(tag); ids.push(id); return id; };
  test.afterAll(async ({ request }) => { for (const id of ids) await removeEvent(request, id); });

  test("a maybe gets exactly one clarification that asks only yes or no; a later yes counts", async ({ page }) => {
    const id = mk("mb");
    await goHome(page);
    await upload(page, await makeFile(id, [["G001", "Asha Rao"], ["G002", "Bilal Khan"]], { cap: 10 }));
    await expect(page.locator(".okbox")).toContainText(`Started ${id}`);

    const reading = await replyAs(page, id, "G001", "Maybe, depends on work");
    await expect(reading).toContainText("maybe");

    const clar = page.locator(".msg.out", { hasText: "Quick question about your RSVP" });
    await expect(clar).toHaveCount(1);
    await expect(clar).toContainText("YES or NO");
    await expect(clar).not.toContainText(/how many/i);
    await expect(clar).not.toContainText(/any dietary requirements/i);

    // another vague reply does not trigger a second clarification
    await replyAs(page, id, "G001", "Still not sure honestly");
    await expect(page.locator(".msg.out", { hasText: "Quick question about your RSVP" })).toHaveCount(1);

    // a clear answer later counts
    await replyAs(page, id, "G001", "Yes, just me.");
    await openTab(page, "Guests");
    await selectEvent(page, id);
    await expect(page.locator("tr", { hasText: "G001" })).toContainText("YES");
  });

  test("a guest who asks to be left alone is recorded DECLINED and never emailed again", async ({ page, request }) => {
    const id = mk("st");
    await goHome(page);
    await upload(page, await makeFile(id, [["G001", "Asha Rao"], ["G002", "Bilal Khan"]], { cap: 10, gap: 10, win: 60 }));
    await expect(page.locator(".okbox")).toContainText(`Started ${id}`);
    await replyAs(page, id, "G001", "Please stop emailing me.");

    await advance(request, id, { minutes: 10 });
    await advance(request, id, { minutes: 10 });
    await advance(request, id, { close: true });
    await page.reload();
    await expect(page.locator("nav.tabs")).toBeVisible();

    expect((await finalLines(page, id)).slice(0, 2)).toEqual(["G001 | DECLINED | 0", "G002 | NO_REPLY | 0"]);
    await openTab(page, "Mail threads");
    await selectEvent(page, id);
    await page.locator(".glist button", { hasText: "G001" }).click();
    // only the invitation: no acknowledgement, no reminders, no seat or waitlist mail
    await expect(page.locator(".msg.out")).toHaveCount(1);
    await expect(page.locator(".msg.out")).toContainText("You're invited");
    // the silent guest got the invitation and both reminders
    await page.locator(".glist button", { hasText: "G002" }).click();
    await expect(page.locator(".msg.out")).toHaveCount(3);
  });

  test("a reply after the window closes becomes a host decision; Accept seats the guest without a second final email", async ({ page, request }) => {
    const id = mk("lt");
    await goHome(page);
    await upload(page, await makeFile(id, [["G001", "Asha Rao"], ["G002", "Bilal Khan"]], { cap: 6 }));
    await expect(page.locator(".okbox")).toContainText(`Started ${id}`);
    await replyAs(page, id, "G001", "Yes, just me.");
    await advance(request, id, { close: true });
    await page.reload();
    await expect(page.locator("nav.tabs")).toBeVisible();

    await replyAs(page, id, "G002", "Sorry for the delay, yes, just me.");
    await openTab(page, "Host alerts");
    const alert = page.locator(".alert.pending", { hasText: id }).filter({ hasText: "Late reply from Bilal Khan" });
    await expect(alert).toHaveCount(1);
    // the final list did not change by itself
    expect((await finalLines(page, id)).slice(0, 2)).toEqual(["G001 | ATTENDING | 1", "G002 | NO_REPLY | 0"]);

    await openTab(page, "Host alerts");
    await alert.getByRole("button", { name: "Accept" }).click();
    await expect(page.locator(".alert", { hasText: id }).filter({ hasText: "Late reply from Bilal Khan" })).toContainText("seated");
    await expect.poll(async () => (await finalLines(page, id)).slice(0, 2), { timeout: 25_000 }).toEqual(["G001 | ATTENDING | 1", "G002 | ATTENDING | 1"]);

    await openTab(page, "Mail threads");
    await selectEvent(page, id);
    await page.locator(".glist button", { hasText: "Host inbox" }).click();
    await expect(page.locator(".msg.out", { hasText: "Final headcount" })).toHaveCount(1);
  });

  test("a party over four plus-ones is not auto-seated: the host decides", async ({ page, request }) => {
    const id = mk("o4");
    await goHome(page);
    await upload(page, await makeFile(id, [["G001", "Asha Rao"], ["G002", "Bilal Khan"]], { cap: 30 }));
    await expect(page.locator(".okbox")).toContainText(`Started ${id}`);
    await replyAs(page, id, "G001", "Yes, 6 of us plus 5 cousins.");
    await replyAs(page, id, "G002", "Yes, with 4 friends.");

    await openTab(page, "Host alerts");
    const big = page.locator(".alert.pending", { hasText: id }).filter({ hasText: "Party of 11 from Asha Rao" });
    await expect(big).toHaveCount(1);
    // four plus-ones is taken as stated: no alert for G002
    await expect(page.locator(".alert", { hasText: id }).filter({ hasText: "Bilal Khan" })).toHaveCount(0);

    await advance(request, id, { close: true });
    await page.reload();
    await expect(page.locator("nav.tabs")).toBeVisible();
    expect((await finalLines(page, id)).slice(0, 2)).toEqual(["G001 | WAITLISTED | 0", "G002 | ATTENDING | 5"]);

    await openTab(page, "Host alerts");
    await page.locator(".alert.pending", { hasText: id }).filter({ hasText: "Party of 11" }).getByRole("button", { name: "Accept" }).click();
    await expect.poll(async () => (await finalLines(page, id)).slice(0, 2), { timeout: 25_000 }).toEqual(["G001 | ATTENDING | 11", "G002 | ATTENDING | 5"]);
  });
});
