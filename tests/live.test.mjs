// Live mode: the real app (index.html + config.js) talking to the real backend code (Code.gs)
// running in Node against a fake Sheet. Requests to script.google.com are answered locally,
// so these tests never touch the real Google Sheet.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';
import { makeBackend } from './helpers/fake-backend.mjs';

const APP = pathToFileURL(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'index.html')).href;
let browser;
before(async () => { browser = await chromium.launch(); });
after(async () => { await browser.close(); });

async function until(check, ms = 5000) {
  const t = Date.now();
  while (Date.now() - t < ms) { if (await check()) return; await new Promise(r => setTimeout(r, 50)); }
  throw new Error('timed out waiting');
}

// one phone = one browser context, all phones share the same fake Sheet
async function phone(backend, { localData } = {}) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await context.newPage();
  page.errors = [];
  page.on('pageerror', e => page.errors.push(e.message));
  let blocked = false;
  page.offline = async on => { blocked = on; await context.setOffline(on); };
  await page.route('https://script.google.com/**', async route => {
    if (blocked) return route.abort();
    const out = backend.call(JSON.parse(route.request().postData() || '{}'));
    await route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(out) });
  });
  if (localData) {
    await page.goto(APP + '?demo');
    await page.evaluate(d => localStorage.setItem('habit-proto-v1', JSON.stringify(d)), localData);
  }
  await page.goto(APP);
  page.close2 = () => context.close();
  return page;
}
const tab = (page, name) => page.click(`nav button[data-s=${name}]`);

async function signUp(page, name, pin = '2580', { bringHabits } = {}) {
  await page.click('#oNew');
  await page.fill('#oName', name); await page.fill('#oPin', pin); await page.fill('#oPin2', pin);
  await page.click('#oGo');
  await page.waitForSelector('#oCode');
  const code = (await page.textContent('#oCode')).trim();
  assert.ok(await page.isDisabled('#oGo'), 'must confirm the recovery code was saved');
  await page.check('#oSaved'); await page.click('#oGo');
  if (bringHabits) { await page.waitForSelector('#oAll'); await page.click(bringHabits); }
  await page.waitForSelector('#oSkip'); await page.click('#oSkip');
  return code;
}
async function addHabit(page, name, points) {
  await tab(page, 'profile'); await page.click('#newBtn'); await page.waitForTimeout(300);
  await page.fill('#fName', name);
  if (points) await page.fill('#fPts', String(points)), await page.dispatchEvent('#fPts', 'change');
  await page.click('#fSave'); await page.waitForTimeout(300);
}
const rows = (b, tabName) => b.sheets[tabName].rows.slice(1);

test('Live: sign up shows a recovery code once, then habits and ticks reach the Sheet', async () => {
  const b = makeBackend();
  const p = await phone(b);
  assert.ok(await p.isVisible('#onb.on'), 'live mode starts at sign-up');
  const code = await signUp(p, 'Faiq');
  assert.match(code, /^[A-Z0-9]{4}-[A-Z0-9]{4}$/);
  assert.equal(rows(b, 'Members').length, 1);
  assert.ok(!rows(b, 'Members')[0].join('|').includes(code), 'code not stored in plain text');

  assert.equal(await p.locator('#list .habit').count(), 0, 'no sample habits in live mode');
  await addHabit(p, 'Mengaji', 10);
  await until(() => rows(b, 'Habits').length === 1);
  await tab(p, 'today');
  await p.click('#list .habit');
  await until(() => rows(b, 'Checkins').length === 1);

  await p.reload();                                       // everything comes back from the Sheet
  await until(async () => (await p.locator('#list .habit.done').count()) === 1);
  assert.equal(await p.textContent('#sc'), '10');
  assert.deepEqual(p.errors, []);
  await p.close2();
});

