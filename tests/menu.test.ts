import { beforeEach, describe, expect, it, vi } from 'vitest';
import { EventBus, type GameEvents } from '../src/core/events';
import { boats, locations, species, tackle } from '../src/content/registry';
import { Progression } from '../src/progression/save';
import type { Game } from '../src/game';
import { boatActions } from '../src/ui/boatList';
import { chain, statsOf, takers } from '../src/ui/stats';
import { actionsFor, categories, categoryOf, itemsOf } from '../src/ui/tackleList';
import { clampView, project, route, sheet } from '../src/ui/worldMap';

const here = locations.get('bow-river')!;
/** As much of the game as the lists of the menu look at. */
function game(credits = 1000, xp = 0) {
  const bus = new EventBus(), progress = new Progression(bus, { getItem: () => null, setItem: () => {} }), at = progress.loadoutFor(here);
  progress.profile.credits = credits; progress.profile.xp = xp;
  const session = { phase: 'ready', loadout: at, rests: [] };
  const equip = (l: typeof at) => { progress.setLoadout(here, l); return true; };
  return { game: { bus, progress, session, location: here, equip } as unknown as Game, bus, progress };
}
beforeEach(() => { vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => {} }); });

describe('pictures', () => {
  const files = new Set(Object.keys(import.meta.glob('../public/assets/{shop,fish,places}/*.webp'))), missing = (dir: string, ids: Iterable<string>) => [...ids].filter((id) => !files.has(`../public/assets/${dir}/${id}.webp`));
  it('has one of every item, boat, fish and place (run "node tools/shop.mjs new" and "node tools/places.mjs <id>")', () => {
    expect(missing('shop', tackle.keys())).toEqual([]);
    expect(missing('shop', boats.keys())).toEqual([]);
    expect(missing('fish', species.keys())).toEqual([]);
    expect(missing('places', locations.keys())).toEqual([]);
  });
});

describe('world map', () => {
  it('puts every place on the map', () => {
    for (const l of locations.values()) { const [x, y] = project(l.lat, l.lon); expect(x).toBeGreaterThan(0.01); expect(x).toBeLessThan(0.99); expect(y).toBeGreaterThan(0); expect(y).toBeLessThan(1); }
    const [west] = project(0, -120), [east] = project(0, 120), [, north] = project(60, 0), [, south] = project(-40, 0);
    expect(west).toBeLessThan(east); expect(north).toBeLessThan(south);
  });
  it('never shows what is beyond the edge', () => {
    for (const v of [{ x: 0, y: 0, k: 1 }, { x: 1, y: 1, k: 3 }, { x: 0.5, y: 0.5, k: 99 }]) {
      const c = clampView(v, 800, 600), s = sheet(800, 600, c.k);
      expect(c.x * s.width).toBeGreaterThanOrEqual(400 - 1e-6); expect((1 - c.x) * s.width).toBeGreaterThanOrEqual(400 - 1e-6);
      expect(c.y * s.height).toBeGreaterThanOrEqual(300 - 1e-6); expect((1 - c.y) * s.height).toBeGreaterThanOrEqual(300 - 1e-6);
    }
  });
  it('draws a journey from place to place, in two pieces where it leaves the map', () => {
    const nz = locations.get('milford-sound')!, way = route(here, nz), last = way.at(-1)!.at(-1)!, to = project(nz.lat, nz.lon);
    expect(way.length).toBe(2);
    expect(last[0]).toBeCloseTo(to[0], 3); expect(last[1]).toBeCloseTo(to[1], 3);
    for (const part of way) for (let i = 1; i < part.length; i++) expect(Math.abs(part[i][0] - part[i - 1][0])).toBeLessThan(0.2);
  });
});

describe('shop', () => {
  it('has a department for every item', () => {
    expect(categories.flatMap(itemsOf).length).toBe(tackle.size);
    for (const t of tackle.values()) expect(categoryOf(t)).toBeDefined();
  });
  it('sells an item, and offers to use it then', () => {
    const { game: g, progress } = game(), t = tackle.get('lure-spoon-14')!, [buy] = actionsFor(g, t);
    expect(buy.kind).toBe('buy'); expect(buy.enabled).toBe(true);
    expect(buy.run()).toBeNull();
    expect(progress.owns(t.id)).toBe(true); expect(progress.profile.credits).toBe(1000 - t.price);
    expect(progress.loadout.terminal).not.toBe(t.id);
    const [use] = actionsFor(g, t); expect(use.kind).toBe('use'); expect(use.run()).toBeNull();
    expect(progress.loadout.terminal).toBe(t.id);
  });
  it('says why something cannot be bought', () => {
    const { game: g } = game(5), t = tackle.get('lure-spoon-14')!, dear = [...tackle.values()].find((x) => x.unlockLevel > 5 && x.price)!;
    expect(actionsFor(g, t)[0]).toMatchObject({ enabled: false, why: `You need ${t.price - 5} more credits` });
    expect(actionsFor(g, dear).at(-1)).toMatchObject({ enabled: false, why: `Opens at level ${dear.unlockLevel}` });
  });
  it('rents a boat for the day, and sells it', () => {
    const { game: g, progress } = game(5000), b = [...boats.values()].sort((x, y) => x.price - y.price)[0], rent = boatActions(g, b).find((a) => a.label.startsWith('Rent'))!;
    expect(rent.run()).toBeNull(); expect(progress.canUseBoat(b.id)).toBe(true);
    expect(boatActions(g, b).find((a) => a.kind === 'buy')!.run()).toBeNull();
    expect(progress.ownsBoat(b.id)).toBe(true); expect(boatActions(g, b)).toEqual([]);
  });
  it('gives every item numbers between nothing and full', () => {
    const { game: g } = game();
    for (const t of tackle.values()) for (const s of statsOf(g, t)) for (const v of [s.part, s.now, s.from]) if (v !== undefined) { expect(v).toBeGreaterThanOrEqual(0); expect(v).toBeLessThanOrEqual(1); }
    expect(chain(g).filter((c) => c.weakest).length).toBeGreaterThan(0);
  });
  it('does not give away fish that were never caught', () => {
    const { game: g } = game(), t = takers(g, tackle.get('lure-spinner-7')!);
    expect(t.known).toEqual([]); expect(t.more).toBeGreaterThan(0);
  });
});

describe('news', () => {
  it('tells what a new level opens, once as a banner and once as a line', () => {
    const { bus } = game(0, 0), levels: GameEvents['levelUp'][] = [], lines: GameEvents['message'][] = [];
    bus.on('levelUp', (e) => levels.push(e)); bus.on('message', (e) => lines.push(e));
    bus.emit('landed', { speciesId: 'rainbow-trout', weight: 1, length: 0.45, tier: 'common', xp: 5000, credits: 10, locationId: 'bow-river', at: '', lureId: 'lure-spinner-7' });
    expect(levels).toHaveLength(1); expect(levels[0].opens.length).toBeGreaterThan(0);
    for (const id of levels[0].opens) expect(tackle.has(id) || boats.has(id)).toBe(true);
    expect(lines.filter((l) => l.news?.kind === 'level')).toHaveLength(1);
    expect(lines.find((l) => l.news?.kind === 'species')?.news).toMatchObject({ title: 'Rainbow trout', species: 'rainbow-trout' });
  });
});
