#!/usr/bin/env node
/**
 * Take pictures of the game without a graphics card.
 *   node tools/shot.mjs out.jpg [--at bow-river] [--quality high] [--w 1280] [--h 720] [--frames 40] [--dpr 1] [--js "game.env.hour = 6"]
 * Start `npx vite` first. --js runs after loading, with `game`, `THREE`-free helpers and `look(yawDeg, pitchDeg)`.
 */
import { chromium } from 'playwright-core';
const a = process.argv.slice(2), opt = { at: 'bow-river', quality: 'high', w: 1280, h: 720, frames: 40, js: '', port: 5173, dpr: 1 };
const out = a[0];
for (let i = 1; i < a.length; i += 2) opt[a[i].replace('--', '')] = a[i + 1];
const b = await chromium.launch({ executablePath: process.env.CHROME ?? '/opt/pw-browsers/chromium', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const p = await b.newPage({ viewport: { width: +opt.w, height: +opt.h }, deviceScaleFactor: +opt.dpr });
const seen = new Set();
p.on('console', (m) => { const t = m.text().replace(/0x[0-9a-f]+/g, ''); if ((m.type() === 'error' || m.type() === 'warning') && !seen.has(t) && !/ReadPixels/.test(t)) { seen.add(t); console.log(m.type(), t.slice(0, 1500)); } });
p.on('pageerror', (e) => console.log('pageerror', e.message, e.stack?.slice(0, 400)));
const t0 = Date.now();
await p.goto(`http://localhost:${opt.port}/?still=1&at=${opt.at}&quality=${opt.quality}`);
await p.waitForFunction(() => document.querySelector('.load.gone') || /could not/.test(document.querySelector('.load [role=status]')?.textContent ?? ''), null, { timeout: 240000 });
console.log('loaded', ((Date.now() - t0) / 1000).toFixed(1), 's');
const shots = opt.js.split('|||');
for (let i = 0; i < shots.length; i++) {
  await p.evaluate(([js, frames]) => {
    const g = window.game; g.desktop.enabled = true; window.ui.open(false);
    window.look = (yaw, pitch = 0) => { g.player.yaw = (-yaw * Math.PI) / 180; g.desktop.setPitch((pitch * Math.PI) / 180); };
    window.steps = (n, fn) => { for (let k = 0; k < n; k++) { fn?.(k); g.step(1 / 60); } };
    // eslint-disable-next-line no-new-func
    new Function('g', js)(g);
    if (/env|sky/.test(js)) { g.env.apply(); g.sky.bakeNow(); }
    window.steps(+frames); g.draw(); g.draw();
    window.ui.update(); window.ui.drawDepth(); g.onDrawn(0.016);
  }, [shots[i], opt.frames]);
  const path = shots.length > 1 ? out.replace(/(\.\w+)$/, `-${i}$1`) : out;
  await p.screenshot({ path, type: 'jpeg', quality: 90, animations: 'disabled', timeout: 120000 });
}
console.log(await p.evaluate(() => JSON.stringify({ calls: window.game.renderer.info.render.calls, tris: window.game.renderer.info.render.triangles, exposure: window.game.sky.exposure })));
console.log('done', ((Date.now() - t0) / 1000).toFixed(1), 's');
await b.close();
