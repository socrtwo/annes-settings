import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import type { Catalog, Entry } from '../src/core/types';
import { CATEGORIES, category, cleanDescription, explain, humanize, title, known } from '../src/core/friendly';
import { adbCommand } from '../src/core/values';
import { controlFor } from '../src/core/controls';

const catalog: Catalog = JSON.parse(readFileSync(new URL('../public/catalog.json', import.meta.url), 'utf8'));
const src = readFileSync(new URL('../src/core/friendly.ts', import.meta.url), 'utf8');
const ctlSrc = readFileSync(new URL('../src/core/controls.ts', import.meta.url), 'utf8');
const ids = new Set(catalog.keys.map((k) => `${k.ns}/${k.key}`));
const e = (ns: 'system' | 'secure' | 'global' | 'config', key: string, value: string | null = '1'): Entry => ({ ns, key, value, present: true, unreadable: false, cat: catalog.keys.find((k) => k.ns === ns && k.key === key) });

describe('friendly names', () => {
  it('every hand-written name and control refers to a real key', () => {
    for (const m of [...src.matchAll(/'((?:system|secure|global)\/[a-z0-9_]+)': \[/g), ...ctlSrc.matchAll(/'((?:system|secure|global)\/[a-z0-9_]+)': \{/g)]) expect(ids.has(m[1]), m[1]).toBe(true);
  });
  it('turns keys into readable names', () => {
    expect(title(e('system', 'screen_off_timeout'))).toBe('Screen timeout');
    expect(humanize('wifi_scan_always_enabled')).toBe('Wi‑Fi scan always enabled');
    expect(title(e('config', 'runtime_native/usap_pool_enabled'))).toBe('Usap pool enabled (runtime native)');
    expect(title(e('global', 'bluetooth'))).toBe('Bluetooth (bluetooth)');
  });
  it('puts settings in Android-style categories', () => {
    expect(category(e('global', 'wifi_on'))).toBe('network');
    expect(category(e('global', 'adb_enabled'))).toBe('developer');
    expect(category(e('system', 'screen_brightness'))).toBe('display');
    expect(category(e('global', 'low_power'))).toBe('battery');
    expect(category(e('config', 'privacy/x'))).toBe('flags');
    const used = new Set(catalog.keys.map((k) => category(k)));
    for (const c of CATEGORIES.filter((c) => c.id !== 'flags')) expect(used.has(c.id), c.id).toBe(true);
    const other = catalog.keys.filter((k) => category(k) === 'other').length;
    expect(other / catalog.count).toBeLessThan(0.25);
  });
});

describe('explanations', () => {
  it('every key gets one or two sentences', () => {
    for (const k of catalog.keys) {
      const x = explain({ ns: k.ns, key: k.key, value: null, present: false, unreadable: false, cat: k });
      expect(x.text.length, k.key).toBeGreaterThan(15);
      expect((x.text.match(/[.!?](\s|$)/g) ?? []).length, k.key).toBeLessThanOrEqual(4);
    }
  });
  it('uses hand-written text first, then Android\'s, then an inference', () => {
    expect(explain(e('system', 'font_scale')).source).toBe('written');
    expect(explain(e('global', 'emergency_tone')).source).toBe('android');
    expect(explain({ ns: 'secure', key: 'oem_magic_enabled', value: '1', present: true, unreadable: false })).toMatchObject({ source: 'inferred' });
    expect(explain({ ns: 'secure', key: 'oem_magic_enabled', value: '1', present: true, unreadable: false }).text).toMatch(/on\/off/);
  });
  it('cleans Android descriptions', () => {
    expect(cleanDescription('Controls whether settings backup is enabled. Type: int ( 0 = disabled, 1 = enabled )')).toBe('Controls whether settings backup is enabled.');
    expect(cleanDescription('System sounds routing. 0 = Default 1 = Route to hearing aid. More. And more.')).toBe('System sounds routing. More.');
  });
  it('knows about its hand-written keys', () => {
    expect(known({ ns: 'secure', key: 'location_mode' })).toBe(true);
  });
});

describe('device config flags', () => {
  it('get switches for true/false flags and device_config commands', () => {
    expect(controlFor(e('config', 'launcher/enable_quick_launch', 'true'))).toMatchObject({ kind: 'switch', on: 'true', off: 'false' });
    expect(adbCommand('config', 'launcher/enable_quick_launch', 'false', false)).toBe('device_config put launcher enable_quick_launch false');
    expect(adbCommand('config', 'launcher/enable_quick_launch', null)).toBe("adb shell 'device_config delete launcher enable_quick_launch'");
  });
});
