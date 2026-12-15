// Every command in docs/commands-plan.json that works is registered here.
import { Filesystem, Directory, Encoding } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import type { Entry, Table } from '../core/types';
import { TABLES, TABLE_NAMES, entryId } from '../core/types';
import type { Show } from '../core/filter';
import { androidName, sinceLabel, validCatalog } from '../core/catalog';
import { adbCommand, check, kindOf } from '../core/values';
import { changeScripts, diff, parseSnapshot, restorePlan, toAdbScript, toCsv, type Snapshot } from '../core/snapshot';
import { register, run } from './registry';
import { app, SHOW_LABEL } from './app';
import { h } from './dom';
import { alertBox, confirmBox, download, form, modal, pickFiles, promptBox, showPanel, toast, choose } from './dialogs';
import { setMenusMode, getMenusMode, openSearch } from './shell';
import { ai, ask, candidates, explainPrompt, findPrompt, parseFind } from './ai';

const SNAP_KEY = 'annes-settings.snapshots';
const THEME_KEY = 'annes-settings.theme';
const REPO = 'https://github.com/socrtwo/annes-settings';

const sel = () => app.current();
const need = () => {
  const e = sel();
  if (!e) throw new Error('Select a setting first.');
  return e;
};

function fail(e: unknown) {
  void alertBox('Could not do that', (e as Error)?.message ?? String(e));
}

async function saveFile(name: string, text: string, mime: string) {
  if (!app.device.native) { download(text, name, mime); return; }
  const r = await Filesystem.writeFile({ path: name, data: text, directory: Directory.Cache, encoding: Encoding.UTF8 });
  await Share.share({ title: name, files: [r.uri], dialogTitle: `Save or send ${name}` });
}

async function copy(text: string, what: string) {
  try { await navigator.clipboard.writeText(text); toast(`${what} copied`); }
  catch { await showPanel(what, h('textarea.copybox', { rows: 4, readOnly: true, value: text }), false); }
}

const stamp = () => new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-');

// ------------------------------------------------------------------------------------------ snapshots

function snapshots(): Snapshot[] {
  try { return JSON.parse(localStorage.getItem(SNAP_KEY) ?? '[]'); } catch { return []; }
}
function setSnapshots(s: Snapshot[]) {
  try { localStorage.setItem(SNAP_KEY, JSON.stringify(s)); }
  catch { throw new Error('There is no room to keep another snapshot in the app. Export older ones and delete them (File ▸ Saved Snapshots).'); }
}

function currentValues(): Snapshot['values'] {
  const v: Snapshot['values'] = { system: {}, secure: {}, global: {} };
  for (const e of app.entries) if (e.present) v[e.ns][e.key] = e.value;
  return v;
}

function makeSnapshot(name: string): Snapshot {
  const i = app.info;
  return {
    format: 'annes-settings-snapshot', version: 1, name, time: Date.now(), app: i.appVersion,
    device: { manufacturer: i.manufacturer, model: i.model, release: i.release, sdk: i.sdk, fingerprint: i.fingerprint },
    method: { ...app.methods }, values: currentValues(),
  };
}

async function pickSnapshot(title: string): Promise<Snapshot | null> {
  const list = snapshots();
  const items = list.map((s, i) => ({ label: s.name, value: String(i), detail: `${new Date(s.time).toLocaleString()} · ${s.device.model} · Android ${s.device.release}` }));
  items.push({ label: 'Open a snapshot file…', value: 'file', detail: '.settings.json' });
  const v = await choose(title, items);
  if (v === null) return null;
  if (v === 'file') {
    const [f] = await pickFiles('.json,application/json', false);
    return f ? parseSnapshot(await f.text()) : null;
  }
  return list[Number(v)];
}

function diffTable(d: ReturnType<typeof diff>) {
  const tr = (cls: string, ns: string, key: string, a: string, b: string) => h('tr', { class: cls }, h('td', ns), h('td.mono', key), h('td.mono', a), h('td.mono', b));
  const rows = [
    ...d.changed.map((c) => tr('chg', c.ns, c.key, c.from ?? 'null', c.to ?? 'null')),
    ...d.added.map((c) => tr('add', c.ns, c.key, '—', c.value ?? 'null')),
    ...d.removed.map((c) => tr('del', c.ns, c.key, c.value ?? 'null', '—')),
  ];
  return h('div',
    h('p', `${d.changed.length} changed · ${d.added.length} only on the right · ${d.removed.length} only on the left`),
    rows.length ? h('div.tablewrap', h('table.diff', h('thead', h('tr', h('th', 'Table'), h('th', 'Key'), h('th', 'Snapshot'), h('th', 'Device'))), h('tbody', rows))) : h('p', 'No differences.'));
}

