# Habit-tracker

Simple project during my internship at EEW.

A phone-first habit tracker with points per habit, history, a daily-score chart and a group leaderboard.

> **Status:** prototype. All data is sample data kept in your browser. Saving to a shared store (Google Sheets) is the next step.

## Use it
**Live app:** https://mfaixkhai.github.io/Habit-tracker/

On your phone, open the link and choose **Add to Home Screen** (iPhone: Share button; Android: ⋮ menu). It then opens fullscreen like a normal app.

## Data (Google Sheets)
The app can save to a Google Sheet you own. Setup guide: [docs/google-sheets-setup.md](docs/google-sheets-setup.md). Backend code: `backend/Code.gs`.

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
