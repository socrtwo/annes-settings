// The device: Android through the native AnnesSettings plugin, or a demonstration device in a browser.
import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core';
import type { Access, Catalog, DeviceInfo, Listing, ReadMethod, Table, WatchState } from '../core/types';
import { TABLES } from '../core/types';

export interface PutResult { before: string | null; after: string | null; method: string }
export interface ScanResult {
  baselineCreated?: boolean;
  osChanged?: boolean;
  method: ReadMethod;
  added: { ns: Table; key: string; value: string | null }[];
  removed: { ns: Table; key: string }[];
  documented?: { ns: Table; key: string }[];
}
export interface AppUpdate { current: string; latest?: string; url?: string; apk?: string; available: boolean; reason?: string }

export interface Device {
  readonly native: boolean;
  info(): Promise<DeviceInfo>;
  access(): Promise<Access>;
  list(ns: Table, probe: string[]): Promise<Listing>;
  get(ns: Table, key: string): Promise<string | null>;
  put(ns: Table, key: string, value: string | null): Promise<PutResult>;
  scan(notify?: boolean): Promise<ScanResult>;
  watch(): Promise<WatchState>;
  setWatchOptions(o: Partial<Pick<WatchState, 'background' | 'notifyValues' | 'autoUpdate'>>): Promise<void>;
  acknowledge(): Promise<void>;
  setFavorites(ids: string[]): Promise<void>;
  observe(on: boolean, cb?: (ns: Table, key: string) => void): Promise<void>;
  openWriteSettings(): Promise<void>;
  openSystemScreen(screen: 'settings' | 'developer' | 'notifications' | 'wireless-debugging'): Promise<void>;
  requestShizuku(): Promise<{ granted: boolean; asked?: boolean }>;
  grantSecureWithShizuku(): Promise<Access>;
  setUseShell(v: boolean): Promise<void>;
  /** device config sync: 'none' (Google may overwrite flags), 'persistent', 'until_reboot', or 'unknown' */
  getConfigSync(): Promise<string>;
  setConfigSync(mode: 'none' | 'persistent' | 'until_reboot'): Promise<void>;
  requestNotifications(): Promise<boolean>;
  checkAppUpdate(): Promise<AppUpdate>;
  updateCatalog(): Promise<{ updated: boolean; latestApi?: number; count?: number; reason?: string; catalog?: Catalog }>;
  downloadedCatalog(): Promise<Catalog | null>;
  openUrl(url: string): Promise<void>;
  onOpenView(cb: (view: string) => void): void;
}

interface NativePlugin {
  getInfo(): Promise<DeviceInfo>;
  getAccess(): Promise<Access>;
  list(o: { ns: Table; probe: string[] }): Promise<Listing>;
  get(o: { ns: Table; key: string }): Promise<{ value: string | null }>;
  put(o: { ns: Table; key: string; value: string | null }): Promise<PutResult>;
  scan(o: { notify: boolean }): Promise<ScanResult>;
  getWatch(): Promise<WatchState>;
  setWatchOptions(o: object): Promise<void>;
  acknowledge(): Promise<void>;
  setFavorites(o: { ids: string[] }): Promise<void>;
  startObserving(): Promise<void>;
  stopObserving(): Promise<void>;
  openWriteSettings(): Promise<void>;
  openSystemScreen(o: { screen: string }): Promise<void>;
  openUrl(o: { url: string }): Promise<void>;
  requestShizuku(): Promise<{ granted: boolean; asked?: boolean }>;
  grantSecureWithShizuku(): Promise<Access>;
  setUseShell(o: { value: boolean }): Promise<void>;
  getConfigSync(): Promise<{ mode: string }>;
  setConfigSync(o: { mode: string }): Promise<void>;
  checkPermissions(): Promise<{ notifications: string }>;
  requestPermissions(o?: { permissions: string[] }): Promise<{ notifications: string }>;
  checkAppUpdate(): Promise<AppUpdate>;
  updateCatalog(): Promise<{ updated: boolean; latestApi?: number; count?: number; reason?: string }>;
  getDownloadedCatalog(): Promise<{ catalog: Catalog | null }>;
  addListener(ev: string, cb: (d: any) => void): Promise<PluginListenerHandle>;
}

