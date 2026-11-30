// Tests for branches.html using fake GitHub API data (no network needed).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';

const PAGE = pathToFileURL(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'branches.html')).href;
const URL_PR = n => `https://github.com/mfaixkhai/habit-tracker/pull/${n}`;
const commit = (sha, msg, date, parents) => ({
  sha, html_url: `https://github.com/x/commit/${sha}`, parents: parents.map(s => ({ sha: s })),
  commit: { message: msg, committer: { date } },
});
const pr = (number, ref, title, state, extra = {}) => ({
  number, title, state, html_url: URL_PR(number), head: { ref, sha: ref + '-sha' },
  created_at: '2026-11-30T03:00:00Z', merged_at: null, closed_at: null, merge_commit_sha: null, ...extra,
});
const run = (sha, conclusion, status = 'completed', name = 'Tests') => ({
  name, head_sha: sha, status, conclusion, created_at: '2026-11-30T04:00:00Z', updated_at: '2026-11-30T04:00:00Z',
});

const FIXTURE = {
  commits: [ // newest first, like the GitHub API
    commit('m2', 'Merge pull request #1', '2026-11-30T03:50:00Z', ['p1', 'b1']),
    commit('b1', 'Open fullscreen', '2026-11-30T03:37:00Z', ['p1']),
    commit('p1', 'Habit tracker prototype', '2026-11-30T03:15:00Z', ['i0']),
    commit('i0', 'Initial commit', '2026-11-30T03:00:00Z', []),
  ],
  pulls: [
    pr(4, 'service-worker', 'Offline mode', 'open', { created_at: '2026-11-30T05:00:00Z' }),
    pr(3, 'google-sheets', 'Database', 'open', { created_at: '2026-11-30T04:30:00Z' }),
    pr(2, 'old-idea', 'Abandoned idea', 'closed', { closed_at: '2026-11-30T03:20:00Z' }),
    pr(1, 'fullscreen-app', 'Open fullscreen on phones', 'closed', { merged_at: '2026-11-30T03:50:00Z', closed_at: '2026-11-30T03:50:00Z', merge_commit_sha: 'm2' }),
  ],
  runs: [
    run('m2', 'success'),
    run('m2', 'success', 'completed', 'pages build and deployment'),
    run('google-sheets-sha', 'success'),
    run('service-worker-sha', 'failure'),
  ],
};

let browser, page, errors;
before(async () => {
  browser = await chromium.launch();
  page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.route('https://api.github.com/**', route => {
    const u = route.request().url();
    const body = u.includes('/commits') ? FIXTURE.commits : u.includes('/pulls') ? FIXTURE.pulls : { workflow_runs: FIXTURE.runs };
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
  });
  await page.goto(PAGE);
  await page.waitForSelector('.card');
});
after(async () => { await browser.close(); });

test('Branches: oldest at the top, open branches at the bottom', async () => {
  const titles = await page.$$eval('.tl .t', els => els.map(e => e.textContent.trim()));
  assert.deepEqual(titles, [
    'Initial commit', 'Habit tracker prototype', 'old-idea', 'fullscreen-app',
    'Merge fullscreen-app', 'google-sheets', 'service-worker',
  ]);
  assert.deepEqual(errors, []);
});

test('Branches: each state gets the right colour and label', async () => {
  const cards = await page.$$eval('.card', els => els.map(e => ({ cls: e.className, text: e.textContent })));
  const by = ref => cards.find(c => c.text.includes(ref));
  assert.match(by('fullscreen-app').cls, /merged/);
  assert.match(by('old-idea').cls, /closed/);
  assert.match(by('google-sheets').cls, /open/);
  assert.match(by('google-sheets').text, /✅ tests pass/);
  assert.match(by('service-worker').cls, /fail/);
  assert.match(by('service-worker').text, /🔴 tests failed/);
});

test('Branches: cards link to their pull requests', async () => {
  assert.equal(await page.getAttribute('.card.merged', 'href'), URL_PR(1));
});

test('Branches: header shows main status and what is waiting', async () => {
  const status = await page.textContent('#status');
  assert.match(status, /main ✅ tests pass/);
  assert.match(status, /2 waiting for you/);
});
