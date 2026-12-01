import { test, expect } from "@playwright/test";
import { buildWorkbook } from "../lib/samples";
import { goHome, makeFile, openTab, removeEvent, uid, upload } from "./helpers";

const XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

test.describe("rejected files", () => {
  const ids: string[] = [];
  const mk = (tag: string) => { const id = uid(tag); ids.push(id); return id; };
  test.afterAll(async ({ request }) => { for (const id of ids) await removeEvent(request, id); });

  test("a bad capacity shows the exact error, tells the host, sends nothing to guests", async ({ page }) => {
    await goHome(page);
    const id = mk("cap");
    await upload(page, await makeFile(id, [["G001", "Asha Rao"], ["G002", "Bilal Khan"]], { cap: "asbd" }));
    const box = page.locator(".errbox");
    await expect(box).toContainText("This file was rejected. Nothing was sent to guests.");
    await expect(box).toContainText("The host has been emailed.");
    await expect(box.locator("li")).toHaveText(['Invalid field found: venue_capacity (Event, row 2): got "asbd", expected a whole number of 1 or more']);

    // the Errors tab keeps it
    await openTab(page, "Errors");
    await expect(page.locator(".card", { hasText: id }).locator(".errbox li")).toHaveCount(1);

    // and no event was created
    await openTab(page, "Events");
    await expect(page.locator(".card h3", { hasText: id })).toHaveCount(0);
  });

  test("every problem is listed together, in the required format", async ({ page }) => {
    await goHome(page);
    const id = mk("many");
    const bad = await buildWorkbook(
      [["guest_id", "name", "email", "vip"], ["G001", "Asha", "a@x.com", "Maybe"], ["G002", "Bilal", "not-an-email", "No"], ["G003", null, "c@x.com", "No"]],
      [["event_id", "event_name", "venue_capacity", "host_email", "reminder_gap_minutes", "rsvp_window_minutes"], [id, "", 0, "host@e2e.example.com", "soon", -5]],
    );
    await upload(page, { name: "many.xlsx", mimeType: XLSX, buffer: bad });
    const items = page.locator(".errbox li");
    await expect(items).toHaveCount(7);
    for (const t of await items.allInnerTexts()) expect(t).toMatch(/^Invalid field found: \w+ \((Guests|Event), row \d+\): got ".*", expected /);
  });

  test("a window over two hours is rejected, with the reason", async ({ page }) => {
    await goHome(page);
    const id = mk("win");
    await upload(page, await makeFile(id, [["G001", "Asha Rao"]], { win: 180 }));
    await expect(page.locator(".errbox li")).toHaveText(['Invalid field found: rsvp_window_minutes (Event, row 2): got "180", expected a whole number from 1 to 120 (the final headcount is due within two hours of upload)']);
  });

  test("a missing sheet, a text file and an empty file are rejected without a crash; a valid file still works afterwards", async ({ page }) => {
    await goHome(page);
    const noEvent = await buildWorkbook([["guest_id", "name", "email", "vip"], ["G001", "A", "a@x.com", "No"]], null);
    await upload(page, { name: "noevent.xlsx", mimeType: XLSX, buffer: noEvent });
    await expect(page.locator(".errbox")).toContainText('the "Event" sheet is missing');
    await expect(page.locator(".errbox")).toContainText("No valid host email was found, so only this dashboard shows the problem.");

    await upload(page, { name: "notes.xlsx", mimeType: XLSX, buffer: Buffer.from("guest_id,name\nG001,A") });
    await expect(page.locator(".errbox")).toContainText("not an .xlsx");

    await upload(page, { name: "empty.xlsx", mimeType: XLSX, buffer: Buffer.alloc(0) });
    await expect(page.locator(".errbox")).toContainText("the file is empty");

    const id = mk("ok");
    await upload(page, await makeFile(id, [["G001", "Asha Rao"]]));
    await expect(page.locator(".okbox")).toContainText(`Started ${id}`);
  });
});
