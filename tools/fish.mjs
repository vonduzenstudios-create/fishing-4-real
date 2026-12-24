#!/usr/bin/env node
/**
 * Take a picture of fish models by themselves, in a few seconds.
 *   node tools/fish.mjs shots/fish.jpg nile-perch,nile-tilapia [--view side|other|top|below|front|three] [--zoom 4 --u 0.1 --y 0.02] [--far 1] [--w 1400] [--h 800]
 * Without names it shows every fish. Start `npx vite` first.
 */
import { chromium } from 'playwright-core';
const a = process.argv.slice(2), out = a.shift(), ids = a[0] && !a[0].startsWith('--') ? a.shift() : 'all', opt = { w: 1400, h: 800, port: 5173 };
for (let i = 0; i < a.length; i += 2) opt[a[i].replace('--', '')] = a[i + 1];
const { w, h, port, ...rest } = opt;
const b = await chromium.launch({ executablePath: process.env.CHROME ?? '/opt/pw-browsers/chromium', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const p = await b.newPage({ viewport: { width: +w, height: +h } });
let failed = false;
p.on('console', (m) => { if ((m.type() === 'error' && !/404/.test(m.text())) || (m.type() === 'warning' && !/ReadPixels|GPU stall/.test(m.text()))) console.log(m.type(), m.text().slice(0, 1800)); });
p.on('pageerror', (e) => { failed = true; console.log('pageerror', e.message); });
p.on('response', (r) => { if (r.status() >= 500) { console.log('The page does not compile:', r.url()); process.exit(1); } });
await p.goto(`http://localhost:${port}/tools/fish.html?${new URLSearchParams({ id: ids, ...rest })}`);
await p.waitForFunction(() => window.done, null, { timeout: 45000 }).catch(() => { failed = true; });
await p.screenshot({ path: out, type: 'jpeg', quality: 92, timeout: 120000 });
console.log(await p.evaluate(() => JSON.stringify(window.info ?? {})));
await b.close();
process.exit(failed ? 1 : 0);
