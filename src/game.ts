import * as THREE from 'three';
import { EventBus } from './core/events';
import { Environment } from './core/environment';
import { clamp, damp, rng, smoothstep } from './core/math';
import { Pace, STEPS } from './core/pace';
import { AutoScale, type Quality } from './core/quality';
import { legends, locations, species } from './content/registry';
import type { LocationDef } from './content/types';
import { Harbour } from './harbour';
import { landing } from './input/cast';
import { DesktopControls, Player, VIEW, XRControls } from './input/controls';
import { GameAudio } from './audio/audio';
import { Coach, DESK, headset, loadOf } from './progression/coach';
import { Contest, scoreText, type ContestDef } from './progression/contest';
import { Progression } from './progression/save';
import { feedTaste } from './sim/feed';
import type { Fish } from './sim/fish';
import type { Rest } from './sim/rest';
import { holdKind } from './sim/hold';
import { DepthGauge } from './sim/gauge';
import { Session, type AnglerInput } from './sim/session';
import type { Loadout } from './sim/types';
import { loadModel } from './render/assets';
import { Field } from './render/field';
import { FishModel } from './render/fishModel';
import { G } from './render/globals';
import { IceKit } from './render/iceKit';
import { IceSheet } from './sim/ice';
import { AugerModel } from './render/auger';
import { Flasher } from './render/flasher';
import { Headlamp } from './render/headlamp';
import { Hand, RELAXED, STICK } from './render/hands';
import { mixPose } from './render/grip';
import { Hold, type Angler } from './render/hold';
import { AimRing } from './render/aim';
import { Crumbs } from './render/crumbs';
import { bakeNoise2D } from './render/noise';
import { disposeTree } from './render/dispose';
import { Passage } from './ui/passage';
import { Precipitation } from './render/precipitation';
import { multisampledXR } from './render/xrContext';
import { Veil } from './render/veil';
import { beforeLids } from './render/boats/kit';
import { Post } from './render/post';
import { Body } from './render/body';
import { Scatter } from './render/scatter';
import { Sight, TURN } from './render/sight';
import { Sky } from './render/sky';
import { SplashDrops } from './render/splash';
import { setSharedNoise } from './render/surface';
import { StandModel } from './render/stand';
import { LineModel, LureModel, RodModel } from './render/tackleModel';
import { Backdrop, buildTerrain, groundFunction, SPLAT_EXTENT, surfaceFunction } from './render/terrain';
import { installToneMapping } from './render/tonemap';
import { Water } from './render/water';
import { XRPanel } from './ui/xrPanel';

/** From this near one can take a rod from its stand, and this far one can throw groundbait, metres. */
const ARM = 3.2, FEED_REACH = 24;

/** Puts the parts together and runs the frame. Rules live in sim/, looks in render/, data in content/. */
export class Game {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(VIEW, 1, 0.06, 26000);
  readonly bus = new EventBus();
  readonly progress = new Progression(this.bus);
  readonly audio = new GameAudio(this.bus);
  /** How deep the bait is and what lies below it, for the screen and the headset. */
  readonly gauge = new DepthGauge(this.bus);
  /** What works and what does not, in words. */
  readonly coach = new Coach();
  /** The contest that the player is in, and the one that has just ended. */
  contest: Contest | null = null; result: Contest | null = null;
  /** Runs after every frame on the flat screen. */
  onDrawn: (dt: number) => void = () => {};
  readonly sky: Sky;
  readonly water: Water;
  readonly player: Player;
  readonly desktop: DesktopControls;
  readonly xr: XRControls;
  location!: LocationDef;
  env!: Environment;
  session!: Session;
  playing = false;
  time = 0;
  onHelp: () => void = () => {};
  /** A page of the menu hides the whole view. The world stands still then, and nothing is drawn. */
  covered = false;
  private post: Post;
  field!: Field;
  /** What one stands on, and the bed below the water. They differ where there is ice. */
  ground: (x: number, z: number) => number = () => 0;
  bed: (x: number, z: number) => number = () => 0;
  ice: IceSheet | null = null;
  private kit: IceKit | null = null;
  private auger: AugerModel | null = null; private flasher: Flasher | null = null;
  private stride = 0; private motor = 0;
  private falling: Precipitation;
  readonly headlamp = new Headlamp();
  readonly veil = new Veil();
  private lamp = false; private dusky = false;
  /** How far the eyes have opened for the dark of a hole, 0..1. */
  private adapted = 0;
  scatter: Scatter | null = null; private inView: Sight | null = null;
  private updaters: ((dt: number, time: number) => void)[] = [];
  /** What is in the scene at every place. */
  private always: Set<THREE.Object3D>;
  private terrain: Awaited<ReturnType<typeof buildTerrain>> | null = null;
  private passage: Passage | null = null; private between = false;
  private rod!: RodModel; private lure!: LureModel; private line!: LineModel;
  private hand: Hand | null = null; private offHand: Hand | null = null;
  private fishModels = new Map<Fish, FishModel>();
  /** The landed fish in the hands of the player, until it has swum away. */
  hold: Hold | null = null;
  readonly body: Body;
  readonly drops: SplashDrops;
  /** The boats for hire, and the one that the player is in. */
  readonly harbour = new Harbour(this);
  /** Rods that fish by themselves on the bank. */
  readonly stands: StandModel[] = [];
  private readonly crumbs = new Crumbs();
  private readonly ring = new AimRing();
  /** Where the cast that is being loaded will come down, and how far that is. */
  readonly mark = new THREE.Vector3(); reach = 0;
  private turns = 0;
  readonly input: AnglerInput = { rodBase: new THREE.Vector3(), rodAxis: new THREE.Vector3(0, 1, 0), reel: 0, release: null, action: null, angler: new THREE.Vector3() };
  private panel: XRPanel;
  private last = 0;
  /** Frames a second, averaged. */
  fps = 60;
  readonly auto: AutoScale;
  private frames = 0;
  private wade = new THREE.Vector3();
  private rise = 3;
  private first = true;