register('file.snapshot', {
  enabled: () => app.entries.length > 0,
  run: async () => {
    const name = await promptBox('Take Snapshot', 'Name', `${app.info.model} ${new Date().toLocaleString()}`);
    if (!name) return;
    const list = snapshots();
    list.push(makeSnapshot(name));
    setSnapshots(list);
    toast(`Snapshot "${name}" saved (${Object.values(list[list.length - 1].values).reduce((n, t) => n + Object.keys(t).length, 0)} keys)`);
  },
});

register('file.open', async () => {
  const [f] = await pickFiles('.json,application/json', false);
  if (!f) return;
  const s = parseSnapshot(await f.text());
  const list = snapshots();
  list.push(s);
  setSnapshots(list);
  await showPanel(`${s.name} compared with this device`, diffTable(diff(s.values, currentValues())));
});

register('file.snapshots', async () => {
  const list = snapshots();
  if (!list.length) { await alertBox('Saved Snapshots', 'No snapshots yet. Use File ▸ Take Snapshot.'); return; }
  const body = h('div.snaplist', list.map((s, i) => h('div.snap',
    h('strong', s.name), h('div.muted', `${new Date(s.time).toLocaleString()} · ${s.device.manufacturer} ${s.device.model} · Android ${s.device.release}`),
    h('div.actions',
      h('button', { onclick: async () => { const n = await promptBox('Rename Snapshot', 'Name', s.name); if (n) { list[i].name = n; setSnapshots(list); toast('Renamed'); } } }, 'Rename'),
      h('button', { onclick: () => saveFile(`${s.name.replace(/[^\w .-]+/g, '_')}.settings.json`, JSON.stringify(s, null, 1), 'application/json') }, 'Export'),
      h('button', { onclick: async () => { if (await confirmBox('Delete Snapshot', `Delete "${s.name}"?`, 'Delete')) { list.splice(i, 1); setSnapshots(list); (body.closest('.backdrop')?.querySelector('.dialog-buttons button') as HTMLButtonElement)?.click(); } } }, 'Delete')))));
  await showPanel('Saved Snapshots', body);
});

register('file.compare', {
  enabled: () => app.entries.length > 0,
  run: async () => {
    const s = await pickSnapshot('Compare with Device');
    if (s) await showPanel(`${s.name} compared with this device`, diffTable(diff(s.values, currentValues())));
  },
});

register('file.restore', {
  enabled: () => app.entries.length > 0,
  run: async () => {
    const s = await pickSnapshot('Restore from Snapshot');
    if (!s) return;
    const plan = restorePlan(currentValues(), s.values);
    if (!plan.length) { await alertBox('Restore from Snapshot', 'The device already has every value in this snapshot.'); return; }
    const other = s.device.fingerprint !== app.info.fingerprint;
    const ok = await modal('Restore from Snapshot', h('div',
      other ? h('p.warn', `This snapshot is from ${s.device.manufacturer} ${s.device.model}, Android ${s.device.release}. Values from another device or Android version can misbehave; review the list.`) : null,
      h('p', `${plan.length} key${plan.length === 1 ? '' : 's'} will be written. Keys the snapshot does not have are left alone.`),
      h('div.tablewrap', h('table.diff', h('tbody', plan.map((p) => h('tr', h('td', p.ns), h('td.mono', p.key), h('td.mono', p.from ?? 'not set'), h('td.mono', '→ ' + p.to)))))),
    ), [{ label: 'Cancel', value: false }, { label: `Write ${plan.length}`, primary: true, value: true }], { wide: true });
    if (!ok) return;
    const failed: string[] = [];
    for (const p of plan) {
      try { await app.write(p.ns, p.key, p.to); } catch (e) { failed.push(`${p.ns}/${p.key}: ${(e as Error).message}`); }
    }
    await alertBox('Restore from Snapshot', failed.length ? `${plan.length - failed.length} written, ${failed.length} failed:\n\n${failed.slice(0, 30).join('\n')}` : `${plan.length} values written. Each can be reverted from Changed by Me.`);
  },
});

const shown = () => app.entries.filter((e) => e.present && (app.view.ns === 'all' || e.ns === app.view.ns));