test('Live: ticks made offline wait on the phone and are sent when the internet returns', async () => {
  const b = makeBackend();
  const p = await phone(b);
  await signUp(p, 'Faiq');
  await addHabit(p, 'Read', 10); await addHabit(p, 'Gym', 20);
  await until(() => rows(b, 'Habits').length === 2);
  await tab(p, 'today');

  await p.offline(true);
  await p.locator('#list .habit').nth(0).click();
  await p.locator('#list .habit').nth(1).click();
  assert.match(await p.textContent('#offline'), /Offline · 2 changes waiting/);
  assert.equal(rows(b, 'Checkins').length, 0, 'nothing sent while offline');
  await p.reload();                                        // still queued after closing the app
  assert.equal(await p.textContent('#sc'), '30');

  await p.offline(false);
  await until(() => rows(b, 'Checkins').length === 2);
  await until(async () => p.isHidden('#offline'));
  assert.deepEqual(p.errors, []);
  await p.close2();
});

test('Live: two people become friends by code and see each other', async () => {
  const b = makeBackend();
  const aina = await phone(b), hafiz = await phone(b);
  await signUp(aina, 'Aina'); await signUp(hafiz, 'Hafiz');
  await addHabit(hafiz, 'Gym', 20);
  await until(() => rows(b, 'Habits').length === 1);

  await tab(hafiz, 'profile');
  const hafizCode = (await hafiz.textContent('#pCode')).match(/[A-Z]+-\d{4}/)[0];
  await tab(aina, 'friends'); await aina.click('#frAdd'); await aina.waitForTimeout(300);
  await aina.fill('#fCode', 'NOPE-0000'); await aina.click('#fSend');
  await until(async () => /No one has that code/.test(await aina.textContent('#fErr')));
  await aina.fill('#fCode', hafizCode); await aina.click('#fSend');
  await until(() => rows(b, 'Friends').length === 1);
  await until(async () => /waiting for them to accept/.test(await aina.textContent('#frReq')));

  await hafiz.reload(); await tab(hafiz, 'friends');
  await until(async () => (await hafiz.locator('#frReq .yes').count()) === 1);
  await hafiz.click('#frReq .yes');
  await until(() => rows(b, 'Friends')[0][2] === 'accepted');

  await aina.reload(); await tab(aina, 'friends');
  await until(async () => (await aina.$$eval('.fcard .info b', e => e.map(x => x.textContent))).includes('Hafiz'));
  await aina.click('.fcard:not(.me)'); await aina.waitForTimeout(400);
  assert.equal(await aina.textContent('#mName'), 'Hafiz');
  assert.equal(await aina.locator('#mGoals .fgoal2').count(), 0, 'nothing shared yet: friends see shared goals only');
  await aina.click('#mClose'); await aina.waitForTimeout(300);
  // Hafiz shares his Personal goal with all friends
  await tab(hafiz, 'profile'); await hafiz.locator('#goalList .prow', { hasText: 'Personal' }).click(); await hafiz.waitForTimeout(300);
  await hafiz.click('#gShMode button[data-v=all]'); await hafiz.click('#gSave');
  await until(() => (b.sheets.Members.rows.find(r => r[1] === 'Hafiz') || [])[8]?.includes('"all"'));
  await aina.reload(); await tab(aina, 'friends'); await aina.click('.fcard:not(.me)'); await aina.waitForTimeout(400);
  await until(async () => /Gym/.test(await aina.textContent('#mGoals')));
  assert.deepEqual([...aina.errors, ...hafiz.errors], []);
  await aina.close2(); await hafiz.close2();
});

test('Live: groups by invite code, leader-only delete, members see it disappear', async () => {
  const b = makeBackend();
  const lead = await phone(b), member = await phone(b);
  await signUp(lead, 'Faiq'); await signUp(member, 'Aina');

  await tab(lead, 'profile'); await lead.click('#grCreate'); await lead.waitForTimeout(300);
  await lead.fill('#gnIn', 'Geng Subuh'); await lead.click('#gnGo');
  await until(() => rows(b, 'Groups').length === 1);
  const code = rows(b, 'Groups')[0][2];

  await tab(member, 'group'); await member.click('#gEmptyJoin'); await member.waitForTimeout(300);
  await member.fill('#jcIn', code.toLowerCase()); await member.click('#jcGo');
  await until(async () => (await member.textContent('#gName')) === 'Geng Subuh');
  assert.ok(await member.isHidden('#gDelete'), 'members cannot delete');
  assert.ok(await member.isVisible('#gLeave'));

  await lead.reload(); await tab(lead, 'group');
  await until(async () => (await lead.locator('#board .brow').count()) === 2);
  await lead.click('#gDelete'); await lead.click('#dlgYes');
  await until(() => rows(b, 'Groups').length === 0);

  await member.reload(); await tab(member, 'group');
  await until(async () => member.isVisible('#gEmpty'));
  assert.deepEqual([...lead.errors, ...member.errors], []);
  await lead.close2(); await member.close2();
});

