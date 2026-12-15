// Application state and the main view.
// Pages, like Android's Settings app: Home (categories), a category, the raw key list, Access.
// The details pane shows the selected setting: its plain name, an explanation, and its control.
import type { Catalog, Change, DeviceInfo, Entry, ReadMethod, Table, WatchState } from '../core/types';
import { TABLES, ALL_TABLES, TABLE_NAMES, entryId } from '../core/types';
import { applyFilter, terms, matchesQuery, type Filter, type Show } from '../core/filter';
import { mergeEntries, probeKeys, sinceLabel, androidName } from '../core/catalog';
import { controlFor, displayValue, validate } from '../core/controls';
import { CATEGORIES, category, explain, isCommon, priority, title } from '../core/friendly';
import { renderControl, renderInline } from './controls';
import { toast } from './dialogs';
import type { Device } from '../platform';
import { h, clear, icon } from './dom';
import { renderShell } from './shell';
import { run } from './registry';
import { renderAccessPage } from './access';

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
export type Page = { kind: 'home' } | { kind: 'category'; id: string } | { kind: 'keys' } | { kind: 'access' };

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
  page: Page = { kind: 'home' };
  private history: Page[] = [];
  private main: HTMLElement | null = null;
  private listEl: HTMLElement | null = null;
  private detailEl: HTMLElement | null = null;
  private headEl: HTMLElement | null = null;
  private renderLimit = 400;

  get filter(): Filter {
    return { ns: this.view.ns, show: this.view.show, query: this.query, sdk: this.info?.sdk ?? 0, favorites: this.favorites, changed: new Set(this.changes.map(entryId)) };
  }

  setView(p: Partial<typeof this.view>) {
    Object.assign(this.view, p);
    save(OPTS_KEY, this.view);
    this.renderLimit = 400;
    if ((p.ns !== undefined || p.show !== undefined) && this.page.kind !== 'keys') { this.go({ kind: 'keys' }); return; }
    this.render();
  }

  go(p: Page) {
    if (JSON.stringify(p) !== JSON.stringify(this.page)) this.history.push(this.page);
    this.page = p;
    this.renderLimit = 400;
    this.listEl?.scrollTo?.(0, 0);
    this.render();
  }

  back() {
    // on phones the details cover the list, so Back closes them first
    if (this.selected && window.matchMedia('(max-width: 760px)').matches) { this.select(null); return; }
    this.page = this.history.pop() ?? { kind: 'home' };
    this.render();
  }

  current(): Entry | undefined {
    return this.selected ? this.entries.find((e) => entryId(e) === this.selected) : undefined;
  }

  get shizuku() { return !!this.info?.access.shizukuGranted && !!this.info?.access.useShell; }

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
      try {
        const flags = await this.device.list('config', []);
        this.methods.config = flags.method;
        listings.push(flags);
      } catch { this.methods.config = 'unavailable'; }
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
    this.entries.sort((a, b) => ALL_TABLES.indexOf(a.ns) - ALL_TABLES.indexOf(b.ns) || a.key.localeCompare(b.key));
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
      if (r.after !== value && !(r.after !== null && value !== null && +r.after === +value)) toast(`Android kept ${r.after ?? 'nothing'} for ${title(e)}`);
      else toast(`${title(e)}: ${displayValue({ ...e, value: r.after, present: true }, c)}`);
    } catch (err) {
      toast((err as Error).message ?? String(err), 7000);
      this.render(); // put the control back to the real value
    }
  }

  /** What stands between the user and changing this key, or null. Only for the Android app. */
  accessNote(e: Entry): { text: string; shizuku: boolean } | null {
    const a = this.info?.access;
    if (!a || !this.device?.native) return null;
    if (this.shizuku) return null;
    if (e.ns === 'config') return { text: 'Feature flags can be read and changed only through Shizuku.', shizuku: true };
    if (e.unreadable) return { text: 'Android hides this setting from apps. Turn on Shizuku to read and change it.', shizuku: true };
    if (e.ns === 'system') {
      if (e.cat?.hidden || !e.cat) return { text: 'Android lets apps change only public System settings. Turn on Shizuku to change this one.', shizuku: true };
      return a.writeSystem ? null : { text: 'Allow "Modify system settings" to change this.', shizuku: false };
    }
    return a.writeSecure ? null : { text: 'Changing this needs a one-time permission, granted with ADB or Shizuku.', shizuku: false };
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
    const how = methods.includes('shell') ? 'full access (Shizuku)' : methods.includes('demo') ? 'demonstration data (browser)' : 'app access';
    return `${this.info.manufacturer} ${this.info.model} · Android ${this.info.release} · ${present} settings · ${this.unreadableCount ? `${this.unreadableCount} hidden · ` : ''}${how}` +
      (this.watch?.pending?.added?.length ? ` · ${this.watch.pending.added.length} new` : '');
  }

  // ---------------------------------------------------------------------------------------------- layout

  mount(main: HTMLElement) {
    this.main = main;
    this.headEl = h('div.pane-head.pagehead');
    this.listEl = h('div.list', { role: 'list', 'aria-label': 'Settings', tabindex: '0' });
    this.listEl.addEventListener('keydown', (e) => this.listKeys(e));
    this.detailEl = h('div.pane.details', { 'aria-label': 'Selected setting' });
    clear(main).append(h('div.layout', h('div.pane.listpane', this.headEl, this.listEl), this.detailEl));
    window.addEventListener('popstate', () => this.back());
  }

  render() {
    renderShell();
    this.renderList();
    this.renderDetails();
  }

  private searchBox(placeholder: string) {
    const input = h('input', {
      type: 'search', placeholder, 'aria-label': 'Search settings', id: 'find', value: this.query,
      oninput: (e: Event) => { this.query = (e.target as HTMLInputElement).value; this.renderLimit = 400; this.renderBody(); },
    }) as HTMLInputElement;
    return input;
  }

  private renderHead() {
    const head = this.headEl!;
    const focused = document.activeElement?.id === 'find';
    clear(head);
    const p = this.page;
    const backBtn = p.kind !== 'home' ? h('button.back.always', { onclick: () => this.back(), 'aria-label': 'Back' }, icon('arrow_back')) : null;
    const name = p.kind === 'home' ? 'Settings' : p.kind === 'category' ? CATEGORIES.find((c) => c.id === p.id)?.name ?? '' : p.kind === 'keys' ? 'All keys' : 'Access';
    head.append(h('div.titlebar', backBtn, h('h2.pagetitle', name)));
    if (p.kind !== 'access') head.append(this.searchBox(p.kind === 'keys' ? 'Find a key, value or description' : 'Search settings'));
    if (p.kind === 'keys') {
      head.append(h('div.chips', (['all', ...ALL_TABLES] as const).map((ns) => h('button.chip', {
        class: `chip${this.view.ns === ns ? ' active' : ''}`, onclick: () => this.setView({ ns }),
      }, ns === 'all' ? 'All' : ns === 'config' ? 'Flags' : TABLE_NAMES[ns]))), h('span.meta#count'));
    }
    if (focused) { const f = document.getElementById('find') as HTMLInputElement | null; f?.focus(); f?.setSelectionRange(f.value.length, f.value.length); }
  }

  renderList() {
    if (!this.listEl) return;
    this.renderHead();
    this.renderBody();
  }

  private renderBody() {
    const list = this.listEl!;
    clear(list);
    if (this.loading && !this.entries.length) { list.append(h('p.empty', 'Reading settings…')); return; }
    if (this.error) list.append(h('p.error', this.error));
    const p = this.page;
    if (p.kind === 'access') { list.append(renderAccessPage()); return; }
    if (p.kind === 'keys') { this.renderKeys(list); return; }
    if (this.query.trim()) { this.renderSearch(list, p.kind === 'category' ? p.id : null); return; }
    if (p.kind === 'home') this.renderHome(list);
    else this.renderCategory(list, p.id);
  }

  // ---------------------------------------------------------------------------------------------- pages

  private renderHome(list: HTMLElement) {
    const a = this.info?.access;
    if (this.device?.native && a && !this.shizuku) {
      const level = a.writeSecure ? 'You can change most settings.' : a.writeSystem ? 'You can change public System settings only.' : 'You can read settings; changing them needs permission.';
      list.append(h('button.banner', { onclick: () => this.go({ kind: 'access' }) }, icon('key'),
        h('span', h('strong', 'Access'), h('span.muted.block', `${level} ${this.unreadableCount ? `${this.unreadableCount} hidden settings need Shizuku.` : ''} Tap to change.`))));
    }
    const pending = this.watch?.pending;
    if (pending && (pending.added.length || pending.documented.length)) {
      list.append(h('button.banner.new', { onclick: () => run('watch.newSettings') }, icon('fiber_new'),
        h('span', h('strong', `${pending.added.length || pending.documented.length} new settings`), h('span.muted.block', pending.osChanged ? `Since Android ${pending.fromRelease ?? ''} was updated. Tap to see them.` : 'Tap to see them.'))));
    }
    const counts = new Map<string, number>();
    for (const e of this.entries) if (e.present || e.cat) counts.set(category(e), (counts.get(category(e)) ?? 0) + 1);
    const nav = (ic: string, name: string, blurb: string, onclick: () => void) =>
      h('button.navrow', { onclick }, h('span.navicon', icon(ic)), h('span.navtext', h('span.navname', name), h('span.navblurb', blurb)), icon('chevron_right'));
    for (const c of CATEGORIES) {
      const n = counts.get(c.id) ?? 0;
      if (!n && c.id !== 'flags') continue;
      list.append(nav(c.icon, c.name, c.id === 'flags' && !n ? 'Needs Shizuku' : `${c.blurb} · ${n}`, () => this.go({ kind: 'category', id: c.id })));
    }
    list.append(h('div.navgroup',
      nav('star', 'Favorites', `${this.favorites.size} settings`, () => this.setView({ show: 'favorites', ns: 'all' })),
      nav('history', 'Changed by me', `${new Set(this.changes.map(entryId)).size} settings; each can be reverted`, () => this.setView({ show: 'changed', ns: 'all' })),
      nav('data_object', 'All keys', 'Every raw key in every table, with filters', () => this.setView({ show: 'all', ns: 'all' })),
      nav('key', 'Access', 'Permissions, Shizuku and background checks', () => this.go({ kind: 'access' })),
    ));
  }

  private renderCategory(list: HTMLElement, id: string) {
    const all = this.entries.filter((e) => category(e) === id && (e.present || e.unreadable || (e.cat && !e.cat.deprecated)));
    if (id === 'flags' && !all.length) {
      list.append(h('div.explain-box', h('p', 'Device config flags are feature switches that Android and Google Play services read, and that Google can change from its servers. Only the shell can read and change them, so Anne\'s Settings reaches them through Shizuku.'),
        this.device?.native ? h('button.primary', { onclick: () => run('access.shizuku') }, 'Turn on Shizuku') : h('p.muted', 'Available in the Android app.')));
      return;
    }
    const sorted = all.sort((a, b) => priority(a) - priority(b) || title(a).localeCompare(title(b)));
    const common = sorted.filter((e) => isCommon(e) && !e.unreadable);
    const hidden = sorted.filter((e) => e.unreadable);
    const more = sorted.filter((e) => !common.includes(e) && !e.unreadable);
    if (id === 'flags') {
      const bySpace = new Map<string, Entry[]>();
      for (const e of sorted) { const s = e.key.split('/')[0]; if (!bySpace.has(s)) bySpace.set(s, []); bySpace.get(s)!.push(e); }
      list.append(h('p.muted.pad', 'Google can change these from its servers, which may undo your change. Access ▸ Keep My Flag Changes stops that.'));
      for (const [space, items] of [...bySpace].sort()) list.append(this.section(space.replace(/_/g, ' '), items, items.length > 8));
      return;
    }
    if (common.length) list.append(this.section('Common', common, false));
    if (more.length) list.append(this.section(`More settings (${more.length})`, more, common.length > 0));
    if (hidden.length) list.append(this.section(`Hidden by Android (${hidden.length})`, hidden, true,
      this.device?.native && !this.shizuku ? h('p.muted.small', 'Android does not let apps read these. ', h('button.linkish', { onclick: () => run('access.shizuku') }, 'Turn on Shizuku'), ' to read and change them.') : null));
  }

  private section(name: string, items: Entry[], collapsed: boolean, note: HTMLElement | null = null) {
    const body = () => {
      const frag = document.createDocumentFragment();
      for (const e of items.slice(0, 600)) frag.append(this.friendlyRow(e));
      if (items.length > 600) frag.append(h('p.muted.pad', `${items.length - 600} more: use search or All keys.`));
      return frag;
    };
    if (!collapsed) return h('section.group', h('h3.grouphead', name), note, body());
    const det = h('details.group', h('summary.grouphead', name), note) as HTMLDetailsElement;
    det.addEventListener('toggle', () => { if (det.open && !det.querySelector('.frow')) det.append(body()); }, { once: false });
    return det;
  }

  private renderSearch(list: HTMLElement, inCategory: string | null) {
    const words = terms(this.query);
    const hits = this.entries
      .filter((e) => (e.present || e.unreadable || e.cat) && (!inCategory || category(e) === inCategory))
      .filter((e) => matchesQuery(e, words) || words.every((w) => title(e).toLowerCase().includes(w)))
      .sort((a, b) => {
        const ta = words.every((w) => title(a).toLowerCase().includes(w)) ? 0 : 1, tb = words.every((w) => title(b).toLowerCase().includes(w)) ? 0 : 1;
        return ta - tb || priority(a) - priority(b) || (a.present === b.present ? 0 : a.present ? -1 : 1) || title(a).localeCompare(title(b));
      });
    list.append(h('p.muted.pad', `${hits.length} result${hits.length === 1 ? '' : 's'}`));
    const frag = document.createDocumentFragment();
    for (const e of hits.slice(0, this.renderLimit)) frag.append(this.friendlyRow(e, true));
    list.append(frag);
    if (hits.length > this.renderLimit) list.append(h('button.more', { onclick: () => { this.renderLimit += 400; this.renderBody(); } }, `Show more (${hits.length - this.renderLimit} left)`));
  }

  /** A row like Android's Settings app: name, current value, explanation, and a switch or drop-down. */
  private friendlyRow(e: Entry, withCategory = false) {
    const id = entryId(e);
    const note = this.accessNote(e);
    const summary = e.unreadable && !this.shizuku ? 'Hidden by Android · needs Shizuku'
      : e.present ? displayValue(e) : 'Not set (Android default)';
    const inline = this.view.inline && !e.unreadable ? renderInline(e, (v) => this.setValue(e, v), !!note) : null;
    const cat = withCategory ? CATEGORIES.find((c) => c.id === category(e))?.name : null;
    return h('div.frow', {
      class: `frow${id === this.selected ? ' sel' : ''}${e.present ? '' : ' absent'}`, role: 'listitem', tabindex: '0', dataset: { id },
      onclick: () => this.select(id), onkeydown: (ev: KeyboardEvent) => { if (ev.key === 'Enter' && ev.target === ev.currentTarget) this.select(id); },
    },
      h('div.ftext',
        h('div.fname', title(e), this.favorites.has(id) ? h('span.fav', ' ★') : null, this.watch?.pending?.added?.some((a) => a.ns === e.ns && a.key === e.key) ? h('span.badge.new', 'new') : null),
        h('div.fsum', summary, cat ? h('span.muted', ` · ${cat}`) : null),
        this.view.descriptions ? h('div.fexp', explain(e).text) : null),
      inline ? h('div.fctl', inline) : h('span.chev', icon('chevron_right')));
  }

  private renderKeys(list: HTMLElement) {
    const rows = applyFilter(this.entries, this.filter);
    const count = document.getElementById('count');
    if (count) count.textContent = `${rows.length} · ${SHOW_LABEL[this.view.show]}`;
    if (!rows.length) { list.append(h('p.empty', this.entries.length ? 'No settings match.' : 'No settings read yet.')); return; }
    const frag = document.createDocumentFragment();
    for (const e of rows.slice(0, this.renderLimit)) frag.append(this.row(e));
    list.append(frag);
    if (rows.length > this.renderLimit) list.append(h('button.more', { onclick: () => { this.renderLimit += 600; this.renderBody(); } }, `Show more (${rows.length - this.renderLimit} left)`));
  }

  private badges(e: Entry) {
    const b: HTMLElement[] = [];
    const add = (cls: string, text: string, tip: string) => b.push(h('span.badge', { class: `badge ${cls}`, title: tip }, text));
    if (this.view.ns === 'all' || this.page.kind !== 'keys') add('ns', TABLE_NAMES[e.ns], e.ns === 'config' ? 'Device config flag' : `Settings.${TABLE_NAMES[e.ns]}`);
    if (this.favorites.has(entryId(e))) add('fav', '★', 'Favorite');
    if (!e.cat && e.present && e.ns !== 'config') add('undoc', 'undocumented', 'Not in the Android source: a manufacturer, carrier or app key');
    if (e.unreadable) add('unread', 'hidden by Android', 'Android does not let apps read this key. Shizuku can.');
    else if (!e.present) add('missing', 'not set', 'Documented, but this device does not report it');
    if (e.cat?.hidden) add('hidden', '@hide', 'Marked @hide in the Android source');
    if (e.cat?.deprecated) add('dep', 'deprecated', e.cat.deprecatedNote ?? 'Deprecated');
    if (e.cat && this.info && e.cat.since === this.info.sdk && e.cat.since > 21) add('new', `new in ${androidName(e.cat.since, this.catalog)}`, sinceLabel(e.cat, this.catalog));
    if (this.watch?.pending?.added?.some((a) => a.ns === e.ns && a.key === e.key)) add('new', 'new', 'Appeared since the last baseline');
    return b;
  }

  private row(e: Entry) {
    const id = entryId(e);
    const note = this.accessNote(e);
    return h('div.row', {
      role: 'option', 'aria-selected': id === this.selected ? 'true' : 'false', class: `row${id === this.selected ? ' sel' : ''}${e.present ? '' : ' absent'}`,
      dataset: { id }, onclick: () => this.select(id), ondblclick: () => run('home.edit'),
    },
      h('div.row-main', h('span.key', e.key),
        (this.view.inline ? renderInline(e, (v) => this.setValue(e, v), !!note) : null)
          ?? h('span.value', e.unreadable ? '' : e.present ? displayValue(e) : '')),
      h('div.row-badges', this.badges(e)),
      this.view.descriptions ? h('div.desc', title(e) !== e.key ? h('strong', title(e) + '. ') : null, explain(e).text) : null,
    );
  }

  select(id: string | null) {
    this.selected = id;
    for (const r of this.listEl?.querySelectorAll('.row, .frow') ?? []) {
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
    if ((e.target as HTMLElement).closest('select, input')) return;
    const rows = [...this.listEl!.querySelectorAll('.row, .frow')] as HTMLElement[];
    const i = rows.findIndex((r) => r.dataset.id === this.selected);
    const n = rows[Math.max(0, Math.min(rows.length - 1, i + (e.key === 'ArrowDown' ? 1 : -1)))];
    if (n) { this.select(n.dataset.id!); n.scrollIntoView({ block: 'nearest' }); n.focus(); }
    e.preventDefault();
  }

  // ---------------------------------------------------------------------------------------------- details

  renderDetails() {
    const el = this.detailEl;
    if (!el) return;
    clear(el);
    const e = this.current();
    if (!e) {
      el.append(h('div.pane-body.placeholder', h('p', 'Choose a setting to see what it does and change it.'), this.watchSummary()));
      return;
    }
    const last = this.lastChange(entryId(e));
    const note = this.accessNote(e);
    const ex = explain(e);
    const btn = (id: string, label: string, ic: string) => h('button', { onclick: () => run(id) }, icon(ic), label);
    const androidDesc = e.cat?.desc && ex.source !== 'android' ? e.cat.desc : e.cat?.desc && e.cat.desc.length > ex.text.length + 20 ? e.cat.desc : null;
    el.append(
      h('div.pane-head', h('button.back', { onclick: () => this.select(null), 'aria-label': 'Back' }, icon('arrow_back')), h('strong', CATEGORIES.find((c) => c.id === category(e))?.name ?? 'Setting')),
      h('div.pane-body',
        h('h2.detail-title', title(e)),
        h('div.detail-key', h('code', `${e.ns}/${e.key}`)),
        h('p.explain', ex.text, ex.source === 'inferred' ? h('span.muted.small', ' (inferred from the name)') : null),
        h('section.change', { 'aria-label': 'Change this setting' },
          h('div.change-head', h('h3', 'Current value'), h('span.curval', e.unreadable && !this.shizuku ? 'Hidden by Android' : e.present ? displayValue(e) : 'Not set')),
          note ? h('div.access-note', h('span', note.text), ' ',
            note.shizuku ? h('button.primary.small', { onclick: () => run('access.shizuku') }, 'Turn on Shizuku') : h('button.small', { onclick: () => this.go({ kind: 'access' }) }, 'Get access')) : null,
          renderControl(e, (v) => this.setValue(e, v), !!note),
          !e.present && !e.unreadable ? h('p.muted.small', 'Not set: Android uses its built-in default. Choosing a value creates the setting.') : null),
        h('div.actions',
          last ? btn('home.revert', 'Revert', 'undo') : null,
          btn('home.favorite', this.favorites.has(entryId(e)) ? 'Unfavorite' : 'Favorite', this.favorites.has(entryId(e)) ? 'star' : 'star_outline'),
          btn('home.edit', 'Raw value', 'edit'),
          btn('home.copyAdb', 'Copy ADB', 'terminal'),
          btn('ai.explain', 'Ask AI', 'auto_awesome'),
          e.present ? btn('home.deleteKey', 'Delete', 'delete') : null,
        ),
        androidDesc ? h('details.techdesc', h('summary', 'Android\'s description'), h('p.description', androidDesc)) : null,
        e.cat?.deprecatedNote ? h('p.note', h('strong', 'Deprecated: '), e.cat.deprecatedNote) : null,
        h('details.techdesc', h('summary', 'Technical details'),
          h('div.row-badges', this.badges(e)),
          h('dl.facts',
            h('dt', 'Table'), h('dd', e.ns === 'config' ? 'Device config' : `Settings.${TABLE_NAMES[e.ns]}`),
            h('dt', 'Key'), h('dd', h('code', e.key)),
            e.cat ? [h('dt', 'Constant'), h('dd', h('code', `Settings.${TABLE_NAMES[e.ns]}.${e.cat.const}`))] : null,
            h('dt', 'Stored value'), h('dd.value-big', e.unreadable && !this.shizuku ? 'Not readable by apps on this Android version' : e.present ? (e.value === null ? 'null' : e.value === '' ? '(empty)' : e.value) : 'Not set on this device'),
            e.cat ? [h('dt', 'Added'), h('dd', sinceLabel(e.cat, this.catalog) + (e.cat.removedAfter ? `; last in Android ${androidName(e.cat.removedAfter, this.catalog)}` : ''))] : null,
            e.cat ? [h('dt', 'API status'), h('dd', e.cat.hidden ? `Hidden${e.cat.systemApi ? ' system API' : ''}${e.cat.readable ? ', readable by apps' : ', not readable by apps on Android 12+'}` : 'Public SDK')] : null,
            last ? [h('dt', 'Your last change'), h('dd', `${last.before ?? 'not set'} → ${last.after ?? 'deleted'} (${new Date(last.time).toLocaleString()})`)] : null,
          )),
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
        ? h('p', `${p.added.length} new setting${p.added.length === 1 ? '' : 's'} since ${p.fromRelease ? 'Android ' + p.fromRelease : 'the baseline'}${p.osChanged ? ' (Android was updated)' : ''}. `, h('button.primary', { onclick: () => run('watch.newSettings') }, 'Show them'))
        : h('p', w.baseline ? `No new settings since ${new Date(w.baseline.time).toLocaleDateString()}.` : 'No baseline yet.'),
      h('p.muted', w.background ? 'Checked after every restart, after Android updates and once a day.' : 'Background checks are off.'),
    );
  }
}

export const app = new App();
