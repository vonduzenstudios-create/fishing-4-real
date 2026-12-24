#!/usr/bin/env node
/**
 * Count the triangles and draw calls of places, without a graphics card. Start `npx vite --port 5173` first.
 *   node tools/speed.mjs [--at milford-sound,gamada-river] [--quality medium]
 * It cannot tell the time a real card needs. For that, open public/speed.html (…/speed.html on the live site) on a real computer.
 */
import { chromium } from 'playwright-core';
const a = process.argv.slice(2), opt = { at: '', quality: 'medium', port: 5173 };
for (let i = 0; i < a.length; i += 2) opt[a[i].replace('--', '')] = a[i + 1];
const b = await chromium.launch({ executablePath: process.env.CHROME ?? '/opt/pw-browsers/chromium', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const p = await b.newPage();
p.on('pageerror', (e) => console.log('pageerror', e.message));
await p.goto(`http://localhost:${opt.port}/speed.html?run=1&count=1&size=96x72&quality=${opt.quality}${opt.at ? `&at=${opt.at}` : ''}`);
await p.waitForFunction(() => window.finished, null, { timeout: 900000 });
for (const r of await p.evaluate(() => window.results)) {
  console.log(`\n${r.at} ${r.quality}`, r.error ?? `total ${JSON.stringify(r.total)} load ${r.load}s`);
  if (r.error) continue;
  console.log(Object.entries(r.passes).map(([k, v]) => `${k} ${v.tris}M/${v.calls}`).join('  '));
  for (const x of r.big.slice(0, 10)) console.log('  ', x.join('  '));
}
await b.close();