test('Live: forgot PIN — the recovery code sets a new PIN', async () => {
  const b = makeBackend();
  const p = await phone(b);
  const code = await signUp(p, 'Faiq', '2580');
  await tab(p, 'profile'); await p.click('#signOut'); await p.click('#dlgYes');
  await p.waitForSelector('#oForgot'); await p.click('#oForgot');
  await p.fill('#oName', 'Faiq'); await p.fill('#oCodeIn', 'WRNG-CODE'); await p.fill('#oPin', '3691'); await p.fill('#oPin2', '3691');
  await p.click('#oGo');
  await until(async () => /recovery code is wrong/.test(await p.textContent('#oErr')));
  await p.fill('#oCodeIn', code.toLowerCase()); await p.click('#oGo');
  await until(async () => p.isHidden('#onb.on'));
  assert.equal(b.call({ action: 'signin', name: 'Faiq', pin: '3691' }).ok, true, 'new PIN works');
  assert.equal(b.call({ action: 'signin', name: 'Faiq', pin: '2580' }).ok, false, 'old PIN no longer works');
  await p.close2();
});

test('Live: habits from before the account can be brought over', async () => {
  const b = makeBackend();
  const localData = { habits: [
    { id: 'h1', name: 'Mengaji', emoji: '📖', points: 10, days: [0, 1, 2, 3, 4, 5, 6], created: '2026-11-20', shared: true },
    { id: 'h2', name: 'Boxing', emoji: '🥊', points: 20, days: [1, 3], created: '2026-11-20', shared: false },
  ], log: { '2026-11-28': { h1: 10 }, '2026-11-25': { h1: 10, h2: 20 } } };
  const p = await phone(b, { localData });
  await signUp(p, 'Faiq', '2580', { bringHabits: '#oAll' });
  await until(() => rows(b, 'Habits').length === 2 && rows(b, 'Checkins').length === 3);
  assert.deepEqual(rows(b, 'Habits').map(r => [r[2], r[7]]), [['Mengaji', 'yes'], ['Boxing', 'no']], 'names and privacy kept');
  await p.close2();
});

test('Live: the Sheet decides if a name is taken', async () => {
  const b = makeBackend();
  b.call({ action: 'signup', name: 'Aina', pin: '2580' });
  const p = await phone(b);
  await p.click('#oNew');
  await p.fill('#oName', 'aina'); await p.fill('#oPin', '2580'); await p.fill('#oPin2', '2580');
  await p.click('#oGo');
  await until(async () => /That name is taken/.test(await p.textContent('#oNameErr')));
  assert.equal(await p.textContent('#oPinErr'), '');
  await p.close2();
});

test('Live: right after signing up, the app picks up changes from the Sheet without reopening', async () => {
  const b = makeBackend();
  const aina = await phone(b), hafiz = await phone(b);
  await signUp(aina, 'Aina'); await signUp(hafiz, 'Hafiz');
  const ainaCode = b.call({ action: 'state', token: await aina.evaluate(() => SOC.token) }).me.code;
  await tab(hafiz, 'friends'); await hafiz.click('#frAdd'); await hafiz.waitForTimeout(300);
  await hafiz.fill('#fCode', ainaCode); await hafiz.click('#fSend');
  await until(() => rows(b, 'Friends').length === 1);
  await tab(aina, 'friends');
  await aina.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));   // like switching back to the app
  await until(async () => (await aina.locator('#frReq .yes').count()) === 1);
  await aina.close2(); await hafiz.close2();
});