register('file.export', { enabled: () => app.entries.length > 0, run: () => saveFile(`settings-${app.info.model.replace(/\W+/g, '_')}-${stamp()}.settings.json`, JSON.stringify(makeSnapshot(`${app.info.model} ${new Date().toLocaleString()}`), null, 1), 'application/json') });
register('file.exportCsv', { enabled: () => app.entries.length > 0, run: () => saveFile(`settings-${stamp()}.csv`, toCsv(shown().map((e) => ({ ns: e.ns, key: e.key, value: e.value, desc: e.cat?.desc }))), 'text/csv') });
register('file.exportAdb', { enabled: () => app.entries.length > 0, run: () => saveFile(`settings-${stamp()}.sh`, toAdbScript(`Settings of ${app.info.manufacturer} ${app.info.model}, Android ${app.info.release}`, shown()), 'text/x-shellscript') });
register('file.exportAdbChanges', {
  enabled: () => app.changes.length > 0,
  run: async () => {
    const s = changeScripts(app.changes);
    await saveFile(`settings-changes-${stamp()}.sh`, s.apply, 'text/x-shellscript');
    await saveFile(`settings-changes-${stamp()}-undo.sh`, s.undo, 'text/x-shellscript');
  },
});

register('file.options', async () => {
  const w = await app.device.watch();
  const r = await form<{ background: boolean; notifyValues: boolean; autoUpdate: boolean; useShell: boolean; descriptions: boolean; inline: boolean }>('Options', [
    { key: 'background', label: 'Check for new settings in the background', type: 'checkbox', value: w.background, help: 'After every restart, after Android updates and once a day.' },
    { key: 'notifyValues', label: 'Notify when a favorite setting changes', type: 'checkbox', value: w.notifyValues },
    { key: 'autoUpdate', label: 'Check GitHub for app and catalog updates once a day', type: 'checkbox', value: w.autoUpdate },
    { key: 'useShell', label: 'Use Shizuku when it is running', type: 'checkbox', value: app.info.access.useShell },
    { key: 'descriptions', label: 'Show descriptions in the list', type: 'checkbox', value: app.view.descriptions },
    { key: 'inline', label: 'Show switches and drop-downs in the list', type: 'checkbox', value: app.view.inline },
  ]);
  if (!r) return;
  await app.device.setWatchOptions({ background: r.background, notifyValues: r.notifyValues, autoUpdate: r.autoUpdate });
  await app.device.setUseShell(r.useShell);
  if ((r.background || r.notifyValues || r.autoUpdate) && app.device.native) await app.device.requestNotifications();
  app.setView({ descriptions: r.descriptions, inline: r.inline });
  await app.refresh();
});

register('file.about', () => alertBox("About Anne's Settings",
  `Anne's Settings ${app.info.appVersion}\nPart of the Anne's Office suite.\n\nCatalog: ${app.catalog?.count ?? 0} documented keys through Android ${androidName(app.catalog?.latestApi ?? 0, app.catalog)}.\n${app.catalog?.source ?? ''}\n\nMIT License. ${REPO}`));

// ------------------------------------------------------------------------------------------ home

register('home.nsAll', { run: () => app.setView({ ns: 'all' }), checked: () => app.view.ns === 'all' });
for (const t of TABLES) register(`home.ns${TABLE_NAMES[t]}`, { run: () => app.setView({ ns: t }), checked: () => app.view.ns === t });
register('home.find', () => { const f = document.getElementById('find') as HTMLInputElement | null; f?.focus(); f?.select(); });
register('home.refresh', () => app.refresh());

const SHOWS: [string, Show][] = [['showAll', 'all'], ['showDocumented', 'documented'], ['showUndocumented', 'undocumented'], ['showMissing', 'missing'], ['showPublic', 'public'], ['showHidden', 'hidden'], ['showNewInVersion', 'newInVersion'], ['showFavorites', 'favorites'], ['showChanged', 'changed']];
for (const [id, show] of SHOWS) register(`home.${id}`, { run: () => app.setView({ show }), checked: () => app.view.show === show });

async function editValue(e: Entry) {
  const kind = kindOf(e);
  const field = kind === 'boolean'
    ? { key: 'v', label: 'Value', type: 'select' as const, value: e.value ?? '0', options: [{ value: '0', label: '0 (off)' }, { value: '1', label: '1 (on)' }] }
    : { key: 'v', label: 'Value', type: (e.value ?? '').length > 60 ? 'textarea' as const : 'text' as const, value: e.value ?? '' };
  const intro = h('div',
    h('p', h('code', `${e.ns} / ${e.key}`)),
    e.cat?.desc ? h('p.muted', e.cat.desc) : h('p.muted', 'Undocumented key.'),
    e.cat?.hidden || !e.cat ? h('p.warn', 'Hidden and undocumented settings can disable features or lock you out of input methods. Anne\'s Settings records the old value so you can revert.') : null);
  const r = await form<{ v: string }>(`Edit ${e.key}`, [field], 'Write', intro);
  if (!r) return;
  const problem = check(kind, r.v);
  if (problem && !(await confirmBox('Unusual value', `${problem}\n\nWrite "${r.v}" anyway?`, 'Write anyway'))) return;
  const res = await app.write(e.ns, e.key, r.v);
  toast(`${e.key}: ${res.before ?? 'not set'} → ${res.after ?? 'not set'}`);
  if (res.after !== r.v) await alertBox('Value not kept', `Android stored ${res.after ?? 'nothing'} instead of ${r.v}. Some settings are checked or reset by the system.`);
}

