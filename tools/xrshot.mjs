#!/usr/bin/env node
/**
 * Take a picture of both eyes in an emulated headset, without a headset or a graphics card.
 *   node tools/xrshot.mjs out.jpg [--at bow-river] [--quality low] [--w 1000] [--h 540] [--yaw 20] [--pitch -10] [--menu comfort] [--first 1] [--js "right.updateButtonValue('trigger', 1); await run(0.2)"]
 * Start `npx vite` first. --js runs in the session with `g` (the game), `device`, `left` and `right` (IWER controllers),
 * and `run(seconds)`, which plays without drawing. Buttons: trigger, squeeze, thumbstick, a-button, b-button, x-button, y-button.
 */
import { writeFileSync } from 'node:fs';
import { chromium } from 'playwright-core';
const a = process.argv.slice(2), opt = { at: 'bow-river', quality: 'low', w: 1000, h: 540, yaw: 0, pitch: -10, js: '', port: 5173 };
for (let i = 1; i < a.length; i += 2) opt[a[i].replace('--', '')] = a[i + 1];
const b = await chromium.launch({ executablePath: process.env.CHROME ?? '/opt/pw-browsers/chromium', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const p = await b.newPage({ viewport: { width: +opt.w, height: +opt.h } });
p.on('console', (m) => { if (m.type() === 'error') console.log(m.text().slice(0, 1500)); });
p.on('pageerror', (e) => console.log('pageerror', e.message));
await p.addInitScript({ path: new URL('../node_modules/iwer/build/iwer.min.js', import.meta.url).pathname });
await p.addInitScript(() => {
  const d = window.device = new window.IWER.XRDevice(window.IWER.metaQuest3, { stereoEnabled: true });
  d.installRuntime({ forceInstall: true });
  d.position.set(0, 1.65, 0);
});
await p.goto(`http://localhost:${opt.port}/?still=1&at=${opt.at}&quality=${opt.quality}`);
await p.waitForFunction(() => document.querySelector('.load.gone'), null, { timeout: 240000 });
const picture = await p.evaluate(async (o) => {
  const g = window.game, d = window.device, left = d.controllers.left, right = d.controllers.right, r = g.renderer;
  const y = (-o.yaw * Math.PI) / 360, x = (o.pitch * Math.PI) / 360, { sin, cos } = Math;
  left.position.set(-0.2, 1.1, -0.35); right.position.set(0.2, 1.1, -0.35);
  if (o.first) { g.step(1 / 60); g.draw(); } // as if the player had looked at the flat screen before
  await g.enterVR();
  const frame = () => new Promise((done) => r.xr.getSession().requestAnimationFrame(done));
  const run = async (s) => { await frame(); for (let k = 0; k < s * 60; k++) g.step(1 / 60); };
  r.setAnimationLoop(() => g.step(1 / 60));
  await run(0.1);
  // The game turns the room so that a new player faces the water. Look around only after that.
  d.quaternion.set(cos(y) * sin(x), sin(y) * cos(x), -sin(y) * sin(x), cos(y) * cos(x));
  await run(0.6);
  const Run = Object.getPrototypeOf(async () => {}).constructor;
  await new Run('g', 'device', 'left', 'right', 'run', o.js)(g, d, left, right, run);
  if (o.menu) { const m = g.panel.menu; m.open(true); m.page = o.menu; m.dirty = true; await run(0.1); }
  let n = 0, url = '';
  r.setAnimationLoop(() => { if (url) return; g.step(1 / 60); g.draw(); if (++n === 3) url = r.domElement.toDataURL('image/jpeg', 0.9); }); // the canvas is only readable inside the frame
  while (!url) await frame();
  return url;
}, { yaw: +opt.yaw, pitch: +opt.pitch, js: opt.js, menu: opt.menu, first: opt.first });
writeFileSync(a[0], Buffer.from(picture.split(',')[1], 'base64'));
await b.close();
