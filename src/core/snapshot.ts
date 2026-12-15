import type { Change, SettingsTable, Table } from './types';
import { ALL_TABLES, TABLES } from './types';
import { adbCommand, shq } from './values';

export interface Snapshot {
  format: 'annes-settings-snapshot';
  version: 1;
  name: string;
  time: number;
  app: string;
  device: { manufacturer: string; model: string; release: string; sdk: number; fingerprint: string };
  method: Partial<Record<Table, string>>;
  /** device config flags (config) are present only when they were readable (Shizuku) */
  values: Record<SettingsTable, Record<string, string | null>> & { config?: Record<string, string | null> };
}

export function parseSnapshot(text: string): Snapshot {
  let o: any;
  try { o = JSON.parse(text); } catch { throw new Error('This file is not JSON.'); }
  if (o?.format !== 'annes-settings-snapshot') throw new Error('This file is not an Anne\'s Settings snapshot.');
  if (o.version !== 1) throw new Error(`Snapshot version ${o.version} is newer than this app understands.`);
  for (const t of TABLES) {
    const v = o.values?.[t];
    if (v == null) { o.values = { ...o.values, [t]: {} }; continue; }
    if (typeof v !== 'object') throw new Error(`The ${t} table in the snapshot is damaged.`);
    for (const [k, x] of Object.entries(v)) if (x !== null && typeof x !== 'string') throw new Error(`The value of ${t}/${k} is not text.`);
  }
  return o as Snapshot;
}

export interface Diff {
  added: { ns: Table; key: string; value: string | null }[];
  removed: { ns: Table; key: string; value: string | null }[];
  changed: { ns: Table; key: string; from: string | null; to: string | null }[];
}

/** What changed going from a to b. */
export function diff(a: Snapshot['values'], b: Snapshot['values']): Diff {
  const d: Diff = { added: [], removed: [], changed: [] };
  for (const ns of ALL_TABLES) {
    const x = a[ns] ?? {}, y = b[ns] ?? {};
    for (const k of Object.keys(y).sort()) {
      if (!(k in x)) d.added.push({ ns, key: k, value: y[k] });
      else if (x[k] !== y[k]) d.changed.push({ ns, key: k, from: x[k], to: y[k] });
    }
    for (const k of Object.keys(x).sort()) if (!(k in y)) d.removed.push({ ns, key: k, value: x[k] });
  }
  return d;
}

/** The writes needed to make the device (current) match the snapshot (target). Keys only in current are left alone. */
export function restorePlan(current: Snapshot['values'], target: Snapshot['values']) {
  const d = diff(current, target);
  return [...d.changed.map((c) => ({ ns: c.ns, key: c.key, from: c.from, to: c.to })), ...d.added.map((a) => ({ ns: a.ns, key: a.key, from: null as string | null, to: a.value }))]
    .filter((x) => x.to !== null);
}

function csvCell(s: string) {
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function toCsv(rows: { ns: string; key: string; value: string | null; desc?: string }[]): string {
  return ['table,key,value,description', ...rows.map((r) => [r.ns, r.key, r.value ?? '', r.desc ?? ''].map(csvCell).join(','))].join('\r\n') + '\r\n';
}

const HEADER = (title: string) => [
  '#!/system/bin/sh',
  `# ${title}`,
  '# Written by Anne\'s Settings. Run it with the shell user\'s permissions, for example:',
  '#   adb push this.sh /data/local/tmp/ && adb shell sh /data/local/tmp/this.sh',
  '#   or in Termux with Shizuku: rish -c "sh /sdcard/Download/this.sh"',
  '',
];

export function toAdbScript(title: string, rows: { ns: string; key: string; value: string | null }[]): string {
  return [...HEADER(title), ...rows.map((r) => adbCommand(r.ns, r.key, r.value, false))].join('\n') + '\n';
}

/** A script that applies the changes and one that undoes them. */
export function changeScripts(changes: Change[]) {
  const last = new Map<string, { first: Change; last: Change }>();
  for (const c of changes) {
    const id = `${c.ns}/${c.key}`;
    const e = last.get(id);
    if (e) e.last = c; else last.set(id, { first: c, last: c });
  }
  const apply = [...last.values()].map(({ last: l }) => ({ ns: l.ns, key: l.key, value: l.after }));
  const undo = [...last.values()].map(({ first: f }) => ({ ns: f.ns, key: f.key, value: f.before }));
  return {
    apply: toAdbScript('Changes made in Anne\'s Settings', apply),
    undo: toAdbScript('Undo the changes made in Anne\'s Settings', undo),
  };
}

export const quote = shq;
