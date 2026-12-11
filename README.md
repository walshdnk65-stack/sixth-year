# Sixth Year — Leaving Cert study planner

A class timetable, study tracker, weekly planner and homework diary built for Irish
sixth years.
It is an installable web app (PWA): plain HTML, CSS and JavaScript, no build step,
no build step. Everything is stored on the device in `localStorage`, and — if you sign
in to sync — copied live to your other devices through a free Supabase project.

## Run it

From inside this folder:

```bash
python -m http.server 8742
```

then open <http://127.0.0.1:8742> on the laptop, or `http://<your-computer-ip>:8742`
on a phone on the same Wi-Fi.

It must be served over `http://localhost` or `https://` — opening `index.html`
straight from the file system disables the service worker, and with it offline
support and background reminders.

## What it does

**Now / next bar** — pinned under the header on every screen once your timetable has
anything in it. During a class it shows the subject, room, teacher, how many minutes are
left and a progress line; between classes it flips to the next one, rolling on to
tomorrow or Monday when the school day is over. Tap it to jump to the timetable.

**Today** — countdown to the first Leaving Cert exam (days, weeks and school days),
today's classes with rooms and teachers (the current one highlighted), how far through
sixth year you are, today's study against your daily goal, what is due in the next week,
tonight's planned blocks, and which subjects have gone stale.

**Start** — one button, no picking. Today's study card says what it will start and
why: tonight's next block ("tonight's 19:00 block · 45 min"); failing that the best
use of the next twenty minutes — the planner's own subject weighting, then its most
pressing topic, with the weakest part of the chapter named; failing that, where the
last session left off. Tap it and you are in focus mode with the clock running. When
the session ends — the Pomodoro block completes, or you *Stop & log* — one card comes
up: first "without looking, what can you recall?" (the recall *is* the study, and
rating after recalling keeps the rating honest), then the parts of the chapter with
their rating menus. *Done* saves the note to the session and drops you back on Today.

**Timetable** (Plan → Timetable) — your school week. Pick a day, tap any period and set
the subject (or type something that is not one of your subjects, like PE or study hall),
the room and the teacher. *Edit time slots* is where the periods themselves live: rename
them, change start and end times, mark one as a break or lunch, add periods or delete
them. The defaults are a nine-period day with a break and lunch, 09:00 to 15:55 — change
them to match your own school. Slots apply to every day of the week; what you put in them
is per day.

**Homework** — add a piece of homework with subject, due date and time, how long you
think it will take, and notes. Grouped into Overdue / Today / Tomorrow / This week /
Later, with the total time each group needs. Tick it off when it is done.

Add homework during a class and the subject is already filled in from the timetable —
whatever is on right now. Between classes, at lunch or after school it starts blank, and
it has to be picked before saving.

The due-date field has quick buttons, the first of which is **the next time that subject
is actually on** — "Next Maths class · Tue 09:40" — worked out from your timetable, since
that is usually when homework is wanted. Pick a date on which that subject has no class
and a list drops down under the date showing its next five classes; tap one to make the
homework due then, or *Keep* the date you chose. Subjects not on the timetable never show
the list. Open a class in the timetable and there is an
*Add homework for this class* link that opens the form already filled in.

**Syllabus** (Plan → Syllabus) — the official specification for each of your subjects,
strand by strand, at the size of a single study block. Twelve subjects ship with a full
topic list (Irish, English, Maths, Biology, Chemistry, Physics, Geography, History,
Business, Accounting, Applied Maths, Home Economics) and the modern languages share one;
anything else starts blank and you add the topics your class covers.

Biology, Chemistry, Physics and Business follow the **revised specifications introduced in
September 2025 and first examined in 2027** — unifying strand, contextual strands and
the specification's own section numbers, with the 40% Investigation / Investigative Study
listed as a topic in its own right. Irish carries the **prescribed literature for 2027
onwards**. Both were taken from the NCCA specification documents and the publishers'
own 2025 materials, not from memory.

For every topic you can:

