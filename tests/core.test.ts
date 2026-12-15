import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import type { Catalog, Entry, Listing } from '../src/core/types';
import { mergeEntries, probeKeys, newer, validCatalog, androidName } from '../src/core/catalog';
import { applyFilter, terms } from '../src/core/filter';
import { kindOf, check, shq, adbCommand } from '../src/core/values';
import { diff, parseSnapshot, restorePlan, toCsv, toAdbScript, changeScripts } from '../src/core/snapshot';

const catalog: Catalog = JSON.parse(readFileSync(new URL('../public/catalog.json', import.meta.url), 'utf8'));

describe('catalog', () => {
  it('is valid and covers all three tables', () => {
    expect(validCatalog(catalog)).toBe(true);
    for (const ns of ['system', 'secure', 'global']) expect(catalog.keys.some((k) => k.ns === ns)).toBe(true);
    expect(catalog.count).toBe(catalog.keys.length);
  });
  it('knows well-known keys with their first API level', () => {
    const k = catalog.keys.find((x) => x.ns === 'global' && x.key === 'adb_enabled')!;
    expect(k.since).toBe(21);
    expect(k.hidden).toBeFalsy();
    const pdns = catalog.keys.find((x) => x.key === 'private_dns_mode')!;
    expect(pdns.since).toBe(28);
  });
  it('has no duplicate table/key pairs', () => {
    const ids = catalog.keys.map((k) => `${k.ns}/${k.key}`);
    expect(new Set(ids).size).toBe(ids.length);
  });
  it('probes only keys that exist in the device\'s version', () => {
    const p28 = probeKeys(catalog, 'global', 28);
    expect(p28).toContain('private_dns_mode');
    expect(probeKeys(catalog, 'global', 27)).not.toContain('private_dns_mode');
  });
  it('prefers the newer catalog', () => {
    const older = { ...catalog, latestApi: catalog.latestApi - 1 };
    expect(newer(older, catalog)).toBe(catalog);
    expect(newer(null, catalog)).toBe(catalog);
    expect(androidName(34, catalog)).toBe('14');
  });
});

describe('entries and filters', () => {
  const listings: Listing[] = [
    { ns: 'global', method: 'provider', values: { adb_enabled: '1', oem_thing: 'x' }, unreadable: ['private_dns_specifier'] },
    { ns: 'system', method: 'provider', values: { screen_brightness: '128' }, unreadable: [] },
    { ns: 'secure', method: 'provider', values: {}, unreadable: [] },
  ];
  const entries = mergeEntries(listings, catalog, 30);
  const f = (o: object) => applyFilter(entries, { ns: 'all', show: 'all', query: '', sdk: 30, favorites: new Set(), changed: new Set(), ...o });
  it('merges device keys, unreadable keys and documented keys', () => {
    const byId = new Map(entries.map((e) => [`${e.ns}/${e.key}`, e]));
    expect(byId.get('global/adb_enabled')!.present).toBe(true);
    expect(byId.get('global/adb_enabled')!.cat).toBeTruthy();
    expect(byId.get('global/oem_thing')!.cat).toBeUndefined();
    expect(byId.get('global/private_dns_specifier')!.unreadable).toBe(true);
    // documented only for newer Android: left out
    expect([...byId.values()].every((e) => !e.cat || e.cat.since <= 30)).toBe(true);
  });
  it('filters by show mode', () => {
    expect(f({ show: 'undocumented' }).map((e) => e.key)).toEqual(['oem_thing']);
    expect(f({ show: 'missing' }).every((e) => !e.present)).toBe(true);
    expect(f({ show: 'hidden' }).every((e) => e.cat?.hidden)).toBe(true);
    expect(f({ show: 'favorites', favorites: new Set(['system/screen_brightness']) }).map((e) => e.key)).toEqual(['screen_brightness']);
  });
  it('searches keys, values and descriptions, keys first', () => {
    const r = f({ query: 'brightness' });
    expect(r[0].key).toBe('screen_brightness');
    expect(f({ query: 'ADB over USB' }).some((e) => e.key === 'adb_enabled')).toBe(true);
    expect(terms('"usb debugging" adb')).toEqual(['usb debugging', 'adb']);
  });
});

