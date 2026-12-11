# Basil & Brass RSVP Agent

A web app for an events agency. A host uploads one Excel file per event. An agent then:

1. emails every guest (invitation), chases silent guests (max 2 reminders, one gap apart),
2. reads free-text replies with Gemini (yes / no / maybe / unclear / stop), sends one clarification for a "maybe",
3. enforces the venue capacity (plus-ones take seats, VIPs first, parties waitlisted whole),
4. escalates VIP problems and odd replies to the host,
5. when the RSVP window closes, emails the host **one** `[EV-xx] Final headcount` message.

The system never emails the caterer. The dashboard shows a tally and a "ready to send" status for the planner to forward by hand.

## For evaluators (read this first)

* **Live site:** https://basil-brass-rsvp-ananta17.vercel.app (no login). Same code as this repository.
* **Try it with a file:** Upload tab → pick a sample from the dropdown (`TC01_valid_event` is a valid event; `TC02`–`TC13` are deliberately broken files with the exact error each should show), or drop your own `.xlsx` (`Guests` + `Event` sheets as in the brief). A rejected file shows every problem together as `Invalid field found: <column> (<sheet>, row n): got "<value>", expected <rule>`, and nothing is sent to guests.
* **Answer as a guest:** Mail threads tab → pick the event and a guest → type the reply in the box ("Yes, with my wife, she is vegetarian"). Gemini's reading appears beside it. Replying by real email also works.
* **Keep the dashboard open while you test.** Reminders, reading Gmail replies and the window close are driven by a 15-second clock that runs in the open dashboard. A backup job (`.github/workflows/tick.yml`) also pings the site every 5 minutes, but GitHub can start it a few minutes late, so for a timed test keep a tab open.
* **Mail is real.** Emails go through Gmail to the addresses in the uploaded file (and replies from those addresses are read). To test without emailing anyone else, use plus-addresses of one inbox (`you+g001@gmail.com`, `you+g002@gmail.com`, ...). Events named `TEST-...` (the built-in Test lab) never send real mail.
* **Where to look:** *Mail threads* is the log of every email sent and received. *Host alerts*, and the red **Needs your attention** panel beside every tab, show what needs the host (VIP escalations, parties over 4, late and odd replies). *Headcount* shows the final lines, dietary counts and a seat map. The host's single `[EV-xx] Final headcount` email is in **Mail threads → Host inbox**.
* **Exact subjects:** every email subject starts with the event ID (`[EV-01] ...`), including the VIP escalation: `[EV-01] ESCALATION [G004]`.
* **Limits worth knowing:** the RSVP window may be at most 120 minutes; the Test lab (39 scenarios, 558 checks) and 211 unit tests plus 23 browser tests are described below.

## Tabs

