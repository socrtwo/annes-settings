// Application state and the main view: the list of settings and the details of the selected one.
import type { Catalog, Change, DeviceInfo, Entry, ReadMethod, Table, WatchState } from '../core/types';
import { TABLES, TABLE_NAMES, entryId } from '../core/types';
import { applyFilter, type Filter, type Show } from '../core/filter';
import { mergeEntries, probeKeys, sinceLabel, androidName } from '../core/catalog';
import { controlFor, displayValue, validate } from '../core/controls';
import { renderControl, renderInline } from './controls';
import { toast } from './dialogs';
import type { Device } from '../platform';
import { h, clear, icon } from './dom';
import { renderShell } from './shell';
import { run } from './registry';

const FAV_KEY = 'annes-settings.favorites';
const CHANGES_KEY = 'annes-settings.changes';
const OPTS_KEY = 'annes-settings.view';

function load<T>(key: string, fallback: T): T {
  try { return JSON.parse(localStorage.getItem(key) ?? 'null') ?? fallback; } catch { return fallback; }
}
function save(key: string, v: unknown) {
  try { localStorage.setItem(key, JSON.stringify(v)); } catch { /* storage full or unavailable */ }
}

export const SHOW_LABEL: Record<Show, string> = {
  all: 'Everything', documented: 'Documented', undocumented: 'Undocumented', missing: 'Not on this device', public: 'Public SDK keys',
  hidden: 'Hidden keys', newInVersion: 'New in this Android version', favorites: 'Favorites', changed: 'Changed by me',
};

export interface LiveEvent { ns: Table; key: string; value: string | null; time: number }

class App {
  device!: Device;
  info!: DeviceInfo;
  catalog: Catalog | null = null;
  entries: Entry[] = [];
  methods: Partial<Record<Table, ReadMethod>> = {};
  unreadableCount = 0;
  favorites = new Set<string>(load<string[]>(FAV_KEY, []));
  changes: Change[] = load<Change[]>(CHANGES_KEY, []);
  view = { descriptions: true, ns: 'all' as Table | 'all', show: 'all' as Show, inline: true, ...load(OPTS_KEY, {}) };
  query = '';
  selected: string | null = null;
  watch: WatchState | null = null;
  live: LiveEvent[] = [];
  liveOn = false;
  loading = false;
  error = '';
  private main: HTMLElement | null = null;
  private listEl: HTMLElement | null = null;
  private detailEl: HTMLElement | null = null;
  private countEl: HTMLElement | null = null;
  private renderLimit = 400;

  get filter(): Filter {
    return { ns: this.view.ns, show: this.view.show, query: this.query, sdk: this.info?.sdk ?? 0, favorites: this.favorites, changed: new Set(this.changes.map(entryId)) };
  }

  setView(p: Partial<typeof this.view>) {
    Object.assign(this.view, p);
    save(OPTS_KEY, this.view);
    this.renderLimit = 400;
    this.render();
  }

  current(): Entry | undefined {
    return this.selected ? this.entries.find((e) => entryId(e) === this.selected) : undefined;
  }

  async refresh() {
    this.loading = true;
    this.error = '';
    this.render();
    try {
      this.info = await this.device.info();
      const listings = [];
      for (const ns of TABLES) {
        const l = await this.device.list(ns, probeKeys(this.catalog, ns, this.info.sdk));
        this.methods[ns] = l.method;
        listings.push(l);
      }
      this.unreadableCount = listings.reduce((n, l) => n + l.unreadable.length, 0);
      this.entries = mergeEntries(listings, this.catalog, this.info.sdk);
      this.watch = await this.device.watch();
    } catch (e) {
      this.error = (e as Error).message ?? String(e);
    } finally {
      this.loading = false;
      this.render();
    }
  }

  /** Re-reads one key after it changed. */
  async reread(ns: Table, key: string) {
    let value: string | null = null;
    try { value = await this.device.get(ns, key); } catch { /* unreadable */ }
    const id = `${ns}/${key}`;
    const e = this.entries.find((x) => entryId(x) === id);
    if (e) { e.value = value; e.present = value !== null || e.present; }
    else if (value !== null) this.entries.push({ ns, key, value, present: true, unreadable: false });
    return value;
  }

