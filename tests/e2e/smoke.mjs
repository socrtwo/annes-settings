// Browser test of the web build with the demonstration device: list, search, details, edit, revert, snapshot.
// Needs a build (npm run build) and Playwright with Chromium. Writes screenshots to test-results/.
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
    const page = await browser.newPage({ viewport });
    const errors = [];
    page.on('pageerror', (e) => errors.push(String(e)));
    page.on('console', (m) => { if (m.type() === 'error' && !/api\.github|githubusercontent|Failed to load resource/.test(m.text())) errors.push(m.text()); });
    page.on('dialog', (d) => d.dismiss());
    await page.goto(url);
    await page.waitForSelector('.row', { timeout: 15000 });
    const rows = await page.locator('.row').count();
    if (rows < 100) fail(`${name}: only ${rows} rows`);
    await page.screenshot({ path: `test-results/${name}-list.png` });

    await page.fill('#find', 'animator duration');
    await page.waitForTimeout(150);
    const first = await page.locator('.row .key').first().textContent();
    if (first !== 'animator_duration_scale') fail(`${name}: search found ${first}`);
    await page.locator('.row').first().click();
    await page.waitForSelector('.detail-key');
    await page.screenshot({ path: `test-results/${name}-details.png` });

    // edit, then revert
    await page.locator('.details button', { hasText: 'Edit' }).click();
    await page.waitForSelector('.dialog input, .dialog select');
    const input = page.locator('.dialog input[type=text]');
    await input.fill('0.5');
    await page.screenshot({ path: `test-results/${name}-edit.png` });
    await page.locator('.dialog button.primary').click();
    await page.waitForTimeout(150);
    const v = await page.locator('.value-big').textContent();
    if (v !== '0.5') fail(`${name}: value after edit is ${v}`);
    await page.locator('.details button', { hasText: 'Revert' }).click();
    await page.waitForTimeout(150);
    const back = await page.locator('.value-big').textContent();
    if (back === '0.5') fail(`${name}: revert did not change the value`);

    // command search finds and runs a command
    await page.keyboard.press('Escape');
    await page.keyboard.press('Alt+q');
    await page.waitForSelector('.search-results .result');
    await page.keyboard.type('changed by me');
    await page.keyboard.press('Enter');
    await page.waitForTimeout(200);
    const changed = await page.locator('.row').count();
    if (changed !== 1) fail(`${name}: Changed by Me shows ${changed} rows`);
    await page.screenshot({ path: `test-results/${name}-changed.png` });

    if (errors.length) fail(`${name}: page errors: ${errors.join(' | ')}`);
    await page.close();
  }
} finally {
  await browser.close();
  server.close();
}
if (!process.exitCode) console.log('e2e ok');
