// Service worker: the app must open and work with no internet once it has been opened online.
// Service workers only run over http(s), so these tests start a tiny local web server.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { fileURLToPath } from 'node:url';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.png': 'image/png', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml' };
let server, base, browser;

before(async () => {
  server = http.createServer((req, res) => {
    let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (p.endsWith('/')) p += 'index.html';
    const file = path.join(ROOT, p);
    if (!file.startsWith(ROOT) || !fs.existsSync(file)) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream' });
    fs.createReadStream(file).pipe(res);
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${server.address().port}/`;
  browser = await chromium.launch();
});
after(async () => { await browser.close(); server.close(); });

const SIGNED_IN = {
  acct: { name: 'Faiq', color: '#e8623a', salt: 's', pinHash: 'h', joined: '2026-11-30', code: 'FAIQ-1234' },
  signedIn: true, groups: [], active: null, friends: [], requests: [], theme: 'auto', weekStart: 1,
};

async function onlineThenReady() {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto(base + '?demo');
  await page.evaluate(s => localStorage.setItem('habit-proto-social-v1', JSON.stringify(s)), SIGNED_IN);
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();                                   // now the service worker controls the page
  assert.ok(await page.evaluate(() => !!navigator.serviceWorker.controller), 'service worker in control');
  return { context, page, errors };
}

test('Offline: the app opens with no internet and still works', async () => {
  const { context, page, errors } = await onlineThenReady();
  assert.ok(await page.isHidden('#offline'), 'no offline chip while online');

  await context.setOffline(true);
  await page.reload();
  assert.equal(await page.textContent('#dTitle'), 'Today', 'app opened from the saved copy');
  assert.ok(await page.isVisible('#offline'), 'offline chip shows');

  const before = Number(await page.textContent('#sc'));
  const habit = page.locator('#list .habit:not(.done)').first();
  const pts = Number((await habit.locator('.pts').textContent()).match(/\d+/)[0]);
  await habit.click();
  assert.equal(Number(await page.textContent('#sc')), before + pts, 'ticking works offline');

  await page.reload();
  assert.equal(Number(await page.textContent('#sc')), before + pts, 'offline tick is kept');

  await context.setOffline(false);
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  assert.ok(await page.isHidden('#offline'), 'chip goes away when back online');
  assert.deepEqual(errors, []);
  await context.close();
});

test('Offline: icons and the branch dashboard page also open from the saved copy', async () => {
  const { context, page } = await onlineThenReady();
  await context.setOffline(true);
  const icon = await page.evaluate(async () => (await fetch('icons/icon-192.png')).ok);
  assert.ok(icon, 'icon served offline');
  await page.goto(base + 'branches.html');
  assert.match(await page.textContent('h1'), /^Branches/, 'branch page shell opens offline');
  await context.close();
});

test('Offline: a new version replaces the old saved copy', async () => {
  const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  const version = sw.match(/const VERSION = '([^']+)'/)[1];
  const { context, page } = await onlineThenReady();
  const keys = await page.evaluate(() => caches.keys());
  assert.deepEqual(keys, [version], 'only the current version is kept');
  await context.close();
});