register('home.edit', { enabled: () => !!sel() && !sel()!.unreadable, run: () => editValue(need()).catch(fail) });

register('home.addKey', async () => {
  const r = await form<{ ns: Table; key: string; value: string }>('Add Key', [
    { key: 'ns', label: 'Table', type: 'select', value: app.view.ns === 'all' ? 'global' : app.view.ns, options: TABLES.map((t) => ({ value: t, label: TABLE_NAMES[t] })) },
    { key: 'key', label: 'Key', required: true, placeholder: 'for example: animator_duration_scale' },
    { key: 'value', label: 'Value', required: true },
  ], 'Write', 'Creates the key if it does not exist. Apps and Android read only the keys they know; an unknown key does nothing.');
  if (!r) return;
  if (!/^[A-Za-z0-9_.:\-]+$/.test(r.key)) { await alertBox('Add Key', 'Keys contain only letters, digits, _ . : and -.'); return; }
  await app.write(r.ns, r.key.trim(), r.value).catch(fail);
  app.select(`${r.ns}/${r.key.trim()}`);
});

register('home.deleteKey', {
  enabled: () => !!sel()?.present,
  run: async () => {
    const e = need();
    if (!(await confirmBox('Delete Key', `Delete ${e.ns}/${e.key} (value ${e.value ?? 'null'})?\nAndroid then uses its built-in default. You can revert from Changed by Me.`, 'Delete'))) return;
    await app.write(e.ns, e.key, null).catch(fail);
  },
});

register('home.revert', {
  enabled: () => !!sel() && !!app.lastChange(entryId(sel()!)),
  run: async () => {
    const e = need();
    const c = app.lastChange(entryId(e))!;
    await app.write(e.ns, e.key, c.before).then((r) => toast(`${e.key}: back to ${r.after ?? 'not set'}`)).catch(fail);
  },
});

register('home.favorite', { enabled: () => !!sel(), checked: () => !!sel() && app.favorites.has(entryId(sel()!)), run: () => app.toggleFavorite(entryId(need())) });
register('home.copyKey', { enabled: () => !!sel(), run: () => copy(need().key, 'Key') });
register('home.copyValue', { enabled: () => !!sel()?.present, run: () => copy(need().value ?? '', 'Value') });
register('home.copyAdb', { enabled: () => !!sel(), run: () => { const e = need(); return copy(adbCommand(e.ns, e.key, e.present ? e.value : null), 'ADB command'); } });

// ------------------------------------------------------------------------------------------ watch

function newSettingsPanel() {
  const p = app.watch?.pending;
  if (!p || (!p.added.length && !p.documented.length && !p.removed.length)) return h('p', 'No new settings since the baseline.');
  const byId = new Map(app.entries.map((e) => [entryId(e), e]));
  const li = (x: { ns: Table; key: string; value?: string | null }) => {
    const e = byId.get(`${x.ns}/${x.key}`);
    return h('li', h('button.linkish', { onclick: () => { app.select(`${x.ns}/${x.key}`); (document.querySelector('.backdrop:last-child .dialog-buttons button') as HTMLButtonElement)?.click(); } }, h('code', `${x.ns}/${x.key}`)),
      x.value !== undefined ? h('span.mono', ` = ${x.value ?? 'null'}`) : null, e?.cat?.desc ? h('div.muted', e.cat.desc) : e ? null : null);
  };
  return h('div',
    h('p', p.osChanged ? `Android changed from ${p.fromRelease ?? '?'} (API ${p.fromSdk}) to ${p.toRelease ?? '?'} (API ${p.toSdk}).` : 'The build has not changed; an app or the system added these keys.'),
    p.added.length ? [h('h3', `Appeared on this device (${p.added.length})`), h('ul.keys', p.added.map(li))] : null,
    p.documented.length ? [h('h3', `Added by this Android version, per the Android source (${p.documented.length})`), h('ul.keys', p.documented.map(li))] : null,
    p.removed.length ? [h('h3', `No longer reported (${p.removed.length})`), h('ul.keys', p.removed.map(li))] : null,
  );
}