- **rate it** — tap the circle to cycle not rated → shaky (red) → getting there (gold) → solid (green);
- **map it to your book** — pick your textbook from the common ones (or type another) and
  enter the chapter number from its contents page. Where a book's chapter list has been
  checked against the edition, picking the book fills every chapter field for you and
  shows a contents card. Verified so far, from the books' own contents pages or the
  publishers' chapter maps: **Text & Tests 4 and 5** and **Active Maths 4 (Books 1 & 2)**
  for Maths; **Biology Plus (2025)**; **Chemistry Live! 3rd edition** and **Real World
  Physics 2nd edition** with their section headings; **Let's Do Business** and **Back in
  Business** (with the specification's numbered learning outcomes under each chapter);
  and **Tout va bien! 4th edition** and **À l'Attaque ! 2nd edition** for French. The
  remaining titles on 2025/26 school booklists are listed by name for you to map
  yourself, because editions differ and a wrong chapter is worse than a blank;
- **rate it part by part** — open a chapter on the contents card and every part of it
  (the book's own section headings, the learning outcomes, or the syllabus points it
  covers) gets a drop-down of its own. The topic's circle then follows the average, and
  the planner names the weakest part in each block: "Start with: 14.3 Evaluate how digital
  technologies influence recruitment". The same drop-downs sit under the topic picker on
  the Study tab, so a session can end with an honest update;
- **switch strands off** — options and electives your teacher is not doing come out of the
  planner with one tick;
- **add your own** — set texts, poets, case studies, or an entire syllabus for a subject
  that has no built-in list.

Every study session you log against a topic updates its *last studied* date, and rating
a topic shaky puts it on the Today screen under **Weak spots**, with a Study button that
preloads the timer.

**Study plan** (Plan → Study plan) — a repeating weekly set of evening study blocks. *Auto-fill week* spreads your
daily goal across 45-minute blocks between your study start and end times, weighting
each subject by its priority, how long since you last studied it, and whether homework
is due for it this week. Weekends get 25% more. You can add or delete blocks by hand.

Each block is then given a **specific topic**, not just a subject: shaky and unrated
topics first, then whatever you have not looked at for longest, nudged by how heavily
the exam leans on it, and spread across strands so a week is not six blocks of the same
unit. If you have mapped the chapter, the block reads "Photosynthesis · Biology Plus
ch. 12", and the reminder ten minutes before it says the same. The Study tab's topic
picker, the manual log and the session editor all use the same list, so a block, a
session and a rating are talking about the same thing.

**Study** — two timers behind one switch. **Pomodoro** counts down through focus and
break blocks you size yourself and logs each completed block. **Stopwatch** counts up
for open-ended study; *Stop & log* banks the elapsed time against the subject and topic,
rounded to the minute. Either way the clock survives a reload or a tab switch, and time
can also be logged by hand afterwards.

The Pomodoro counts the focus time actually done, rather than working it out from the
settings, so nothing is lost or invented: *Reset* banks whatever the block had, running
or paused; changing the focus length half way still logs the real figure; and a block
that ends while the phone is asleep is logged at the time it ended, not when the app was
next opened.

**Focus mode** takes the timer full screen — no tabs, no cards, just the clock, the
subject and a reminder to put the phone down — and asks the browser to keep the screen
awake. Escape or *Leave focus mode* returns.

**Session notes** — tap any session in the recent list to correct the subject, minutes or
time, and to write down what you actually covered and what to redo. Every timed
session also ends on the recall-then-rate card described under Today.

**Stats** — minutes per day this week, with a fold-out *Last 30 days* chart underneath
(bar chart or line graph, remembered per device; tap a day, or use the arrow keys, to
read it), day streak, 30-day average, hours by subject and homework completed, plus
three exam-facing cards:

- **Test results** — log mocks, Christmas and summer tests, class tests, orals and
  practicals as a percentage. Each one shows the grade it converts to and the change on
  the previous result in that subject.
- **CAO points estimate** — the best six subjects, with the 25 bonus points for H6 or
  better in Higher Level Maths. Switch between **target grades** (what you are aiming
  for) and **latest results** (what you are actually getting, converted from your logged
  percentages, falling back to the target where there is no result yet).
- **CAO courses** — the courses you are aiming for with last year's points, sorted by
  points and showing the gap to your current estimate in green, amber or red.

**Setup** — your name, exam date, daily goal, study hours, appearance (match the
phone, always light, always dark), subjects and levels, notification settings, and a
JSON backup you can export and import.

## On a phone

The interface is built mobile first and every feature is reachable on a 375px screen:

- **Light and dark.** The sun/moon button in the header flips between them in one tap;
  Setup → Appearance adds a third option, following the phone. The browser chrome colour
  follows along.
- **Reading comfort.** Setup has three text sizes and an easier-reading font (Atkinson
  Hyperlegible where the device has it, otherwise Verdana, with looser line spacing).
  Paired fields collapse to one column as the text grows, so nothing gets clipped.
- **Laptops and tablets too.** From 900px the tab bar becomes a left sidebar and the
  content spreads across the whole window in as many columns as fit, rather than sitting
  in a phone-width column. Below that, nothing changes.
- **Bottom sheets.** Add and edit screens slide up as sheets with a scrolling body and a
  pinned action bar, so Save and Cancel stay put with the keyboard open.
- **No zoom jumps.** Inputs are 16px, which stops iOS zooming in when a field is focused.
- **Thumb-sized targets.** 44px minimum on buttons, 48px on the tab bar, and homework and
  subject rows open for editing when tapped anywhere along the row.
- **Safe areas.** Notch and home-indicator insets are respected in the header, the tab bar
  and inside sheets.
- **Nothing scrolls sideways.** Long subject names truncate, wide rows wrap.
- **Held sideways.** On a short screen the header scrolls away with the page instead of
  staying pinned, and focus mode shrinks the dial so its buttons stay on screen.
- **Messages stay visible.** Short confirmations ("Saved", "Pick a subject first") sit
  above everything, and move to the top of the screen while a sheet or focus mode is up
  so they never cover a form or a button.

## Notifications

Tap the bell in the header (it carries a red dot until reminders are on), or
*Turn on notifications* in Setup, to grant permission. The app then schedules:

- homework reminders ahead of the due time (default: 17:00 the day before, and two
  hours before), at the due time itself, and a nudge at 08:00 each morning it stays
  outstanding;
- a daily plan reminder at your chosen time, listing what is outstanding and how much
  study is planned;
- a 10-minute warning before each planned study block;
- a Sunday-evening summary of the week and the weeks left to the exams;
- focus/break alerts from the timer.

How they are delivered, in order of preference:

1. **Server push** — the device hands its next fortnight of reminders to the server,
   which sends each one at its time as a Web Push notification. This is the one that
   works with the app fully closed, and the only one an iPhone has (see below).
2. **Scheduled notifications** (`TimestampTrigger`) where the browser supports them —
   these fire at the right moment even with the app closed.
3. **Background sync** — the service worker is registered for `periodicsync` and checks
   the reminder queue when the browser wakes it (Chrome on Android, installed PWAs).
4. **Foreground catch-up** — whenever the app is open or you return to it, anything
   that came due in the last ten minutes fires immediately.

A reminder is never sent more than ten minutes late. If the phone was off, or the browser
did not wake the app in time, it is skipped rather than arriving out of date
(`LATE_LIMIT_MS` in `store.js`).

The reminder queue lives in IndexedDB (`store.js`), which is why both the page and the
service worker can read it.

### Server push

Turning notifications on (or opening the app with them on) subscribes the device with
`pushManager.subscribe()` and uploads its reminders through `set_push_schedule()`, a
public database function in the same Supabase project. No account is needed: the
subscription is all the server knows the device by. The list is re-sent whenever a
reminder changes, and at least every six hours when the app is opened, so the server
always has the next fortnight. *Test* in Setup also asks the server for one test push
(`push_test()`), which arrives within a minute — close the app to see it.

On the server:

- `push.subs` and `push.queue` hold subscriptions and upcoming reminders, in a `push`
  schema the API does not expose; only the functions above can write to them, and they
  only accept subscriptions from the real push services (Apple, Google, Mozilla,
  Microsoft).
- A `pg_cron` job, `push-reminders`, runs every minute. If anything is due it calls the
  Edge Function `push-reminders` (`supabase/functions/push-reminders/index.ts`), which
  sends it with the `web-push` library. Reminders more than ten minutes late are
  dropped, as on the device; a subscription the phone has thrown away is deleted.
- The function made the app's VAPID keys itself on its first run and keeps them in
  `push.config`, with the secret that the cron job sends to prove the call is its own.
  Nobody needs to copy keys anywhere. To change the function, redeploy that file (from
  the Supabase dashboard or `supabase functions deploy push-reminders --no-verify-jwt`).

If a reminder has already been shown by the open app, the push for it replaces it
quietly instead of buzzing twice.

### Phone notes

- **Android/Chrome**: install from the browser menu (*Install app*), then allow
  notifications. Background reminders work best once installed.
- **iPhone/Safari**: Share → *Add to Home Screen*, then open it from the home screen and
  allow notifications. iOS 16.4 or later is required, and iOS only delivers
  notifications to installed web apps. Setup says *Reminders reach this device even
  when the app is closed* once the phone is subscribed for server push.

## Files

| File | Purpose |
| --- | --- |
| `index.html` | App shell and the six views |
| `app.css` | Styling: design tokens, light and dark, mobile first |
| `app.js` | State, rendering, timetable, planner, syllabus, timer, reminder scheduling |
| `syllabus.js` | The specification catalogue: strands, topics, exam weights, common textbooks |
| `store.js` | IndexedDB reminder queue shared with the service worker |
| `sync.js` | Sign-in by emailed code, and live sync between devices through Supabase |
| `sw.js` | Offline cache, background reminders, notification clicks, push |
| `supabase/functions/push-reminders/index.ts` | The Edge Function that sends due reminders as Web Push |
| `manifest.webmanifest` | Install metadata |
| `icon.svg`, `icon-maskable.svg`, `badge.svg` | The logo, as drawn |
| `icon-192.png`, `icon-512.png`, `icon-maskable-512.png`, `apple-touch-icon.png`, `badge-96.png` | The same artwork as PNG, for the places that will not take SVG: the iPhone Home Screen, some Android installs and notifications. Redraw them if the SVGs change |

### Updates

Every change to `app.js`, `app.css`, `store.js`, `sync.js` or `syllabus.js` needs the `?v=` number
raised in `index.html` and `sw.js`, along with the cache name in `sw.js`; the service
worker serves its saved copy otherwise. When a new version has installed, an open app
reloads itself onto it if nothing is in progress — no sheet open, no timer running —
and otherwise picks it up the next time it is opened. An app left open in the background
checks for a new version when it is brought back to the front, at most once an hour.

## Data

Nothing leaves the device unless you sign in to sync. Setup → *Export backup* writes a
JSON file; *Import backup* restores it on another phone or browser. Clearing site data
wipes everything on that device, so export (or sync) before you switch device.

### Sync between devices

**First device, no email (anyone):** Setup → *Sync your devices* → *Start syncing*.
That device gets a new private sync account and its data goes up to it. There is no
email or password, so the only way into the account is from a device already linked to
it: link a second device soon, and sign out with care (the app warns).

**First device, with email (the owner):** Setup → *Sync your devices* → *Sign in with
email instead*, type the email, and Supabase emails a *Sign in* link. Click it and the
app opens signed in. (If the email opens in a different browser from the one you use
the app in, copy the link and paste it into the box the app shows instead.) This only
works for the Supabase project owner's address until a custom email sender is set up.

**Every other device:** no email. On a device that is already syncing, tap *Link another
device*: it shows an 8-character code, good once for 10 minutes. On the new device, open
the installed app → Setup → *Sync your devices* → *I have a code*, and type it in. This
matters on an iPhone, where anything opened from an email lands in Safari, whose storage
is separate from the app on the Home Screen — and holding a link to copy it shows a
preview that uses the one-time link up.

From then on, what you add on one device appears on the others within a couple of
seconds while they are open, or as soon as they are next opened.

- The first device to sign in puts its data into the account. A device that signs in
  later and already has its own data asks: *Use the account's data* (replace this
  device's — right for a new phone) or *Combine* (keep both; subjects set up on both
  can then appear twice). A device with nothing of its own just takes the account's.
