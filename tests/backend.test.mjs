// Runs backend/Code.gs (the Apps Script) in Node against a fake Google Sheet,
// so the server rules are tested without a real Google account.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { makeBackend } from './helpers/fake-backend.mjs';

const TODAY = '2026-11-30'; // a Monday
let api, sheets;
beforeEach(() => { ({ call: api, sheets } = makeBackend()); });
const signup = (name, pin = '2580') => api({ action: 'signup', name, pin, color: '#2f7fd1', today: TODAY });
const habit = (id, extra = {}) => ({ op: 'saveHabit', habit: { id, name: 'Read', emoji: '📖', points: 10, days: [0, 1, 2, 3, 4, 5, 6], created: '2026-11-01', shared: true, ...extra } });

test('setup creates every tab with its header row', () => {
  assert.deepEqual(Object.keys(sheets).sort(), ['Checkins', 'Friends', 'GroupMembers', 'Groups', 'Habits', 'Members', 'Sessions']);
  assert.deepEqual(sheets.Members.rows[0], ['id', 'name', 'color', 'salt', 'pinHash', 'recoveryHash', 'code', 'joined', 'goalMeta', 'photo']);
});

test('sign-up checks the name and PIN, stores only hashes, and gives a recovery code', () => {
  assert.equal(signup('F').error, 'Name needs at least 2 letters.');
  assert.equal(signup('Faiq', '1234').error, 'Too easy to guess. Try another.');
  const r = signup('Faiq');
  assert.ok(r.ok && r.token && /^[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(r.recoveryCode));
  assert.match(r.me.code, /^FAIQ-\d{4}$/);
  assert.equal(signup('faiq').error, 'That name is taken. Add a letter or your surname.');
  const row = sheets.Members.rows[1].join('|');
  assert.ok(!row.includes('2580') && !row.includes(r.recoveryCode), 'PIN and recovery code never stored in plain text');
});

test('sign-in: wrong PIN refused (no limit), right PIN works, actions need a valid token', () => {
  signup('Faiq');
  for (let i = 0; i < 8; i++) assert.equal(api({ action: 'signin', name: 'Faiq', pin: '9999' }).error, 'Wrong PIN. Try again.');
  const r = api({ action: 'signin', name: 'faiq', pin: '2580' });
  assert.ok(r.ok && r.token);
  assert.equal(api({ action: 'state', token: 'nope' }).signedOut, true);
  assert.equal(api({ action: 'state', token: r.token, today: TODAY }).me.name, 'Faiq');
});

test('recovery code sets a new PIN and signs out old phones; change PIN needs the old one', () => {
  const s = signup('Faiq');
  assert.equal(api({ action: 'recover', name: 'Faiq', recoveryCode: 'AAAA-AAAA', newPin: '3691' }).error, 'Name or recovery code is wrong.');
  const r = api({ action: 'recover', name: 'Faiq', recoveryCode: s.recoveryCode.toLowerCase(), newPin: '3691' });
  assert.ok(r.ok);
  assert.equal(api({ action: 'state', token: s.token }).signedOut, true, 'old session ended');
  assert.ok(api({ action: 'signin', name: 'Faiq', pin: '3691' }).ok);
  assert.equal(api({ action: 'changePin', token: r.token, oldPin: '0000', newPin: '1470' }).error, 'Current PIN is wrong.');
  assert.ok(api({ action: 'changePin', token: r.token, oldPin: '3691', newPin: '1470' }).ok);
});

test('habits and ticks sync in order, and come back in state', () => {
  const { token } = signup('Faiq');
  const res = api({ action: 'sync', token, today: TODAY, ops: [
    habit('h1'), habit('h2', { name: 'Gym', points: 20, days: [1, 3] }),
    { op: 'tick', date: TODAY, habitId: 'h1', points: 10 }, { op: 'tick', date: TODAY, habitId: 'h1', points: 10 },
    { op: 'tick', date: TODAY, habitId: 'h2', points: 20 }, { op: 'untick', date: TODAY, habitId: 'h2' },
    { op: 'tick', date: '2026-11-29', habitId: 'h1', points: 10 },
  ] });
  assert.equal(res.applied, 7);
  const st = api({ action: 'state', token, today: TODAY });
  assert.deepEqual(st.habits.map(h => [h.id, h.points, h.days.join('')]), [['h1', 10, '0123456'], ['h2', 20, '13']]);
  assert.deepEqual(st.log, { [TODAY]: { h1: 10 }, '2026-11-29': { h1: 10 } }, 'double tick stored once, untick removed');
  api({ action: 'sync', token, ops: [{ op: 'deleteHabit', id: 'h1' }] });
  const st2 = api({ action: 'state', token, today: TODAY });
  assert.deepEqual(st2.habits.map(h => h.id), ['h2']);
  assert.deepEqual(st2.log, {}, 'deleting a habit removes its check-ins');
});

test("you can't touch someone else's habits", () => {
  const a = signup('Aina'), b = signup('Hafiz');
  api({ action: 'sync', token: a.token, ops: [habit('h1')] });
  const r = api({ action: 'sync', token: b.token, ops: [habit('h1', { name: 'Hacked' }), { op: 'tick', date: TODAY, habitId: 'h1' }, { op: 'deleteHabit', id: 'h1' }] });
  assert.equal(r.applied, 0);
  assert.equal(api({ action: 'state', token: a.token, today: TODAY }).habits[0].name, 'Read');
});

test('friends: request by code, accept, see shared goals only, unfriend', () => {
  const a = signup('Aina'), b = signup('Hafiz');
  api({ action: 'saveGoalMeta', token: b.token, goalMeta: { order: [], meta: { Personal: { emoji: '💪', share: 'all' } } } });
  api({ action: 'sync', token: b.token, today: TODAY, ops: [habit('g1', { name: 'Gym', points: 20 }), habit('p1', { name: 'Secret', goal: 'Private stuff' }),
    { op: 'tick', date: TODAY, habitId: 'g1', points: 20 }, { op: 'tick', date: TODAY, habitId: 'p1', points: 10 }] });
  assert.equal(api({ action: 'friendRequest', token: a.token, code: a.me.code }).error, "That's your own code.");
  assert.equal(api({ action: 'friendRequest', token: a.token, code: 'NOPE-0000' }).error, 'No one has that code. Check the spelling.');
  assert.equal(api({ action: 'friendRequest', token: a.token, code: b.me.code.toLowerCase() }).sent, true);
  assert.deepEqual(api({ action: 'state', token: b.token, today: TODAY }).requests, [a.me.id]);
  assert.ok(api({ action: 'friendRespond', token: b.token, fromId: a.me.id, accept: true }).ok);
  const st = api({ action: 'state', token: a.token, today: TODAY });
  assert.deepEqual(st.friends, [b.me.id]);
  const hafiz = st.people[b.me.id];
  assert.deepEqual(hafiz.goals.map(g => [g.name, g.emoji, g.habits.map(h => [h.name, h.done])]), [['Personal', '💪', [['Gym', true]]]], 'only the shared goal is visible');
  assert.deepEqual(hafiz.goals[0].scores, { [TODAY]: 20 });
  assert.equal(hafiz.private, 1);
  assert.deepEqual(hafiz.today, { score: 30, max: 30 }, 'habits outside shared goals still count toward the score');
  assert.equal(api({ action: 'friendRequest', token: a.token, code: b.me.code }).error, 'Hafiz is already your friend.');
  api({ action: 'unfriend', token: a.token, id: b.me.id });
  assert.deepEqual(api({ action: 'state', token: a.token, today: TODAY }).friends, []);
});

test('groups: create, join, leader-only rename/remove/delete, leaving keeps habits', () => {
  const lead = signup('Faiq'), m1 = signup('Aina'), m2 = signup('Hafiz');
  const { group } = api({ action: 'groupCreate', token: lead.token, name: 'Geng Subuh', today: TODAY });
  assert.match(group.code, /^GENGSUBU-\d{3}$/);
  assert.equal(api({ action: 'groupJoin', token: m1.token, code: 'NOPE' }).error, 'No group with that code. Check with your team leader.');
  assert.ok(api({ action: 'groupJoin', token: m1.token, code: group.code.toLowerCase() }).ok);
  assert.ok(api({ action: 'groupJoin', token: m2.token, code: group.code }).ok);
  assert.equal(api({ action: 'groupJoin', token: m2.token, code: group.code }).error, "You're already in this group.");

  const st = api({ action: 'state', token: lead.token, today: TODAY });
  assert.equal(st.groups[0].leader, true);
  assert.deepEqual(st.groups[0].members.sort(), [m1.me.id, m2.me.id].sort());
  assert.ok(st.people[m1.me.id], 'group members are visible');

  assert.equal(api({ action: 'groupRename', token: m1.token, groupId: group.id, name: 'Mine' }).error, 'Only the team leader can do that.');
  assert.equal(api({ action: 'groupRemove', token: m1.token, groupId: group.id, memberId: m2.me.id }).error, 'Only the team leader can do that.');
  assert.equal(api({ action: 'groupDelete', token: m1.token, groupId: group.id }).error, 'Only the team leader can do that.');
  assert.ok(api({ action: 'groupRename', token: lead.token, groupId: group.id, name: 'Hottie Slay' }).ok);
  assert.ok(api({ action: 'groupRemove', token: lead.token, groupId: group.id, memberId: m2.me.id }).ok);
  assert.equal(api({ action: 'state', token: m2.token, today: TODAY }).groups.length, 0);

  api({ action: 'sync', token: m1.token, ops: [habit('a1'), { op: 'tick', date: TODAY, habitId: 'a1', points: 10 }] });
  assert.ok(api({ action: 'groupLeave', token: m1.token, groupId: group.id }).ok);
  const after = api({ action: 'state', token: m1.token, today: TODAY });
  assert.equal(after.groups.length, 0);
  assert.equal(after.habits.length, 1, 'habits kept after leaving');
  assert.deepEqual(after.log[TODAY], { a1: 10 }, 'check-ins kept after leaving');

  assert.equal(api({ action: 'groupLeave', token: lead.token, groupId: group.id }).error, 'Team leaders delete the group instead of leaving it.');
  assert.ok(api({ action: 'groupDelete', token: lead.token, groupId: group.id }).ok);
  assert.equal(api({ action: 'state', token: lead.token, today: TODAY }).groups.length, 0);
});

test('there is no action for resetting someone else\'s PIN', () => {
  const lead = signup('Faiq');
  for (const action of ['resetPin', 'groupResetPin', 'adminResetPin'])
    assert.equal(api({ action, token: lead.token }).error, 'Unknown action.');
});

test('streaks skip days a habit is not scheduled', () => {
  const a = signup('Aina'), b = signup('Hafiz');
  api({ action: 'friendRequest', token: a.token, code: b.me.code });
  api({ action: 'friendRespond', token: b.token, fromId: a.me.id, accept: true });
  api({ action: 'saveGoalMeta', token: b.token, goalMeta: { meta: { Personal: { share: 'all' } } } });
  // Gym on Mon/Wed/Sat. TODAY is Monday 30 Nov; done Mon 30, Sat 28, Wed 25 → streak 3 (Sun/Thu/Fri don't count)
  api({ action: 'sync', token: b.token, ops: [habit('g1', { name: 'Gym', days: [1, 3, 6] }),
    ...['2026-11-30', '2026-11-28', '2026-11-25'].map(date => ({ op: 'tick', date, habitId: 'g1', points: 10 }))] });
  assert.equal(api({ action: 'state', token: a.token, today: TODAY }).people[b.me.id].goals[0].habits[0].streak, 3);
});

test('habits keep their goal; no goal means "Personal"', () => {
  const { token } = signup('Faiq');
  api({ action: 'sync', token, ops: [habit('h1', { goal: 'Size S' }), habit('h2')] });
  const st = api({ action: 'state', token, today: TODAY });
  assert.deepEqual(st.habits.map(h => [h.id, h.goal]), [['h1', 'Size S'], ['h2', 'Personal']]);
  assert.equal(sheets.Habits.rows[0][8], 'goal', 'setup adds the goal column');
});

test('goal settings are saved, cleaned, and decide which friends see a goal', () => {
  const a = signup('Aina'), b = signup('Hafiz'), c = signup('Siti');
  for (const x of [b, c]) { api({ action: 'friendRequest', token: a.token, code: x.me.code }); api({ action: 'friendRespond', token: x.token, fromId: a.me.id, accept: true }); }
  const r = api({ action: 'saveGoalMeta', token: a.token, goalMeta: { order: ['Size S', 'Subuh'], meta: {
    'Size S': { emoji: '💪', collapsed: true, share: [b.me.id], junk: 1 }, Subuh: { emoji: '🌙', share: 'everyone?' } } } });
  assert.deepEqual(r.goalMeta.meta['Size S'], { emoji: '💪', collapsed: true, share: [b.me.id] });
  assert.equal(r.goalMeta.meta.Subuh.share, 'none', 'unknown share values become none');
  api({ action: 'sync', token: a.token, ops: [habit('k', { name: 'Kettlebell', goal: 'Size S' }), habit('z', { name: 'Zikir', goal: 'Subuh' })] });
  assert.deepEqual(api({ action: 'state', token: a.token }).me.goalMeta.order, ['Size S', 'Subuh'], 'comes back to every phone');
  assert.deepEqual(api({ action: 'state', token: b.token, today: TODAY }).people[a.me.id].goals.map(g => g.name), ['Size S'], 'chosen friend sees it');
  assert.deepEqual(api({ action: 'state', token: c.token, today: TODAY }).people[a.me.id].goals, [], 'other friends do not');
});

test('habits count only on the group leaderboards they are switched on for', () => {
  const lead = signup('Faiq'), m = signup('Aina');
  const g1 = api({ action: 'groupCreate', token: lead.token, name: 'Size S' }).group, g2 = api({ action: 'groupCreate', token: lead.token, name: 'Subuh' }).group;
  api({ action: 'groupJoin', token: m.token, code: g1.code }); api({ action: 'groupJoin', token: m.token, code: g2.code });
  api({ action: 'sync', token: m.token, today: TODAY, ops: [
    habit('k', { name: 'Kettlebell', points: 20, groups: [g1.id] }), habit('z', { name: 'Zikir', points: 5, groups: [g2.id] }),
    habit('n', { name: 'Nothing', points: 7, groups: [] }), habit('old', { name: 'Old habit', points: 1 }),
    ...['k', 'z', 'n', 'old'].map(id => ({ op: 'tick', date: TODAY, habitId: id }))] });
  const mine = api({ action: 'state', token: m.token, today: TODAY }).habits;
  assert.deepEqual(mine.map(h => [h.id, h.groups]), [['k', [g1.id]], ['z', [g2.id]], ['n', []], ['old', undefined]]);
  const p = api({ action: 'state', token: lead.token, today: TODAY }).people[m.me.id];
  assert.deepEqual(p.groupScores[g1.id], { scores: { [TODAY]: 21 }, max: 21 }, 'Kettlebell + the old habit (counts everywhere)');
  assert.deepEqual(p.groupScores[g2.id], { scores: { [TODAY]: 6 }, max: 6 }, 'Zikir + the old habit');
  assert.equal(p.today.score, 33, 'total still counts everything');
});

test('pictures: your own any time, a group picture only by its leader; size is checked', () => {
  const lead = signup('Faiq'), m = signup('Aina');
  const g = api({ action: 'groupCreate', token: lead.token, name: 'Geng' }).group;
  api({ action: 'groupJoin', token: m.token, code: g.code });
  const pic = 'data:image/jpeg;base64,' + 'A'.repeat(800);
  assert.ok(api({ action: 'setPhoto', token: m.token, photo: pic }).ok);
  assert.equal(api({ action: 'setPhoto', token: m.token, photo: 'javascript:alert(1)' }).error, 'That picture is too big or not a picture. Try another one.');
  assert.equal(api({ action: 'setPhoto', token: m.token, photo: 'data:image/jpeg;base64,' + 'A'.repeat(50000) }).error, 'That picture is too big or not a picture. Try another one.');
  assert.equal(api({ action: 'groupPhoto', token: m.token, groupId: g.id, photo: pic }).error, 'Only the team leader can do that.');
  assert.ok(api({ action: 'groupPhoto', token: lead.token, groupId: g.id, photo: pic }).ok);
  const st = api({ action: 'state', token: lead.token, today: TODAY });
  assert.equal(st.groups[0].photo, pic);
  assert.equal(st.people[m.me.id].photo, pic);
});

test('add friend from a group works only for people in your groups', () => {
  const a = signup('Aina'), b = signup('Hafiz'), stranger = signup('Zed');
  const g = api({ action: 'groupCreate', token: a.token, name: 'Geng' }).group;
  api({ action: 'groupJoin', token: b.token, code: g.code });
  assert.equal(api({ action: 'friendRequest', token: a.token, id: stranger.me.id }).error, 'You can only add people from your groups this way. Use their friend code instead.');
  assert.equal(api({ action: 'friendRequest', token: a.token, id: b.me.id }).sent, true);
  assert.deepEqual(api({ action: 'state', token: b.token, today: TODAY }).requests, [a.me.id]);
});

test('weekly backup copies the Sheet into its folder and keeps the newest 8', () => {
  const { ctx } = makeBackend();
  const files = [];
  let triggers = [];
  const folder = { getFiles: () => { let i = 0; const live = files.filter(f => !f.trashed); return { hasNext: () => i < live.length, next: () => live[i++] }; } };
  ctx.DriveApp = {
    getFoldersByName: () => ({ hasNext: () => false }), createFolder: () => folder,
    getFileById: () => ({ makeCopy: (name) => files.push({ name, created: files.length, trashed: false, getDateCreated() { return this.created; }, setTrashed(v) { this.trashed = v; } }) }),
  };
  ctx.ScriptApp = { WeekDay: { SUNDAY: 'SUNDAY' }, getProjectTriggers: () => triggers, deleteTrigger() {},
    newTrigger: fn => { const t = { fn, timeBased: () => t, everyWeeks: () => t, onWeekDay: () => t, atHour: () => t, create: () => triggers.push(t) }; return t; } };
  ctx.SpreadsheetApp.getActive().getId = () => 'sheet'; ctx.SpreadsheetApp.getActive().getName = () => 'Habit Tracker data';
  ctx.setupBackups();
  assert.equal(triggers.length, 1, 'a weekly trigger is set');
  for (let i = 0; i < 10; i++) ctx.backupWeekly();
  assert.equal(files.length, 11);
  assert.equal(files.filter(f => !f.trashed).length, 8, 'older copies go to the bin');
});
