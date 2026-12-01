# Changelog

Every change to the app is listed here, newest first.

## 0.8.3 — 2026-12-01

### Added
- **Profile → Groups → tap a group**: a panel with **Your habits in this group** (one switch per habit; on = the group sees it and it counts on its leaderboard), Save, and **Open leaderboard**. Same setting as "Share with groups" in each habit, set from the group's side.
- **Edit** next to "Your habits counted here" on the Group tab opens the same panel.
- 1 test (62 in total).

### Changed
- Tapping a group in Profile opens its panel instead of jumping straight to the Group tab (use Open leaderboard).

No Google Sheet change: no redeploy needed.

## 0.8.2 — 2026-12-01

### Added
- **＋** after the goal chips in the habit form: opens **New goal**; after creating it you're back on the habit with the new goal picked.

### Removed
- The help sentence "New goals: Profile → My goals → ＋ Create." under the goal chips.

No Google Sheet change: no redeploy needed. 61 tests.

## 0.8.1 — 2026-12-01

### Added
- **＋ Create** in Profile → My goals: make a goal before it has habits (name, emoji, share with friends, and which habits go in it).
- **Habits in this goal** in the goal sheet: switch habits into the goal; switching one off sends it back to Personal. **＋ New habit in this goal** opens the habit form with the goal already picked.
- 1 test (60 in total).

### Changed
- The habit form picks a goal from chips only (no typing); new goals are made in My goals → Create.
- New goals appear before Personal.

### Removed
- "Order on Today" (↑ Move up / ↓ Move down) in the goal sheet.

No Google Sheet change: no redeploy needed.

## 0.8.0 — 2026-12-01

Manage goals, share goals with friends, choose which groups each habit counts for, pictures, and a weekly backup.