- The data is split into small pieces (each homework, session, subject, rating,
  timetable class...), and only pieces that changed are sent. Deletes are passed on too.
- Offline, changes wait and go up when the device is back online. If the same thing was
  changed on two devices in the meantime, the device that syncs last wins; different
  things changed on each are all kept.
- Theme, text size, readable font, the backup date and the study timer stay per device.
- Reminders come from each device's own copy, so a device with notifications on reminds
  you whether the homework was added there or elsewhere.
- *Reset everything* and *Import backup* now say that they change every synced device.
- Signing out keeps the data on the device; it just stops syncing.
- When synced in the last week, Today stops asking for a backup file.

The server side is one table, `public.records` (account, key, data, deleted, updated_at),
in the Supabase project `sixth-year` (region eu-west-1). Row-level security means a
signed-in device can only read and write its own account's rows; nobody else, signed in
or not, can see them. *Start syncing* and linking with a code both use anonymous
sign-ins (Authentication → Sign In / Providers → *Allow anonymous sign-ins* must be on).
A *Start syncing* device's own sign-in is the account; a device linked with a code is
recorded in
`public.device_links` as belonging to the account; `public.account_id()` gives the
account for whoever is asking. Codes are kept only as hashes in `public.pair_codes`,
made by `create_pair_code()` and spent by `claim_pair_code()`; neither table can be read
directly. The key in `sync.js` is the project's *publishable* key, which is meant to
be public. Live updates use Supabase Realtime; if that is down, each open device still
checks every minute. Free Supabase projects pause after a week with no use at all —
if sync says it cannot reach the server, restore the project from the Supabase dashboard.