  constructor(canvas: HTMLCanvasElement, readonly q: Quality) {
    installToneMapping();
    this.auto = new AutoScale(q.name);
    this.renderer = new THREE.WebGLRenderer({ canvas, context: multisampledXR(canvas, !q.post) });
    const r = this.renderer;
    r.setPixelRatio(q.pixelRatio);
    r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap; r.shadowMap.autoUpdate = false;
    r.toneMapping = THREE.CustomToneMapping;
    r.xr.enabled = true;
    r.xr.setReferenceSpaceType('local-floor');
    r.xr.setFramebufferScaleFactor(q.name === 'low' ? 1 : 1.2);
    const noise = bakeNoise2D(r);
    setSharedNoise(noise);
    this.sky = new Sky(r, q);
    this.water = new Water(r, q, noise);
    this.post = new Post(r, q);
    this.player = new Player(this.camera, (x, z) => this.harbour.walk(x, z));
    this.desktop = new DesktopControls(this.player, canvas, () => this.onHelp());
    this.xr = new XRControls(r, this.player);
    this.body = new Body((x, z) => this.harbour.footing(x, z));
    this.drops = new SplashDrops((x, z, s) => this.water.ripples.add(x, z, 0.05, -s * 0.6));
    this.falling = new Precipitation(q);
    this.panel = new XRPanel(this);
    this.scene.add(this.sky.dome, this.sky.night.group, this.sky.sun, this.sky.sun.target, this.water.mesh, this.player.rig, this.body.group, this.drops.mesh, this.falling.group, this.panel.group, this.veil.mesh, this.ring.mesh, this.crumbs.group);
    this.always = new Set(this.scene.children);
    this.scene.matrixWorldAutoUpdate = true;
    const { bus } = this;
    this.desktop.onLamp = this.xr.onLamp = () => { this.headlamp.toggle(); this.xr.pulse(0.3, 15); this.audio.press(); };
    bus.on('splash', (e) => { this.water.ripples.add(e.x, e.z, 0.1 + e.strength * 0.1, -0.03 - e.strength * 0.05); this.drops.burst(e.x, e.z, e.strength * 0.4); });
    bus.on('jump', (e) => { this.water.ripples.add(e.x, e.z, 0.35, -0.14); this.drops.burst(e.x, e.z, clamp(0.4 + e.weight * 0.15)); });
    beforeLids(this.body.group);
    this.desktop.onDeed = (key) => { this.harbour.press(key); }; this.xr.onAnchor = () => { this.harbour.press('G'); };
    const tell = (why: string | null) => { if (why) bus.emit('message', { text: why }); };
    this.desktop.onStand = () => tell(this.useStand()); this.desktop.onFeed = () => tell(this.throwFeed());
    this.desktop.onDrag = () => { this.xr.pulse(0.2, 10); this.audio.dial(); };
    bus.on('hooked', () => { const p = this.session.hook; this.water.ripples.add(p.x, p.z, 0.3, -0.08); if (p.y > -1) this.drops.burst(p.x, p.z, clamp(0.25 + this.session.hooked!.weight * 0.08)); this.xr.pulse(1, 160); this.desktop.kick(clamp(0.5 + this.session.hooked!.weight * 0.05)); });
    bus.on('thrash', (e) => { this.water.ripples.add(e.x, e.z, 0.12 + e.strength * 0.2, -0.02 - e.strength * 0.06); this.drops.burst(e.x, e.z, e.strength * 0.7); });
    bus.on('fed', (e) => { this.water.ripples.add(e.x, e.z, 0.22, -0.07); this.drops.burst(e.x, e.z, 0.35); });
    bus.on('alarm', (e) => { if (e.state === 'touch') this.stands.find((s) => s.rest.rig === e.rig)?.ring(this.beeper(e.rig)); if (e.state === 'bite' || e.state === 'run') bus.emit('message', { text: e.state === 'bite' ? `Bite on rod ${e.rig + 1}!` : `Fish on rod ${e.rig + 1}! Go and take it` }); });
    bus.on('snag', ({ on }) => { this.xr.pulse(on ? 0.9 : 0.4, on ? 120 : 40); bus.emit('message', { text: on ? 'Stuck on the bottom. Free it with short jerks of the rod' : 'It came free' }); });
    bus.on('turned', () => { this.xr.pulse(0.8, 70); this.desktop.kick(0.25); });
    bus.on('lost', () => this.desktop.kick(0.7));
    bus.on('landed', (r) => { const c = this.contest; if (!c) return; const led = c.place === 1 && c.you.fish > 0; if (!c.add(r)) bus.emit('message', { text: 'This one does not count in the contest' }); else if (!led && c.place === 1) bus.emit('contest', { state: 'lead' }); });
    bus.on('strike', () => { const p = this.session.hook; if (p.y > -0.6) { this.water.ripples.add(p.x, p.z, 0.25, 0.07); this.drops.burst(p.x, p.z, 0.25); } this.xr.pulse(0.8, 90); });
    bus.on('nibble', () => { const p = this.session.tether.pos; if (this.session.terminal.type === 'floatRig') this.water.ripples.add(p.x, p.z, 0.06, -0.02); this.xr.pulse(0.45, 45); });
    bus.on('drilled', ({ x, z }) => { this.kit?.rebuild(); this.xr.pulse(0.9, 200); this.drops.burst(x, z, 0.35); });
    bus.on('reelClick', ({ slip }) => this.xr.pulse(slip ? 0.35 : 0.12, 12, slip ? this.xr.rodHand : this.xr.freeHand));
    bus.on('kept', () => this.hold?.leave('keep', this.angler())); bus.on('released', () => this.hold?.leave('release', this.angler()));
    addEventListener('resize', () => this.resize());
    this.resize();
  }

  resize() {
    if (this.renderer.xr.isPresenting) return;
    const w = innerWidth, h = innerHeight;
    if (!this.q.post) this.renderer.setPixelRatio(this.q.pixelRatio * this.auto.scale);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h; this.camera.updateProjectionMatrix();
    const k = this.q.pixelRatio * this.auto.scale;
    this.post.resize(Math.floor(w * k), Math.floor(h * k));
  }

  /** Take the current place apart. Everything that a location adds hangs in the scene, so it need not know about this. */
  private leave() {
    for (const o of [...this.scene.children]) if (!this.always.has(o)) { this.scene.remove(o); disposeTree(o); }
    this.terrain?.dispose(); this.scatter?.dispose(); this.field?.texture.dispose();
    this.terrain = null; this.scatter = null; this.inView = null; this.hold = null; this.fishModels.clear(); this.updaters = [];
    this.stands.length = 0; this.crumbs.clear(); this.harbour.leave(); this.water.wake.clear(); this.contest = this.result = null; this.hungry = false;
    this.kit = null; this.auger = null; this.flasher = null; this.ice = null; this.lamp = false; this.adapted = 0;
    this.water.thaw(); this.veil.edge = 0;
    G.uLamp.value.set(0, -100, 0); G.uLampColor.value.setRGB(0, 0, 0); G.uCaustics.value = 1;
    this.first = true;
  }

