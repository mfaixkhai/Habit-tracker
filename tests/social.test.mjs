// Sign-up, groups, friends and profile settings (prototype: everything stored on the device).
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';

const APP = pathToFileURL(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'index.html')).href + '?demo';
let browser, page, errors;
before(async () => { browser = await chromium.launch(); });
after(async () => { await browser.close(); });

const ACCOUNT = { name: 'Faiq', color: '#e8623a', salt: 's', pinHash: 'h', joined: '2026-11-30', code: 'FAIQ-1234' };
async function open(social, viewport = { width: 390, height: 844 }) {
  page = await browser.newPage({ viewport });
  errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto(APP);
  await page.evaluate(s => { localStorage.clear(); if (s) localStorage.setItem('habit-proto-social-v1', JSON.stringify(s)); }, social);
  await page.reload();
}
const signedIn = extra => ({ acct: ACCOUNT, signedIn: true, groups: [], active: null, friends: [], requests: [], theme: 'auto', weekStart: 1, ...extra });
const tab = name => page.click(`nav button[data-s=${name}]`);
const noErrors = () => assert.deepEqual(errors, [], 'page threw errors');
beforeEach(() => { errors = []; });

test('Sign-up: checks name and PIN, then offers groups', async () => {
  await open(null);
  assert.ok(await page.isVisible('#onb.on'), 'sign-up shows on first open');
  await page.click('#oNew');
  await page.click('#oGo');
  assert.match(await page.textContent('#oNameErr'), /at least 2 letters/);
  await page.fill('#oName', 'Faiq');
  await page.fill('#oPin', '1234'); await page.fill('#oPin2', '1234'); await page.click('#oGo');
  assert.match(await page.textContent('#oPinErr'), /Too easy/);
  await page.fill('#oPin', '2580'); await page.fill('#oPin2', '2581'); await page.click('#oGo');
  assert.match(await page.textContent('#oPinErr'), /don't match/);
  await page.fill('#oPin2', '2580'); await page.click('#oGo');
  await page.waitForSelector('#oCreate');
  assert.match(await page.textContent('#onb h1'), /Faiq/);
  await page.click('#oSkip');
  assert.ok(await page.isHidden('#onb.on'));
  noErrors();
});

test('Sign-in: wrong PIN is refused, right PIN gets in, and the phone remembers', async () => {
  await open(null);
  await page.click('#oNew'); await page.fill('#oName', 'Faiq'); await page.fill('#oPin', '2580'); await page.fill('#oPin2', '2580'); await page.click('#oGo');
  await page.waitForSelector('#oSkip'); await page.click('#oSkip');
  await tab('profile'); await page.click('#signOut'); await page.click('#dlgYes');
  await page.fill('#oName', 'faiq'); await page.fill('#oPin', '9999'); await page.click('#oGo');
  assert.match(await page.textContent('#oErr'), /Wrong PIN/);
  await page.fill('#oPin', '2580'); await page.click('#oGo');
  await page.waitForTimeout(100);
  assert.ok(await page.isHidden('#onb.on'));
  await page.reload();
  assert.ok(!(await page.isVisible('#onb.on')), 'no sign-in after reload');
  noErrors();
});

test('Groups: join by code as a member (no leader controls), create one as leader', async () => {
  await open(signedIn());
  await tab('group');
  assert.ok(await page.isVisible('#gEmpty'));
  await page.click('#gEmptyJoin'); await page.waitForTimeout(300);
  await page.fill('#jcIn', 'nope'); await page.click('#jcGo');
  assert.match(await page.textContent('#jcErr'), /No group/);
  await page.fill('#jcIn', 'family-fit'); await page.click('#jcGo'); await page.waitForTimeout(300);
  assert.equal(await page.textContent('#gName'), 'Family Fit');
  assert.ok(await page.isHidden('#gMembers'), 'members cannot manage');
  assert.ok(await page.isHidden('#gPen'), 'members cannot rename');
  assert.ok(await page.isVisible('#gLeave'));
  await tab('profile'); await page.click('#grCreate'); await page.waitForTimeout(300);
  await page.fill('#gnIn', 'Geng Subuh'); await page.click('#gnGo'); await page.waitForTimeout(300);
  assert.equal(await page.textContent('#gName'), 'Geng Subuh');
  assert.ok(await page.isVisible('#gMembers'), 'leader can manage');
  assert.equal(await page.locator('#gSwitch button').count(), 2, 'switch between two groups');
  noErrors();
});

test('Groups: leader removes a member but cannot reset their PIN', async () => {
  await open(signedIn({ groups: [{ id: 'g1', name: 'Geng Subuh', code: 'X', leader: true, members: ['m1', 'm2', 'm3', 'm4'] }], active: 'g1' }));
  await tab('group');
  assert.equal(await page.locator('#board .brow').count(), 5);
  await page.click('#gMembers'); await page.waitForTimeout(300);
  await page.click('[data-remove="m4"]'); await page.click('#dlgYes'); await page.waitForTimeout(200);
  assert.equal(await page.locator('#mmList .prow').count(), 3);
  assert.equal(await page.locator('#pSheet [data-reset], #pSheet button:has-text("Reset PIN")').count(), 0, 'leader cannot reset anyone else\'s PIN');
  await page.click('#pClose'); await page.waitForTimeout(300);
  assert.equal(await page.locator('#board .brow').count(), 4);
  noErrors();
});

test('Friends: one graph per person on one shared scale, requests and add by code', async () => {
  await open(signedIn({ friends: ['m1', 'm2'], requests: ['m4'] }));
  await tab('friends');
  assert.deepEqual(await page.$$eval('.fcard .info b', e => e.map(x => x.textContent)), ['You', 'Aina', 'Hafiz']);
  assert.match(await page.textContent('#frScale'), /Same scale for everyone: 0 to \d+ pts/);
  await page.click('#frReq .yes');
  assert.equal(await page.locator('.fcard').count(), 4);
  await page.click('#frAdd'); await page.waitForTimeout(300);
  await page.fill('#fCode', 'SITI-1003'); await page.click('#fSend');
  await page.waitForFunction(() => document.querySelectorAll('.fcard').length === 5, null, { timeout: 4000 });
  await page.click('#frRange button[data-r="30"]');
  assert.equal(await page.locator('.fcard').count(), 5);
  noErrors();
});

test("Friends: tapping a graph moves it to the top with their habits filling the space below", async () => {
  for (const viewport of [{ width: 360, height: 640 }, { width: 430, height: 1200 }]) {
    await open(signedIn({ friends: ['m1', 'm2'] }), viewport);
    await tab('friends');
    await page.click('.fcard[data-id=m2]'); await page.waitForTimeout(400);
    assert.equal(await page.textContent('#mName'), 'Hafiz');
    const g = await page.locator('#mGraph').boundingBox(), s = await page.locator('#mSheet').boundingBox();
    assert.ok(g.y < 40, 'graph at the top');
    assert.ok(Math.abs(s.y - (g.y + g.height) - 8) <= 2, 'details start right under the graph');
    assert.ok(Math.abs(s.y + s.height - viewport.height) <= 1, 'details reach the bottom');
    await page.click('#mGraph'); await page.waitForTimeout(350);
    assert.equal(await page.locator('#mGraph').count(), 0, 'tapping the graph closes it');
    noErrors();
  }
});

test('Profile: stats, achievements, name rules, theme and week start', async () => {
  await open(signedIn({ groups: [{ id: 'g1', name: 'Geng Subuh', code: 'X', leader: true, members: ['m1'] }], active: 'g1' }));
  await tab('profile');
  assert.equal(await page.textContent('#pName'), 'Faiq');
  assert.match(await page.textContent('#pMeta'), /Team leader · Geng Subuh/);
  assert.equal(await page.locator('#ach div').count(), 6);
  await page.click('#accEdit'); await page.waitForTimeout(300);
  await page.fill('#aName', 'Aina'); await page.click('#aSave');
  assert.match(await page.textContent('#aErr'), /already has this name/);
  await page.fill('#aName', 'Faiq K'); await page.click('#aSave');
  assert.equal(await page.textContent('#pName'), 'Faiq K');
  await page.click('#setTheme button[data-v=dark]');
  assert.equal(await page.evaluate(() => document.documentElement.dataset.theme), 'dark');
  await page.click('#setWeek button[data-v="0"]');
  await tab('group');
  assert.match(await page.textContent('#gSub'), /resets every Sunday/);
  noErrors();
});

test('Groups: only the leader can delete a group; members leave instead', async () => {
  await open(signedIn({ groups: [
    { id: 'g1', name: 'test 3', code: 'TEST-160', leader: true, members: ['m1', 'm2', 'm3', 'm4'] },
    { id: 'g2', name: 'Family Fit', code: 'FAMILY-FIT', leader: false, members: ['m5', 'm6', 'm7'] },
  ], active: 'g2' }));
  await tab('group');
  assert.ok(await page.isHidden('#gDelete'), 'member sees no delete');
  assert.ok(await page.isVisible('#gLeave'));
  await page.click('#gSwitch button[data-gid=g1]');
  assert.ok(await page.isVisible('#gDelete'), 'leader sees delete');
  assert.ok(await page.isHidden('#gLeave'));
  await page.click('#gDelete');
  assert.match(await page.textContent('#dlgP'), /all 5 members/);
  await page.click('#dlgNo');
  assert.equal(await page.textContent('#gName'), 'test 3', 'cancel keeps the group');
  await page.click('#gDelete'); await page.click('#dlgYes');
  assert.equal(await page.textContent('#gName'), 'Family Fit', 'shows the next group');
  await tab('profile');
  assert.equal(await page.textContent('#grLabel'), 'Groups (1)');
  noErrors();
});

test('Groups: leaving keeps your habits, check-ins and streaks', async () => {
  await open(signedIn({ groups: [{ id: 'g2', name: 'Family Fit', code: 'FAMILY-FIT', leader: false, members: ['m5', 'm6', 'm7'] }], active: 'g2' }));
  const before = await page.evaluate(() => localStorage.getItem('habit-proto-v1'));
  await tab('profile');
  const stats = await page.textContent('#stTot');
  await tab('group');
  await page.click('#gLeave');
  assert.match(await page.textContent('#dlgP'), /habits, streaks and points stay with you/);
  await page.click('#dlgYes');
  assert.ok(await page.isVisible('#gEmpty'), 'no group left');
  assert.equal(await page.evaluate(() => localStorage.getItem('habit-proto-v1')), before, 'habits and check-ins untouched');
  await tab('profile');
  assert.equal(await page.textContent('#stTot'), stats, 'total points unchanged');
  await tab('today');
  assert.ok(await page.locator('#list .habit').count() > 0, 'habits still on Today');
  noErrors();
});

test('Goals: Today groups habits by goal with each goal\'s score', async () => {
  await open(signedIn());
  // everything in the default goal: no goal headings, same as before
  assert.equal(await page.locator('.goalhead').count(), 0);
  const add = async (name, goal, pts) => {
    await tab('profile'); await page.click('#newBtn'); await page.waitForTimeout(300);
    await page.fill('#fName', name);
    if (goal) {   // goals are made in My goals → Create, then picked as a chip in the habit form
      if (!(await page.locator('#fGoals button', { hasText: goal }).count())) {
        await page.click('#sheet #fClose'); await page.waitForTimeout(300);
        await page.click('#goalNew'); await page.waitForTimeout(300); await page.fill('#gName2', goal); await page.click('#gSave'); await page.waitForTimeout(300);
        await page.click('#newBtn'); await page.waitForTimeout(300); await page.fill('#fName', name);
      }
      await page.locator('#fGoals button', { hasText: goal }).click();
    }
    await page.click('#fLevels button[data-p="' + pts + '"]');
    await page.click('#fSave'); await page.waitForTimeout(300);
  };
  await add('Kettlebell', 'Size S', 20);
  await add('Minum air 3L', 'Size S', 10);
  await add('Zikir 100x', 'Subuh', 5);
  await tab('today');
  const heads = await page.$$eval('.goalhead .gname', e => e.map(x => x.textContent.replace(/[▾▸]\s*/, '')));
  assert.deepEqual(heads, ['🎯 Size S', '🎯 Subuh', '🎯 Personal'], 'one heading per goal; goals you create come before Personal');
  assert.match(await page.locator('.goalhead').nth(0).locator('.gsc').textContent(), /^0 \/ 30$/);
  // tick Kettlebell: Size S goes to 20 / 30
  await page.locator('#list .habit', { hasText: 'Kettlebell' }).click();
  assert.match(await page.locator('.goalhead').nth(0).locator('.gsc').textContent(), /^20 \/ 30$/);
  // habits sit under their own goal heading
  const order = await page.$$eval('#list > *', e => e.map(x => x.classList.contains('goalhead') ? '#' + x.querySelector('.gname').textContent.replace(/[▾▸]\s*/, '').replace('🎯 ', '') : x.querySelector('.name').textContent));
  assert.deepEqual(order.slice(order.indexOf('#Size S'), order.indexOf('#Personal')), ['#Size S', 'Kettlebell', 'Minum air 3L', '#Subuh', 'Zikir 100x']);
  // the form offers existing goals as chips; picking one fills the field
  await tab('profile'); await page.click('#newBtn'); await page.waitForTimeout(300);
  assert.deepEqual(await page.$$eval('#fGoals button:not(.addgoal)', e => e.map(x => x.textContent)), ['🎯 Size S', '🎯 Subuh', '🎯 Personal']);
  await page.locator('#fGoals button', { hasText: 'Subuh' }).click();
  assert.equal(await page.inputValue('#fGoal'), 'Subuh');
  noErrors();
});

test('Manage goals: rename, emoji, order, fold on Today, delete moves habits to Personal', async () => {
  const H = (id, name, goal) => ({ id, name, emoji: '✅', points: 10, days: [0, 1, 2, 3, 4, 5, 6], created: '2026-11-01', shared: true, goal });
  await open(signedIn());
  await page.evaluate(h => { localStorage.setItem('habit-proto-v1', JSON.stringify({ habits: h, log: {} })); }, [H('a', 'Kettlebell', 'Size S'), H('b', 'Zikir', 'Subuh'), H('c', 'Waqiah', 'Subuh')]);
  await page.reload();
  const heads = async () => (await page.$$eval('.goalhead .gname', e => e.map(x => x.textContent.replace(/[▾▸]\s*/, '')))).join(' | ');
  assert.equal(await heads(), '🎯 Size S | 🎯 Subuh');
  await tab('profile'); await page.locator('#goalList .prow', { hasText: 'Subuh' }).click(); await page.waitForTimeout(300);
  await page.fill('#gName2', 'Subuh Warrior'); await page.locator('#gEmo button', { hasText: '🌙' }).click(); await page.click('#gSave'); await page.waitForTimeout(300);
  await tab('today');
  assert.equal(await heads(), '🎯 Size S | 🌙 Subuh Warrior', 'renamed, new emoji');
  assert.equal(await page.locator('#gUp').count(), 0, 'no Order on Today buttons');
  await page.locator('.goalhead', { hasText: 'Subuh Warrior' }).click();
  assert.equal(await page.locator('#list .habit', { hasText: 'Zikir' }).count(), 0, 'folded');
  await tab('profile'); await page.locator('#goalList .prow', { hasText: 'Size S' }).click(); await page.waitForTimeout(300);
  await page.click('#gDel'); await page.click('#dlgYes'); await page.waitForTimeout(300);
  assert.deepEqual(await page.evaluate(() => S.habits.map(h => h.goal)), ['Personal', 'Subuh Warrior', 'Subuh Warrior'], 'habits kept, moved to Personal');
  noErrors();
});

test('Data tab: the goal picker filters the graph, numbers and points by habit', async () => {
  const H = (id, goal, points) => ({ id, name: id, emoji: '✅', points, days: [0, 1, 2, 3, 4, 5, 6], created: '2026-11-01', shared: true, goal });
  await open(signedIn());
  await page.evaluate(([h, t]) => localStorage.setItem('habit-proto-v1', JSON.stringify({ habits: h, log: { [t]: { a: 20, b: 5 } } })), [[H('a', 'Size S', 20), H('b', 'Subuh', 5)], await page.evaluate(() => TK)]);
  await page.reload(); await tab('data'); await page.click('#range button[data-r="7"]');
  assert.equal(await page.textContent('#tTot'), '25');
  await page.selectOption('#dGoal', 'Size S');
  assert.equal(await page.textContent('#tTot'), '20');
  assert.match(await page.textContent('#dTitle2'), /Size S/);
  assert.equal(await page.locator('#brk .brow').count(), 1);
  noErrors();
});

test("Friends: a friend's shared goals show with a graph, fold when more than one, and can be used", async () => {
  await open(signedIn({ friends: ['m1', 'm2'] }));
  await tab('friends'); await page.click('.fcard[data-id=m1]'); await page.waitForTimeout(400);
  assert.equal(await page.locator('.fgoal2').count(), 2, 'Aina shares two goals');
  assert.equal(await page.locator('.fgoal2 .fchart').count(), 2, 'each with a line graph');
  const rows = await page.locator('#mGoals .habit').count();
  await page.locator('.fgtop', { hasText: 'Size S' }).click();
  assert.equal(await page.locator('#mGoals .habit').count(), rows - 3, 'folded');
  await page.click('#mClose'); await page.waitForTimeout(300);
  await page.click('.fcard[data-id=m2]'); await page.waitForTimeout(400);
  assert.ok(await page.locator('.fgtop').first().isDisabled(), 'one goal: no folding');
  await page.click('#mGoals [data-use]'); await page.click('#dlgYes'); await page.waitForTimeout(300);
  assert.deepEqual(await page.evaluate(() => S.habits.filter(h => h.goal === 'Gym bulk').map(h => h.name)), ['Gym', 'Mass gainer', 'Tidur 8 jam']);
  noErrors();
});

test('Group name stays heading-sized (goal headings use their own style)', async () => {
  await open(signedIn({ groups: [{ id: 'g1', name: 'Geng Size S', code: 'X', leader: true, members: ['m1'] }], active: 'g1' }));
  await tab('group');
  const size = await page.$eval('#gNameBtn', e => parseFloat(getComputedStyle(e).fontSize));
  assert.ok(size >= 24, `group name is ${size}px`);
});

test('My goals: create a goal, then add and remove habits from inside the goal', async () => {
  const H = (id, name) => ({ id, name, emoji: '✅', points: 10, days: [0, 1, 2, 3, 4, 5, 6], created: '2026-11-01', shared: true });
  await open(signedIn());
  await page.evaluate(h => localStorage.setItem('habit-proto-v1', JSON.stringify({ habits: h, log: {} })), [H('a', 'Kettlebell'), H('b', 'Minum air 3L'), H('c', 'Zikir')]);
  await page.reload(); await tab('profile');
  // create an empty goal: it shows in My goals and as a chip in the habit form
  await page.click('#goalNew'); await page.waitForTimeout(300);
  assert.match(await page.textContent('#pSheet h2'), /New goal/);
  await page.click('#gSave'); assert.match(await page.textContent('#gErr2'), /name/);
  await page.fill('#gName2', 'Size S'); await page.locator('#gEmo button', { hasText: '💪' }).click();
  await page.click('#gHabits .switch[data-hid=a]'); await page.click('#gHabits .switch[data-hid=b]');
  await page.click('#gSave'); await page.waitForTimeout(300);
  assert.deepEqual(await page.evaluate(() => S.habits.map(h => (h.goal || 'Personal'))), ['Size S', 'Size S', 'Personal']);
  assert.match(await page.locator('#goalList .prow', { hasText: 'Size S' }).textContent(), /2 habits/);
  // edit: take one habit out (back to Personal), and "New habit in this goal" opens the form with the goal picked
  await page.locator('#goalList .prow', { hasText: 'Size S' }).click(); await page.waitForTimeout(300);
  await page.click('#gHabits .switch[data-hid=b]'); await page.click('#gSave'); await page.waitForTimeout(300);
  assert.equal(await page.evaluate(() => S.habits[1].goal), 'Personal');
  await page.locator('#goalList .prow', { hasText: 'Size S' }).click(); await page.waitForTimeout(300);
  await page.click('#gAddNew'); await page.waitForTimeout(300);
  assert.equal(await page.inputValue('#fGoal'), 'Size S');
  assert.equal(await page.locator('#fGoals button.sel').textContent(), '💪 Size S');
  assert.equal(await page.locator('input[type=text]#fGoal').count(), 0, 'goal is picked from chips, not typed');
  // a new empty goal also appears in My goals
  await page.click('#sheet #fClose'); await page.waitForTimeout(300);
  await page.click('#goalNew'); await page.waitForTimeout(300); await page.fill('#gName2', 'Subuh'); await page.click('#gSave'); await page.waitForTimeout(300);
  assert.match(await page.locator('#goalList .prow', { hasText: 'Subuh' }).textContent(), /0 habits/);
  noErrors();
});

test('Habit form: ＋ next to the goal chips creates a goal and picks it for the habit', async () => {
  await open(signedIn());
  await tab('profile'); await page.locator('#existing .habit').first().click(); await page.waitForTimeout(300);
  assert.equal(await page.locator('#sheet .formnote', { hasText: 'New goals' }).count(), 0, 'no help sentence');
  await page.click('#fGoalNew'); await page.waitForTimeout(300);
  assert.match(await page.textContent('#pSheet h2'), /New goal/);
  await page.fill('#gName2', 'Size S'); await page.locator('#gEmo button', { hasText: '💪' }).click();
  await page.click('#gSave'); await page.waitForTimeout(300);
  assert.ok(await page.isVisible('#sheet.open'), 'back on the habit form');
  assert.equal(await page.inputValue('#fGoal'), 'Size S');
  assert.equal(await page.locator('#fGoals button.sel').textContent(), '💪 Size S');
  await page.click('#fSave'); await page.waitForTimeout(300);
  assert.equal(await page.evaluate(() => S.habits[0].goal), 'Size S');
  noErrors();
});

test('Profile → a group: switch which of your habits count for that group', async () => {
  await open(signedIn({ groups: [{ id: 'g1', name: 'Geng Size S', code: 'X', leader: true, members: ['m1'] }, { id: 'g2', name: 'Geng Subuh', code: 'Y', leader: false, members: ['m2'] }], active: 'g1' }));
  await tab('profile'); await page.locator('#grList .prow', { hasText: 'Geng Subuh' }).click(); await page.waitForTimeout(300);
  assert.match(await page.textContent('#pSheet h2'), /Geng Subuh/);
  const n = await page.locator('#ghList .switch.on').count();
  assert.equal(n, await page.evaluate(() => S.habits.length), 'older habits count for every group');
  await page.locator('#ghList .switch').first().click(); await page.click('#ghSave'); await page.waitForTimeout(300);
  assert.deepEqual(await page.evaluate(() => S.habits[0].groups), ['g1'], 'first habit now counts for Geng Size S only');
  // Group tab: Edit opens the same panel; Open leaderboard goes to the group
  await page.locator('#grList .prow', { hasText: 'Geng Subuh' }).click(); await page.waitForTimeout(300);
  await page.click('#ghOpen'); await page.waitForTimeout(200);
  assert.equal(await page.textContent('#gName'), 'Geng Subuh');
  assert.doesNotMatch(await page.textContent('#gCount'), new RegExp(await page.evaluate(() => S.habits[0].name)));
  await page.click('#gCountEdit'); await page.waitForTimeout(300);
  assert.match(await page.textContent('#pSheet h2'), /Geng Subuh/);
  noErrors();
});