register('watch.scan', async () => {
  const r = await app.device.scan(false);
  await app.refresh();
  if (r.baselineCreated) await alertBox('Check for New Settings', `Baseline recorded. From now on, keys that appear after an Android update or from an app are listed under Watch ▸ New Settings.`);
  else if (r.added.length || r.removed.length || r.documented?.length) await showPanel('New Settings', newSettingsPanel());
  else toast('No new settings since the baseline');
});
register('watch.newSettings', async () => {
  app.watch = await app.device.watch();
  const ok = await showPanel('New Settings', newSettingsPanel(), true, [{ label: 'Close', value: false }, { label: 'Accept as Baseline', primary: true, value: true }]);
  if (ok) await run_ack();
});
async function run_ack() {
  await app.device.acknowledge();
  await app.refresh();
  toast('Baseline updated');
}
register('watch.acknowledge', { enabled: () => !!app.watch?.pending, run: run_ack });
register('watch.versionAdds', { enabled: () => !!app.catalog, run: async () => {
  const keys = app.catalog!.keys.filter((k) => k.since > 21 && k.since <= app.info.sdk);
  const by = new Map<number, typeof keys>();
  for (const k of keys) { if (!by.has(k.since)) by.set(k.since, []); by.get(k.since)!.push(k); }
  const body = h('div', [...by.keys()].sort((a, b) => b - a).map((api) => h('details', { open: api === app.info.sdk },
    h('summary', `Android ${androidName(api, app.catalog)} (API ${api}): ${by.get(api)!.length} keys`),
    h('ul.keys', by.get(api)!.map((k) => h('li', h('code', `${k.ns}/${k.key}`), k.desc ? h('div.muted', k.desc) : null))))));
  await showPanel('What Each Android Version Added', body);
} });

register('watch.live', {
  checked: () => app.liveOn,
  run: async () => {
    app.liveOn = !app.liveOn;
    await app.device.observe(app.liveOn, async (ns, key) => {
      if (!key || !TABLES.includes(ns)) return;
      const value = await app.reread(ns, key);
      app.live.unshift({ ns, key, value, time: Date.now() });
      app.live.splice(200);
      app.renderList();
      showLive();
    });
    app.render();
    if (app.liveOn) showLive(); else document.getElementById('livebox')?.remove();
  },
});
function showLive() {
  let box = document.getElementById('livebox');
  if (!box) { box = h('div#livebox', { role: 'log', 'aria-label': 'Live changes' }); document.body.append(box); }
  box.replaceChildren(h('div.livehead', h('strong', 'Live changes'), h('button', { onclick: () => run('watch.live') }, 'Stop')),
    app.live.length ? h('ul', app.live.slice(0, 30).map((l) => h('li', h('span.muted', new Date(l.time).toLocaleTimeString() + ' '), h('button.linkish', { onclick: () => app.select(`${l.ns}/${l.key}`) }, `${l.ns}/${l.key}`), ` = ${l.value ?? 'null'}`))) : h('p.muted', 'Waiting for a change… Toggle something in Android\'s Settings app to see it here.'));
}

register('watch.clearLive', { enabled: () => app.live.length > 0, run: () => { app.live = []; if (app.liveOn) showLive(); } });

register('watch.background', {
  checked: () => !!app.watch?.background,
  run: async () => {
    const on = !app.watch?.background;
    if (on) await app.device.requestNotifications();
    await app.device.setWatchOptions({ background: on });
    app.watch = await app.device.watch();
    app.render();
    toast(on ? 'Background checks on' : 'Background checks off');
  },
});
register('watch.notifyValues', {
  checked: () => !!app.watch?.notifyValues,
  run: async () => {
    const on = !app.watch?.notifyValues;
    if (on) await app.device.requestNotifications();
    await app.device.setWatchOptions({ notifyValues: on });
    app.watch = await app.device.watch();
    app.render();
    if (on && !app.favorites.size) toast('Mark settings as favorites to be told when they change');
  },
});

// ------------------------------------------------------------------------------------------ access

register('access.status', async () => {
  const a = await app.device.access();
  const m = app.methods;
  const yes = (b: boolean) => (b ? 'Yes' : 'No');
  await showPanel('Access Status', h('div',
    h('table.facts', h('tbody',
      TABLES.map((t) => h('tr', h('th', TABLE_NAMES[t]), h('td', `read with ${m[t] ?? '—'}`), h('td', `write: ${t === 'system' ? (a.shizukuGranted ? 'Yes (Shizuku)' : a.writeSystem ? 'public keys' : 'No') : a.shizukuGranted ? 'Yes (Shizuku)' : yes(a.writeSecure)}`))),
      h('tr', h('th', 'Shizuku'), h('td', a.shizukuRunning ? 'running' : 'not running'), h('td', a.shizukuGranted ? 'allowed' : 'not allowed')),
      h('tr', h('th', 'Notifications'), h('td', yes(a.notifications)), h('td', '')))),
    app.unreadableCount ? h('p', `${app.unreadableCount} documented hidden keys are not readable by apps on Android 12 and later. With Shizuku, Anne's Settings reads them through the shell.`) : null,
    h('p.muted', 'Read methods: shell = every key through Shizuku; provider = the whole table as Android shows it to apps; probe = documented keys one by one.')));
});

