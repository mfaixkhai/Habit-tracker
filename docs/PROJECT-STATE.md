# Project state (updated 1 Dec 2026, v0.7.0 live; branch `goal-manage` in progress)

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

## In progress: branch `goal-manage` (no PR yet)
Built and approved in a side-panel demo; saved on the branch. Works in the app today with settings kept **on the phone only**.
- **Manage goals** (Profile → My goals → ✎): rename (all its habits follow), emoji per goal, ↑/↓ order on Today, delete (habits move to Personal; Personal can't be deleted). Tap a goal heading on Today to fold it. **Daily target was tried and removed at the owner's request.**
- **Share with** (habit form, replaces "Show to group"): ~~Friends All / Choose / None (`h.friends`)~~ (being removed, see follow-up decisions) and **one switch per group** (`h.groups` = [group ids]; on = that group sees it **and** it counts on that group's leaderboard). New habits start with every group on; habits from before this change (no `groups` field) count for every group. Group tab shows "Your habits counted here: …".
- **Data tab goal picker** next to the title: graph, tiles and Points by habit follow the chosen goal.
- **Goal sharing (A)**: Edit goal → Share with friends All / Choose / None (`S.goalMeta.meta[goal].share`).
- **Use a friend's goal (B)**: in a friend's detail sheet, "Goals X shares with you" cards with today's progress and **＋ Use this goal**, which copies its habits into your goal of the same name (skipping habits you already have by name).
- Goal settings live in `S.goalMeta = {order:[names], meta:{name:{emoji, collapsed, share}}}`.

**Owner's follow-up decisions (build these on the branch):**
- **Friends see goals, not single habits.** Remove the Friends part (All/Choose/None) from the habit form's Share with; keep only the per-group switches there. Friend sharing is set only in **Edit goal → Share with friends** (All / Choose / None).
- A friend sees: your daily-score graph (all habits, as now) + the goals shared with them and those goals' habits. Habits in goals not shared with them are hidden, but their points still count in the graph total (like private habits today).
- In a friend's detail sheet, **one list grouped by goal** (no separate "Shared habits" list, so no habit appears twice): a heading per goal they share with you (progress + ＋ Use this goal), each habit with ✓/○ and 🔥 streak; "🔒 N private habits" for the rest.

**Chosen: Demo 1 ("share by goal only").** The code supports both designs through `window.SHARE_PER_HABIT` (unset = Demo 1); when finishing the branch, **remove the per-habit Friends row and the `SHARE_PER_HABIT` switch**, keeping Demo 1's behaviour. Also built for Demo 1:
- In a friend's details, each shared goal is a card with **today's score, a 7-day line graph of that goal's daily points (dashed average, "avg N pts/day")** and ＋ Use this goal, followed by its habits.
- When a friend shares **more than one goal**, tapping a goal card's heading **folds** it ("3 habits hidden · avg N pts/day · tap to show"); with one goal there's no fold. Folding is remembered only while the sheet is open.
- Real friends' per-goal daily points must come from `state` (the demo makes them up).

**Left to finish this branch** (one `Code.gs` update so the owner redeploys once):
1. Store in the Sheet: `goalMeta` per member (order, emoji, share), and per habit `friends` and `groups`. `state` must only reveal a habit/goal to a friend allowed by those settings, and group scores must count only habits switched on for that group. Real friends' shared goals come from `state` (demo uses sample `goals` on MEMBERS).
2. Include to-do #2 (pictures) and #3 (add friend from a group) in the same `Code.gs` update.
3. Update the 3 failing tests: two read goal heading text (headings now start with ▾ and the goal emoji), one ("private habit is marked as private") uses the old Show-to-group switch, which Demo 1 replaces with goal sharing, and add tests for all of the above (demo + backend + live).
4. Changelog, version bump, PR with the redeploy steps.

## To-do (owner's priorities first)
| # | Item | Status / open question |
|---|---|---|
| 1 | **Automatic backup** of the Sheet into a "Habit Tracker backups" folder (Apps Script time trigger, keep the last N copies) | Owner to choose **daily** (keep 14, recommended) or **weekly** (keep 8) |
| 2 | **Profile and group pictures** (photo from phone, shrunk to ~10 KB, stored in the Sheet; only the leader changes the group picture) | **Agreed**, not started; ship with `goal-manage` |
| 3 | **Add friend straight from a group member** (backend `friendRequest` by member id) | **Agreed**; ship with `goal-manage` |
| 4 | **Manage goals** | Built on `goal-manage` (see above) |
| 9 | **Who can see each habit** (friends All/Choose/None, each group on/off) | Built on `goal-manage` |
| 10 | **Assign a habit to group leaderboards** | Built on `goal-manage`: one switch per group = sees it + counts; on for no group = counts for no group |
| 11 | **Goal sharing**: A (show a goal to chosen friends) + B (use a friend's goal) | Built on `goal-manage`. C "buddy goal" (do a goal together) was proposed and not chosen |
| 5–7 | Daily reminder notification, weekly group summary, monthly report | Ideas, not requested yet |

Items 2, 3, 9 and 10 all change `backend/Code.gs`: ship them together so the owner redeploys once.