### Added
- **My goals** (Profile): rename a goal (all its habits follow), pick an emoji, move it ↑/↓ on Today, delete it (its habits move to Personal; Personal can't be deleted). Tap a goal heading on Today to fold it.
- **Share a goal with friends** (Edit goal → Share with friends: All / Choose / None). Friends only see the goals you share with them and those goals' habits; your other habits still count in your total score.
- **A friend's details** show one list grouped by the goals they share with you: each goal card has today's score, a 7-day line graph of its points and **＋ Use this goal**, then its habits (✓ and 🔥). With more than one shared goal, tap a goal card's heading to fold it.
- **Use this goal** copies a friend's goal (its habits) into yours.
- **Share with groups** in the habit form: one switch per group. On = that group sees the habit and it counts on that group's leaderboard. New habits start with every group on; habits from before this update count for every group. The Group tab lists which of your habits count there.
- **Data tab goal picker** next to the title: the graph, numbers and points by habit follow the chosen goal.
- **Pictures**: tap your avatar in Profile (📷) to set a picture; team leaders add a group picture in Manage members. Pictures are cropped square and shrunk to ~96 px.
- **＋ Add friend** on someone in your group (no friend code needed).
- **Weekly backup** of the Sheet into Drive → "Habit Tracker backups", keeping the newest 8 copies (`setupBackups` in Apps Script).
- 11 tests (59 in total).

### Changed
- Goal settings (order, emoji, folded, sharing) are saved in the Sheet, so every phone matches.
- "Show to group" in the habit form is replaced by "Share with groups".

### Fixed
- The group name on the Group tab was small since 0.7.0 (a style meant for goal headings also matched it).

### Google Sheet changes (one update)
New columns: Members `goalMeta`, `photo`; Habits `groups`; Groups `photo`. New actions: `saveGoalMeta`, `setPhoto`, `groupPhoto`; `friendRequest` also takes a group member's id; `state` returns shared goals, per-group scores and pictures.

## 0.7.0 — 2026-11-30

Goals: each habit belongs to a goal, and Today groups habits by goal.

### Added
- **Goal** field in the habit form: tap an existing goal (chips) or type a new one, e.g. "Size S" or "Subuh". Habits without a goal are in **Personal**.
- **Today** groups scheduled habits under a heading per goal, with that goal's score and progress bar (e.g. "🎯 Size S 30 / 50"). If every habit is in Personal, there are no headings, the same as before.
- Profile → My habits shows each habit's goal.
- `backend/Code.gs`: new `goal` column at the end of the Habits tab; habits without one count as Personal.
- 3 tests (49 in total).

### To do once in Google Sheets
Paste the new `Code.gs` into Apps Script, run `setup` (adds the goal column; existing data is kept), then **Deploy → Manage deployments → ✏️ Edit → Version: New version → Deploy**. Until then, goals still work but are kept on each phone only.

## 0.6.0 — 2026-11-30

The app now saves to your Google Sheet. Friends, groups and leaderboards are real, and every phone sees the same data.

### Added
- `config.js` holds the Sheet's web-app link. With a link the app runs in **live mode**; with none (or with `?demo` on the link) it runs in **demo mode** with sample data, as before.
- **Live sign-up**: name, colour, PIN, then your **recovery code** is shown once (you must tick "I've saved it" to continue).
- **Forgot PIN?** on the sign-in screen: name + recovery code + new PIN. Old phones are signed out.
- **Bring your habits?** after sign-up: copy the habits already on this phone to your account, with or without their ticks, or start fresh.
- **Outbox**: ticks and habit edits are saved on the phone at once and sent to the Sheet in order. Offline, they wait (the chip under the date says how many) and are sent when the internet returns, even after closing the app.
- Friend requests by code (with "request sent · waiting" rows), accept/decline, remove friend; create/join/leave/delete groups, rename and remove members (leader only): all through the Sheet.
- The app refreshes from the Sheet when opened, when you come back to it, and every minute while it's open.
- `tests/live.test.mjs`: 8 tests running the real app against the real backend code on a fake Sheet (two phones for friends and groups). `tests/helpers/fake-backend.mjs` shared with the backend tests. 46 tests in total.

### Changed
- Existing tests run in demo mode (`?demo`) so they never touch the real Sheet.
- Service worker version `habits-v0.6.0`; also saves `config.js` for offline use.
- In live mode, "Reset to sample data" and "Delete all" are hidden; adding a group member as a friend needs their friend code.

## 0.5.1 — 2026-11-30

Google Sheets backend, ready to deploy. The app itself doesn't change yet; it connects to the Sheet in the next update.

### Added
- `backend/Code.gs`: Apps Script web app that stores everything in your Google Sheet (tabs: Members, Sessions, Habits, Checkins, Groups, GroupMembers, Friends).
  - Sign-up, sign-in, sign-out, change PIN, and **recovery code** (shown once at sign-up) to set a new PIN if you forget it.
  - `sync` applies the phone's queued changes (add/edit/delete habit, tick/untick) in order, so offline ticks can be sent later.
  - Friends by friend code (request → accept), groups by invite code; only the team leader can rename, remove members or delete; nobody can reset anyone else's PIN.
  - `state` returns everything the app shows in one call; friends and group members only see shared habit names, while private habits still count toward their score.
  - PINs and recovery codes stored only as salted SHA-256 hashes.
- `docs/google-sheets-setup.md`: step-by-step setup guide.
- `tests/backend.test.mjs`: 10 tests that run `Code.gs` against a fake Sheet. 38 tests in total.

## 0.5.0 — 2026-11-30

The app now opens with no internet, and opens faster.

### Added
- `sw.js` service worker. Pages load from the network when online (so updates arrive) and from a saved copy when offline. Icons and the manifest load from the saved copy straight away. Requests to other sites (the GitHub API) are left alone.
- An "📴 Offline · ticks saved on this phone" chip under the date on Today when there's no internet, and a "Back online" message when it returns.
- `tests/offline.test.mjs`: 3 tests run against a local web server (app opens and ticks work offline, icons and the branch page open offline, only the current saved version is kept). 28 tests in total.

### Note
- Everything is still saved on the phone, so there is nothing to sync yet. When Google Sheets is connected, offline ticks will be sent to the Sheet when the internet comes back.
- `sw.js` has a `VERSION` line. Change it whenever the app's files change, so phones drop the old saved copy.

## 0.4.2 — 2026-11-30

### Added
- Team leaders can **delete a group** (Group tab → "Delete this group", with a confirm step). It's removed for every member; everyone keeps their own habits and history. Members still see "Leave this group" instead.
- The Leave confirm now says your habits, streaks and points stay with you; you only stop showing on that group's leaderboard.
- 2 tests (25 in total), including one proving that leaving a group keeps your habits, check-ins and points.

## 0.4.1 — 2026-11-30

### Changed
- Team leaders can no longer reset anyone else's PIN. Only each person can change their own PIN (Profile → Change PIN). Leaders can still rename the group and remove members.
- "Members & PIN resets" is now "Manage members".

## 0.4.0 — 2026-11-30

Accounts, friends, groups and a Profile tab. Prototype: everything is still saved on the phone only, with sample friends and groups, until Google Sheets is connected.

### Added
- **Sign-up and sign-in**: name, colour and a 4-digit PIN, asked once per phone. Easy PINs (1111, 1234) are refused; no limit on wrong tries. Only a salted SHA-256 hash of the PIN is stored.
- **👤 Profile tab** (replaces ✏️ Habits): avatar and name, friend code, total points, best streak, perfect days, 6 achievements, My habits, edit name & colour, change PIN, theme (Auto/Light/Dark), week start (Mon/Sun), backup to a file, sign out.
- **🤝 Friends tab**: friend requests, add by friend code, and one daily-score graph per friend (7 or 30 days) on one shared scale with a dashed average. Tapping a graph moves it to the top with that friend's habits filling the space below.
- **Groups**: create (you become 👑 team leader) or join with an invite code; be in several groups and switch between them. Leaders can rename the group, reset PINs and remove members; members can leave.
- Demo codes: groups `GENG-SUBUH`, `FAMILY-FIT`; friends `AINA-1001`, `HAFIZ-1002`, `SITI-1003`, `MAK-1005`.
- 7 tests (`tests/social.test.mjs`); 23 tests in total.

### Changed
- Bottom bar has 6 tabs: Today · History · Data · Friends · Group · Profile.
- The Group tab shows the chosen group instead of one fixed sample group.

## 0.3.1 — 2026-11-30

### Fixed
- Links in the README used `habit-tracker` (small h). GitHub Pages links are case-sensitive, so the correct site is https://mfaixkhai.github.io/Habit-tracker/ (capital H).
- Branch dashboard header shows the repo name with the right capital.

## 0.3.0 — 2026-11-30

Branch dashboard: see every branch, pull request and test result at one glance.

### Added
- `branches.html`: vertical timeline, oldest at the top and newest at the bottom.
  - `main` is the line on the left; branches split off to the right and join back when merged.
  - Colours: 🟡 waiting for review · 🟣 merged · 🔴 tests failed · ⚪ closed without merging.
  - Header shows whether `main` passes its tests, when the site last went live, and how many pull requests are waiting.
  - Tap a branch to open its pull request. ↻ reloads.
  - Reads live from the GitHub API each time it opens (no login; GitHub allows 60 reads an hour per device, about 15 page opens).
- 4 tests for the dashboard using fake GitHub data (16 tests total).

## 0.2.0 — 2026-11-30

Opens fullscreen like a normal app on phones.

### Changed
- On phones (screen 500px wide or less) and when opened from the home screen, the app fills the whole screen. The mockup phone frame and note only show on a computer.
- Respects the iPhone notch and home bar (safe areas).

### Added
- `manifest.webmanifest`: app name "Habits", fullscreen (`standalone`) mode, colours.
- `icons/`: home-screen icon (orange tick) at 180, 192 and 512 px, plus a maskable version for Android.
- 2 tests: fullscreen layout on a phone-sized screen, and manifest/icons present (12 tests total).
- README shows the live link.

### Fixed
- GitHub test setup updated to `actions/checkout@v5` and `actions/setup-node@v5` (removes the Node.js 20 warning).
- `.gitignore` no longer ignores the icon images.

## 0.1.0 — 2026-11-30

First version: an interactive prototype with sample data, saved in the browser only.

### Screens
- **Today**: tick habits off, daily score vs maximum, streaks, move back to earlier days.
- **History**: monthly grid per habit; tap a past day to tick it on or off.
- **Data**: line chart of daily score (7 / 30 / 90 days), average, best day, total, points by habit.
- **Group**: weekly / monthly leaderboard, today's progress per member, member detail with cheer, rename group. Members are sample data.
- **Habits**: add, edit and delete habits with name, icon, points (Easy 5 / Medium 10 / Hard 20 or any number), days, and "Show to group".

### Data (stored in `localStorage`)
- `habit-proto-v1`: `{ habits: [{id, name, emoji, points, days, created, shared}], log: { "YYYY-MM-DD": { habitId: pointsEarned } } }`
- `habit-proto-gname`: group name.
- Points are stored when a habit is ticked, so changing a habit's points never rewrites past scores.

### Tests
- 10 end-to-end tests (`npm test`) covering every tab.
