#!/usr/bin/env node
/**
 * Photograph tackle, boats and fish for the shop, the inventory, the map and the journal, in about a second each.
 *   node tools/shop.mjs lure-spoon-14,rainbow-trout     writes public/assets/shop/<id>.webp or public/assets/fish/<id>.webp
 *   node tools/shop.mjs new                             everything that has no picture yet
 *   node tools/shop.mjs tackle | boats | fish           all of them
 *   node tools/shop.mjs lure-spoon-14,reel-2500 --sheet shots/sheet.jpg   puts them side by side and writes nothing else
 * Start `npx vite` first. The models of the tackle are in tools/studio/models.ts. Fish and boats are those of the game.
 */
import { existsSync, mkdirSync } from 'node:fs';
import { chromium } from 'playwright-core';
import sharp from 'sharp';
const a = process.argv.slice(2), what = a.shift() ?? 'new', opt = { port: 5173, sheet: '' };
for (let i = 0; i < a.length; i += 2) opt[a[i].replace('--', '')] = a[i + 1];
const b = await chromium.launch({ executablePath: process.env.CHROME ?? '/opt/pw-browsers/chromium', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const p = await b.newPage({ viewport: { width: 1280, height: 800 } });
let failed = false;
p.on('console', (m) => { if (m.type() === 'error' && !/404/.test(m.text())) console.log(m.text().slice(0, 1500)); });
p.on('pageerror', (e) => { failed = true; console.log('pageerror', e.message); });
await p.goto(`http://localhost:${opt.port}/tools/studio/studio.html`);
await p.waitForFunction(() => window.done, null, { timeout: 60000 });
const { tackle, boats, fish } = await p.evaluate(() => ({ tackle: window.tackleIds, boats: window.boatIds, fish: window.fishIds }));
const root = new URL('../public/assets/', import.meta.url).pathname, file = (id) => `${root}${fish.includes(id) ? 'fish' : 'shop'}/${id}.webp`;
for (const d of ['shop', 'fish']) mkdirSync(root + d, { recursive: true });
const ids = what === 'tackle' ? tackle : what === 'boats' ? boats : what === 'fish' ? fish : what === 'new' ? [...tackle, ...boats, ...fish].filter((id) => !existsSync(file(id))) : what.split(',');
const tiles = [];
for (const id of ids) {
  const png = Buffer.from((await p.evaluate((x) => window.shoot(x), id)).split(',')[1], 'base64');
  if (opt.sheet) tiles.push(await sharp(png).resize(400, 250).flatten({ background: '#1b2624' }).toBuffer());
  else { await sharp(png).resize(640, 400, { kernel: 'lanczos3' }).webp({ quality: 84, alphaQuality: 90, effort: 5 }).toFile(file(id)); console.log(file(id).slice(root.length)); }
}
if (opt.sheet) { const cols = Math.min(4, tiles.length); await sharp({ create: { width: cols * 400, height: Math.ceil(tiles.length / cols) * 250, channels: 3, background: '#1b2624' } }).composite(tiles.map((input, i) => ({ input, left: (i % cols) * 400, top: Math.floor(i / cols) * 250 }))).jpeg({ quality: 90 }).toFile(opt.sheet); }
await b.close();
process.exit(failed ? 1 : 0);