test('Live: goals are saved in the Sheet and come back after reopening', async () => {
  const b = makeBackend();
  const p = await phone(b);
  await signUp(p, 'Faiq');
  await tab(p, 'profile'); await p.click('#newBtn'); await p.waitForTimeout(300);
  await p.click('#sheet #fClose'); await p.waitForTimeout(300);
  await p.click('#goalNew'); await p.waitForTimeout(300); await p.fill('#gName2', 'Size S'); await p.click('#gSave'); await p.waitForTimeout(300);
  await p.click('#newBtn'); await p.waitForTimeout(300);
  await p.fill('#fName', 'Kettlebell'); await p.locator('#fGoals button', { hasText: 'Size S' }).click(); await p.click('#fSave');
  await until(() => rows(b, 'Habits').length === 1 && rows(b, 'Habits')[0][8] === 'Size S');
  await p.reload(); await tab(p, 'today');
  await until(async () => (await p.locator('.goalhead .gname').allTextContents()).join().replace(/[▾▸]\s*/g, '') === '🎯 Size S');
  await p.close2();
});

test('Live: goal settings, group switches, pictures and Add friend from a group all go through the Sheet', async () => {
  const b = makeBackend();
  const lead = await phone(b), m = await phone(b);
  await signUp(lead, 'Faiq'); await signUp(m, 'Aina');
  // group: Aina joins Faiq's group
  await tab(lead, 'profile'); await lead.click('#grCreate'); await lead.waitForTimeout(300); await lead.fill('#gnIn', 'Size S'); await lead.click('#gnGo');
  await until(() => rows(b, 'Groups').length === 1);
  const g = rows(b, 'Groups')[0];
  await tab(m, 'group'); await m.click('#gEmptyJoin'); await m.waitForTimeout(300); await m.fill('#jcIn', g[2]); await m.click('#jcGo');
  await until(() => rows(b, 'GroupMembers').length === 2);
  // Aina: one habit on for the group, one switched off
  for (const [name, on] of [['Kettlebell', true], ['Secret', false]]) {
    await tab(m, 'profile'); await m.click('#newBtn'); await m.waitForTimeout(300); await m.fill('#fName', name);
    if (!on) await m.click('#fGrpRows .switch');
    await m.click('#fSave'); await m.waitForTimeout(200);
  }
  await until(() => rows(b, 'Habits').length === 2);
  assert.deepEqual(rows(b, 'Habits').map(r => r[9]), [g[0], '-'], 'group switches saved per habit');
  await tab(m, 'today'); await m.locator('#list .habit').nth(0).click(); await m.locator('#list .habit').nth(1).click();
  await until(() => rows(b, 'Checkins').length === 2);
  await lead.reload(); await tab(lead, 'group');
  await until(async () => (await lead.locator('#board .brow', { hasText: 'Aina' }).locator('.bval').textContent()) === '10');   // only the habit switched on for this group
  // goal settings follow the account (saved in the Sheet)
  await tab(m, 'profile'); await m.locator('#goalList .prow').first().click(); await m.waitForTimeout(300);
  await m.locator('#gEmo button', { hasText: '💪' }).click(); await m.click('#gSave');
  await until(() => (rows(b, 'Members').find(r => r[1] === 'Aina') || [])[8]?.includes('💪'));
  // pictures
  const pic = 'data:image/jpeg;base64,' + 'A'.repeat(400);
  await m.evaluate(p => setMyPhoto(p), pic);
  await until(() => rows(b, 'Members').find(r => r[1] === 'Aina')[9] === pic);
  await lead.evaluate(p => setGroupPhoto(activeGroup(), p), pic);
  await until(() => rows(b, 'Groups')[0][5] === pic);
  // Add friend straight from the group
  await lead.reload(); await tab(lead, 'group'); await lead.locator('#board .brow', { hasText: 'Aina' }).click(); await lead.waitForTimeout(400);
  await lead.click('#mActions button');
  await until(() => rows(b, 'Friends').length === 1);
  assert.deepEqual([...lead.errors, ...m.errors], []);
  await lead.close2(); await m.close2();
});
