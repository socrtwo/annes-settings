// Decides which control edits each setting: a switch, radio buttons, a drop-down, a slider, a stepper,
// checkboxes for flags, a list editor or a text field. Sources, strongest first:
//   1. CURATED: hand-written controls for well-known keys (labels, units, sensible ranges)
//   2. the catalog's ctl: value rules from Android's SettingsProvider validators, or value labels taken
//      from Settings.java constants and descriptions (scripts/gen-catalog.py)
//   3. heuristics from the description, the key name and the current value
// Every control can still be bypassed with Edit Raw Value.
import type { Entry } from './types';

export interface Option { value: string; label: string }

export type Control =
  | { kind: 'switch'; on: string; off: string; onLabel?: string; offLabel?: string; source: Source }
  | { kind: 'choice'; options: Option[]; style: 'radio' | 'select'; source: Source }
  | { kind: 'slider'; min: number; max: number; step: number; integer: boolean; unit?: string; format?: (v: number) => string; source: Source }
  | { kind: 'number'; min?: number; max?: number; step: number; integer: boolean; unit?: string; presets?: Option[]; source: Source }
  | { kind: 'duration'; unit: 'ms' | 's' | 'min'; presets: number[]; source: Source }
  | { kind: 'flags'; options: { bit: number; label: string }[]; source: Source }
  | { kind: 'multi'; options: Option[]; sep: string; source: Source }
  | { kind: 'list'; sep: string; item: 'package' | 'component' | 'text'; source: Source }
  | { kind: 'text'; format?: 'package' | 'component' | 'uri' | 'ip' | 'locale' | 'json' | 'color' | 'hostname'; source: Source };

export type Source = 'curated' | 'android' | 'guess';
/** A control before its source is known (Omit distributed over the union). */
export type Spec = Control extends infer C ? (C extends unknown ? Omit<C, 'source'> : never) : never;

type Curated = Spec | ((e: Entry) => Spec);

const SCALES: Option[] = [
  { value: '0.0', label: 'Animation off' }, { value: '0.5', label: '0.5×' }, { value: '1.0', label: '1× (normal)' }, { value: '1.5', label: '1.5×' },
  { value: '2.0', label: '2×' }, { value: '5.0', label: '5×' }, { value: '10.0', label: '10×' },
];
const MS = (...s: number[]) => s.map((x) => x * 1000);