  private async fade(to: number, ms: number) {
    const from = this.veil.black, t0 = performance.now();
    for (let k = 0; k < 1;) { k = clamp((performance.now() - t0) / ms); this.veil.black = from + (to - from) * k; await new Promise((next) => setTimeout(next, 8)); }
  }
  /** Go to another place without leaving the headset: into the dark, and out of it there. */
  async travel(id: string) {
    if (this.between || id === this.location.id) return;
    const from = this.location.id, to = locations.get(id)!, wait = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));
    this.playing = false;
    await this.fade(1, 450);
    this.between = true;
    const { passage } = this, sign = passage ?? (this.passage = new Passage()), eye = this.camera.getWorldPosition(new THREE.Vector3());
    this.sight.eye.copy(eye); this.sight.dir.copy(this.camera.getWorldDirection(new THREE.Vector3()));
    const go = async (place: LocationDef) => {
      sign.open(place, this.sight.eye, this.sight.dir);
      await wait(30);
      this.leave();
      await this.load(place.id, (part, done) => sign.report(part, done * 0.92));
    };
    // Without a connection a place may not load. Then it goes back home, and keeps trying until that works.
    let closed = false;
    for (let place = to; ; place = locations.get(from)!) {
      try { await go(place); break; } catch (e) { console.error(e); if (closed) await wait(3000); closed = true; }
    }
    if (closed) this.bus.emit('message', { text: `The way to ${to.name} is closed. Try again later.` });
    const sp = this.location.spawn;
    this.audio.settle(this.location, this.riverPoints(sp.x, sp.z));
    history.replaceState(null, '', `?at=${this.location.id}`);
    this.xr.arrive();
    // Draw it in the dark first. The shaders are built then, which takes a moment.
    this.veil.black = 1; this.between = false;
    await wait(400);
    this.playing = this.renderer.xr.isPresenting; // who took the headset off on the way finds the menu
    await this.fade(0, 1100);
  }
  /** Where the player looked when the journey began. The sign hangs there. */
  private sight = { eye: new THREE.Vector3(), dir: new THREE.Vector3(0, 0, -1) };

  async load(id: string, tell: (part: string, done: number) => void) {
    // Let the page draw between two steps, in a headset too.
    const report = (part: string, done: number) => { tell(part, done); return new Promise<void>((next) => setTimeout(next)); };
    const def = (this.location = locations.get(id) ?? [...locations.values()][0]);
    await report('Reading the land', 0.05);
    const backdrop = def.backdrop ? await Backdrop.load(def) : null;
    this.bed = groundFunction(def, backdrop);
    this.ground = surfaceFunction(def, this.bed);
    this.ice = def.ice ? new IceSheet(def.ice, this.bed) : null;
    G.uIce.value.set(def.ice ? 1 : 0, def.ice?.light ?? 1);
    this.sky.ground(def.snow);
    this.field = new Field(SPLAT_EXTENT, this.bed, def.flow);
    // Walking and casting need the same ground that is drawn, so both read the exact function near the player.
    this.env = new Environment(def, this.sky, this.water, this.progress.profile.day);
    this.water.configure(def.water, this.field);
    await report('Laying stones', 0.25);
    const terrain = (this.terrain = await buildTerrain(def, this.ground, backdrop, this.q, this.water.mirror));
    this.scene.add(terrain.group);
    if (this.ice) {
      const { ice } = this;
      this.kit = new IceKit(ice, this.bed, this.q, (holes, cut) => { this.water.freeze(holes, ice.top, ice.bottom); terrain.cut(cut); });
      this.auger = new AugerModel(def.ice!.holeRadius);
      this.flasher = new Flasher(this.bed, (x, z) => ice.surface(x, z));
      this.scene.add(this.kit.group, this.auger.group, this.flasher.group);
    }
    this.updaters.push(() => terrain.update(this.player.feet));
    this.env.apply();
    await report('Drawing the sky', 0.4);
    this.sky.bakeNow();
    this.scene.environment = this.sky.environment.value;
    this.scatter = new Scatter(this.renderer, this.q, this.ground, def.snow);
    for (const [i, s] of def.scatter.entries()) { await report('Growing the forest', 0.5 + (0.35 * i) / def.scatter.length); await this.scatter.add(s, 100 + i * 17); }
    this.scene.add(this.scatter.group);
    await def.build?.({ scene: this.scene, rng: rng(99), ground: this.ground, loadModel, onUpdate: (f) => this.updaters.push(f), lamp: (x, y, z) => { G.uLamp.value.set(x, y, z); this.lamp = true; }, sound: (id, x, y, z, gain) => this.audio.call(id, x, y, z, gain), viewer: this.player.feet, density: this.q.density });
    await report('Tying up the boats', 0.87);
    await this.harbour.load();
    this.inView = new Sight(this.scene);
    await report('Rigging the rod', 0.9);
    if (!this.hand || !this.offHand) {
      [this.hand, this.offHand] = await Promise.all([Hand.load('right', this.renderer), Hand.load('left', this.renderer)]);
      this.scene.add(this.hand.group, this.offHand.group); beforeLids(this.hand.group); beforeLids(this.offHand.group);
      this.always.add(this.hand.group).add(this.offHand.group);
    }
    this.hand.fist(); this.offHand.pose(RELAXED);
    this.player.place(def.spawn.x, def.spawn.z, def.spawn.heading); this.body.reset();
    this.progress.profile.lastLocation = def.id;
    this.session = new Session({ ground: (x, z) => this.bed(x, z), flow: (x, z, o) => this.field.flow(x, z, o), ...(this.ice && { ice: this.ice, roof: this.ice.bottom }) }, def, species, this.bus, this.progress.loadoutFor(def), Date.now() & 0xffff);
    this.buildTackle();
    this.desktop.update(0.016, this.session, this.input);
    this.session.tether.base.copy(this.input.rodBase); this.session.tether.axis.copy(this.input.rodAxis); this.session.tether.reset(0.75);
    await report('Ready', 1);
  }

  // --- Several rods, and groundbait ---------------------------------------------------------------------------------

  private beeper = (rig: number) => (gain: number) => { const r = this.session.rests.find((x) => x.rig === rig); if (r) this.audio.alarm(r.tether.base, rig, gain); };
  /** Metres from the player to a rod on its stand. */
  private away(r: Rest) { return Math.hypot(r.at.x - this.player.feet.x, r.at.z - this.player.feet.z); }
  /** The stand that the player can reach, one with a fish first. */
  get within() { return this.session.rests.filter((r) => this.away(r) < ARM).sort((a, b) => Number(!!b.fish) - Number(!!a.fish) || this.away(a) - this.away(b))[0] ?? null; }

  /** Take another of the rods. One that stands on the bank must be fetched. Returns why it does not work, or null. */
  takeRod(n: number): string | null {
    const { session: s, progress: p } = this, r = s.rests.find((x) => x.rig === n);
    if (r) return this.away(r) < ARM ? this.pickUp(r) : `Rod ${n + 1} stands on the bank. Go there and take it`;
    if (s.phase !== 'ready') return 'Reel in first';
    return this.equip(p.pickRig(n)) ? null : 'Reel in first';
  }
  private pickUp(r: Rest) {
    const { session: s, progress: p } = this, done = s.pickUp(r, p.profile.rig);
    if (typeof done === 'string') return done;
    const model = this.stands.splice(this.stands.findIndex((m) => m.rest === r), 1)[0], { rod, lure, line } = this;
    if (done.down) this.show(done.down, rod, lure, line); else this.scene.remove(rod.group, lure.group, lure.bait, line.mesh);
    this.scene.remove(model.group); ({ rod: this.rod, lure: this.lure, line: this.line } = model); this.panel.attach(this.rod);
    p.pickRig(r.rig); p.setLoadout(this.location, r.loadout);
    return null;
  }
  private show(r: Rest, rod: RodModel, lure: LureModel, line: LineModel) { const m = new StandModel(r, rod, lure, line); rod.handSide = 1; this.stands.push(m); this.scene.add(m.group); }

  /** Put the rod in the hand on a stand, or take the one that is near. Returns what to tell the player if it does not work. */
  useStand(): string | null {
    const { session: s, progress: p, player } = this, near = this.within;
    if (near && (near.fish || s.phase === 'ready')) return this.pickUp(near);
    if (s.phase === 'ready' && s.rests.length) return 'Go to a rod on its stand to take it';
    if (this.aboard) return 'A stand needs firm ground';
    const why = s.whyNotRest();
    if (why) return why;
    const { rig, rigs } = p.profile, free = rigs.map((l, i) => ({ l, i })).filter(({ i }) => i !== rig && !s.rests.some((r) => r.rig === i)), next = (free.find((f) => f.l) ?? free[0])?.i;
    if (next === undefined) return 'You have no other rod ready';
    const { rod, lure, line } = this, down = s.rest(rig, this.footing(player.feet, s.tether.pos), p.pickRig(next));
    if (!down) return 'Cast out first';
    p.setLoadout(this.location, s.loadout);
    // Its model stays with it, and the next rod gets a new one.
    this.show(down, rod, lure, line);
    this.rod = undefined!; this.lure = undefined!; this.line = undefined!; this.buildTackle();
    this.bus.emit('message', { text: `Rod ${rig + 1} fishes by itself. Rod ${next + 1} is in your hand` });
    return null;
  }
  /** A place for a stand: a step ahead, beside the others, and not over the edge of a jetty. */
  private footing(feet: THREE.Vector3, line: THREE.Vector3) {
    const ahead = new THREE.Vector3().subVectors(line, feet).setY(0).normalize(), side = new THREE.Vector3(-ahead.z, 0, ahead.x), floor = (x: number, z: number) => this.harbour.footing(x, z);
    for (const [f, r] of [[0.45, -0.55], [0.45, 0.6], [0.3, -1.1], [0.3, 1.2], [0, -0.6], [0, 0.6]]) {
      const x = feet.x + ahead.x * f + side.x * r, z = feet.z + ahead.z * f + side.z * r, y = floor(x, z);
      if (Math.abs(y - feet.y) < 0.35 && !this.session.rests.some((o) => Math.hypot(o.at.x - x, o.at.z - z) < 0.5)) return new THREE.Vector3(x, y, z);
    }
    return feet.clone();
  }

  /** Throw groundbait to the lure, or to where the player looks. Returns what to tell the player if it does not work. */
  throwFeed(): string | null {
    const { session: s, progress: p } = this, def = p.feed, eye = this.camera.getWorldPosition(new THREE.Vector3()), look = this.camera.getWorldDirection(new THREE.Vector3());
    if (!def) return 'No groundbait left. The shop has more';
    if (this.throwing > 0) return null;
    const out = s.phase === 'fishing' && s.tether.pos.distanceTo(eye) < FEED_REACH, to = out ? s.tether.pos.clone() : eye.clone().addScaledVector(look.setY(Math.min(look.y, -0.02)), clamp(eye.y / Math.max(-look.y, 0.02), 4, FEED_REACH));
    if (!out) { const flat = Math.hypot(to.x - eye.x, to.z - eye.z); if (flat > FEED_REACH) to.lerp(eye, 1 - FEED_REACH / flat); }
    to.y = 0;
    const why = s.whyNotFeed(to.x, to.z);
    if (why) return why;
    this.throwing = 1.2;
    const at = s; // travelling on before it lands
    this.crumbs.throw(this.body.shoulder(-1, new THREE.Vector3()).add(new THREE.Vector3(0, 0.1, 0)), to, def.color, () => { if (this.session === at) at.feed(def, to.x, to.z); });
    if (!s.fish.some((f) => feedTaste(def, f.species) >= 0.4)) this.bus.emit('message', { text: 'Few fish here eat this' });
    return null;
  }
  private throwing = 0;

  // --- Contests, the legendary fish and the hour --------------------------------------------------------------------

  /** Enter a contest. The clock runs while the player is on the water. Returns why it does not work, or null. */
  enterContest(def: ContestDef): string | null {
    const s = this.session, why = this.contest ? 'You are in a contest already' : s.phase !== 'ready' || s.rests.length ? 'Reel in first' : this.progress.enter(def);
    if (why) return why;
    this.contest = new Contest(def, this.location, Date.now() & 0xffffff); this.result = null; this.horn = false;
    return null;
  }
  /** Leave a contest before it is over. */
  quitContest() { this.contest = null; }
  /** The horn for the start has sounded. */
  private horn = false;
  private compete(dt: number) {
    const { contest: c, bus } = this;
    if (!c || !this.playing) return;
    if (!this.horn) { this.horn = true; bus.emit('contest', { state: 'start' }); bus.emit('message', { text: `${c.def.name}: ${c.def.minutes} minutes. Good luck!` }); }
    const led = c.place === 1 && c.you.fish > 0, left = c.left;
    c.update(dt, this.session.phase === 'fight');
    if (led && c.place > 1) bus.emit('contest', { state: 'behind' });
    if (left > 60 && c.left <= 60) { bus.emit('contest', { state: 'minute' }); bus.emit('message', { text: 'One minute to go' }); }
    if (left > 0 && c.overtime) bus.emit('message', { text: 'Time is up, but this fish still counts' });
    if (!c.over) return;
    this.contest = null; this.result = c;
    bus.emit('contest', { state: 'over' }); this.progress.award(c);
    const { place, credits } = c.prize, best = c.table[0];
    bus.emit('message', { text: !c.you.fish ? `The contest is over. ${best.name} wins` : place === 1 ? `You win with ${scoreText(c.def, c.you.score)}! +${credits} credits` : `You came in at place ${place}${credits ? `. +${credits} credits` : ''}` });
  }

  /** Why the player cannot rest until later, or null. */
  get whyNotWait() { return this.contest ? 'Not during a contest' : this.session.phase !== 'ready' || this.session.rests.length ? 'Reel in first' : null; }
  /** Rest on the bank until an hour of the day, tomorrow if it has passed today. Returns why it does not work, or null. */
  waitUntil(hour: number) {
    const why = this.whyNotWait;
    if (!why) { this.env.waitUntil(hour); this.session.feeds.length = 0; this.visits = 0; }
    return why;
  }

  private visits = 0; private hungry = false;
  /** The legendary fish comes and goes with the hours, and the player can tell when the fish begin to feed. */
  private visitors(dt: number) {
    if (!this.playing || (this.visits -= dt) > 0) return;
    this.visits = 1;
    const { session: s, env, location: { id }, bus, progress: { profile: p } } = this, def = legends.get(id), hungry = env.peak > (this.hungry ? 1.12 : 1.2);
    if (hungry && !this.hungry) bus.emit('message', { text: 'The fish begin to feed. This is the best time to be out' });
    this.hungry = hungry;
    if (!def) return;
    const here = env.hour >= def.hours[0] && env.hour < def.hours[1] && p.legends[id]?.day !== p.day;
    if (here && !s.legend && s.callLegend(def)) bus.emit('message', { text: (p.here[id] ?? 0) > 0 ? `Something very big rolls out there. ${def.name}?` : 'Something very big rolls out there' });
    else if (!here && s.legend && s.dropLegend()) bus.emit('message', { text: 'It is quiet again. The big one has gone' });
  }

  private buildTackle() {
    for (const o of [this.rod?.group, this.lure?.group, this.lure?.bait, this.line?.mesh]) if (o) this.scene.remove(o);
    const t = this.session.tether;
    this.rod = new RodModel(t.rod, t.reel); this.lure = new LureModel(this.session.terminal); this.line = new LineModel(t.line.color);
    this.scene.add(this.rod.group, this.lure.group, this.lure.bait, this.line.mesh); beforeLids(this.rod.group);
    this.panel.attach(this.rod);
  }
  equip(l: Loadout) {
    const now = this.session.loadout, same = (['rod', 'reel', 'line', 'terminal', 'bait', 'leader', 'hook'] as const).every((k) => l[k] === now[k]);
    // The float slides up and down the line without winding in.
    if (same && l.depth !== now.depth && this.session.phase === 'fishing' && this.session.setDepth(l)) { this.progress.setLoadout(this.location, l); return true; }
    if (!this.session.equip(l)) return false;
    this.progress.setLoadout(this.location, l); this.buildTackle();
    return true;
  }

  start() { this.renderer.setAnimationLoop((t) => this.frame(t)); }

  frame(now: number) {
    const real = (now - this.last) / 1000, dt = Math.min(Math.max(real, 0.001), 0.05);
    // A page in the background gets few frames, which says nothing about the graphics card.
    if (!this.renderer.xr.isPresenting && document.hasFocus() && this.auto.update(real)) this.resize();
    this.last = now;
    if (this.between) return this.journey();
    if (this.renderer.xr.isPresenting) this.keepPace(real);
    if (this.covered && !this.renderer.xr.isPresenting) { this.audio.sing(0); this.audio.run(0, 0, 0); return; }
    if (real > 0 && real < 0.4) this.fps += (1 / real - this.fps) * 0.03;
    this.step(dt); this.draw();
    if (!this.renderer.xr.isPresenting) this.onDrawn(dt);
  }

  /** On the way, there is only the sign. */
  private journey() {
    const { renderer: r, passage } = this;
    if (!passage) return;
    if (r.xr.isPresenting) this.head();
    r.render(passage.scene, this.camera);
  }

  /** How the player does things: with a mouse and keys, or with what is printed on the controllers. */
  get ways() { return !this.renderer.xr.isPresenting ? DESK : this.xr.rodHand === 'right' ? headset('A', 'X') : headset('X', 'A'); }

  step(dt: number) {
    const { renderer, session: s, input } = this, xr = renderer.xr.isPresenting;
    this.time += dt; G.uTime.value = this.time;
    this.env.update(dt);
    s.conditions = this.env.conditions();
    // While the menu of the headset is in front, the fish wait.
    const away = xr && ['hidden', 'visible-blurred'].includes(renderer.xr.getSession()?.visibilityState ?? '');
    this.harbour.update(dt);
    if (xr) { if (this.head()) this.xr.update(dt, s, input); } else this.desktop.update(dt, s, input);
    this.harbour.hold(dt, input);
    // A boat comes first, where there is one to board or to leave.
    if (xr && this.playing && s.phase !== 'fight' && s.phase !== 'landed' && (input.action === 'land' ? this.harbour.press('E') : input.action === 'release' && this.harbour.press('Q'))) input.action = null;
    // The button that lands a fish has nothing else to do while no fish is on: it puts the rod down, or takes one up.
    if (xr && this.playing && input.action === 'land' && s.phase !== 'fight' && !this.ice) { const why = this.useStand(); if (why) this.bus.emit('message', { text: why }); }
    if (xr && this.playing && input.action === 'release' && s.phase !== 'fight' && s.phase !== 'landed' && !this.ice) { const why = this.throwFeed(); if (why) this.bus.emit('message', { text: why }); }
    if (!this.playing) { input.reel = 0; input.release = null; input.action = null; }
    // Lowered into the water, it swims off.
    if (this.hold && this.hold.dipped > 0.45 && s.phase === 'landed') input.action = 'release';
    if (!away) { this.compete(dt); this.visitors(dt); s.update(dt, input); this.gauge.update(dt, s); this.coach.update(dt, s, this.ways); }
    const { handle } = this.xr;
    // A hand on the handle turns it by itself.
    this.turns += xr && handle !== null ? THREE.MathUtils.euclideanModulo(handle - this.turns + 0.5, 1) - 0.5 : input.reel * dt;
    this.veil.edge = xr && this.xr.comfort.settings.vignette ? this.xr.gliding : 0; this.veil.update();
    this.pose(dt, xr);
    for (const f of this.updaters) f(dt, this.time);
    const eye = this.camera.getWorldPosition(new THREE.Vector3()), view = { eye, look: this.camera.getWorldDirection(new THREE.Vector3()), cone: Math.min(Math.PI, this.corner(xr) + TURN * 1.3) };
    this.scatter?.update(this.player.feet, view); this.inView?.update(view);
    this.eyes(dt);
    this.sky.update(dt, this.player.feet);
    this.scene.environment = this.sky.environment.value;
    const t = s.tether, p = this.player.feet;
    // Wading makes rings.
    if (p.y < -0.03 && p.distanceTo(this.wade) > 0.22) { this.wade.copy(p); this.water.ripples.add(p.x, p.z, 0.16, -0.018); }
    if (s.phase === 'fishing' && t.inWater && t.pos.y > -0.12 && t.reeling > 0) this.water.ripples.add(t.pos.x, t.pos.z, 0.07, 0.006);
    if (s.hooked && t.pos.y > -0.3 && t.pos.y < 0.05) this.water.ripples.add(t.pos.x, t.pos.z, 0.14, 0.02 * s.hooked.effort);
    this.rise -= dt;
    if (this.rise < 0 && !this.ice) {
      this.rise = 2.5 + Math.random() * 5;
      this.showRise(eye, view.look);
    }
    this.drops.update(dt); this.throwing -= dt; this.crumbs.update(dt, (x, z, o) => this.field.flow(x, z, o));
    this.aimAt(dt, eye, xr);
    // Before a cast, the rings are ahead, where one looks for fish.
    const ahead = new THREE.Vector3(-Math.sin(this.player.yaw), 0, -Math.cos(this.player.yaw)).multiplyScalar(11).add(p);
    const focus = this.ice?.nearest(p.x, p.z) ?? (s.phase === 'ready' ? ahead : t.pos);
    // A boat that moves makes the waves worth seeing.
    const craft = this.harbour.craft?.sim, far = this.harbour.crafts.find((c) => Math.abs(c.sim.speed) > 0.3)?.sim;
    this.water.update(dt, craft && s.phase !== 'fishing' && s.phase !== 'fight' ? craft : focus, this.camera.getWorldPosition(new THREE.Vector3()), craft ?? far);
    this.audio.update(dt, input.angler, this.camera.getWorldDirection(new THREE.Vector3()), new THREE.Vector3(0, 1, 0).applyQuaternion(this.camera.getWorldQuaternion(new THREE.Quaternion())), input.rodBase, this.env.wind, this.env.rain, this.env.daylight, this.env.hour);
    this.audio.sing(s.phase === 'fight' ? loadOf(s) : 0); this.audio.run(s.phase === 'flying' && !this.ice ? t.vel.length() : 0, s.phase === 'landed' ? 0 : t.slip, input.reel);
    this.panel.update(dt, xr);
    this.falling.update(dt, this.env.snow, this.env.rain, xr ? 0.0009 : (2 * Math.tan((this.camera.fov * Math.PI) / 360)) / (innerHeight * this.renderer.getPixelRatio()));
    if (this.lamp) G.uLampColor.value.setRGB(0.32, 0.175, 0.07).multiplyScalar((1 - smoothstep(-0.12, 0.06, G.sun.value.y)) * (0.95 + 0.05 * Math.sin(this.time * 7.3) * Math.sin(this.time * 3.1)));
    this.adapt(dt);
    if (this.ice) this.camp(dt, input);
  }

  /** A fish that takes something from the surface leaves rings. They show the player where to cast. */
  private showRise(eye: THREE.Vector3, look: THREE.Vector3) {
    const s = this.session, seen = (f: Fish) => { const x = f.pos.x - eye.x, z = f.pos.z - eye.z, d = Math.hypot(x, z); return d > 4 && d < 32 && (x * look.x + z * look.z) / d > 0.5; };
    const able = s.fish.filter((f) => f.state === 'hold' && f.species.depth.column < 0.85 && f.pos.distanceTo(s.hook) > 2 && seen(f)), big = s.legend?.fish, roll = !!big && big.state === 'hold' && seen(big) && Math.random() < 0.35, f = roll ? big : able[Math.floor(Math.random() * able.length)];
    if (!f) return;
    // The big one shows its back, and the rings run far.
    if (roll) { this.water.ripples.add(f.pos.x, f.pos.z, 0.7, 0.2); this.audio.splash(0.4, 380, { x: f.pos.x, y: 0, z: f.pos.z }); }
    const size = clamp(0.5 + f.length);
    this.water.ripples.add(f.pos.x, f.pos.z, 0.16 + 0.14 * size, 0.09 * size); this.drops.burst(f.pos.x, f.pos.z, 0.12 + 0.2 * size);
    this.audio.splash(0.05 + 0.08 * size, 900, { x: f.pos.x, y: 0, z: f.pos.z });
  }

  /** Show where the cast will come down while it is being loaded. */
  private aimAt(dt: number, eye: THREE.Vector3, xr: boolean) {
    const s = this.session, aim = xr || s.phase !== 'ready' ? null : this.desktop.aim, t = s.tether;
    if (aim) {
      const from = t.base.clone().addScaledVector(aim.direction, t.rod.length * 0.85).setY(t.base.y + t.rod.length * 0.8);
      landing(from, aim.direction, aim.power, t.rod, s.terminal.mass, (x, z) => this.ground(x, z), this.mark);
      this.reach = Math.hypot(this.mark.x - eye.x, this.mark.z - eye.z);
    }
    this.ring.update(dt, aim && this.xr.comfort.settings.marker ? this.mark : null, eye, !!aim?.clean, this.exposure, this.time);
  }

  /** The angle from the middle of the view to its farthest corner. */
  private corner(xr: boolean) {
    let far = 0;
    for (const c of xr ? this.renderer.xr.getCamera().cameras : [this.camera]) { const e = c.projectionMatrix.elements; far = Math.max(far, Math.hypot((1 + Math.abs(e[8])) / e[0], (1 + Math.abs(e[9])) / e[5])); }
    return Math.atan(far);
  }

  /** The headset goes first: when frames come late, leave things out until they come in time. */
  private pace: Pace | null = null; private full: Pick<Quality, 'reflectEvery' | 'refractionScale'> | null = null;
  private keepPace(real: number) {
    const { xr } = this.renderer, session = xr.getSession(), pace = (this.pace ??= new Pace(STEPS.length - 1));
    if (!session) return;
    if (session.visibilityState !== 'hidden' && pace.update(real, session.frameRate || 72)) this.leaveOut(pace.level);
    // A headset forgets this from one frame to the next, and not every one listens.
    const space = xr.getReferenceSpace(), views = space && xr.getFrame()?.getViewerPose(space)?.views;
    for (const v of views ?? []) (v as XRView & { requestViewportScale?(k: number): void }).requestViewportScale?.(STEPS[pace.level].view);
  }
  private leaveOut(level: number) {
    const { q } = this, s = STEPS[level], full = (this.full ??= { reflectEvery: q.reflectEvery, refractionScale: q.refractionScale });
    q.reflectEvery = full.reflectEvery * s.mirror; q.refractionScale = full.refractionScale * s.under;
    this.renderer.xr.setFoveation(Math.max(s.fovea, q.name === 'low' ? 0.7 : 0.3));
  }
  /** How the headset keeps up, for the menu. */
  get pacing() { const l = this.pace?.level ?? 0; return l ? `Picture: ${this.q.name}, ${l} ${l > 1 ? 'steps' : 'step'} down to keep up.` : `Picture: ${this.q.name}, in full.`; }

  /** Put the camera where the head is. Three.js puts it in the left eye. False before the headset knows where it is. */
  private head() {
    const { xr } = this.renderer, { camera } = this;
    xr.updateCamera(camera);
    const eyes = xr.getCamera().cameras;
    if (!eyes.length) return false;
    camera.position.set(0, 0, 0); for (const e of eyes) camera.position.addScaledVector(e.position, 1 / eyes.length);
    camera.updateMatrixWorld();
    return true;
  }

  /** The headlamp, and how much the eyes close for lamps. */
  private eyes(dt: number) {
    const eye = this.camera.getWorldPosition(new THREE.Vector3());
    this.headlamp.update(dt, eye, this.camera.getWorldDirection(new THREE.Vector3()));
    const lantern = this.lamp ? (G.uLampColor.value.g * 0.3) / (eye.distanceToSquared(G.uLamp.value) + 2) : 0, want = this.headlamp.glare + lantern;
    // Eyes close fast and open slowly.
    this.sky.glare += (want - this.sky.glare) * damp(want > this.sky.glare ? 7 : 0.9, dt);
    const dark = G.sun.value.y < -0.07;
    if (dark && !this.dusky && this.playing && !this.headlamp.on) this.bus.emit('message', { text: this.renderer.xr.isPresenting ? `Getting dark? Press the ${this.xr.rodHand} stick for your headlamp` : 'It is getting dark. Press L for your headlamp' });
    if (this.playing || !dark) this.dusky = dark;
  }

  /** The gear that goes with a hole: the auger, the sonar and steps in the snow. */
  private camp(dt: number, input: AnglerInput) {
    const { session: s, ice, auger, player } = this, p = player.feet;
    this.flasher?.update(dt, s, input.angler, this.exposure);
    this.kit?.bore(s.boring);
    const on = !!input.drill && !!s.boring && s.phase === 'ready';
    auger!.group.visible = on;
    this.rod.group.visible = this.line.mesh.visible = !on; if (on) this.lure.group.visible = false;
    if (on) {
      const b = s.boring!, a = auger!, shake = () => (Math.random() - 0.5) * 0.003;
      a.group.position.set(b.x + shake(), ice!.surface(b.x, b.z) - b.depth, b.z + shake());
      a.group.rotation.set(0, Math.atan2(input.angler.x - b.x, input.angler.z - b.z), 0);
      a.turn(-this.time * 26); a.group.updateMatrixWorld();
      // Thumbs point at the motor.
      [this.hand, this.offHand].forEach((h, i) => {
        if (!h) return;
        const out = i ? -1 : 1, z = new THREE.Vector3(out, 0.12, 0).normalize(), y = new THREE.Vector3(0, 0.45, 1).addScaledVector(z, 0).normalize(), x = new THREE.Vector3().crossVectors(y, z).normalize();
        y.crossVectors(z, x);
        h.group.visible = true; h.group.position.copy(a.grips[i]); a.group.localToWorld(h.group.position);
        h.group.quaternion.copy(a.group.quaternion).multiply(new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z)));
        h.group.position.sub(STICK.clone().applyQuaternion(h.group.quaternion)); h.fist(); h.group.updateMatrixWorld(); this.arm(h, out);
      });
      if ((this.motor -= dt) < 0) { this.motor = 0.42; this.audio.call('ice-auger', b.x, 1, b.z); }
    } else this.motor = 0;
    this.stride += Math.hypot(p.x - this.trod.x, p.z - this.trod.z); this.trod.copy(p);
    if (this.stride > 0.72) { if (this.stride < 2) this.audio.call('snow-step', p.x, p.y, p.z, ice!.def.snow(p.x, p.z) > 0.02 ? 1 : 0.45); this.stride = 0; }
  }
  private trod = new THREE.Vector3();

  /** Eyes open up when they look down into a dark hole from close by, and close again on the snow. */
  private adapt(dt: number) {
    if (!this.ice) return;
    const eye = this.camera.getWorldPosition(new THREE.Vector3()), dir = this.camera.getWorldDirection(new THREE.Vector3()), h = this.ice.nearest(eye.x, eye.z);
    if (!h) return;
    const to = new THREE.Vector3(h.x, 0, h.z).sub(eye), d = to.length(), size = Math.atan(h.r / d), off = Math.acos(clamp(to.dot(dir) / d, -1, 1));
    const want = smoothstep(0.075, 0.26, size) * (1 - smoothstep(size, size + 0.4, off));
    this.adapted += (want - this.adapted) * damp(want > this.adapted ? 1.1 : 3, dt);
  }
  private get exposure() { return this.sky.exposure * (this.location.exposure ?? 1) * (1 + 0.35 * (this.location.snow ?? 0) * smoothstep(0.5, 0.95, this.sky.state.cloudCover)) * (1 + 6 * this.adapted); }

  /** Is the player in a boat? */
  get aboard() { return !!this.harbour.craft; }

  private pose(dt: number, xr: boolean) {
    this.harbour.show(dt);
    const s = this.session, t = s.tether, cam = this.camera;
    const down = new THREE.Vector3(0, -1, 0);
    if (xr) { const g = this.xr.grip(this.xr.rodHand); if (g) down.set(0, -1, 0).applyQuaternion(g.getWorldQuaternion(new THREE.Quaternion())); }
    else if (Math.abs(t.axis.y) > 0.6) down.addScaledVector(new THREE.Vector3(0, 0, -1).applyAxisAngle(new THREE.Vector3(0, 1, 0), this.player.yaw), t.axis.y > 0 ? 1.2 : 0);
    down.normalize();
    this.rod.handSide = xr && this.xr.rodHand === 'left' ? -1 : 1;
    this.rod.update(t, down, this.turns);
    const light = new THREE.Color().copy(G.uAmbient.value).multiplyScalar(0.7).add(new THREE.Color().copy(G.uSunColor.value).multiplyScalar(0.16));
    const float = s.terminal.type === 'floatRig';
    if (s.phase === 'landed' && s.hooked && this.hold?.fish !== s.hooked) this.take(s.hooked);
    const { hold } = this;
    if (hold) this.carry(dt, hold);
    s.held = hold && hold.fish === s.hooked ? hold.mouth : null;
    if (s.held) {
      // The hook sits in the corner of the mouth, and the lure hangs from it.
      const lure = s.terminal.type === 'lure', size = lure ? s.terminal.size : 0, at = hold!.mouth.clone().add(new THREE.Vector3(0, -size * 0.55, 0));
      this.lure.update(at, hold!.mouth, down.set(0, -1, 0), 0, false, dt, this.time, this.input.angler, this.exposure);
      this.lure.group.visible = lure;
      this.line.update(this.rod, t.tip, at.setY(at.y - size * 0.5), 0.12, null, (x, z) => this.ground(x, z), light);
    } else {
      this.line.update(this.rod, t.tip, t.pos, t.slack, float && !s.hooked ? s.hook : null, (x, z) => this.ground(x, z), light, t.bend);
      this.lure.update(t.pos, s.hook, new THREE.Vector3().subVectors(t.tip, t.pos).normalize(), t.vel.length(), t.inWater, dt, this.time, this.input.angler, this.exposure);
      this.lure.group.visible = true;
    }
    for (const m of this.stands) m.update(dt, this.time, light, this.input.angler, this.exposure, (x, z) => this.ground(x, z), this.beeper(m.rest.rig));
    this.stand(dt, xr); this.hands(dt, xr);

    // Fish: only the nearest ones need a model.
    const eye = cam.getWorldPosition(new THREE.Vector3());
    // Under the ice they can only be seen through a hole.
    const opening = this.ice?.nearest(eye.x, eye.z, 4);
    for (const [f, m] of this.fishModels) if (f !== hold?.fish && !s.fish.includes(f)) { this.scene.remove(m.group); this.fishModels.delete(f); }
    for (const f of s.fish) {
      if (f === hold?.fish) continue;
      const show = f === s.hooked || (opening ? Math.hypot(f.pos.x - opening.x, f.pos.z - opening.z) < 1.2 - f.pos.y * 0.5 : !this.ice && f.pos.distanceToSquared(eye) < 18 * 18);
      const m = this.fishModels.get(f) ?? (show ? this.modelOf(f) : null);
      if (!m) continue;
      const g = m.group;
      g.visible = show;
      if (!show) continue;
      g.scale.setScalar(f.length);
      m.submerged(f.pos.y < -0.25);
      g.position.copy(f.pos);
      const yaw = Math.atan2(-f.dir.z, f.dir.x), pitch = Math.asin(clamp(f.dir.y, -0.9, 0.9));
      g.rotation.set(0, yaw, pitch, 'YZX');
      m.pose(f.beat, f.effort);
    }
  }
  private modelOf(f: Fish) {
    const m = new FishModel(f.species);
    this.fishModels.set(f, m); this.scene.add(m.group); beforeLids(m.group);
    return m;
  }

  /** The player, as someone who holds a fish. */
  private angler(): Angler {
    const { camera, player, ice, xr } = this, inside = this.renderer.xr.isPresenting, eye = camera.getWorldPosition(new THREE.Vector3()), d = camera.getWorldDirection(new THREE.Vector3());
    const hole = ice?.nearest(eye.x, eye.z, 2.6), off = xr.freeHand;
    return {
      eye, yaw: inside ? Math.atan2(-d.x, -d.z) : player.yaw, pitch: Math.asin(clamp(d.y, -1, 1)), rig: player.rig, real: inside ? [xr.grip(off), xr.grip(xr.rodHand)] : null,
      stand: (x, z) => this.harbour.footing(x, z), bed: (x, z) => this.bed(x, z), hole: hole && ice ? { x: hole.x, z: hole.z, y: ice.top } : null,
    };
  }
  /** A fish has been landed: into the hands with it. */
  private take(f: Fish) {
    const [held, rodded] = this.pair;
    if (!held || !rodded) return;
    const model = this.fishModels.get(f) ?? this.modelOf(f), free = this.xr.freeHand;
    const a = this.angler(), room = holdKind(f.species, f.length, f.weight) === 'ground' ? this.harbour.makeRoom() : null;
    if (room) { a.eye.copy(room.eye); a.yaw = room.yaw; }
    this.hold = new Hold(f, model, [held.bones, rodded.bones], a, {
      drip: (p, spray) => this.drops.drip(p, spray),
      struggle: (k) => { this.xr.pulse(0.3 + 0.6 * k, 120 + 260 * k, free); if (this.hold?.twoHands) this.xr.pulse(0.3 + 0.6 * k, 120 + 260 * k); },
      splash: (x, z, strength) => { this.water.ripples.add(x, z, 0.2 + strength * 0.3, -0.05 - strength * 0.08); this.drops.burst(x, z, strength * 0.6); this.audio.splash(clamp(0.15 + strength * 0.5), 1000, { x, y: 0, z }); },
      touch: (i) => this.xr.pulse(0.25, 25, i ? this.xr.rodHand : free),
    });
  }
  private carry(dt: number, hold: Hold) {
    hold.model.group.visible = true;
    hold.update(dt, this.angler());
    hold.model.submerged(hold.stage === 'leave' && hold.pos.y < -0.25);
    if (hold.done) this.hold = null;
  }
  /** The free hand and the rod hand. On the desktop the rod is always in the right one. */
  private get pair(): [Hand | null, Hand | null] { return this.renderer.xr.isPresenting && this.xr.rodHand === 'left' ? [this.hand, this.offHand] : [this.offHand, this.hand]; }
  /** Both hands: on the rod, on the reel, on the fish, free in a headset, or on their way between those. */
  /** The body under the head. On a flat screen the head leans over a hole without the shoulders coming along. */
  private stand(dt: number, xr: boolean) {
    const { camera: cam, player } = this, m = cam.matrixWorld.clone(), eye = cam.getWorldPosition(new THREE.Vector3());
    let { yaw } = player;
    if (xr) {
      // Looking straight down, the top of the head points the way.
      const e = m.elements;
      yaw = Math.atan2(e[8] - e[4] * e[9], e[10] - e[6] * e[9]);
    } else m.makeRotationFromEuler(new THREE.Euler(cam.getWorldDirection(new THREE.Vector3()).y * 1.3, yaw, 0, 'YXZ')).setPosition(player.feet.x, eye.y, player.feet.z);
    this.body.update(dt, m, player.feet, yaw, xr ? this.xr.tall : 1.66, this.harbour.seat);
  }
  private hands(dt: number, xr: boolean) {
    const { hold } = this, winding = xr && this.xr.handle !== null;
    this.onKnob += ((winding ? 1 : 0) - this.onKnob) * damp(22, dt);
    const place = (hand: Hand | null, i: 0 | 1) => {
      if (!hand) return;
      const h = hand.group, seat = this.rod.seat, busy = i === 0 || (hold?.twoHands && hold.stage !== 'leave'), real = xr && busy ? this.xr.grip(i === 1 ? this.xr.rodHand : this.xr.freeHand) : null, on = hold?.hand(i), w = on?.weight ?? 0;
      let pose = i ? hand.closed : RELAXED;
      if (real) {
        real.getWorldPosition(h.position); real.getWorldQuaternion(h.quaternion); pose = RELAXED;
        if (i === 0 && this.onKnob > 0.01) {
          // The hand closes around the knob of the handle and goes round with it.
          h.position.lerp(this.rod.knob(new THREE.Vector3()).sub(STICK.clone().applyQuaternion(h.quaternion)), this.onKnob); pose = mixPose(pose, hand.closed, this.onKnob);
        }
      } else if (i === 1) { h.position.copy(HAND_POS).applyQuaternion(seat.quaternion).add(seat.position); h.quaternion.copy(seat.quaternion).multiply(HAND_ROT); }
      else {
        // It hangs beside the body with the thumb in front.
        const side = hand.side === 'right' ? 1 : -1, turn = new THREE.Quaternion().setFromAxisAngle(UP, this.body.yaw);
        h.position.set(side * 0.1, -0.52, -0.06).applyQuaternion(turn).add(this.body.shoulder(side, new THREE.Vector3()));
        h.quaternion.copy(turn).multiply(HANG[hand.side]);
      }
      const grasp = this.harbour.grip(hand.side === 'right' ? 1 : -1);
      if (grasp) {
        const q = grasp.turn; h.quaternion.slerp(q, grasp.weight); h.position.lerp(grasp.at.clone().sub(STICK.clone().applyQuaternion(q)), grasp.weight); pose = mixPose(pose, hand.closed, grasp.weight);
      }
      if (on && w > 0) {
        const p = new THREE.Vector3(), q = new THREE.Quaternion(); on.matrix.decompose(p, q, new THREE.Vector3());
        if (i === 0 && !real) h.quaternion.copy(q);
        h.position.lerp(p, w); h.quaternion.slerp(q, w); pose = mixPose(pose, on.pose, w);
      }
      hand.pose(pose); h.updateMatrixWorld(); this.arm(hand, hand.side === 'right' ? 1 : -1);
    };
    const [free, holds] = this.pair;
    place(free, 0); place(holds, 1);
  }
  private onKnob = 0;

  /** The shoulders hang below the head. */
  private arm(hand: Hand, side: number) {
    hand.arm(this.body.shoulder(side, new THREE.Vector3()), new THREE.Vector3(side * 0.55, 0, 0).applyAxisAngle(new THREE.Vector3(0, 1, 0), this.body.yaw).add(new THREE.Vector3(0, -1, 0)));
  }

  draw() {
    const { renderer: r, scene, camera } = this, xr = r.xr.isPresenting;
    r.toneMappingExposure = this.exposure;
    for (const m of this.fishModels.values()) if (m.group.visible) m.paint(r);
    scene.updateMatrixWorld();
    if (this.first) { this.first = false; r.shadowMap.needsUpdate = true; this.water.mesh.visible = false; r.setRenderTarget(this.post.target); r.render(scene, camera); r.setRenderTarget(null); this.water.mesh.visible = true; } // the other passes need a shadow map
    const size = this.q.post ? this.post.target : r.getDrawingBufferSize(new THREE.Vector2());
    this.water.prepare(scene, camera, size.width, size.height);
    // One frame after the mirror, so that the two do not fall on the same frame.
    r.shadowMap.needsUpdate = this.sky.shadows && this.frames++ % this.q.shadowEvery === (this.q.shadowEvery > 1 ? 1 : 0);
    if (xr || !this.q.post) { r.setRenderTarget(xr ? r.getRenderTarget() : null); r.render(scene, camera); return; }
    r.setRenderTarget(this.post.target);
    r.render(scene, camera);
    r.setRenderTarget(null);
    this.post.render(this.exposure, this.time);
  }

  /** A few points on the water around a position, where the sound of the river comes from. */
  riverPoints(x: number, z: number) {
    const out: THREE.Vector3[] = [];
    for (let a = 0; a < 8 && out.length < 4; a++) for (let d = 4; d < 40; d += 2) {
      const px = x + Math.cos(a * 0.785) * d, pz = z + Math.sin(a * 0.785) * d;
      if (this.ground(px, pz) < -0.3) { out.push(new THREE.Vector3(px, 0, pz)); break; }
    }
    return out;
  }

  private warm: Promise<unknown> | null = null;
  /**
   * In a headset the film curve runs in every material, so each one needs a second shader there. Build them ahead: compiled during
   * the first frame, they would hold up the headset for seconds.
   */
  warmUp() {
    if (!this.q.post || this.renderer.xr.isPresenting) return;
    this.warm ??= this.renderer.compileAsync(this.scene, this.camera).catch(() => {});
  }

  async enterVR() {
    this.warmUp();
    const s = await navigator.xr!.requestSession('immersive-vr', { optionalFeatures: ['local-floor', 'bounded-floor', 'layers'] });
    s.addEventListener('visibilitychange', () => this.audio.mute(s.visibilityState === 'hidden'));
    s.addEventListener('end', () => { this.camera.position.set(0, 1.66, 0); this.camera.fov = VIEW; this.player.lift = 0; this.player.rig.position.copy(this.player.feet); this.player.placed = true; this.leaveOut(0); this.veil.black = this.veil.edge = 0; this.veil.update(); this.resize(); });
    this.xr.arrive();
    await this.warm;
    await this.renderer.xr.setSession(s);
    this.renderer.xr.getReferenceSpace()?.addEventListener('reset', () => this.xr.arrive());
    this.pace = null; this.leaveOut(0);
    // Standalone headsets start at 90 or more. A steady 72 is better than a shaky 90.
    if (this.q.name === 'low' && s.supportedFrameRates?.includes(72)) void s.updateTargetFrameRate?.(72).catch(() => {});
    this.playing = true;
  }
}

// The hand model lives in WebXR grip space: a held stick runs along z, with the thumb at -z and the wrist at +y.
// On the rod the thumb points to the tip, the palm lies on top, and the reel hangs between the fingers.
const UP = new THREE.Vector3(0, 1, 0), v3 = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
/** A hand that hangs down, with its back turned outwards. */
const HANG = { left: new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(v3(0, 0, -1), v3(-1, 0, 0), UP)), right: new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(v3(0, 0, 1), v3(1, 0, 0), UP)) };
const HAND_ROT = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3(-1, 0, 0), new THREE.Vector3(0, 0, -1), new THREE.Vector3(0, -1, 0)));
const HAND_POS = new THREE.Vector3(STICK.x, 0.008, STICK.y);
