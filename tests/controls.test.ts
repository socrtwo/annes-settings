import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import type { Catalog, Entry } from '../src/core/types';
import { TABLES } from '../src/core/types';
import { controlFor, displayValue, formatDuration, formatNumber, validate } from '../src/core/controls';
import { DemoDevice } from '../src/platform';
import { mergeEntries } from '../src/core/catalog';

const catalog: Catalog = JSON.parse(readFileSync(new URL('../public/catalog.json', import.meta.url), 'utf8'));
const find = (ns: string, key: string) => catalog.keys.find((k) => k.ns === ns && k.key === key)!;
const entry = (ns: 'system' | 'secure' | 'global', key: string, value: string | null): Entry => ({ ns, key, value, present: value !== null, unreadable: false, cat: catalog.keys.find((k) => k.ns === ns && k.key === key) });
const oem = (ns: 'system' | 'secure' | 'global', key: string, value: string): Entry => ({ ns, key, value, present: true, unreadable: false });

describe('catalog controls from Android validators', () => {
  it('reads switches, ranges and value lists', () => {
    expect(find('system', 'dim_screen').ctl?.t).toBe('bool');
    expect(find('system', 'font_scale').ctl).toMatchObject({ t: 'float', min: 0.25, max: 5 });
    expect(find('secure', 'location_mode').ctl?.opts?.map((o) => o[1])).toEqual(['Off', 'Sensors only', 'Battery saving', 'High accuracy']);
    expect(find('global', 'emergency_tone').ctl).toMatchObject({ t: 'enum', opts: [['0', 'Off'], ['1', 'Alert'], ['2', 'Vibrate']] });
    expect(find('secure', 'enabled_accessibility_services').ctl).toMatchObject({ t: 'list', sep: ':' });
  });
  it('does not borrow labels from a longer key', () => {
    expect(find('system', 'screen_brightness').ctl?.opts?.some((o) => /mode/i.test(o[1] ?? ''))).toBeFalsy();
  });
});

describe('controlFor', () => {
  it('uses curated controls first', () => {
    expect(controlFor(entry('system', 'screen_brightness', '128'))).toMatchObject({ kind: 'slider', min: 0, max: 255, source: 'curated' });
    expect(controlFor(entry('global', 'animator_duration_scale', '1.0'))).toMatchObject({ kind: 'choice', source: 'curated' });
    expect(controlFor(entry('global', 'stay_on_while_plugged_in', '3')).kind).toBe('flags');
  });
  it('uses Android rules next', () => {
    expect(controlFor(entry('system', 'dim_screen', '1'))).toMatchObject({ kind: 'switch', source: 'android' });
    expect(controlFor(entry('global', 'emergency_tone', '0'))).toMatchObject({ kind: 'choice', style: 'radio', source: 'android' });
  });
  it('guesses from the value and name', () => {
    expect(controlFor(oem('global', 'oem_feature_enabled', '1')).kind).toBe('switch');
    expect(controlFor(oem('global', 'oem_flag', 'true'))).toMatchObject({ kind: 'switch', on: 'true' });
    expect(controlFor(oem('secure', 'oem_idle_timeout_ms', '30000'))).toMatchObject({ kind: 'duration', unit: 'ms' });
    expect(controlFor(oem('secure', 'oem_count', '7')).kind).toBe('number');
    expect(controlFor(oem('secure', 'oem_ratio', '0.75')).kind).toBe('number');
    expect(controlFor(oem('secure', 'oem_service', 'com.oem.app/.Svc'))).toMatchObject({ kind: 'text', format: 'component' });
    expect(controlFor(oem('secure', 'oem_pkgs', 'com.a.b:com.c.d'))).toMatchObject({ kind: 'list', item: 'package' });
    expect(controlFor(oem('secure', 'oem_name', 'Living room')).kind).toBe('text');
  });
  it('gives every catalog key a control; most are more than a text field', () => {
    const kinds: Record<string, number> = {};
    for (const k of catalog.keys) {
      const c = controlFor({ ns: k.ns, key: k.key, value: null, present: false, unreadable: false, cat: k });
      kinds[c.kind] = (kinds[c.kind] ?? 0) + 1;
    }
    expect(Object.values(kinds).reduce((a, b) => a + b)).toBe(catalog.count);
    expect(kinds.switch).toBeGreaterThan(350);
  });
});

describe('display and checks', () => {
  it('formats values for the list', () => {
    expect(displayValue(entry('system', 'screen_off_timeout', '120000'))).toBe('2 min');
    expect(displayValue(entry('secure', 'location_mode', '3'))).toBe('High accuracy');
    expect(displayValue(entry('global', 'stay_on_while_plugged_in', '3'))).toBe('AC charger, USB');
    expect(displayValue(entry('global', 'animator_duration_scale', '1'))).toBe('1× (normal)');
  });
  it('formats numbers the way Android stores them', () => {
    expect(formatNumber(1, false, '1.0')).toBe('1.0');
    expect(formatNumber(1.25, false, '1.0')).toBe('1.25');
    expect(formatNumber(7.6, true)).toBe('8');
    expect(formatDuration(-1, 'ms')).toBe('Never');
    expect(formatDuration(90, 's')).toBe('1.5 min');
  });
  it('validates', () => {
    const num = controlFor(entry('secure', 'display_density_forced', '420'));
    expect(validate(num, '50')).toMatch(/smallest/);
    expect(validate(num, '420')).toBeNull();
    expect(validate({ kind: 'text', format: 'hostname', source: 'curated' }, 'dns.google')).toBeNull();
    expect(validate({ kind: 'text', format: 'json', source: 'curated' }, '{x')).toMatch(/JSON/);
  });
  it('handles every demonstration value', async () => {
    const d = new DemoDevice(catalog, 35, false);
    const listings = await Promise.all(TABLES.map((t) => d.list(t)));
    for (const e of mergeEntries(listings, catalog, 35)) expect(() => displayValue(e)).not.toThrow();
  });
});