The link takes you to the project's *Site URL* (Dashboard → Authentication → URL
Configuration), set to `https://walshdnk65-stack.github.io/sixth-year/`; if the app ever
moves, change it there. The app is also deployed by Vercel from `main` to
`https://sixth-year.vercel.app/`, which is on the same page's list of redirect URLs so a
link asked for there comes back there. Supabase's built-in email sender only delivers to the project
owner's address and only a few emails an hour, which is fine for one student; a custom
SMTP sender lifts both limits (and lets the email be edited to send a code instead).

Importing replaces everything in the app, so it asks first and says when the backup was
made. A backup from an older version is brought up to date as it comes in, and a file
that is not a backup — or has been tampered with — is refused and changes nothing.

The things that cannot be undone ask before they happen: restoring a backup, resetting,
clearing the weekly plan, deleting a study session, and removing a subject that has
topic ratings or a textbook set up (an empty one goes without a question).

If the app is open twice — in a browser tab and installed, say — a save in one is picked
up by the other, so neither overwrites the other's work. And if the saved data ever
cannot be read, it is kept aside under `sixth-year-v1-unreadable` in the browser's
storage, not overwritten by a fresh start.

The app watches for the two ways that data gets lost. On an iPhone running in a Safari
tab rather than from the Home Screen, Today shows a warning: Safari clears a site's
storage after seven days without a visit, and only an installed app is exempt. And once
there is enough in the app to miss, Today asks for a backup if there has never been one
or the last is over a month old — a *Back up* button on the line does it. Setup shows
the age of the last backup, whether the browser has marked the storage persistent
(the app asks for this on every load), and whether it is running installed or in a tab.

The default exam date is worked out as the Wednesday after the June bank holiday
Monday, which is when the Leaving Cert normally starts — change it in Setup once the
SEC confirms the real date.