register('access.test', async () => {
  const lines: string[] = [];
  for (const t of TABLES) {
    const e = app.entries.find((x) => x.ns === t && x.present && x.value !== null && (t !== 'system' || !x.cat?.hidden));
    if (!e) { lines.push(`${TABLE_NAMES[t]}: no key to test with`); continue; }
    try {
      const r = await app.device.put(t, e.key, e.value);
      lines.push(`${TABLE_NAMES[t]}: writable (${r.method}), tested with ${e.key}`);
    } catch (err) { lines.push(`${TABLE_NAMES[t]}: not writable — ${(err as Error).message}`); }
  }
  await alertBox('Test Write Access', `Each test wrote a key's current value back unchanged.\n\n${lines.join('\n')}`);
});

register('access.writeSystem', () => app.device.openWriteSettings().catch(fail));

register('access.adbGrant', async () => {
  const pkg = app.info.packageName;
  const cmd = `adb shell pm grant ${pkg} android.permission.WRITE_SECURE_SETTINGS`;
  const termux = [
    'pkg install android-tools',
    '# On the phone: Developer options ▸ Wireless debugging ▸ Pair device with pairing code',
    'adb pair 127.0.0.1:<pairing port>     # enter the six-digit code',
    'adb connect 127.0.0.1:<debugging port>',
    `adb shell pm grant ${pkg} android.permission.WRITE_SECURE_SETTINGS`,
  ].join('\n');
  await showPanel('Grant Secure Access with ADB', h('div',
    h('p', 'Writing Secure and Global settings needs the WRITE_SECURE_SETTINGS permission, which only the shell can grant. Do this once; it lasts until the app is uninstalled.'),
    h('h3', 'From a computer'), h('pre.copyable', cmd), h('button', { onclick: () => copy(cmd, 'Command') }, 'Copy'),
    h('h3', 'From this phone with Termux (Android 11+)'), h('pre.copyable', termux), h('button', { onclick: () => copy(termux, 'Commands') }, 'Copy'),
    app.device.native ? h('p', h('button', { onclick: () => app.device.openSystemScreen('wireless-debugging').catch(() => app.device.openSystemScreen('developer')).catch(fail) }, 'Open Wireless Debugging')) : null,
    h('p.muted', 'Then come back and choose Home ▸ Refresh.')));
  await app.refresh();
});

register('access.shizuku', async () => {
  try {
    const r = await app.device.requestShizuku();
    if (r.granted) { toast('Shizuku access allowed'); await app.refresh(); }
    else toast('Answer the Shizuku prompt, then choose Refresh');
  } catch (e) {
    await showPanel('Use Shizuku', h('div', h('p', (e as Error).message),
      h('p', 'Shizuku is a free app that runs a small service with the shell user\'s permissions, started once after each restart with wireless debugging. With it, Anne\'s Settings reads hidden keys and adds or deletes keys.'),
      h('button', { onclick: () => app.device.openUrl('https://shizuku.rikka.app/download/').catch(() => window.open('https://shizuku.rikka.app/download/')) }, 'Get Shizuku')));
  }
});
register('access.shizukuGrant', { enabled: () => !!app.info?.access.shizukuGranted, run: async () => {
  const a = await app.device.grantSecureWithShizuku();
  toast(a.writeSecure ? 'WRITE_SECURE_SETTINGS granted' : 'The grant did not take effect');
  await app.refresh();
} });

// ------------------------------------------------------------------------------------------ tools

register('tools.updateCatalog', async () => {
  const r = await app.device.updateCatalog();
  const cat = r.catalog ?? (await app.device.downloadedCatalog());
  if (cat && validCatalog(cat) && (cat.latestApi > (app.catalog?.latestApi ?? 0) || cat.count !== app.catalog?.count)) {
    app.catalog = cat;
    try { localStorage.setItem('annes-settings.catalog', JSON.stringify(cat)); } catch { /* too large; it is kept natively on Android */ }
    await app.refresh();
    toast(`Catalog updated: ${cat.count} keys through Android ${androidName(cat.latestApi, cat)}`);
  } else toast(r.reason ? `Catalog: ${r.reason}` : 'The catalog is up to date');
});