/** Hand-made controls for well-known keys. Keys are "table/key". */
export const CURATED: Record<string, Curated> = {
  'system/screen_brightness': { kind: 'slider', min: 0, max: 255, step: 1, integer: true },
  'system/screen_brightness_mode': { kind: 'switch', on: '1', off: '0', onLabel: 'Automatic', offLabel: 'Manual' },
  'system/screen_off_timeout': { kind: 'duration', unit: 'ms', presets: MS(15, 30, 60, 120, 300, 600, 1800) },
  'system/font_scale': { kind: 'slider', min: 0.5, max: 2, step: 0.05, integer: false, unit: '×' },
  'system/accelerometer_rotation': { kind: 'switch', on: '1', off: '0', onLabel: 'Auto-rotate', offLabel: 'Locked' },
  'system/user_rotation': { kind: 'choice', style: 'radio', options: [{ value: '0', label: 'Portrait' }, { value: '1', label: 'Landscape' }, { value: '2', label: 'Upside-down portrait' }, { value: '3', label: 'Reverse landscape' }] },
  'system/time_12_24': { kind: 'choice', style: 'radio', options: [{ value: '12', label: '12-hour' }, { value: '24', label: '24-hour' }] },
  'system/pointer_speed': { kind: 'slider', min: -7, max: 7, step: 1, integer: true },
  'system/peak_refresh_rate': { kind: 'number', step: 1, integer: false, unit: 'Hz', presets: [60, 90, 120, 144].map((v) => ({ value: `${v}.0`, label: `${v} Hz` })) },
  'system/min_refresh_rate': { kind: 'number', step: 1, integer: false, unit: 'Hz', presets: [0, 60, 90, 120].map((v) => ({ value: `${v}.0`, label: v ? `${v} Hz` : 'No minimum' })) },
  'global/window_animation_scale': { kind: 'choice', style: 'select', options: SCALES },
  'global/transition_animation_scale': { kind: 'choice', style: 'select', options: SCALES },
  'global/animator_duration_scale': { kind: 'choice', style: 'select', options: SCALES },
  'global/stay_on_while_plugged_in': { kind: 'flags', options: [{ bit: 1, label: 'AC charger' }, { bit: 2, label: 'USB' }, { bit: 4, label: 'Wireless charger' }, { bit: 8, label: 'Dock' }] },
  'global/private_dns_mode': { kind: 'choice', style: 'radio', options: [{ value: 'off', label: 'Off' }, { value: 'opportunistic', label: 'Automatic' }, { value: 'hostname', label: 'Provider hostname (set private_dns_specifier)' }] },
  'global/private_dns_specifier': { kind: 'text', format: 'hostname' },
  'global/low_power_trigger_level': { kind: 'slider', min: 0, max: 100, step: 5, integer: true, unit: '%' },
  'global/zen_mode': { kind: 'choice', style: 'radio', options: [{ value: '0', label: 'Off' }, { value: '1', label: 'Priority only' }, { value: '2', label: 'Total silence' }, { value: '3', label: 'Alarms only' }] },
  'secure/location_mode': { kind: 'choice', style: 'radio', options: [{ value: '0', label: 'Off' }, { value: '1', label: 'Device only (GPS)' }, { value: '2', label: 'Battery saving' }, { value: '3', label: 'High accuracy' }] },
  'secure/night_display_auto_mode': { kind: 'choice', style: 'radio', options: [{ value: '0', label: 'Never' }, { value: '1', label: 'At a custom time' }, { value: '2', label: 'Sunset to sunrise' }] },
  'secure/ui_night_mode': { kind: 'choice', style: 'radio', options: [{ value: '0', label: 'Automatic' }, { value: '1', label: 'Light' }, { value: '2', label: 'Dark' }, { value: '3', label: 'Custom schedule' }] },
  'secure/navigation_mode': { kind: 'choice', style: 'radio', options: [{ value: '0', label: '3-button' }, { value: '1', label: '2-button' }, { value: '2', label: 'Gestures' }] },
  'secure/long_press_timeout': { kind: 'duration', unit: 'ms', presets: [400, 1000, 1500] },
  'secure/multi_press_timeout': { kind: 'duration', unit: 'ms', presets: [300, 500, 700] },
  'secure/accessibility_display_magnification_scale': { kind: 'slider', min: 1, max: 8, step: 0.5, integer: false, unit: '×' },
  'secure/display_density_forced': { kind: 'number', min: 72, max: 960, step: 10, integer: true, unit: 'dpi' },
  'secure/sysui_qs_tiles': { kind: 'list', sep: ',', item: 'text' },
  'secure/enabled_input_methods': { kind: 'list', sep: ':', item: 'component' },
  'secure/default_input_method': { kind: 'text', format: 'component' },
  'secure/enabled_accessibility_services': { kind: 'list', sep: ':', item: 'component' },
  'secure/night_display_color_temperature': { kind: 'number', min: 1000, max: 10000, step: 50, integer: true, unit: 'K' },
};

const toOptions = (opts: [string, string | null][]) => opts.map(([value, label]) => ({ value, label: label ?? value }));

/** True for strings that look like a Java/Android number. */
const isInt = (v: string) => /^-?\d+$/.test(v);
const isFloat = (v: string) => /^-?(\d+\.\d*|\.\d+|\d+)(f)?$/i.test(v) && !isInt(v);

function fromCatalog(e: Entry): Spec | null {
  const c = e.cat?.ctl;
  if (!c) return null;
  switch (c.t) {
    case 'bool': {
      const labels = Object.fromEntries((c.opts ?? []).map(([v, l]) => [v, l ?? v]));
      return { kind: 'switch', on: '1', off: '0', onLabel: labels['1'], offLabel: labels['0'] };
    }
    case 'enum': {
      const options = toOptions(c.opts ?? []);
      return { kind: 'choice', options, style: options.length <= 4 && options.every((o) => o.label.length < 40) ? 'radio' : 'select' };
    }
    case 'int':
    case 'float': {
      const integer = c.t === 'int';
      if (c.min !== undefined && c.max !== undefined && c.max - c.min <= (integer ? 1000 : 100)) {
        const span = c.max - c.min;
        return { kind: 'slider', min: c.min, max: c.max, step: integer ? 1 : span <= 2 ? 0.05 : 0.1, integer, unit: c.unit };
      }
      if (integer && looksLikeDuration(e)) return duration(e);
      return { kind: 'number', min: c.min, max: c.max, step: integer ? 1 : 0.1, integer, unit: c.unit };
    }
    case 'multi': return { kind: 'multi', options: toOptions(c.opts ?? []), sep: c.sep ?? ',' };
    case 'list': return { kind: 'list', sep: c.sep ?? ':', item: (c.item as 'package' | 'component' | 'text') ?? 'text' };
    case 'uri': case 'component': case 'package': case 'ip': case 'locale': case 'json':
      return { kind: 'text', format: c.t };
    case 'text': return { kind: 'text' };
  }
  return null;
}

