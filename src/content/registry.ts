import type { BoatDef, LegendDef, LocationDef, SpeciesDef, TackleDef, WeatherDef } from './types';

/** Every file in a content folder that has a default export is picked up. There is no list to maintain. */
function collect<T extends { id: string }>(modules: Record<string, unknown>): Map<string, T> {
  const out = new Map<string, T>();
  for (const [path, value] of Object.entries(modules)) {
    for (const item of ([] as T[]).concat(value as T | T[])) {
      if (!item?.id) throw new Error(`${path}: the default export needs an id`);
      if (out.has(item.id)) throw new Error(`${path}: "${item.id}" exists twice`);
      out.set(item.id, item);
    }
  }
  return out;
}

export const locations = collect<LocationDef>(import.meta.glob(['./locations/*.ts', './locations/*/index.ts'], { eager: true, import: 'default' }));
export const species = collect<SpeciesDef>(import.meta.glob('./species/*.ts', { eager: true, import: 'default' }));
export const tackle = collect<TackleDef>(import.meta.glob('./tackle/*.ts', { eager: true, import: 'default' }));
export const legends = collect<LegendDef>(import.meta.glob('./legends/*.ts', { eager: true, import: 'default' }));
export const weather = collect<WeatherDef>(import.meta.glob('./weather/*.ts', { eager: true, import: 'default' }));

export const boats = collect<BoatDef>(import.meta.glob('./boats/*.ts', { eager: true, import: 'default' }));

/** The boats that suit a place, cheapest first. Empty where nobody takes a boat out. */
export const boatsAt = (l: LocationDef): BoatDef[] => (l.dock?.boats ?? []).flatMap((id) => boats.get(id) ?? []).sort((a, b) => a.price - b.price);
/** The places where a boat can be taken out. */
export const watersFor = (id: string): LocationDef[] => [...locations.values()].filter((l) => l.dock?.boats.includes(id)).sort((a, b) => a.order - b.order);

export function tackleOf<K extends TackleDef['type']>(id: string, type: K) {
  const t = tackle.get(id);
  if (t?.type !== type) throw new Error(`No ${type} "${id}"`);
  return t as Extract<TackleDef, { type: K }>;
}
