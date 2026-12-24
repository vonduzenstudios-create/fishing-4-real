#!/usr/bin/env node
/**
 * Take a picture of how fish are held, as the angler sees it, in a few seconds. A number after the name is the weight in kg.
 *   node tools/hold.mjs shots/hold.jpg rainbow-trout:1.1,arapaima:90 [--view eye|near|front|below|left|right|top] [--zoom 2] [--hand 0] [--pitch -12] [--t 3]
 * Start `npx vite` first.
 */
import { chromium } from 'playwright-core';
const a = process.argv.slice(2), out = a.shift(), ids = a.shift(), opt = { w: 1400, h: 800, port: 5173 };
for (let i = 0; i < a.length; i += 2) opt[a[i].replace('--', '')] = a[i + 1];
const { w, h, port, ...rest } = opt;
const b = await chromium.launch({ executablePath: process.env.CHROME ?? '/opt/pw-browsers/chromium', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const p = await b.newPage({ viewport: { width: +w, height: +h } });
let failed = false;
p.on('console', (m) => { if (m.type() === 'log') console.log(m.text()); });
p.on('console', (m) => { if ((m.type() === 'error' && !/404/.test(m.text())) || (m.type() === 'warning' && !/ReadPixels|GPU stall/.test(m.text()))) console.log(m.type(), m.text().slice(0, 1800)); });
p.on('pageerror', (e) => { failed = true; console.log('pageerror', e.message); });
p.on('response', (r) => { if (r.status() >= 500) { console.log('The page does not compile:', r.url()); process.exit(1); } });
await p.goto(`http://localhost:${port}/tools/hold.html?${new URLSearchParams({ id: ids, ...rest })}`);
await p.waitForFunction(() => window.done, null, { timeout: 60000 }).catch(() => { failed = true; });
await p.screenshot({ path: out, type: 'jpeg', quality: 92, timeout: 120000 });
console.log(await p.evaluate(() => JSON.stringify(window.info ?? {})));
await b.close();
process.exit(failed ? 1 : 0);
