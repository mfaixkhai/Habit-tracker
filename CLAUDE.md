# Habit Tracker — working notes for Claude

A phone-first habit-tracker PWA (single `index.html`) hosted on GitHub Pages, saving to the owner's Google Sheet through an Apps Script web app (`backend/Code.gs`). Live: https://mfaixkhai.github.io/Habit-tracker/ (capital H: Pages paths are case-sensitive).

**Before starting work, read [`docs/PROJECT-STATE.md`](docs/PROJECT-STATE.md)**: decisions already made, how the pieces fit, operating steps, and the to-do list with its open questions.

## The owner
- Writes in Malay, English or a mix; answer in the language of their message. Plain words, no jargon, short sections, tables when comparing options.
- Not a programmer and uses a company PC (cannot install anything). Everything they do happens in a browser or on their iPhone. Give click-by-click steps.
- Decides product questions themselves: when a choice changes what gets built, ask one clear question with a recommendation, then build.

## How every change ships
Follow the `pwa-change-tracking` skill (branch → PR → tests → changelog → branch dashboard). Repo-specific parts:
- `npm test` must pass. Tests open the app with `?demo` or answer `script.google.com` with the fake Sheet in `tests/helpers/fake-backend.mjs`; a test never reaches the real Sheet.
- PR body uses the template headings, and the owner merges.
- Bump `VERSION` in `sw.js` whenever app files change, plus `package.json` version, the `Habits vX` text in `index.html`, and a `CHANGELOG.md` entry.
- A change to `backend/Code.gs` only takes effect after the owner pastes it into Apps Script, runs `setup` (if columns changed), and does **Deploy → Manage deployments → ✏️ Edit → Version: New version → Deploy** (never "New deployment", which changes the link). Spell these steps out in the PR and the reply; batch backend changes so they redeploy once.
- After the owner says "done" to a merge: confirm the merge, wait for `Tests` and `pages build and deployment` to succeed on the merge commit, sync `main`, then show the branch dashboard snapshot.
- "show branches" / "show branch": run the skill's `branches-snapshot.sh --now` and send the file to the side panel.
