import type { Catalog, CatalogKey, Entry, Listing, Table } from './types';
import { ALL_TABLES } from './types';

/** Android version names by API level, from the catalog's release list plus a fallback table. */
const NAMES: Record<number, string> = { 21: '5.0', 22: '5.1', 23: '6', 24: '7.0', 25: '7.1', 26: '8.0', 27: '8.1', 28: '9', 29: '10', 30: '11', 31: '12', 32: '12L', 33: '13', 34: '14', 35: '15', 36: '16' };

export function androidName(api: number, cat?: Catalog | null): string {
  const r = cat?.releases.find((x) => x.api === api);
  return r ? r.android : NAMES[api] ?? `API ${api}`;
}

export function sinceLabel(k: CatalogKey, cat?: Catalog | null): string {
  if (k.since <= 21) return 'Android 5.0 or earlier';
  return `Android ${androidName(k.since, cat)} (API ${k.since})`;
}

export function validCatalog(x: unknown): x is Catalog {
  const c = x as Catalog;
  return !!c && c.format === 'annes-settings-catalog' && Array.isArray(c.keys) && typeof c.latestApi === 'number';
}

/** Picks the newer of two catalogs (more recent Android first, then more keys). */
export function newer(a: Catalog | null, b: Catalog | null): Catalog | null {
  if (!a) return b;
  if (!b) return a;
  if (a.latestApi !== b.latestApi) return a.latestApi > b.latestApi ? a : b;
  return a.count >= b.count ? a : b;
}

export function index(cat: Catalog | null): Map<string, CatalogKey> {
  const m = new Map<string, CatalogKey>();
  for (const k of cat?.keys ?? []) m.set(`${k.ns}/${k.key}`, k);
  return m;
}

/** Documented keys of a table that still exist in the device's Android version, for probing. */
export function probeKeys(cat: Catalog | null, ns: Table, sdk: number): string[] {
  return (cat?.keys ?? []).filter((k) => k.ns === ns && k.since <= sdk && !(k.removedAfter && k.removedAfter < sdk)).map((k) => k.key);
}

/** Merges device listings with the catalog into one sorted list of entries. */
export function mergeEntries(listings: Listing[], cat: Catalog | null, sdk: number): Entry[] {
  const idx = index(cat);
  const out = new Map<string, Entry>();
  for (const l of listings) {
    for (const [key, value] of Object.entries(l.values)) out.set(`${l.ns}/${key}`, { ns: l.ns, key, value, present: true, unreadable: false, cat: idx.get(`${l.ns}/${key}`) });
    for (const key of l.unreadable) if (!out.has(`${l.ns}/${key}`)) out.set(`${l.ns}/${key}`, { ns: l.ns, key, value: null, present: false, unreadable: true, cat: idx.get(`${l.ns}/${key}`) });
  }
  const tables = new Set(listings.map((l) => l.ns));
  for (const k of cat?.keys ?? []) {
    if (!tables.has(k.ns) || out.has(`${k.ns}/${k.key}`)) continue;
    if (k.since > sdk) continue; // documented only for a newer Android
    out.set(`${k.ns}/${k.key}`, { ns: k.ns, key: k.key, value: null, present: false, unreadable: false, cat: k });
  }
  return [...out.values()].sort((a, b) => ALL_TABLES.indexOf(a.ns) - ALL_TABLES.indexOf(b.ns) || a.key.localeCompare(b.key));
}
