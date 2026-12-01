// End-to-end tests for index.html, run with: npm test
// Uses Node's built-in test runner + Playwright (no other dependencies).
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';
import fs from 'node:fs';

const APP = pathToFileURL(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'index.html')).href + '?demo';
let browser, page, errors;

before(async () => { browser = await chromium.launch(); });
after(async () => { await browser.close(); });
beforeEach(async () => {
  page = await browser.newPage({ viewport: { width: 430, height: 840 } });
  errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto(APP);
  await page.evaluate(social => { localStorage.clear(); localStorage.setItem('habit-proto-social-v1', JSON.stringify(social)); }, SIGNED_IN);
  await page.reload();
});

// A signed-in account that leads one group and has two friends, so every tab has something to show.
const SIGNED_IN = {
  acct: { name: 'Faiq', color: '#e8623a', salt: 's', pinHash: 'h', joined: '2026-11-30', code: 'FAIQ-1234' },
  signedIn: true,
  groups: [{ id: 'g1', name: 'Geng Subuh', code: 'GENGSUBU-111', leader: true, members: ['m1', 'm2', 'm3', 'm4'] }],
  active: 'g1', friends: ['m1', 'm2'], requests: ['m4'], theme: 'auto', weekStart: 1,
};

const num = async sel => Number(await page.textContent(sel));
const tab = name => page.click(`nav button[data-s=${name}]`);
const noErrors = () => assert.deepEqual(errors, [], 'page threw errors');

test('Today: ticking a habit adds its points to the score', async () => {
  const before = await num('#sc');
  const first = page.locator('#list .habit:not(.done)').first();
  const pts = Number((await first.locator('.pts').textContent()).match(/\d+/)[0]);
  await first.click();
  assert.equal(await num('#sc'), before + pts);
  noErrors();
});

test('Today: unticking removes the points again', async () => {
  const before = await num('#sc');
  const done = page.locator('#list .habit.done').first();
  const pts = Number((await done.locator('.pts').textContent()).match(/\d+/)[0]);
  await done.click();
  assert.equal(await num('#sc'), before - pts);
  noErrors();
});

test('Today: can go back to yesterday but not into the future', async () => {
  assert.equal(await page.isDisabled('#dNext'), true);
  await page.click('#dPrev');
  assert.equal(await page.textContent('#dTitle'), 'Yesterday');
  await page.click('#backToday');
  assert.equal(await page.textContent('#dTitle'), 'Today');
  noErrors();
});

test('Today and History share the same check-ins', async () => {
  const first = page.locator('#list .habit').first();
  const wasDone = (await first.getAttribute('class')).includes('done');
  await first.click();
  await tab('history');
  const todayCell = page.locator('#hist .hcard').first().locator('.cell.today');
  assert.equal((await todayCell.getAttribute('class')).includes(' d'), !wasDone);
  noErrors();
});

test('Habits: cannot save without a name or days', async () => {
  await tab('profile');
  await page.click('#newBtn');
  await page.click('#fSave');
  assert.match(await page.textContent('#nameErr'), /name/i);
  noErrors();
});

test('Habits: add, edit points, and delete a habit', async () => {
  await tab('profile');
  const count = () => page.locator('#existing .habit').count();
  const start = await count();

  await page.click('#newBtn');
  await page.fill('#fName', 'Journal');
  await page.click('#fLevels button[data-p="20"]');
  await page.click('#fPlus');
  assert.equal(await page.inputValue('#fPts'), '21');
  await page.click('#fSave');
  assert.equal(await count(), start + 1);
  assert.match(await page.locator('#existing .habit').last().textContent(), /Journal.*21 pts/);

  await page.locator('#existing .habit').last().click();
  await page.waitForTimeout(300);
  await page.click('#fDel');
  await page.click('#dlgYes');
  assert.equal(await count(), start);
  noErrors();
});

test('Habits: Share with groups switches decide which group leaderboards a habit counts for', async () => {
  await tab('profile');
  await page.locator('#existing .habit').first().click();
  await page.waitForTimeout(300);
  assert.equal(await page.locator('#fFrMode').count(), 0, 'no per-habit friends setting: friends see shared goals');
  await page.click('#fGrpRows .switch[data-gid=g1]');
  await page.click('#fSave');
  assert.match(await page.locator('#existing .habit').first().textContent(), /👥 0\/1 groups/);
  await tab('group');
  assert.doesNotMatch(await page.textContent('#gCount'), new RegExp((await page.evaluate(() => S.habits[0].name))));
  noErrors();
});

test('Data: range buttons change the label and chart', async () => {
  await tab('data');
  for (const r of ['7', '30', '90']) {
    await page.click(`#range button[data-r="${r}"]`);
    assert.equal(await page.textContent('#brkLabel'), `Points by habit · last ${r} days`);
    assert.ok(await page.locator('#chart path').count() >= 2, 'line drawn');
  }
  noErrors();
});

test('Group: leaderboard lists everyone and cheer works', async () => {
  await tab('group');
  assert.equal(await page.locator('#board .brow').count(), 5);
  await page.locator('#board .brow:not(.me)').first().click();
  await page.waitForTimeout(300);
  await page.click('#cheerBtn');
  assert.equal(await page.isDisabled('#cheerBtn'), true);
  noErrors();
});

test('Group: rename rejects empty and keeps the new name after reload', async () => {
  await tab('group');
  await page.click('#gNameBtn');
  await page.fill('#rInput', '');
  await page.click('#rYes');
  assert.match(await page.textContent('#rErr'), /empty/);
  await page.fill('#rInput', 'Geng Subuh');
  await page.click('#rYes');
  await page.reload();
  assert.equal(await page.textContent('#gName'), 'Geng Subuh');
  noErrors();
});

test('Phone: app fills the whole screen with no mockup frame', async () => {
  await page.setViewportSize({ width: 390, height: 844 });
  const box = await page.locator('.phone').boundingBox();
  assert.equal(Math.round(box.width), 390);
  assert.equal(Math.round(box.height), 844);
  assert.equal(await page.isVisible('.note'), false);
  noErrors();
});

test('Home screen: manifest and icons are linked and exist', async () => {
  const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
  const manifestHref = await page.getAttribute('link[rel=manifest]', 'href');
  const manifest = JSON.parse(fs.readFileSync(path.join(root, manifestHref), 'utf8'));
  assert.equal(manifest.display, 'standalone');
  const icons = [await page.getAttribute('link[rel=apple-touch-icon]', 'href'), ...manifest.icons.map(i => i.src)];
  for (const src of icons) assert.ok(fs.existsSync(path.join(root, src)), `${src} should exist`);
});
