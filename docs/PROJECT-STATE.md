# Project state (updated 1 Dec 2026, v0.8.3 live)

## Links
| What | Where |
|---|---|
| Live app | https://mfaixkhai.github.io/Habit-tracker/ (`?demo` = sample data, no Sheet) |
| Branch dashboard | https://mfaixkhai.github.io/Habit-tracker/branches.html |
| Repo | https://github.com/mfaixkhai/Habit-tracker (public; GitHub Pages from `main` / root) |
| Google Sheet | "Habit Tracker data" in the owner's personal Google Drive |
| Apps Script web app | the `apiUrl` in `config.js` (deployment version 3 = v0.8.0 script) |
| Backups | Drive → "Habit Tracker backups" (owner moved it into a "CLAUDE Project" folder; the script finds it by name, so it must keep that name) |
| Sheet setup guide | `docs/google-sheets-setup.md` |

## How it fits together
- **`index.html`** is the whole app (HTML, CSS, JS). Two modes chosen at load: **live** when `config.js` has `apiUrl` and the link has no `?demo`; **demo** otherwise (sample people Aina, Hafiz, Siti, Danial, Mak, Abah, Adik; Aina/Hafiz/Siti have sample shared goals; demo codes `GENG-SUBUH`, `FAMILY-FIT`, `AINA-1001`…). The demo code paths are the base; a `if(LIVE){…}` layer near the end of the main script replaces the functions and button handlers that read or write shared data.
  - Gotcha: a button wired with `$('x').onclick=fn` keeps the old `fn`, so the live layer re-wires those buttons after replacing functions.
  - Gotcha: CSS class names are global — `.check`, `.mini` and `.gname` all collided once. Scope new styles under a parent class.
- **Live data flow:** your own habits and ticks are saved on the phone first and queued in an **outbox** (`habit-outbox-v1`), sent in order with `sync` when online. Goal settings go with `saveGoalMeta` (phone keeps a dirty flag until sent). `state` returns everything the app shows; the app refreshes on open, on return to the app, when back online, and every minute. Accounts, friends, groups and pictures need internet.
- **Phone storage keys:** demo `habit-proto-v1`, `habit-proto-social-v1`; live `habit-live-v1`, `habit-live-social-v1` (holds the session token), `habit-outbox-v1`.
- **Data shapes:** habit `{id,name,emoji,points,days,created,shared,goal,groups}` (`groups` missing = every group, `[]` = none). Goal settings `S.goalMeta = {order:[names], meta:{name:{emoji, collapsed, share:'all'|'none'|[friend ids]}}}`; a goal can exist with no habits.
- **`backend/Code.gs`:** POST JSON `{action, token?, today?, …}` → `{ok:true,…}` or `{ok:false,error}` (`signedOut:true` = session gone). Tabs: Members (+`goalMeta`, `photo`), Sessions, Habits (+`goal`, `groups`: '' every / '-' none / ids), Checkins, Groups (+`photo`), GroupMembers, Friends; all cells plain text. `state` gives friends only their **shared goals**, per-group scores (`groupScores`) and pictures. PINs and recovery codes are salted SHA-256 only. `setupBackups` / `backupWeekly` copy the Sheet weekly (Sunday ~3am, keep 8). The browser sends `Content-Type: text/plain`, so there is no CORS preflight.
- **`sw.js`** service worker: pages network-first, other files cache-first, other sites untouched.
- **Tests (`npm test`, 62):** `app`, `social`, `offline` (demo mode), `backend` (Code.gs on a fake Sheet, incl. backup with a fake Drive), `live` (real app + real Code.gs on the fake Sheet, two phones), `branches` (dashboard with fake GitHub data).

## What the app does now (v0.8.3)
- **Today** grouped by goal (▾/▸ fold, goal emoji); **History**; **Data** with a goal picker; **Friends** (graph per friend, shared y-scale); **Group** (leaderboard counting only habits switched on for that group, group picture); **Profile**.
- **Goals:** Profile → My goals → **＋ Create** (name, emoji, Share with friends, **Habits in this goal** switches) or tap a goal to edit / delete (habits go to Personal; Personal can't be deleted). **＋ New habit in this goal**. New goals sit before Personal. The habit form picks a goal from **chips only**, with a **＋** chip that opens New goal and comes back with it picked.
- **Sharing:** friends see only **goals you share** (Edit goal → All / Choose / None), as goal cards with today's score, a 7-day line graph, ＋ Use this goal, and folding when 2+ goals. Groups: each habit has **Share with groups** switches, also settable from **Profile → Groups → tap a group → Your habits in this group** (or Group tab → Edit).
- **Pictures:** profile (tap avatar 📷), group (leader, in Manage members); ~96 px JPEG.
- **＋ Add friend** on a group member; friend codes otherwise.

## Decisions already made (don't reopen)
- Sign-in is **name + 4-digit PIN**, remembered per phone. Easy PINs (1111, 1234…) refused. **No limit on wrong tries.**
- **Recovery code** shown once at sign-up is the only way to reset a forgotten PIN. **Nobody can reset anyone else's PIN** (team leaders neither).
- Sign up once, then join groups and add friends.
- **Team leader = whoever created the group.** Only the leader renames, removes members, deletes the group, sets the group picture. Members leave instead; leaving keeps their habits, ticks and points.
- **Team leaders do not set habits for the group.** Goals are personal.
- **Friends see goals, not single habits** (chosen over per-habit friend sharing, which was built in a demo and discarded). Habits outside shared goals still count in the total score.
- A group switch on a habit means **both** "the group sees it" and "it counts on that group's leaderboard". New habits start with every group on; habits from before 0.8.0 count for every group.
- Goals have **no daily target** and **no manual ordering** (both tried and removed at the owner's request).
- Friends tab: shared y-scale, one accent colour, **no streak** on friend rows.
- Backup is **weekly, keep 8**.
- 6 tabs: Today · History · Data · Friends · Group · Profile.
- Google Sheet lives in the owner's **personal** Google account.

## Operating notes
- **Cloud session network:** this repo has a personal environment **"habit-tracker"** that allows `script.google.com` and `script.googleusercontent.com`. Calls to the real Sheet from a session are read-only checks unless the owner asks otherwise (e.g. sending an action with a fake token: a known action answers "Please sign in again", an unknown one "Unknown action" — handy to tell whether a new script version is deployed).
- **Side panel has no internet:** the plain `branches.html` can't load there; use the skill's snapshot script. To preview live mode in the side panel, build a copy of `index.html` with a pretend Sheet in the page (inline Code.gs with a fake SpreadsheetApp and override `fetch`). For demo previews, replace `<script src="config.js">` with `window.HABITS_CONFIG={apiUrl:''}` and seed `localStorage`.
- The `pwa-change-tracking` skill is uploaded to the owner's claude.ai account (synced into sessions). The side-panel snapshot hook is per session; set it up from that skill.

## To-do
| # | Idea | Status |
|---|---|---|
| 1 | **Daily reminder** notification (e.g. 9pm if nothing ticked) | Idea. Needs Web Push (a sender/server and the owner's consent per phone): a bigger job |
| 2 | **Weekly group summary** ("🏆 Aina won this week") | Idea. Could be an in-app card each Monday, no notifications |
| 3 | **Monthly report** (points, streaks, goals) | Idea |