class AndroidDevice implements Device {
  readonly native = true;
  private p = registerPlugin<NativePlugin>('AnnesSettings');
  private sub: PluginListenerHandle | null = null;
  info() { return this.p.getInfo(); }
  access() { return this.p.getAccess(); }
  list(ns: Table, probe: string[]) { return this.p.list({ ns, probe }); }
  async get(ns: Table, key: string) { return (await this.p.get({ ns, key })).value; }
  put(ns: Table, key: string, value: string | null) { return this.p.put({ ns, key, value }); }
  scan(notify = false) { return this.p.scan({ notify }); }
  watch() { return this.p.getWatch(); }
  setWatchOptions(o: object) { return this.p.setWatchOptions(o); }
  acknowledge() { return this.p.acknowledge(); }
  setFavorites(ids: string[]) { return this.p.setFavorites({ ids }); }
  async observe(on: boolean, cb?: (ns: Table, key: string) => void) {
    await this.sub?.remove();
    this.sub = null;
    if (on && cb) {
      this.sub = await this.p.addListener('settingChanged', (d) => cb(d.ns, d.key));
      await this.p.startObserving();
    } else await this.p.stopObserving();
  }
  openWriteSettings() { return this.p.openWriteSettings(); }
  openSystemScreen(screen: string) { return this.p.openSystemScreen({ screen }); }
  openUrl(url: string) { return this.p.openUrl({ url }); }
  requestShizuku() { return this.p.requestShizuku(); }
  grantSecureWithShizuku() { return this.p.grantSecureWithShizuku(); }
  setUseShell(value: boolean) { return this.p.setUseShell({ value }); }
  async getConfigSync() { return (await this.p.getConfigSync()).mode; }
  setConfigSync(mode: string) { return this.p.setConfigSync({ mode }); }
  async requestNotifications() {
    const s = await this.p.checkPermissions();
    if (s.notifications === 'granted') return true;
    return (await this.p.requestPermissions({ permissions: ['notifications'] })).notifications === 'granted';
  }
  checkAppUpdate() { return this.p.checkAppUpdate(); }
  updateCatalog() { return this.p.updateCatalog(); }
  async downloadedCatalog() { return (await this.p.getDownloadedCatalog()).catalog; }
  onOpenView(cb: (view: string) => void) { void this.p.addListener('openView', (d) => cb(d.view)); }
}

// ------------------------------------------------------------------------------------------------
// Demonstration device for the browser build and tests: values are made up from the catalog.

const DEMO_KEY = 'annes-settings.demo';

