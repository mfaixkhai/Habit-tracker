# Project state (updated 1 Dec 2026, v0.7.0 live; v0.8.0 in PR from `goal-manage`)

## Links
| What | Where |
|---|---|
| Live app | https://mfaixkhai.github.io/Habit-tracker/ (`?demo` = sample data, no Sheet) |
| Branch dashboard | https://mfaixkhai.github.io/Habit-tracker/branches.html |
| Repo | https://github.com/mfaixkhai/Habit-tracker (public; GitHub Pages from `main` / root) |
| Google Sheet | "Habit Tracker data" in the owner's personal Google Drive |
| Apps Script web app | the `apiUrl` in `config.js` (deployment version 2 = goals) |
| Sheet setup guide | `docs/google-sheets-setup.md` |

## How it fits together
- **`index.html`** is the whole app (HTML, CSS, JS). Two modes chosen at load: **live** when `config.js` has `apiUrl` and the link has no `?demo`; **demo** otherwise (sample people Aina, Hafiz, Siti, Danial, Mak, Abah, Adik; demo codes `GENG-SUBUH`, `FAMILY-FIT`, `AINA-1001`…). The demo code paths are the base; a `if(LIVE){…}` layer near the end of the main script replaces the functions and button handlers that read or write shared data.
  - Gotcha: a button wired with `$('x').onclick=fn` keeps the old `fn`, so the live layer re-wires those buttons after replacing functions.
  - Gotcha: class names are global; `.check` (habit tick circle) and `.mini` (leaderboard bar) are taken.
- **Live data flow:** your own habits and ticks are saved on the phone first and queued in an **outbox** (`habit-outbox-v1`), sent in order with the `sync` action when online; `state` returns everything the app shows and the app refreshes on open, on return to the app, when back online, and every minute. Accounts, friends and groups need internet.
- **Phone storage keys:** demo `habit-proto-v1`, `habit-proto-social-v1`; live `habit-live-v1`, `habit-live-social-v1` (holds the session token), `habit-outbox-v1`.
- **`backend/Code.gs`:** POST JSON `{action, token?, today?, …}` → `{ok:true,…}` or `{ok:false,error}` (`signedOut:true` = session gone). Actions are listed in the file. Sheet tabs: Members, Sessions, Habits (incl. `goal`), Checkins, Groups, GroupMembers, Friends; all cells are plain text. PINs and recovery codes are salted SHA-256 only. The browser sends `Content-Type: text/plain` so there is no CORS preflight (checked from the github.io origin).
- **`sw.js`** service worker: pages network-first, other files cache-first, other sites untouched.
- **Tests (`npm test`, 49):** `app`, `social`, `offline` (demo mode), `backend` (Code.gs on a fake Sheet), `live` (real app + real Code.gs on the fake Sheet, two phones), `branches` (dashboard with fake GitHub data).

## Decisions already made (don't reopen)
- Sign-in is **name + 4-digit PIN**, remembered per phone. Easy PINs (1111, 1234…) refused. **No limit on wrong tries.**
- **Recovery code** shown once at sign-up is the only way to reset a forgotten PIN. **Nobody can reset anyone else's PIN** (team leaders neither).
- Sign up once, then join groups and add friends. Friend requests by **friend code**, accepted by the other person.
- **Team leader = whoever created the group.** Only the leader renames the group, removes members, deletes the group. Members leave instead; leaving keeps all their habits, ticks and points.
- **Team leaders do not set habits for the group.** Goals are personal.
- Friends tab: one daily-score graph per friend on a **shared y-scale**, one accent colour, **no streak** on the friend rows. Tapping a graph slides it to the top with their habits filling the space below.
- Private habits (Show to group = off) hide the habit name but still count toward the score.
- 6 tabs: Today · History · Data · Friends · Group · Profile.
- Google Sheet lives in the owner's **personal** Google account.

## Operating notes
- **Cloud session network:** this repo has a personal environment **"habit-tracker"** that allows `script.google.com` and `script.googleusercontent.com`. Calls to the real Sheet from a session are read-only checks unless the owner asks otherwise.
- **Side panel has no internet:** the plain `branches.html` can't load there; use the skill's snapshot script. To try live mode in the side panel, build a copy of `index.html` with a pretend Sheet in the page (the earlier "try-live-demo" did this by inlining Code.gs with a fake SpreadsheetApp and overriding `fetch`).
- The `pwa-change-tracking` skill zip was given to the owner to upload to claude.ai; the PostToolUse snapshot hook lives only in a session's machine and is set up per session from that skill.

## Shipping: branch `goal-manage` → PR (v0.8.0)
Everything below is built, tested (59 tests) and in one PR; the owner merges and redeploys `Code.gs` once.
- **My goals**: rename, emoji, order, delete (→ Personal), fold on Today. (Daily target was tried and removed.)
- **Friends see goals, not single habits** ("Demo 1"): Edit goal → Share with friends All / Choose / None. Friend details = one list grouped by shared goals (today's score, 7-day line graph, ＋ Use this goal, fold when 2+ goals); other habits only as "🔒 N other habits".
- **Habit form → Share with groups**: one switch per group (on = sees it + counts on that group's leaderboard). `h.groups` missing = every group (older habits); `[]` = none. In the Sheet: Habits `groups` = '' every / '-' none / ids.
- **Data tab goal picker**, **pictures** (profile; group by leader), **＋ Add friend** from a group, **weekly backup** (keep 8, `setupBackups`).
- Goal settings live in `S.goalMeta` on the phone and Members `goalMeta` in the Sheet; the phone pushes changes (`saveGoalMeta`) and takes the Sheet's copy on refresh unless it has unsent changes.
- Gotcha found: CSS class names are global — `.check`, `.mini` and `.gname` all collided once. Scope new styles under a parent class.

## To-do (owner's priorities first)
| # | Item | Status / open question |
|---|---|---|
| 1 | **Automatic backup** | **Weekly, keep 8** — in the v0.8.0 PR |
| 2 | **Profile and group pictures** | In the v0.8.0 PR |
| 3 | **Add friend from a group member** | In the v0.8.0 PR |
| 4 | **Manage goals** | In the v0.8.0 PR |
| 9 | **Who can see each habit** (friends All/Choose/None, each group on/off) | In the v0.8.0 PR |
| 10 | **Assign a habit to group leaderboards** | In the v0.8.0 PR |
| 11 | **Goal sharing**: A (show a goal to chosen friends) + B (use a friend's goal) | In the v0.8.0 PR |
| 5–7 | Daily reminder notification, weekly group summary, monthly report | Ideas, not requested yet |

Items 2, 3, 9 and 10 all change `backend/Code.gs`: ship them together so the owner redeploys once.
