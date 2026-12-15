export type Table = 'system' | 'secure' | 'global';
export const TABLES: Table[] = ['system', 'secure', 'global'];
export const TABLE_NAMES: Record<Table, string> = { system: 'System', secure: 'Secure', global: 'Global' };

/** One key described by the catalog (generated from the Android source by scripts/gen-catalog.py). */
export interface CatalogKey {
  ns: Table;
  key: string;
  const: string;
  since: number;
  removedAfter?: number;
  hidden?: boolean;
  readable?: boolean;
  deprecated?: boolean;
  systemApi?: boolean;
  deprecatedNote?: string;
  desc?: string;
}

export interface Catalog {
  format: 'annes-settings-catalog';
  version: number;
  latestApi: number;
  releases: { api: number; tag: string; android: string }[];
  source: string;
  count: number;
  keys: CatalogKey[];
}

/** One row in the list: a key on the device, a documented key, or both. */
export interface Entry {
  ns: Table;
  key: string;
  /** present on the device (value may still be null) */
  present: boolean;
  value: string | null;
  /** Android refused to let the app read it */
  unreadable: boolean;
  cat?: CatalogKey;
}

export type ReadMethod = 'shell' | 'provider' | 'probe' | 'demo';

export interface Listing {
  ns: Table;
  method: ReadMethod;
  values: Record<string, string | null>;
  unreadable: string[];
}

export interface Access {
  writeSystem: boolean;
  writeSecure: boolean;
  shizukuRunning: boolean;
  shizukuGranted: boolean;
  useShell: boolean;
  notifications: boolean;
}

export interface DeviceInfo {
  appVersion: string;
  packageName: string;
  sdk: number;
  release: string;
  securityPatch: string;
  fingerprint: string;
  manufacturer: string;
  model: string;
  device: string;
  pendingView?: string | null;
  access: Access;
}

export interface Change {
  ns: Table;
  key: string;
  before: string | null;
  after: string | null;
  time: number;
}

export interface PendingNew {
  fromFingerprint: string;
  toFingerprint: string;
  fromSdk: number;
  toSdk: number;
  fromRelease?: string;
  toRelease?: string;
  osChanged: boolean;
  time: number;
  added: { ns: Table; key: string; value: string | null }[];
  removed: { ns: Table; key: string }[];
  documented: { ns: Table; key: string }[];
}

export interface WatchState {
  baseline: { fingerprint: string; sdk: number; release: string; patch: string; method: ReadMethod; time: number; count: number } | null;
  pending: PendingNew | null;
  background: boolean;
  notifyValues: boolean;
  autoUpdate: boolean;
  lastScan: number;
}

export const entryId = (e: { ns: Table; key: string }) => `${e.ns}/${e.key}`;
