// Browser test of the web build with the demonstration device, at phone and desktop sizes:
// home categories, a category page, presets, list switches and drop-downs, a slider, revert,
// search, feature flags, the Access page, All keys and command search. Screenshots go to test-results/.
import { createServer } from 'node:http';
import { readFileSync, existsSync, mkdirSync } from 'node:fs';
import { extname, join, normalize } from 'node:path';
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');

const dist = new URL('../../dist/', import.meta.url).pathname;
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json' };
const server = createServer((req, res) => {
  const p = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)).replace(/^\/+/, '') || 'index.html';
  const f = join(dist, p);
  if (!f.startsWith(dist) || !existsSync(f)) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'content-type': types[extname(f)] ?? 'application/octet-stream' });
  res.end(readFileSync(f));
}).listen(0);
const url = `http://127.0.0.1:${server.address().port}/`;
mkdirSync('test-results', { recursive: true });

const fail = (m) => { console.error('FAIL:', m); process.exitCode = 1; };
const browser = await chromium.launch();
try {
  for (const [name, viewport] of [['phone', { width: 390, height: 844 }], ['desktop', { width: 1280, height: 800 }]]) {
    const phone = viewport.width < 760;
    const page = await browser.newPage({ viewport });
    const errors = [];
    page.on('pageerror', (e) => errors.push(String(e)));
    page.on('console', (m) => { if (m.type() === 'error' && !/api\.github|githubusercontent|Failed to load resource/.test(m.text())) errors.push(m.text()); });
    page.on('dialog', (d) => d.dismiss());
    const back = async () => { if (phone) await page.locator('.details .back').click(); };
    const curval = () => page.locator('.details .curval').textContent();

    await page.goto(url);
    await page.waitForSelector('.navrow', { timeout: 15000 });
    if ((await page.locator('.navrow').count()) < 12) fail(`${name}: too few categories on Home`);
    await page.screenshot({ path: `test-results/${name}-home.png` });

    // Display ▸ Screen timeout: preset buttons, then Revert
    await page.locator('.navrow', { hasText: 'Display' }).click();
    await page.locator('.frow', { hasText: 'Screen timeout' }).first().click();
    await page.locator('.details .preset', { hasText: '2 min' }).click();
    await page.waitForTimeout(150);
    if ((await curval()) !== '2 min') fail(`${name}: screen timeout shows ${await curval()} after choosing 2 min`);
    await page.screenshot({ path: `test-results/${name}-timeout.png` });
    await page.locator('.details button', { hasText: 'Revert' }).click();
    await page.waitForTimeout(150);
    if ((await curval()) === '2 min') fail(`${name}: Revert did not change screen timeout`);
    await back();

    // Display ▸ Brightness: slider
    await page.locator('.frow', { hasText: /^Brightness/ }).first().click();
    await page.locator('.details input[type=range]').fill('200');
    await page.locator('.details input[type=range]').dispatchEvent('change');
    await page.waitForTimeout(150);
    if ((await curval()) !== '200') fail(`${name}: brightness slider shows ${await curval()}`);
    await back();
    await page.locator('.pagehead .back').click();

    // search, then a drop-down in the list
    await page.fill('#find', 'animator duration');
    await page.waitForTimeout(150);
    const row = page.locator('.frow', { hasText: 'Animator duration scale' }).first();
    await row.locator('select').selectOption('0.5');
    await page.waitForTimeout(150);
    if (!(await row.locator('.fsum').textContent()).startsWith('0.5×')) fail(`${name}: list drop-down did not change the summary`);
    await page.fill('#find', '');

    // Accessibility ▸ a switch in the list
    await page.locator('.navrow', { hasText: 'Accessibility' }).click();
    const sw = page.locator('.frow input[role=switch]').first();
    const before = await sw.isChecked();
    await page.locator('.frow .switch').first().click();
    await page.waitForTimeout(150);
    if ((await sw.isChecked()) === before) fail(`${name}: list switch did not change`);
    await page.screenshot({ path: `test-results/${name}-accessibility.png` });
    await page.locator('.pagehead .back').click();

    // feature flags
    await page.locator('.navrow', { hasText: 'Feature flags' }).click();
    if ((await page.locator('.frow').count()) < 5) fail(`${name}: feature flags not listed`);
    await page.locator('.pagehead .back').click();

    // Access page
    await page.locator('.navrow', { hasText: 'Access' }).last().click();
    if ((await page.locator('.accesspage input[role=switch]').count()) < 5) fail(`${name}: Access page lacks switches`);
    await page.screenshot({ path: `test-results/${name}-access.png` });
    await page.locator('.pagehead .back').click();

    // Changed by me (raw key list): screen timeout, brightness, animator scale, the switch
    await page.locator('.navrow', { hasText: 'Changed by me' }).click();
    await page.waitForSelector('.row');
    const changed = await page.locator('.row').count();
    if (changed !== 4) fail(`${name}: Changed by me shows ${changed} rows`);

    // command search runs a command
    await page.keyboard.press('Alt+q');
    await page.waitForSelector('.search-results .result');
    await page.keyboard.type('settings home');
    await page.keyboard.press('Enter');
    await page.waitForSelector('.navrow');

    if (errors.length) fail(`${name}: page errors: ${errors.join(' | ')}`);
    await page.close();
  }
} finally {
  await browser.close();
  server.close();
}
if (!process.exitCode) console.log('e2e ok');