register('tools.checkUpdate', async () => {
  const r = await app.device.checkAppUpdate();
  if (r.available) {
    const go = await confirmBox('Update Available', `Anne's Settings ${r.latest} is available; you have ${r.current}.\nOpen the release page to download it?`, 'Open');
    if (go && r.url) await app.device.openUrl(r.url);
  } else await alertBox('Check for App Update', r.reason ? `No update: ${r.reason}.` : `You have the newest version (${r.current}).`);
});
register('tools.autoUpdate', {
  checked: () => !!app.watch?.autoUpdate,
  run: async () => {
    const on = !app.watch?.autoUpdate;
    if (on) await app.device.requestNotifications();
    await app.device.setWatchOptions({ autoUpdate: on });
    app.watch = await app.device.watch();
    app.render();
  },
});

register('tools.deviceInfo', () => {
  const i = app.info;
  return alertBox('Device Information', [
    `${i.manufacturer} ${i.model} (${i.device})`, `Android ${i.release}, API ${i.sdk}`, `Security patch ${i.securityPatch}`, `Build ${i.fingerprint}`,
    `Anne's Settings ${i.appVersion} (${i.packageName})`,
  ].join('\n'));
});
register('tools.openSystemSettings', () => app.device.openSystemScreen('settings').catch(fail));
register('tools.openDeveloper', () => app.device.openSystemScreen('developer').catch(fail));

// ------------------------------------------------------------------------------------------ AI

async function aiAnswer(title: string, command: string, prompt: string) {
  const out = h('div.ai-answer', h('p.muted', 'Asking…'));
  const p = showPanel(title, out);
  try {
    const a = await ask(command, prompt);
    out.replaceChildren(h('p.pre', a), h('p.muted', 'AI answers can be wrong. The description from the Android source, where there is one, is the authority.'));
  } catch (e) { out.replaceChildren(h('p.error', (e as Error).message)); }
  await p;
}

const needAi = async () => {
  if (ai.ready) return true;
  await run('ai.setup');
  return false;
};

register('ai.explain', { enabled: () => !!sel(), run: async () => { if (await needAi()) await aiAnswer(`Explain ${need().key}`, 'ai.explain', explainPrompt(need())); } });
register('ai.find', async () => {
  if (!(await needAi())) return;
  const want = await promptBox('Find Setting for…', 'What do you want to change?', '');
  if (!want) return;
  const cands = candidates(app.entries, want);
  if (!cands.length) { await alertBox('Find Setting', 'No setting mentions those words. Try other words.'); return; }
  const out = h('div', h('p.muted', 'Asking…'));
  const p = showPanel(`Settings for “${want}”`, out);
  try {
    const found = parseFind(await ask('ai.find', findPrompt(want, cands)), cands);
    out.replaceChildren(found.length
      ? h('ul.keys', found.map((f) => h('li', h('button.linkish', { onclick: () => { app.select(entryId(f.entry)); (document.querySelector('.backdrop:last-child .dialog-buttons button') as HTMLButtonElement)?.click(); } }, h('code', entryId(f.entry))),
          ` = ${f.entry.present ? f.entry.value ?? 'null' : 'not set'}`, f.value !== null ? h('span.muted', ` (suggested: ${f.value})`) : null, h('div', f.why))))
      : h('p', 'The AI found nothing suitable among this device\'s settings.'),
      h('p.muted', 'Only keys that exist on this device or in the catalog are shown.'));
  } catch (e) { out.replaceChildren(h('p.error', (e as Error).message)); }
  await p;
});
register('ai.explainNew', {
  enabled: () => !!app.watch?.pending?.added.length || !!app.watch?.pending?.documented.length,
  run: async () => {
    if (!(await needAi())) return;
    const p = app.watch!.pending!;
    const byId = new Map(app.entries.map((e) => [entryId(e), e]));
    const keys = [...p.added, ...p.documented].slice(0, 80).map((k) => { const e = byId.get(`${k.ns}/${k.key}`); return `${k.ns}/${k.key}${e?.cat?.desc ? ': ' + e.cat.desc.slice(0, 200) : ''}`; });
    await aiAnswer('Explain New Settings', 'ai.explainNew', `After an Android update (API ${p.fromSdk} to ${p.toSdk}) these settings keys appeared:\n${keys.join('\n')}\n\nGroup them by feature and say briefly what each group is for and which are worth changing.`);
  },
});
register('ai.setup', async () => {
  const s = ai.settings;
  const r = await form<{ apiKey: string; model: string }>('AI Setup', [
    { key: 'apiKey', label: 'Anthropic API key', type: 'password', value: s.apiKey, help: 'Kept on this device only. Get one at console.anthropic.com.' },
    { key: 'model', label: 'Model', value: s.model },
  ], 'Save', 'Anne\'s Settings works without AI. AI only explains settings and suggests keys; it never changes anything.');
  if (r) { ai.save({ ...s, apiKey: r.apiKey.trim(), model: r.model.trim() || s.model }); toast(ai.ready ? 'AI ready' : 'AI off'); app.render(); }
});
register('ai.privacy', async () => {
  const r = await form<{ sendValues: boolean }>('AI Privacy', [
    { key: 'sendValues', label: 'Send the current value of the setting being explained', type: 'checkbox', value: ai.settings.sendValues },
  ], 'Save', 'Sent: the key, its table and its description from the Android source; for Find Setting, your words and the keys and descriptions of up to 80 matching settings. Not sent: values (unless allowed here), the device model, the build fingerprint, other settings.');
  if (r) ai.save({ ...ai.settings, sendValues: r.sendValues });
});
register('ai.history', () => showPanel('AI History', ai.history.length
  ? h('div', ai.history.slice().reverse().map((t) => h('details', h('summary', `${new Date(t.time).toLocaleTimeString()} · ${t.command}${t.error ? ' · ' + t.error : ''}`), h('h4', 'Sent'), h('pre', t.prompt), h('h4', 'Answer'), h('pre', t.answer))))
  : h('p', 'No AI requests in this session.')));
