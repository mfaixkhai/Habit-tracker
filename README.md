# Habit-tracker

Simple project during my internship at EEW.

A phone-first habit tracker with points per habit, history, a daily-score chart and a group leaderboard.

> **Status:** live. Data is saved to the owner's Google Sheet. Add `?demo` to the link to try it with sample data instead.

## Use it
**Live app:** https://mfaixkhai.github.io/Habit-tracker/

On your phone, open the link and choose **Add to Home Screen** (iPhone: Share button; Android: ⋮ menu). It then opens fullscreen like a normal app.

## Data (Google Sheets)
The app saves to a Google Sheet you own; its link is in `config.js` (empty = demo mode, or add `?demo` to the app's link). Setup guide: [docs/google-sheets-setup.md](docs/google-sheets-setup.md). Backend code: `backend/Code.gs`.

## How changes are tracked
- **Branch dashboard:** https://mfaixkhai.github.io/Habit-tracker/branches.html shows every branch, pull request and test result as one vertical timeline.
- Every change goes in as a **pull request**, using the template in `.github/pull_request_template.md`: what changed, functions changed, interface/data changes, tests.
- **Tests run automatically on GitHub** for every pull request and every push to `main`. See the ✅ or ❌ on the pull request, or the *Actions* tab.
- `CHANGELOG.md` keeps the full history in plain words.

## Run the tests yourself (optional)
```bash
npm install
npx playwright install chromium
npm test
```
