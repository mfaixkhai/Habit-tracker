# Changelog

Every change to the app is listed here, newest first.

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