export class DemoDevice implements Device {
  readonly native = false;
  private tables: Record<Table, Record<string, string | null>>;
  private watchState: WatchState = { baseline: null, pending: null, background: true, notifyValues: false, autoUpdate: false, lastScan: 0 };
  private observer: ((ns: Table, key: string) => void) | null = null;
  constructor(catalog: Catalog | null, private sdk = 35, persist = true) {
    let saved: any = null;
    try { saved = persist ? JSON.parse(localStorage.getItem(DEMO_KEY) ?? 'null') : null; } catch { /* no storage */ }
    this.tables = saved ?? DemoDevice.sample(catalog, sdk);
    this.tables.config ??= DemoDevice.sample(null, sdk).config;
    this.persist = persist;
  }
  private persist: boolean;
  static sample(cat: Catalog | null, sdk: number) {
    const t: Record<Table, Record<string, string | null>> = { system: {}, secure: {}, global: {}, config: {} };
    let i = 0;
    for (const k of cat?.keys ?? []) {
      if (k.since > sdk || (k.removedAfter && k.removedAfter < sdk)) continue;
      if (i++ % 3 === 2) continue; // not every documented key is set on a real device
      const d = (k.desc ?? '').toLowerCase();
      t[k.ns][k.key] = /scal(e|ing)|float/.test(d) ? '1.0' : /whether|1 = |enable/.test(d) ? String(i % 2) : /timeout|millis|ms\b|seconds/.test(d) ? String(1000 * (i % 30 + 1)) : /\b(uri|url|package|component)\b/.test(d) ? '' : String(i % 5);
    }
    t.global['oem_demo_feature_flag'] = '1';
    Object.assign(t.config, {
      'runtime_native/usap_pool_enabled': 'true', 'systemui/notification_shade_blur': 'false', 'privacy/location_indicators_enabled': 'true',
      'window_manager/enable_app_compat_reachability': 'false', 'activity_manager/max_cached_processes': '32', 'connectivity/dns_probe_timeout_ms': '3000',
      'launcher/enable_quick_launch': 'true', 'battery_saver/adaptive_default_policy': 'gps_mode=2',
    });
    t.secure['vendor_demo_gesture_mode'] = 'swipe';
    return t;
  }
  private save() { if (this.persist) try { localStorage.setItem(DEMO_KEY, JSON.stringify(this.tables)); } catch { /* full */ } }
  async info(): Promise<DeviceInfo> {
    return { appVersion: __APP_VERSION__, packageName: 'io.github.socrtwo.annessettings', sdk: this.sdk, release: '15', securityPatch: '2026-11-01', fingerprint: 'demo/browser/demo:15/DEMO/1:user/release-keys', manufacturer: 'Demonstration', model: 'Browser', device: 'demo', access: await this.access() };
  }
  async access(): Promise<Access> { return { writeSystem: true, writeSecure: true, shizukuRunning: false, shizukuGranted: false, useShell: false, notifications: false }; }
  async list(ns: Table): Promise<Listing> { return { ns, method: 'demo', values: { ...this.tables[ns] }, unreadable: [] }; }
  async get(ns: Table, key: string) { return this.tables[ns][key] ?? null; }
  async put(ns: Table, key: string, value: string | null) {
    const before = this.tables[ns][key] ?? null;
    if (value === null) delete this.tables[ns][key]; else this.tables[ns][key] = value;
    this.save();
    this.observer?.(ns, key);
    return { before, after: value, method: 'demo' };
  }
  async scan(): Promise<ScanResult> {
    const keys = Object.fromEntries(TABLES.map((t) => [t, Object.keys(this.tables[t])]));
    const created = !this.watchState.baseline;
    this.watchState.baseline = { fingerprint: 'demo', sdk: this.sdk, release: '15', patch: '', method: 'demo', time: Date.now(), count: Object.values(keys).flat().length };
    this.watchState.lastScan = Date.now();
    return { baselineCreated: created, method: 'demo', added: [], removed: [] };
  }
  async watch() { return { ...this.watchState }; }
  async setWatchOptions(o: Partial<WatchState>) { Object.assign(this.watchState, o); }
  async acknowledge() { this.watchState.pending = null; }
  async setFavorites() {}
  async observe(on: boolean, cb?: (ns: Table, key: string) => void) { this.observer = on && cb ? cb : null; }
  async openWriteSettings() { throw new Error('Available in the Android app.'); }
  async openSystemScreen() { throw new Error('Available in the Android app.'); }
  async requestShizuku(): Promise<{ granted: boolean }> { throw new Error('Shizuku is an Android app; it is used by the Android build.'); }
  async grantSecureWithShizuku(): Promise<Access> { throw new Error('Available in the Android app.'); }
  async setUseShell() {}
  private sync = 'none';
  async getConfigSync() { return this.sync; }
  async setConfigSync(mode: string) { this.sync = mode; }
  async requestNotifications() { return false; }
  async checkAppUpdate(): Promise<AppUpdate> {
    const r = await fetch('https://api.github.com/repos/socrtwo/annes-settings/releases/latest', { headers: { Accept: 'application/json' } });
    if (r.status === 404) return { current: __APP_VERSION__, available: false, reason: 'no release published yet' };
    if (!r.ok) throw new Error(`GitHub answered ${r.status}.`);
    const j = await r.json();
    return { current: __APP_VERSION__, latest: j.tag_name, url: j.html_url, available: compareVersions(j.tag_name, __APP_VERSION__) > 0 };
  }
  async updateCatalog() {
    const r = await fetch('https://raw.githubusercontent.com/socrtwo/annes-settings/main/public/catalog.json');
    if (r.status === 404) return { updated: false, reason: 'not published yet' };
    if (!r.ok) throw new Error(`GitHub answered ${r.status}.`);
    const catalog = await r.json();
    return { updated: true, latestApi: catalog.latestApi, count: catalog.count, catalog };
  }
  async downloadedCatalog() { return null; }
  async openUrl(url: string) { window.open(url, '_blank', 'noopener'); }
  onOpenView() {}
  // test helper: pretend an Android update added keys
  simulateUpdate(added: { ns: Table; key: string; value: string }[]) {
    for (const a of added) this.tables[a.ns][a.key] = a.value;
    this.watchState.pending = { fromFingerprint: 'demo', toFingerprint: 'demo2', fromSdk: this.sdk, toSdk: this.sdk, osChanged: true, time: Date.now(), added, removed: [], documented: [] };
  }
}

export function compareVersions(a: string, b: string): number {
  const p = (s: string) => s.replace(/^v/, '').split('-')[0].split('.').map((x) => parseInt(x, 10) || 0);
  const x = p(a), y = p(b);
  for (let i = 0; i < Math.max(x.length, y.length); i++) if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) - (y[i] ?? 0);
  return 0;
}

export function createDevice(catalog: Catalog | null): Device {
  return Capacitor.getPlatform() === 'android' ? new AndroidDevice() : new DemoDevice(catalog);
}
