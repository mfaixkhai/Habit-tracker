# Changelog

Every change to the app is listed here, newest first.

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
