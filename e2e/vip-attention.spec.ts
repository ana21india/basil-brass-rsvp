import { test, expect } from "@playwright/test";
import { advance, finalLines, goHome, makeFile, openTab, removeEvent, replyAs, selectEvent, uid, upload } from "./helpers";

test.describe("VIP escalation and the attention panel", () => {
  const id = uid("vip");
  test.afterAll(async ({ request }) => removeEvent(request, id));

  test("a silent VIP is not counted, the host is escalated to, and Accept seats them", async ({ page, request }) => {
    await goHome(page);
    await upload(page, await makeFile(id, [["G001", "Charu Nair", true], ["G002", "Dev Kapoor"], ["G003", "Esha Joshi"]], { cap: 6, gap: 10, win: 60 }));
    await expect(page.locator(".okbox")).toContainText(`Started ${id}`);
    await replyAs(page, id, "G002", "Yes, just me.");

    // the VIP stays silent: reminders, then the heads-up, then the window closes
    await advance(request, id, { minutes: 10 });
    await advance(request, id, { minutes: 10 });
    await advance(request, id, { close: true });
    await page.reload();
    await expect(page.locator("nav.tabs")).toBeVisible();

    expect((await finalLines(page, id)).slice(0, 3)).toEqual(["G001 | NO_REPLY | 0", "G002 | ATTENDING | 1", "G003 | NO_REPLY | 0"]);

    // the host got a separate escalation email whose subject carries the event ID and the exact wording
    await openTab(page, "Mail threads");
    await selectEvent(page, id);
    await page.locator(".glist button", { hasText: "Host inbox" }).click();
    const esc = page.locator(".msg.out", { hasText: `ESCALATION [G001]` });
    await expect(esc).toHaveCount(1);
    await expect(esc).not.toContainText(`[${id}] ESCALATION`); // the case's subject is exactly "ESCALATION [G001]"
    await expect(esc).toContainText(id); // the event is named in the body
    await expect(page.locator(".msg.out", { hasText: "Final headcount" })).toHaveCount(1);

    // Host alerts tab: the VIP watch panel flags them; the decision is listed first
    await openTab(page, "Host alerts");
    await expect(page.locator(".vipwatch")).toContainText("Charu Nair");
    await expect(page.locator(".vipwatch")).toContainText("Not counted, host decides");

    // the attention panel (shown with test events included) lists it with VIP highlighting
    const panel = page.locator("aside.attention");
    await panel.getByLabel("Include Test-lab events").check();
    const item = panel.locator(".attn-item.vip", { hasText: id });
    await expect(item).toContainText("VIP");
    await expect(item).toContainText("ESCALATION");

    // Accept: seated after the final email, a seat confirmation goes out, no second final email
    await item.getByRole("button", { name: "Accept" }).click();
    await expect(item).toHaveCount(0, { timeout: 20_000 });
    expect((await finalLines(page, id)).slice(0, 3)).toEqual(["G001 | ATTENDING | 1", "G002 | ATTENDING | 1", "G003 | NO_REPLY | 0"]);
    await openTab(page, "Mail threads");
    await selectEvent(page, id);
    await page.locator(".glist button", { hasText: "G001" }).click();
    await expect(page.locator(".msg.out", { hasText: "Your seat is confirmed" })).toHaveCount(1);
    await page.locator(".glist button", { hasText: "Host inbox" }).click();
    await expect(page.locator(".msg.out", { hasText: "Final headcount" })).toHaveCount(1);
  });

  test("the VIP got the warmer reminders (no extra email besides the two reminders)", async ({ page }) => {
    await goHome(page);
    await openTab(page, "Mail threads");
    await selectEvent(page, id);
    await page.locator(".glist button", { hasText: "G001" }).click();
    await expect(page.locator(".msg.out", { hasText: "A gentle reminder" })).toHaveCount(1);
    await expect(page.locator(".msg.out", { hasText: "A last, gentle reminder" })).toHaveCount(1);
    await expect(page.locator(".msg.out", { hasText: /Reminder: please RSVP/ })).toHaveCount(0);
  });
});
