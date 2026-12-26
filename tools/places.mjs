#!/usr/bin/env node
/**
 * Take the picture of a place for the world map and the loading screen: public/assets/places/<id>.webp, 1600 x 900, without rod and hands.
 *   node tools/places.mjs milford-sound [--yaw 340] [--pitch 2] [--hour 18.5] [--weather fiord-still] [--x 0 --z 0] [--fov 60] [--out shots/try.jpg]
 * Without a name it does every place as the player first sees it. Start `npx vite` first. A place takes about a minute.
 */
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright-core';
import sharp from 'sharp';
const a = process.argv.slice(2), ids = a[0] && !a[0].startsWith('--') ? a.shift().split(',') : null, opt = { port: 5173, quality: 'high' };
for (let i = 0; i < a.length; i += 2) opt[a[i].replace('--', '')] = a[i + 1];
const dir = new URL('../public/assets/places/', import.meta.url).pathname;
mkdirSync(dir, { recursive: true });
const b = await chromium.launch({ executablePath: process.env.CHROME ?? '/opt/pw-browsers/chromium', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
let list = ids;
if (!list) { const p = await b.newPage(); await p.goto(`http://localhost:${opt.port}/?still=1`); await p.waitForFunction(() => window.places); list = await p.evaluate(() => window.places); await p.close(); }
for (let i = 0; i < list.length; i++) {
  const p = await b.newPage({ viewport: { width: 1600, height: 900 } });
  p.on('pageerror', (e) => console.log('pageerror', e.message));
  await p.goto(`http://localhost:${opt.port}/?still=1&at=${list[i]}&quality=${opt.quality}`);
  await p.waitForFunction(() => document.querySelector('.load.gone'), null, { timeout: 300000 });
  await p.evaluate((o) => {
    const g = window.game, n = (k) => (o[k] === undefined ? null : Number(o[k])), sp = g.location.spawn;
    document.querySelector('#ui').hidden = true;
    g.desktop.enabled = true;
    if (n('hour') !== null) g.env.hour = n('hour');
    if (o.weather) g.env.set?.(o.weather);
    if (n('x') !== null) g.player.place(n('x'), n('z'), sp.heading);
    g.player.yaw = (-(n('yaw') ?? sp.heading) * Math.PI) / 180; g.desktop.setPitch(((n('pitch') ?? 1) * Math.PI) / 180);
    if (n('fov')) { g.camera.fov = n('fov'); g.camera.updateProjectionMatrix(); }
    g.env.apply(); g.sky.bakeNow();
    for (let k = 0; k < 40; k++) g.step(1 / 60);
    // Nothing of the angler belongs in the picture.
    for (const m of [g.rod.group, g.lure.group, g.lure.bait, g.line.mesh, g.hand.group, g.offHand.group, g.body.group]) m.visible = false;
    g.scene.traverse((m) => { if (m.userData.angler) m.visible = false; });
    g.draw(); g.draw();
  }, opt);
  const shot = await p.screenshot({ type: 'png', timeout: 200000 });
  const out = opt.out ?? `${dir}${list[i]}.webp`;
  await sharp(shot).webp({ quality: 80, effort: 6 }).toFile(out.replace(/\.jpg$/, '.webp'));
  console.log(list[i], out);
  await p.close();
}
await b.close();