register('ai.stop', { enabled: () => !!ai.controller, run: () => ai.stop() });

// ------------------------------------------------------------------------------------------ view and help

register('view.inlineControls', { checked: () => app.view.inline, run: () => app.setView({ inline: !app.view.inline }) });
register('view.descriptions', { checked: () => app.view.descriptions, run: () => app.setView({ descriptions: !app.view.descriptions }) });
register('view.menuBar', { checked: () => getMenusMode() !== 'ribbon', run: () => setMenusMode(getMenusMode() === 'ribbon' ? 'both' : 'ribbon') });
register('view.commandSearch', () => openSearch());
export function applyTheme(t = localStorage.getItem(THEME_KEY) ?? 'system') {
  if (t === 'system') document.documentElement.removeAttribute('data-theme'); else document.documentElement.setAttribute('data-theme', t);
}
for (const [id, t] of [['view.themeLight', 'light'], ['view.themeDark', 'dark'], ['view.themeContrast', 'contrast'], ['view.themeSystem', 'system']] as const) {
  register(id, { checked: () => (localStorage.getItem(THEME_KEY) ?? 'system') === t, run: () => { localStorage.setItem(THEME_KEY, t); applyTheme(t); app.render(); } });
}

const open = (url: string) => (app.device.native ? app.device.openUrl(url) : Promise.resolve(void window.open(url, '_blank', 'noopener')));
register('help.help', () => showPanel('Help', h('div.help',
  h('p', 'Anne\'s Settings lists every key in Android\'s three settings tables, explains it from the Android source, and lets you change it.'),
  h('h3', 'Reading'), h('p', 'Without extra access, Android lets apps read public keys and most hidden keys. On Android 12 and later some hidden keys are blocked; Access ▸ Use Shizuku reads them all.'),
  h('h3', 'Changing'), h('p', 'System keys need "Modify system settings" (Access ▸ Allow Modify System Settings). Secure and Global keys need a one-time grant with ADB or Shizuku. Every change is recorded; Revert puts the old value back.'),
  h('h3', 'New settings'), h('p', 'After each restart and once a day, the app compares the device\'s keys with its baseline. Android updates usually add keys; you get a notification and the list is under Watch ▸ New Settings. The catalog of descriptions updates itself from the project on GitHub (Tools ▸ Update Catalog).'),
  h('h3', 'Showing filters'), h('p', Object.values(SHOW_LABEL).join(' · ')),
  h('p.muted', `Catalog: ${app.catalog?.count ?? 0} documented keys; ${app.catalog?.keys.filter((k) => k.since > 21).length ?? 0} added after Android 5.0. ${app.catalog ? sinceLabel(app.catalog.keys[0], app.catalog) : ''}`.trim()))));
register('help.whatsNew', () => alertBox("What's New", `Version ${app.info.appVersion}: first release. Browse, search, edit, snapshots, ADB scripts, Shizuku, new-settings notifications after Android updates, self-updating catalog, AI explanations.`));
register('help.issue', () => open(`${REPO}/issues/new/choose`));
register('help.source', () => open(REPO));
register('help.licenses', () => alertBox('Licenses', 'Anne\'s Settings is released under the MIT License.\n\nSetting descriptions in the catalog are taken from the Android Open Source Project (frameworks/base, android/provider/Settings.java), licensed under the Apache License 2.0. See NOTICE.\n\nShizuku API: Apache License 2.0. Capacitor: MIT. Material Symbols: Apache License 2.0.'));