  async write(ns: Table, key: string, value: string | null) {
    const r = await this.device.put(ns, key, value);
    this.changes.push({ ns, key, before: r.before, after: r.after, time: Date.now() });
    if (this.changes.length > 2000) this.changes.splice(0, this.changes.length - 2000);
    save(CHANGES_KEY, this.changes);
    const e = this.entries.find((x) => x.ns === ns && x.key === key);
    if (e) { e.value = r.after; e.present = r.after !== null; }
    else this.entries.push({ ns, key, value: r.after, present: r.after !== null, unreadable: false });
    this.entries.sort((a, b) => TABLES.indexOf(a.ns) - TABLES.indexOf(b.ns) || a.key.localeCompare(b.key));
    this.render();
    return r;
  }

  /** Writes a value chosen in a control: checks it, writes it, reports what Android kept. */
  async setValue(e: Entry, value: string | null) {
    if (value === (e.present ? e.value : null)) return;
    const problem = value === null ? null : validate(controlFor(e), value);
    if (problem) { toast(problem); return; }
    try {
      const r = await this.write(e.ns, e.key, value);
      const c = controlFor({ ...e, value: r.after, present: r.after !== null });
      if (r.after !== value && !(r.after !== null && value !== null && +r.after === +value)) toast(`Android kept ${r.after ?? 'nothing'} for ${e.key}`);
      else toast(`${e.key}: ${displayValue({ ...e, value: r.after, present: true }, c)}`);
    } catch (err) {
      toast((err as Error).message ?? String(err), 7000);
      this.render(); // put the control back to the real value
    }
  }

  /** What stands between the user and changing this key, or null. */
  accessNote(e: Entry): string | null {
    const a = this.info?.access;
    if (!a || !this.device?.native) return null;
    if (a.shizukuGranted && a.useShell) return null;
    if (e.ns === 'system') {
      if (e.cat?.hidden || !e.cat) return 'Android lets apps change only public System keys. Use Shizuku to change this one.';
      return a.writeSystem ? null : 'Allow "Modify system settings" to change System keys.';
    }
    return a.writeSecure ? null : `Changing ${e.ns === 'secure' ? 'Secure' : 'Global'} keys needs a one-time grant with ADB or Shizuku.`;
  }

  lastChange(id: string): Change | undefined {
    for (let i = this.changes.length - 1; i >= 0; i--) if (entryId(this.changes[i]) === id) return this.changes[i];
    return undefined;
  }

  toggleFavorite(id: string) {
    if (this.favorites.has(id)) this.favorites.delete(id); else this.favorites.add(id);
    save(FAV_KEY, [...this.favorites]);
    void this.device.setFavorites([...this.favorites]);
    this.render();
  }

  statusText(): string {
    if (!this.info) return 'Starting…';
    const present = this.entries.filter((e) => e.present).length;
    const methods = TABLES.map((t) => this.methods[t]).filter(Boolean);
    const how = methods.includes('shell') ? 'full shell access (Shizuku)' : methods.includes('demo') ? 'demonstration data (browser)' : 'app access';
    return `${this.info.manufacturer} ${this.info.model} · Android ${this.info.release} (API ${this.info.sdk}) · ${present} keys on device · ${this.unreadableCount ? `${this.unreadableCount} not readable · ` : ''}read with ${how}` +
      (this.watch?.pending?.added?.length ? ` · ${this.watch.pending.added.length} new settings` : '');
  }

  // ---------------------------------------------------------------------------------------------- view

  mount(main: HTMLElement) {
    this.main = main;
    const search = h('input', {
      type: 'search', placeholder: 'Find a setting: key, value or words from its description', 'aria-label': 'Find setting', id: 'find',
      oninput: (e: Event) => { this.query = (e.target as HTMLInputElement).value; this.renderLimit = 400; this.renderList(); },
    }) as HTMLInputElement;
    this.countEl = h('span.meta');
    const nsChips = h('div.chips', (['all', ...TABLES] as const).map((ns) => h('button.chip', {
      dataset: { ns }, onclick: () => this.setView({ ns }),
    }, ns === 'all' ? 'All' : TABLE_NAMES[ns])));
    this.listEl = h('div.list', { role: 'listbox', 'aria-label': 'Settings', tabindex: '0' });
    this.listEl.addEventListener('keydown', (e) => this.listKeys(e));
    this.detailEl = h('div.pane.details', { 'aria-label': 'Selected setting' });
    clear(main).append(
      h('div.layout',
        h('div.pane.listpane',
          h('div.pane-head', search, nsChips, this.countEl),
          this.listEl),
        this.detailEl),
    );
  }

