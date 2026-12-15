import type { Entry, Table } from './types';
import { entryId } from './types';

export type Show = 'all' | 'documented' | 'undocumented' | 'missing' | 'public' | 'hidden' | 'newInVersion' | 'favorites' | 'changed';

export interface Filter {
  ns: Table | 'all';
  show: Show;
  query: string;
  sdk: number;
  favorites: Set<string>;
  changed: Set<string>;
}

/** Splits a query into lowercase words; "quoted phrases" stay together. */
export function terms(q: string): string[] {
  const out: string[] = [];
  const re = /"([^"]+)"|(\S+)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(q.toLowerCase()))) out.push(m[1] ?? m[2]);
  return out;
}

export function matchesShow(e: Entry, f: Filter): boolean {
  const id = entryId(e);
  switch (f.show) {
    case 'all': return true;
    case 'documented': return !!e.cat;
    case 'undocumented': return e.present && !e.cat;
    case 'missing': return !e.present;
    case 'public': return !!e.cat && !e.cat.hidden;
    case 'hidden': return !!e.cat && !!e.cat.hidden;
    case 'newInVersion': return !!e.cat && e.cat.since === f.sdk;
    case 'favorites': return f.favorites.has(id);
    case 'changed': return f.changed.has(id);
  }
}

/** Every word must appear in the key, the constant name, the value, or the description. */
export function matchesQuery(e: Entry, words: string[]): boolean {
  if (!words.length) return true;
  const hay = [e.key, e.cat?.const ?? '', e.value ?? '', e.cat?.desc ?? '', e.ns].join('\n').toLowerCase();
  return words.every((w) => hay.includes(w) || hay.includes(w.replace(/ /g, '_')));
}

/** Ranks key matches above description matches. */
function score(e: Entry, words: string[]): number {
  let s = e.present ? 15 : 0; // what the device actually has comes first
  for (const w of words) {
    if (e.key.toLowerCase() === w) s += 100;
    else if (e.key.toLowerCase().startsWith(w) || e.key.toLowerCase().split(/[_.]/).includes(w)) s += 40;
    else if (e.key.toLowerCase().includes(w) || e.key.includes(w.replace(/ /g, '_'))) s += 20;
  }
  return s;
}

export function applyFilter(entries: Entry[], f: Filter): Entry[] {
  const words = terms(f.query);
  const out = entries.filter((e) => (f.ns === 'all' || e.ns === f.ns) && matchesShow(e, f) && matchesQuery(e, words));
  if (words.length) {
    const sc = new Map(out.map((e) => [e, score(e, words)]));
    out.sort((a, b) => sc.get(b)! - sc.get(a)!);
  }
  return out;
}
