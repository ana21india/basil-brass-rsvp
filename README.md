# Basil & Brass RSVP Agent

A web app for an events agency. A host uploads one Excel file per event. An agent then:

1. emails every guest (invitation), chases silent guests (max 2 reminders, one gap apart),
2. reads free-text replies with Gemini (yes / no / maybe / unclear / stop), sends one clarification for a "maybe",
3. enforces the venue capacity (plus-ones take seats, VIPs first, parties waitlisted whole),
4. escalates VIP problems and odd replies to the host,
5. when the RSVP window closes, emails the host **one** `[EV-xx] Final headcount` message.

The system never emails the caterer. The dashboard shows a tally and a "ready to send" status for the planner to forward by hand.

## Tabs

Upload · Events · Guests · Mail threads (with a box to reply *as* a guest, and Gemini's reading beside each reply) · Host alerts (Accept / Decline / Hold) · Headcount · Errors.

## Stack

Next.js (App Router, TypeScript) on Vercel · Neon Postgres · Google Gemini API · Resend · `exceljs`.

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
| `RESEND_API_KEY` | Resend API key |
| `RESEND_FROM` | optional, default `Basil & Brass <onboarding@resend.dev>` |
| `MOCK_RECIPIENT` | your own email: **every** email is delivered here, with `Intended recipient:` in the body header and stored in the database |
| `GMAIL_USER`, `GMAIL_APP_PASSWORD` | optional: read replies you send from Gmail (see below) |
| `CALENDLY_TOKEN`, `CALENDLY_EVENT_TYPE`, `CALENDLY_TIMEZONE` | optional: book seated guests into Calendly (see below) |

Without `RESEND_API_KEY` the app still works end to end: mail is stored and shown in Mail threads, just not delivered.

## How timing works (important for Vercel)

Vercel's free (Hobby) plan only allows cron jobs about once a day, which is too coarse for minute-level reminder gaps. So:

* `/api/tick` does all the time-based work (reminders, VIP heads-up, window close, sending queued mail). It is idempotent: every step claims its work atomically, so calling it often or concurrently never double-sends.
* The dashboard calls it every 15 seconds while open.
* A free external pinger (cron-job.org) calls `https://YOUR-APP/api/tick` every minute so things still fire when nobody has the page open.
* Replies are also checked against the clock: a reply after the window closes triggers the close first.

## Rules as built

* Window closes `rsvp_window_minutes` after the first email (upload time). Reminder 1 = one gap after the invitation, reminder 2 = one gap after reminder 1; a reminder that would land on or after close is not sent.
* Clarification: one per guest, separate from reminders. Still unclear => counts as `NO_REPLY` (not attending). VIP still unclear => `ESCALATION [G004]` to the host.
* Seating is decided in one pass at close: VIPs first (by reply time among themselves), then everyone by the time of the reply that made their answer clear. Exact tie: single before party, then alphabetical. A party that does not fit is waitlisted whole; later parties that do fit are still seated.
* Plus-ones: stated numbers up to 4 are taken as is. Vague: family = 1+3, friends = 1+2, spouse = 1+1. More than 4 is **not** auto-seated; the host gets an alert (Accept / Decline / Hold). Unaccepted at close, such a party shows as `WAITLISTED`.
* VIPs: same two-reminder cap with warmer wording; host heads-up if a VIP has not replied one gap after reminder 1; host alerted at once if VIP yeses pass capacity (or at close).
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

The check runs whenever the agent runs (every 15 seconds while the dashboard is open). The dashboard reply box keeps working either way.

Setup: `GMAIL_USER` (your address) and `GMAIL_APP_PASSWORD` (Google Account → Security → 2-Step Verification → App passwords). Revoke the app password any time to cut access.

## Calendly calendar blocks

Set the **event date and time** (India time) on an event's card. When the window closes, every guest who is seated (ATTENDING) is booked into Calendly for that time with `POST /invitees` (Scheduling API, token scope `scheduled_events:write`; the endpoint is documented as available on every plan). Calendly books the slot on your calendar and sends the guest a calendar invitation, which blocks their calendar. Waitlisted, declined and silent guests are never booked. Each guest is booked once; a time set after close, or a late guest accepted by the host, books at that moment. If Calendly rejects a booking (for example the time is not an open slot on your event type) the seat stays confirmed, the host gets an alert, and **Retry failed calendar bookings** is on the event card.

Setup: `CALENDLY_TOKEN` (Calendly → Integrations → API & Webhooks → personal access token), optionally `CALENDLY_EVENT_TYPE` (otherwise your first active event type) and `CALENDLY_TIMEZONE` (default Asia/Kolkata). TEST events never call Calendly; they record the request that would be sent.

## Test lab (in the dashboard)

The **Test lab** tab runs 35 end-to-end scenarios (11 file-validation, 21 flow and 3 integration scenarios) against the real system (real database, real Gemini reading, the same code the dashboard uses). Time is simulated, so reminder gaps and the RSVP window are skipped forward instead of waited for. For every scenario it shows each step, each check (pass or fail with expected vs actual) and every exception handled, and links to the test event's Guests, Mail threads, Host alerts and Headcount views.

* Test events are named `TEST-...`. Their emails are stored and visible in Mail threads (marked `simulated`) but not sent, so a full run does not use up Resend's 100 emails a day. A checkbox switches real delivery on.
* Scenario groups: file validation (V), integrations (E, C: Gmail replies and Calendly), reminders (R), reply reading (P), seating (S), VIP handling (H), host decisions (D) and robustness (X, such as concurrent ticks and two events at once).
* Every flow scenario also checks global rules: the caterer is never emailed, subjects start with the event ID, at most 2 reminders and 1 clarification per guest, one Final headcount, seats never exceed capacity, declined guests are never emailed again, and the exact final line format.
* From the command line: `npx tsx --env-file=.env.local scripts/run-tests.ts` (optionally with scenario id prefixes such as `V` or `H01`).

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