  render() {
    renderShell();
    this.renderList();
    this.renderDetails();
  }

  private visible(): Entry[] {
    return applyFilter(this.entries, this.filter);
  }

  renderList() {
    if (!this.listEl) return;
    for (const c of this.main?.querySelectorAll('.chip') ?? []) c.classList.toggle('active', (c as HTMLElement).dataset.ns === this.view.ns);
    clear(this.listEl);
    if (this.loading && !this.entries.length) { this.listEl.append(h('p.empty', 'Reading settings…')); return; }
    if (this.error) this.listEl.append(h('p.error', this.error));
    const rows = this.visible();
    if (this.countEl) this.countEl.textContent = `${rows.length} · ${SHOW_LABEL[this.view.show]}`;
    if (!rows.length) { this.listEl.append(h('p.empty', this.entries.length ? 'No settings match.' : 'No settings read yet.')); return; }
    const frag = document.createDocumentFragment();
    for (const e of rows.slice(0, this.renderLimit)) frag.append(this.row(e));
    this.listEl.append(frag);
    if (rows.length > this.renderLimit) {
      this.listEl.append(h('button.more', { onclick: () => { this.renderLimit += 600; this.renderList(); } }, `Show more (${rows.length - this.renderLimit} left)`));
    }
  }

  private badges(e: Entry) {
    const b: HTMLElement[] = [];
    const add = (cls: string, text: string, title: string) => b.push(h('span.badge', { class: `badge ${cls}`, title }, text));
    if (this.view.ns === 'all') add('ns', TABLE_NAMES[e.ns], `Settings.${TABLE_NAMES[e.ns]}`);
    if (this.favorites.has(entryId(e))) add('fav', '★', 'Favorite');
    if (!e.cat && e.present) add('undoc', 'undocumented', 'Not in the Android source: a manufacturer, carrier or app key');
    if (e.unreadable) add('unread', 'not readable', 'Android does not let apps read this hidden key. Use Shizuku to read it.');
    else if (!e.present) add('missing', 'not set', 'Documented, but this device does not report it');
    if (e.cat?.hidden) add('hidden', 'hidden', 'Marked @hide in the Android source');
    if (e.cat?.deprecated) add('dep', 'deprecated', e.cat.deprecatedNote ?? 'Deprecated');
    if (e.cat && this.info && e.cat.since === this.info.sdk && e.cat.since > 21) add('new', `new in ${androidName(e.cat.since, this.catalog)}`, sinceLabel(e.cat, this.catalog));
    if (this.watch?.pending?.added?.some((a) => a.ns === e.ns && a.key === e.key)) add('new', 'new', 'Appeared since the last baseline');
    return b;
  }

  private row(e: Entry) {
    const id = entryId(e);
    return h('div.row', {
      role: 'option', 'aria-selected': id === this.selected ? 'true' : 'false', class: `row${id === this.selected ? ' sel' : ''}${e.present ? '' : ' absent'}`,
      dataset: { id }, onclick: () => this.select(id), ondblclick: () => run('home.edit'),
    },
      h('div.row-main', h('span.key', e.key),
        (this.view.inline ? renderInline(e, (v) => this.setValue(e, v)) : null)
          ?? h('span.value', e.unreadable ? '' : e.present ? displayValue(e) : '')),
      h('div.row-badges', this.badges(e)),
      this.view.descriptions && e.cat?.desc ? h('div.desc', e.cat.desc) : null,
    );
  }

  select(id: string | null) {
    this.selected = id;
    for (const r of this.listEl?.querySelectorAll('.row') ?? []) {
      const on = (r as HTMLElement).dataset.id === id;
      r.classList.toggle('sel', on);
      r.setAttribute('aria-selected', on ? 'true' : 'false');
    }
    this.main?.querySelector('.layout')?.classList.toggle('showing', !!id);
    this.renderDetails();
    renderShell();
  }

  private listKeys(e: KeyboardEvent) {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    const rows = [...this.listEl!.querySelectorAll('.row')] as HTMLElement[];
    const i = rows.findIndex((r) => r.dataset.id === this.selected);
    const n = rows[Math.max(0, Math.min(rows.length - 1, i + (e.key === 'ArrowDown' ? 1 : -1)))];
    if (n) { this.select(n.dataset.id!); n.scrollIntoView({ block: 'nearest' }); }
    e.preventDefault();
  }