Upload · Events · Guests · Mail threads (with a box to reply *as* a guest, and Gemini's reading beside each reply) · Host alerts (Accept / Decline / Hold) · Headcount · Errors.

**Needs your attention** is a panel beside every tab: the host decisions waiting on you across all events (VIPs first, highlighted) with Accept / Hold / Decline in place, and an Open link that jumps to that guest's thread. Heads-ups sit below it. Test-lab events never appear there. The Host alerts tab keeps the full history and the VIP watch list.

**Headcount is a seat map.** Every seat of the venue is drawn and filled in seating-priority order: VIP parties first (brass, with a crown on the guest's own seat), then everyone else in reply order (plus-ones in the lighter tone next to their guest). Up to 20 seats are drawn as one banquet table, larger venues as an open hall that snakes so a party stays together. A party waiting for the host's decision, or waitlisted, is shown outside the seats. Seat numbers are priority order, not a real table plan. Click a seat to open that guest's thread. Try `sample_large_hall.xlsx` (110 guests, capacity 120; it sends 110 emails) for the open hall.

## Stack

Next.js (App Router, TypeScript) on Vercel · Neon Postgres · Google Gemini API · Gmail (SMTP to send, IMAP to read replies; Resend only as an optional fallback) · `exceljs`.

## Setup

```
npm install
copy .env.example .env.local     # then fill in the values
npm run dev                      # http://localhost:3000
npm test                         # unit tests
```

Tables are created automatically on first request. No migration step.

### Environment variables

| Name | What it is |
|---|---|
| `DATABASE_URL` | Neon Postgres connection string |
| `GEMINI_API_KEY` | reads replies, groups dietary answers, drafts clarification emails |
| `GEMINI_MODEL` | optional, default `gemini-3.8-flash` |
| `RESEND_API_KEY` | optional fallback only (Resend dev mode can deliver only to `MOCK_RECIPIENT`) |
| `MOCK_RECIPIENT` | your own address: used to build the sample and test addresses (host = this address, guests = `you+g001@...`) |
| `CRON_SECRET` | a long random string. `/api/tick` only runs for a request with the header `Authorization: Bearer <CRON_SECRET>` (401 if wrong or missing, 503 if this variable is not set). Set the same value in the GitHub secret `CRON_SECRET` for the backup timer and in your cron service |
| `GMAIL_USER`, `GMAIL_APP_PASSWORD` | the Gmail account that SENDS every email and READS guest replies (Google Account → Security → 2-Step Verification → App passwords) |


## How mail is sent and read (live, no mock mode)

* **Sending:** every email is sent from your Gmail (SMTP, app password) to the real address in the uploaded file: invitations, reminders, clarifications, acknowledgements, seat confirmations, waitlist notices, and the host's final headcount, escalations and alerts. Test events (`TEST-...`) are never sent.
* **Retries:** a send that fails for a temporary reason (Gmail's daily limit, a network problem) stays queued and is retried with growing delays (1 min, 2, 4 ... up to 1 hour, 8 attempts) instead of being lost. A wrong password or a non-existent address is marked failed with the reason.
* **Replies:** each guest email carries a hidden Reply-To (`you+rsvp<code>@gmail.com`). When a guest hits Reply it lands in your Gmail and the agent reads it, but only if it comes from the **guest's own address on file** (or from you, for testing). The agent answers automatically.
* **Fully automatic:** a timer service calls `/api/tick` every minute (see below), so reminders, replies and the final email need no one at the dashboard.

## How timing works (important for Vercel)

Vercel's free (Hobby) plan only allows cron jobs about once a day, which is too coarse for minute-level reminder gaps. So:

* `/api/tick` does all the time-based work (reminders, VIP heads-up, window close, sending queued mail). It is idempotent: every step claims its work atomically, so calling it often or concurrently never double-sends.
* The dashboard calls it every 15 seconds while open.
* A free timer service (cron-job.org) calls `https://YOUR-APP/api/tick` every minute with the header `Authorization: Bearer <CRON_SECRET>` so everything runs with nobody at the dashboard. This is what makes the agent hands-off. The open dashboard cannot hold that secret, so it calls a throttled same-site route, `/api/poke` (once per 10 seconds at most), which does the same work.
* `/api/state` reports `scheduler`: when the timer last ran, who ran it (`cron` or `dashboard`) and whether that is `ok`, `stale` (over 10 minutes) or `never`.
* Outgoing mail: one email at a time per guest, in the order queued; follow-ups carry `In-Reply-To` / `References` so they stay in one Gmail conversation; a Gmail limit (daily or per-minute quota, 429, 5xx) keeps the email queued, stops the send round and retries on the next tick; only a refused address or a bad login fails for good. Replies are accepted only from the guest's address on the sheet.
* Replies are also checked against the clock: a reply after the window closes triggers the close first.

## Rules as built

* Window closes `rsvp_window_minutes` after the first email (upload time); it may be at most 120 minutes, because the final headcount is due within two hours of upload. Reminder 1 = one gap after the invitation, reminder 2 = one gap after reminder 1; a reminder that would land on or after close is not sent.
* Clarification: one per guest, separate from reminders. Still unclear => counts as `NO_REPLY` (not attending). VIP still unclear => an email with the subject `[EV-01] ESCALATION [G004]` to the host.
* Seating is decided in one pass at close: VIPs first (by reply time among themselves), then everyone by the time of the reply that made their answer clear. Exact tie: single before party, then alphabetical. A party that does not fit is waitlisted whole; later parties that do fit are still seated.
* Plus-ones: stated numbers up to 4 are taken as is. Vague: family = 1+3, friends = 1+2, spouse = 1+1. More than 4 is **not** auto-seated; the host gets an alert (Accept / Decline / Hold). Unaccepted at close, such a party shows as `WAITLISTED`.
* VIPs: same two-reminder cap with warmer wording; host heads-up if a VIP has not replied one gap after reminder 1; host alerted at once if VIP yeses pass capacity (or at close).
* If Gemini is unavailable, a keyword reader (`lib/core/fallbackReader.ts`) reads yes / no / maybe / stop, who is coming with the guest ("bringing 2 friends", "me + hubby", "6 of us plus 5 cousins", "+3", the case's family / friends / spouse assumptions) and dietary words, and marks the reading for a double-check. A yes and a no in one message, or anything it cannot read safely, becomes unclear (one clarification); text that tries to instruct the system goes to the host.
* Declined / "leave me alone" guests are recorded `DECLINED` and never emailed again (not even acknowledgements).
* Every other reply gets an immediate "we've got your response" email. Seat confirmations and waitlist notices go out only after close.
* A reply after close becomes a "Host decision needed" item. Accept seats the guest if there is free space (otherwise waitlists them) and tells the guest. **No second Final headcount email is sent.**
* An unclear reply never overrides an existing clear answer; the latest clear reply wins. Re-confirming "yes" keeps the guest's place in the seating order.
* Dietary: Gemini groups related answers into categories ("veg" + "vegetarian"). Plus-ones share the guest's needs unless the guest says a need is theirs only. Counts cover seated people only.
* Re-uploading an existing `event_id` is an error. Use the **Delete** button on the Events tab to re-run a file.

### Final headcount email

Subject `[EV-01] Final headcount`, body:

```
G001 | ATTENDING | 2
G002 | DECLINED | 0
G003 | WAITLISTED | 0
G004 | NO_REPLY | 0

Total headcount (including plus-ones): 2

Dietary requirements:
vegetarian: 2
```

## Validation

All problems are collected and shown together on the Upload tab and the Errors tab. If a valid host email exists, the host also gets `[EV-xx] File rejected`. Nothing is ever sent to guests for a rejected file.

Format: `Invalid field found: venue_capacity (Event, row 2): got "asbd", expected a whole number of 1 or more`

Warnings that still run: extra columns, window not longer than the gap (no reminders), fewer than two gaps fit, VIPs alone exceed capacity.

## Replies from Gmail

Every email to a guest carries a hidden Reply-To such as `you+rsvp1a2b3c4d@gmail.com`. In mock mode all mail arrives in your own Gmail, so you answer as the guest by pressing **Reply** there. The app reads your inbox (IMAP, with a Google App Password), picks out messages addressed to a `+rsvp<token>` address that were sent **from your own account**, strips Gmail's quoted history, and handles the text exactly like a reply typed in the Mail threads box: acknowledgement, one clarification for a "maybe", escalations, and so on. Mail from anyone else, duplicates, unknown tokens and ordinary mail are ignored.

Each time the agent runs it reads Gmail **first**, so a guest who already answered is not sent a reminder, and a reply counts by when it **reached the mailbox**: one that arrived before the deadline is on time even if it is read after it. Out-of-office replies and bounces are ignored. The check runs whenever the agent runs (every 15 seconds while the dashboard is open). The dashboard reply box keeps working either way.

Setup: `GMAIL_USER` (your address) and `GMAIL_APP_PASSWORD` (Google Account → Security → 2-Step Verification → App passwords). Revoke the app password any time to cut access.

## Test lab (in the dashboard)

The **Test lab** tab runs 37 end-to-end scenarios (12 file-validation, 22 flow and 3 integration scenarios) against the real system (real database, real Gemini reading, the same code the dashboard uses). Time is simulated, so reminder gaps and the RSVP window are skipped forward instead of waited for. For every scenario it shows each step, each check (pass or fail with expected vs actual) and every exception handled, and links to the test event's Guests, Mail threads, Host alerts and Headcount views.

* Test events are named `TEST-...`. Their emails are stored and visible in Mail threads (marked `simulated`) but not sent, so a full run does not use up Resend's 100 emails a day. A checkbox switches real delivery on.
* Scenario groups: file validation (V), integrations (E: replies from Gmail), reminders (R), reply reading (P), seating (S), VIP handling (H), host decisions (D) and robustness (X, such as concurrent ticks and two events at once).
* Every flow scenario also checks global rules: the caterer is never emailed, subjects start with the event ID (the escalation is `[EV-xx] ESCALATION [Gxxx]`), at most 2 reminders and 1 clarification per guest, one Final headcount, seats never exceed capacity, declined guests are never emailed again, and the exact final line format.
* From the command line: `npx tsx --env-file=.env.local scripts/run-tests.ts` (optionally with scenario id prefixes such as `V` or `H01`).

### Browser tests (Playwright)

`npm run e2e` drives the real dashboard in your installed Chrome (no browser download): upload, replies typed as guests, closing the window, the exact final headcount, the seat map, VIP escalation and the attention panel, clarification, stop-contact, late replies, over-4 parties, rejected files, keyboard-only use, a 390px phone layout, and accessibility (axe, WCAG 2 A/AA, serious and critical issues, light and dark theme). 23 tests.

They run against a local copy of the app, and are safe by construction:

* Gmail, Resend and Gemini are switched off for that server, and replies are read by the keyword reader.
* Only `TEST-` events are used. In this mode the agent and the mail sender ignore every other event, so your real events cannot be touched and nothing is emailed.
* A test-only route moves a test event's clock forward so no test waits for real minutes. It answers 404 unless `ENABLE_TEST_ROUTES=1` (set only by the Playwright config) and it only accepts `TEST-` event ids.
* Each spec deletes the events it created.

`npm run e2e:deployed` runs six read-only checks against the live site (no login wall, data loads, a rejected file, samples, the scorecard, and that the test route is off in production). Use `BASE_URL=... npm run e2e:deployed` for another address.

Test-only switches (never set these in production): `ENABLE_TEST_ROUTES=1`, `E2E_OFFLINE_AI=1`, `E2E_TEST_EVENTS_ONLY=1`.

### Case scorecard

At the top of the Test lab, a scorecard turns the scenarios into a score against the case: twelve requirements worth 100 points in total (rejected files, invitations, reminders and the two-hour window, declined guests, clarification, capacity, VIP priority and waitlist, VIP escalation, the exact final headcount, subjects starting with the event ID, mail only to guests and the host, and robustness). A requirement is earned only when every scenario that proves it has passed in its latest run; the card names any scenario that is failing or not yet run. The mapping is in `lib/rubric.ts` and is checked by unit tests.

### Test and demo addresses

Everything derives from `MOCK_RECIPIENT`: the host is that address, and guests are plus-addressed variants (`you+g001@gmail.com`, `you+g002@gmail.com`, ...). They are different strings, so the duplicate-email rule still holds, but all land in one inbox.

## Code layout

* `lib/core/*` pure, tested logic (validation, workbook reading, seating, plus-one/reply normalisation, dietary, scheduling, headcount format). No database or UI.
* `lib/agent.ts` the state machine (upload, replies, tick, close, host decisions).
* `lib/ai.ts`, `lib/email.ts`, `lib/db.ts`, `lib/templates.ts` integrations and wording.
* `app/` dashboard and API routes. `lib/samples.ts` builds the sample workbooks on demand (`/api/samples/<name>`), with guest addresses derived from `MOCK_RECIPIENT`, so no personal address is stored in the repo. `lib/testlab.ts` holds the Test lab scenarios.
* `tests/` unit tests (validation rules, VIP ordering, tie-break, whole-party waitlisting, over-capacity VIPs, over-4 plus-ones, scheduling, exact output format, shipped samples).

## Deploy

Push to GitHub, import the repo in Vercel, add the environment variables above, deploy. Then add the cron-job.org pinger for `/api/tick`.
