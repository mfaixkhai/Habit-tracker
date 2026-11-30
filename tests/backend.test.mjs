// Runs backend/Code.gs (the Apps Script) in Node against a fake Google Sheet,
// so the server rules are tested without a real Google account.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const CODE = fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'backend', 'Code.gs'), 'utf8');

/* ---- a small stand-in for SpreadsheetApp: cells hold strings, like a sheet formatted as plain text ---- */
class FakeSheet {
  constructor(name) { this.name = name; this.rows = []; }
  getLastRow() { return this.rows.length; }
  getMaxRows() { return 1000; }
  setFrozenRows() {}
  appendRow(values) { this.rows.push(values.map(String)); }
  deleteRow(r) { this.rows.splice(r - 1, 1); }
  getRange(r, c, nr = 1, nc = 1) {
    const sh = this;
    const range = {
      setNumberFormat() { return range; },
      setFontWeight() { return range; },
      setValue(v) { while (sh.rows.length < r) sh.rows.push([]); sh.rows[r - 1][c - 1] = String(v); return range; },
      setValues(vals) { vals.forEach((row, i) => row.forEach((v, j) => { while (sh.rows.length < r + i) sh.rows.push([]); sh.rows[r - 1 + i][c - 1 + j] = String(v); })); return range; },
      getValues() { return Array.from({ length: nr }, (_, i) => Array.from({ length: nc }, (_, j) => (sh.rows[r - 1 + i] || [])[c - 1 + j] ?? '')); },
    };
    return range;
  }
}
function makeBackend() {
  const sheets = {};
  const ss = {
    getSheetByName: n => sheets[n] || null,
    insertSheet: n => (sheets[n] = new FakeSheet(n)),
  };
  const ctx = {
    SpreadsheetApp: { getActive: () => ss },
    LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
    Session: { getScriptTimeZone: () => 'Asia/Kuala_Lumpur' },
    ContentService: { MimeType: { JSON: 'json' }, createTextOutput: s => ({ setMimeType() { return { content: s }; } }) },
    Utilities: {
      DigestAlgorithm: { SHA_256: 'sha256' }, Charset: { UTF_8: 'utf8' },
      computeDigest: (_a, s) => [...crypto.createHash('sha256').update(s, 'utf8').digest()].map(b => (b > 127 ? b - 256 : b)), // Java-style signed bytes
      getUuid: () => crypto.randomUUID(),
      formatDate: d => d.toISOString().slice(0, 10),
    },
  };
  vm.createContext(ctx);
  vm.runInContext(CODE, ctx);
  ctx.setup();
  const call = body => JSON.parse(ctx.doPost({ postData: { contents: JSON.stringify(body) } }).content);
  return { call, sheets, ctx };
}

const TODAY = '2026-11-30'; // a Monday
let api, sheets;
beforeEach(() => { ({ call: api, sheets } = makeBackend()); });
const signup = (name, pin = '2580') => api({ action: 'signup', name, pin, color: '#2f7fd1', today: TODAY });
const habit = (id, extra = {}) => ({ op: 'saveHabit', habit: { id, name: 'Read', emoji: '📖', points: 10, days: [0, 1, 2, 3, 4, 5, 6], created: '2026-11-01', shared: true, ...extra } });

test('setup creates every tab with its header row', () => {
  assert.deepEqual(Object.keys(sheets).sort(), ['Checkins', 'Friends', 'GroupMembers', 'Groups', 'Habits', 'Members', 'Sessions']);
  assert.deepEqual(sheets.Members.rows[0], ['id', 'name', 'color', 'salt', 'pinHash', 'recoveryHash', 'code', 'joined']);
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

test('friends: request by code, accept, see shared habits only, unfriend', () => {
  const a = signup('Aina'), b = signup('Hafiz');
  api({ action: 'sync', token: b.token, today: TODAY, ops: [habit('g1', { name: 'Gym', points: 20 }), habit('p1', { name: 'Secret', shared: false }),
    { op: 'tick', date: TODAY, habitId: 'g1', points: 20 }, { op: 'tick', date: TODAY, habitId: 'p1', points: 10 }] });
  assert.equal(api({ action: 'friendRequest', token: a.token, code: a.me.code }).error, "That's your own code.");
  assert.equal(api({ action: 'friendRequest', token: a.token, code: 'NOPE-0000' }).error, 'No one has that code. Check the spelling.');
  assert.equal(api({ action: 'friendRequest', token: a.token, code: b.me.code.toLowerCase() }).sent, true);
  assert.deepEqual(api({ action: 'state', token: b.token, today: TODAY }).requests, [a.me.id]);
  assert.ok(api({ action: 'friendRespond', token: b.token, fromId: a.me.id, accept: true }).ok);
  const st = api({ action: 'state', token: a.token, today: TODAY });
  assert.deepEqual(st.friends, [b.me.id]);
  const hafiz = st.people[b.me.id];
  assert.deepEqual(hafiz.habits.map(h => [h.name, h.done]), [['Gym', true]], 'private habit name hidden');
  assert.equal(hafiz.private, 1);
  assert.deepEqual(hafiz.today, { score: 30, max: 30 }, 'private habit still counts toward the score');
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
  // Gym on Mon/Wed/Sat. TODAY is Monday 30 Nov; done Mon 30, Sat 28, Wed 25 → streak 3 (Sun/Thu/Fri don't count)
  api({ action: 'sync', token: b.token, ops: [habit('g1', { name: 'Gym', days: [1, 3, 6] }),
    ...['2026-11-30', '2026-11-28', '2026-11-25'].map(date => ({ op: 'tick', date, habitId: 'g1', points: 10 }))] });
  assert.equal(api({ action: 'state', token: a.token, today: TODAY }).people[b.me.id].habits[0].streak, 3);
});