  renderDetails() {
    const el = this.detailEl;
    if (!el) return;
    clear(el);
    const e = this.current();
    if (!e) {
      el.append(h('div.pane-body.placeholder', h('p', 'Select a setting to see what it does and change it.'), this.watchSummary()));
      return;
    }
    const last = this.lastChange(entryId(e));
    const note = this.accessNote(e);
    const btn = (id: string, label: string, ic: string) => h('button', { onclick: () => run(id) }, icon(ic), label);
    el.append(
      h('div.pane-head', h('button.back', { onclick: () => this.select(null), 'aria-label': 'Back to the list' }, icon('arrow_back')), h('strong', 'Setting')),
      h('div.pane-body',
        h('h2.detail-key', e.key),
        h('div.row-badges', this.badges(e)),
        h('dl.facts',
          h('dt', 'Table'), h('dd', `Settings.${TABLE_NAMES[e.ns]}`),
          e.cat ? [h('dt', 'Constant'), h('dd', h('code', `Settings.${TABLE_NAMES[e.ns]}.${e.cat.const}`))] : null,
          h('dt', 'Stored value'), h('dd.value-big', e.unreadable ? 'Not readable by apps on this Android version' : e.present ? (e.value === null ? 'null' : e.value === '' ? '(empty)' : e.value) : 'Not set on this device'),
          e.cat ? [h('dt', 'Added'), h('dd', sinceLabel(e.cat, this.catalog) + (e.cat.removedAfter ? `; last in Android ${androidName(e.cat.removedAfter, this.catalog)}` : ''))] : null,
          e.cat ? [h('dt', 'API status'), h('dd', e.cat.hidden ? `Hidden${e.cat.systemApi ? ' system API' : ''}${e.cat.readable ? ', readable by apps' : ', not readable by apps on Android 12+'}` : 'Public SDK')] : null,
          last ? [h('dt', 'Your last change'), h('dd', `${last.before ?? 'not set'} → ${last.after ?? 'deleted'} (${new Date(last.time).toLocaleString()})`)] : null,
        ),
        e.unreadable ? null : h('section.change', { 'aria-label': 'Change this setting' },
          h('h3', 'Change'),
          note ? h('p.access-note', note, ' ', h('button.linkish', { onclick: () => run('access.status') }, 'How to allow it')) : null,
          renderControl(e, (v) => this.setValue(e, v)),
          !e.present && e.cat ? h('p.muted.small', 'Not set: Android uses its built-in default. Choosing a value creates the key.') : null),
        e.cat?.desc ? h('p.description', e.cat.desc) : h('p.description.muted', e.cat ? 'The Android source has no description for this key.' : 'This key is not in the Android source. It was added by the manufacturer, the carrier or an app; its meaning is not documented.'),
        e.cat?.deprecatedNote ? h('p.note', h('strong', 'Deprecated: '), e.cat.deprecatedNote) : null,
        h('div.actions',
          btn('home.edit', 'Raw Value', 'edit'),
          last ? btn('home.revert', 'Revert', 'undo') : null,
          btn('home.favorite', this.favorites.has(entryId(e)) ? 'Unfavorite' : 'Favorite', this.favorites.has(entryId(e)) ? 'star' : 'star_outline'),
          btn('home.copyAdb', 'Copy ADB', 'terminal'),
          btn('ai.explain', 'Explain', 'auto_awesome'),
          e.present ? btn('home.deleteKey', 'Delete', 'delete') : null,
        ),
      ),
    );
  }

  private watchSummary() {
    const w = this.watch;
    if (!w) return null;
    const p = w.pending;
    return h('div.watchbox',
      h('h3', 'New settings'),
      p && (p.added.length || p.documented.length)
        ? h('p', `${p.added.length} new key${p.added.length === 1 ? '' : 's'} since ${p.fromRelease ? 'Android ' + p.fromRelease : 'the baseline'}${p.osChanged ? ' (Android was updated)' : ''}. `, h('button.primary', { onclick: () => run('watch.newSettings') }, 'Show them'))
        : h('p', w.baseline ? `No new settings since the baseline of ${new Date(w.baseline.time).toLocaleDateString()} (${w.baseline.count} keys).` : 'No baseline yet.'),
      h('p.muted', w.background ? 'Checked after every restart, after Android updates and once a day.' : 'Background checks are off (Watch ▸ Background Checks).'),
    );
  }
}

export const app = new App();