function looksLikeDuration(e: Entry): boolean {
  const d = (e.cat?.desc ?? '').toLowerCase();
  return /(milli ?seconds|millis\b|\bin ms\b|\(ms\)|_ms$|_millis$|_timeout(_ms)?$|duration)/.test(d + ' ' + e.key) && !/count|percent|level|size|bytes/.test(e.key);
}

function duration(e: Entry): Spec {
  const d = (e.cat?.desc ?? '').toLowerCase() + ' ' + e.key;
  if (/\bseconds?\b|_secs?\b|_sec$/.test(d) && !/milli/.test(d)) return { kind: 'duration', unit: 's', presets: [10, 30, 60, 300, 900, 3600] };
  if (/\bminutes?\b|_mins?$/.test(d)) return { kind: 'duration', unit: 'min', presets: [1, 5, 15, 30, 60, 240] };
  return { kind: 'duration', unit: 'ms', presets: [100, 500, 1000, 5000, 30000, 60000, 300000, 3600000] };
}

const BOOL_KEY = /(_enabled|_enable|_disabled|_on|_active|_activated|^show_|^is_|^enable_|^disable_|^force_|_allowed|^allow_)($|_)/;

function guess(e: Entry): Spec {
  const v = (e.value ?? '').trim();
  const d = (e.cat?.desc ?? '').toLowerCase();
  if (v === 'true' || v === 'false') return { kind: 'switch', on: 'true', off: 'false' };
  if ((v === '0' || v === '1' || v === '') && (BOOL_KEY.test(e.key) || /^(whether|if true|true if|boolean|controls whether|indicates whether|set to 1)/.test(d) || /\(0 = (off|false|disabled)/.test(d)))
    return { kind: 'switch', on: '1', off: '0' };
  if (isInt(v)) {
    if (looksLikeDuration(e)) return duration(e);
    if (/percent|percentage/.test(d) || /_percent(age)?$/.test(e.key)) return { kind: 'slider', min: 0, max: 100, step: 1, integer: true, unit: '%' };
    if (/color/.test(e.key) && Math.abs(Number(v)) > 0xffff) return { kind: 'text', format: 'color' };
    return { kind: 'number', step: 1, integer: true };
  }
  if (isFloat(v)) {
    if (/scale/.test(e.key)) return { kind: 'slider', min: 0, max: Math.max(2, Math.ceil(parseFloat(v) * 2)), step: 0.05, integer: false, unit: '×' };
    return { kind: 'number', step: 0.1, integer: false };
  }
  if (/^#[0-9a-f]{6}([0-9a-f]{2})?$/i.test(v)) return { kind: 'text', format: 'color' };
  if (/^[a-z][\w]*(\.[\w]+)+\/[\w.$]+$/i.test(v)) return v.includes(':') ? { kind: 'list', sep: ':', item: 'component' } : { kind: 'text', format: 'component' };
  if (/^([a-z][\w]*(\.[\w]+)+)(:[a-z][\w]*(\.[\w]+)+)+$/i.test(v)) return { kind: 'list', sep: ':', item: 'package' };
  if (/^[a-z][\w]*(\.[\w]+){1,}$/.test(v) && !/\.\d/.test(v)) return { kind: 'text', format: 'package' };
  if (/^(content|https?|file|android\.resource):/.test(v)) return { kind: 'text', format: 'uri' };
  if (/^[{[]/.test(v)) return { kind: 'text', format: 'json' };
  return { kind: 'text' };
}

export function controlFor(e: Entry): Control {
  const c = CURATED[`${e.ns}/${e.key}`];
  if (c) return { ...(typeof c === 'function' ? c(e) : c), source: 'curated' } as Control;
  const fromCat = fromCatalog(e);
  if (fromCat) return { ...fromCat, source: 'android' } as Control;
  return { ...guess(e), source: 'guess' } as Control;
}

// ------------------------------------------------------------------------------------------ helpers

export function formatDuration(n: number, unit: 'ms' | 's' | 'min'): string {
  const ms = unit === 'ms' ? n : unit === 's' ? n * 1000 : n * 60000;
  if (!Number.isFinite(ms)) return String(n);
  if (ms < 0) return n === -1 ? 'Never' : String(n);
  if (ms < 1000) return `${ms} ms`;
  if (ms < 60000) return `${+(ms / 1000).toFixed(1)} s`;
  if (ms < 3600000) return `${+(ms / 60000).toFixed(1)} min`;
  if (ms < 86400000) return `${+(ms / 3600000).toFixed(1)} h`;
  return `${+(ms / 86400000).toFixed(1)} days`;
}

/** Number as Android stores it: integers without a decimal point, floats with at least one digit after it. */
export function formatNumber(n: number, integer: boolean, like?: string | null): string {
  if (integer) return String(Math.round(n));
  const s = String(+n.toFixed(4));
  if (like && /f$/i.test(like)) return s + 'f';
  return s.includes('.') || (like && !like.includes('.')) ? s : `${s}.0`;
}

export function flagsOf(v: string | null): number {
  const n = parseInt(v ?? '0', 10);
  return Number.isFinite(n) ? n : 0;
}

export function splitList(v: string | null, sep: string): string[] {
  return (v ?? '').split(sep).map((x) => x.trim()).filter(Boolean);
}

/** Short text for the list: the option label, the duration, the switch state. */
export function displayValue(e: Entry, c: Control = controlFor(e)): string {
  const v = e.value;
  if (v === null) return 'null';
  switch (c.kind) {
    case 'switch': return v === c.on ? (c.onLabel ?? 'On') : v === c.off ? (c.offLabel ?? 'Off') : v;
    case 'choice': return c.options.find((o) => o.value === v || (isFinite(+o.value) && isFinite(+v) && +o.value === +v && v !== ''))?.label ?? v;
    case 'duration': return isInt(v) ? formatDuration(+v, c.unit) : v;
    case 'slider': case 'number': return c.unit && v !== '' ? `${v.replace(/f$/i, '')}${c.unit === '%' || c.unit === '×' ? '' : ' '}${c.unit}` : v;
    case 'flags': {
      const n = flagsOf(v);
      const on = c.options.filter((o) => n & o.bit).map((o) => o.label);
      return on.length ? on.join(', ') : 'None';
    }
    case 'list': case 'multi': {
      const n = splitList(v, c.sep).length;
      return n ? `${n} item${n === 1 ? '' : 's'}` : 'None';
    }
    default: return v;
  }
}

/** Checks a value before writing; returns a message or null. */
export function validate(c: Control, v: string): string | null {
  switch (c.kind) {
    case 'slider': case 'number': {
      const n = Number(v.replace(/f$/i, ''));
      if (v.trim() === '' || !Number.isFinite(n)) return 'Enter a number.';
      if (c.integer && !Number.isInteger(n)) return 'Enter a whole number.';
      if (c.kind === 'number' && c.min !== undefined && n < c.min) return `The smallest value Android accepts is ${c.min}.`;
      if (c.kind === 'number' && c.max !== undefined && n > c.max) return `The largest value Android accepts is ${c.max}.`;
      return null;
    }
    case 'duration': return isInt(v.trim()) ? null : 'Enter a whole number.';
    case 'text':
      if (c.format === 'json') { try { JSON.parse(v); return null; } catch { return 'This is not valid JSON.'; } }
      if (c.format === 'component' && v && !/^[\w.]+\/[\w.$]+$/.test(v)) return 'A component is package/class, for example com.example/.MyService.';
      if (c.format === 'package' && v && !/^[a-zA-Z][\w]*(\.[\w]+)+$/.test(v)) return 'A package name looks like com.example.app.';
      if (c.format === 'hostname' && v && !/^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/i.test(v)) return 'Enter a host name such as dns.google.';
      if (c.format === 'color' && v && !/^(#[0-9a-f]{6}([0-9a-f]{2})?|-?\d+)$/i.test(v)) return 'Enter a color as #RRGGBB or an integer.';
      return null;
    default: return null;
  }
}