describe('values', () => {
  const e = (key: string, value: string | null, desc = ''): Entry => ({ ns: 'global', key, value, present: true, unreadable: false, cat: desc ? { ns: 'global', key, const: key.toUpperCase(), since: 21, desc } : undefined });
  it('recognizes kinds', () => {
    expect(kindOf(e('adb_enabled', '1', 'Whether ADB over USB is enabled.'))).toBe('boolean');
    expect(kindOf(e('animator_duration_scale', '1.0', 'Scaling factor for Animator-based animations. The value is a float.'))).toBe('float');
    expect(kindOf(e('screen_off_timeout', '30000'))).toBe('integer');
    expect(kindOf(e('device_name', 'Pixel'))).toBe('text');
  });
  it('checks values', () => {
    expect(check('boolean', '2')).toMatch(/0 \(off\) or 1/);
    expect(check('float', '0.5')).toBeNull();
    expect(check('integer', '1.5')).not.toBeNull();
  });
  it('quotes for the shell', () => {
    expect(shq('1')).toBe('1');
    expect(shq("it's here")).toBe(`'it'\\''s here'`);
    expect(adbCommand('global', 'adb_enabled', '1')).toBe("adb shell 'settings put global adb_enabled 1'");
    expect(adbCommand('secure', 'x', null, false)).toBe('settings delete secure x');
  });
});

describe('snapshots', () => {
  const a = { system: { a: '1', b: '2' }, secure: {}, global: { g: 'x' } } as any;
  const b = { system: { a: '1', b: '3', c: '4' }, secure: {}, global: {} } as any;
  it('diffs', () => {
    const d = diff(a, b);
    expect(d.changed).toEqual([{ ns: 'system', key: 'b', from: '2', to: '3' }]);
    expect(d.added.map((x) => x.key)).toEqual(['c']);
    expect(d.removed.map((x) => x.key)).toEqual(['g']);
  });
  it('plans a restore without deleting keys', () => {
    const plan = restorePlan(b, a);
    expect(plan).toEqual([{ ns: 'system', key: 'b', from: '3', to: '2' }, { ns: 'global', key: 'g', from: null, to: 'x' }]);
  });
  it('parses and rejects files', () => {
    const s = { format: 'annes-settings-snapshot', version: 1, name: 'n', time: 1, app: '0.1.0', device: {}, method: {}, values: { system: { a: '1' } } };
    expect(parseSnapshot(JSON.stringify(s)).values.secure).toEqual({});
    expect(() => parseSnapshot('{}')).toThrow(/not an Anne/);
    expect(() => parseSnapshot('nope')).toThrow(/not JSON/);
    expect(() => parseSnapshot(JSON.stringify({ ...s, values: { system: { a: 5 } } }))).toThrow(/not text/);
  });
  it('writes CSV and scripts', () => {
    expect(toCsv([{ ns: 'global', key: 'k', value: 'a,"b"', desc: 'd' }])).toBe('table,key,value,description\r\nglobal,k,"a,""b""",d\r\n');
    const sh = toAdbScript('t', [{ ns: 'global', key: 'k', value: 'a b' }, { ns: 'secure', key: 'z', value: null }]);
    expect(sh).toContain("settings put global k 'a b'");
    expect(sh).toContain('settings delete secure z');
    const c = changeScripts([
      { ns: 'global', key: 'k', before: '0', after: '1', time: 1 },
      { ns: 'global', key: 'k', before: '1', after: '2', time: 2 },
      { ns: 'system', key: 'n', before: null, after: '5', time: 3 },
    ]);
    expect(c.apply).toContain('settings put global k 2');
    expect(c.undo).toContain('settings put global k 0');
    expect(c.undo).toContain('settings delete system n');
  });
});
