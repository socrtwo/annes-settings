import type { Entry } from './types';

export type Kind = 'boolean' | 'integer' | 'float' | 'text';

/** Guesses what kind of value a key holds, from its description and its current value. */
export function kindOf(e: Entry): Kind {
  const d = (e.cat?.desc ?? '').toLowerCase();
  const v = e.value ?? '';
  if (/\b(boolean|1 = (on|yes|true|enabled)|0 = (off|no|false|disabled)|whether|enable[ds]?\b|1 for|0 for)/.test(d) && (v === '' || v === '0' || v === '1')) return 'boolean';
  if (/\bfloat\b|scal(e|ing) factor|\b\d+\.\d+f?\b/.test(d) && (v === '' || /^-?\d+(\.\d+)?$/.test(v))) return 'float';
  if (/^-?\d+$/.test(v) && v.length < 19) return /\b(float)\b/.test(d) ? 'float' : 'integer';
  if (/^-?\d+\.\d+$/.test(v)) return 'float';
  return 'text';
}

/** Returns an explanation if the value does not suit the kind, else null. */
export function check(kind: Kind, value: string): string | null {
  switch (kind) {
    case 'boolean': return value === '0' || value === '1' ? null : 'This setting expects 0 (off) or 1 (on).';
    case 'integer': return /^-?\d+$/.test(value.trim()) ? null : 'This setting expects a whole number.';
    case 'float': return /^-?(\d+(\.\d*)?|\.\d+)$/.test(value.trim()) ? null : 'This setting expects a number such as 1.0 or 0.5.';
    default: return null;
  }
}

/** Single-quotes a value for a POSIX shell. */
export function shq(s: string): string {
  return /^[A-Za-z0-9_.,:/@%+=-]+$/.test(s) ? s : `'${s.replace(/'/g, `'\\''`)}'`;
}

export function adbCommand(ns: string, key: string, value: string | null, withAdb = true): string {
  if (ns === 'config') {
    const i = key.indexOf('/');
    const [space, flag] = [key.slice(0, i), key.slice(i + 1)];
    const c = value === null ? `device_config delete ${shq(space)} ${shq(flag)}` : `device_config put ${shq(space)} ${shq(flag)} ${shq(value)}`;
    return withAdb ? `adb shell ${shq(c)}` : c;
  }
  const cmd = value === null ? `settings delete ${ns} ${shq(key)}` : `settings put ${ns} ${shq(key)} ${shq(value)}`;
  return withAdb ? `adb shell ${shq(cmd)}` : cmd;
}
