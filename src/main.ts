import 'material-symbols/outlined.css';
import './styles.css';
import type { Catalog } from './core/types';
import { newer, validCatalog } from './core/catalog';
import { createDevice } from './platform';
import { app } from './ui/app';
import { mountShell, installKeys, renderShell, closeRibbon } from './ui/shell';
import { onError, onAfterRun, run } from './ui/registry';
import { alertBox } from './ui/dialogs';
import { applyTheme } from './ui/commands';
import { h } from './ui/dom';

async function bundledCatalog(): Promise<Catalog | null> {
  try {
    const r = await fetch('./catalog.json');
    const j = await r.json();
    return validCatalog(j) ? j : null;
  } catch {
    return null;
  }
}

function storedCatalog(): Catalog | null {
  try {
    const j = JSON.parse(localStorage.getItem('annes-settings.catalog') ?? 'null');
    return validCatalog(j) ? j : null;
  } catch {
    return null;
  }
}

async function start() {
  applyTheme();
  const root = document.getElementById('app')!;
  const top = h('header');
  const main = h('main');
  const bottom = h('footer');
  root.replaceChildren(top, main, bottom);
  mountShell(top, bottom);
  onError((id, e) => void alertBox('Could not do that', `${(e as Error)?.message ?? e}\n\n(${id})`));
  onAfterRun(() => { closeRibbon(); renderShell(); });
  installKeys();

  app.catalog = newer(await bundledCatalog(), storedCatalog());
  app.device = createDevice(app.catalog);
  try { app.catalog = newer(app.catalog, await app.device.downloadedCatalog()); } catch { /* none yet */ }
  app.mount(main);
  app.device.onOpenView((v) => void run(v === 'favorites' ? 'home.showFavorites' : 'watch.newSettings'));
  await app.refresh();
  // Each opening checks for new settings (the device also checks after restarts and daily).
  try {
    const r = await app.device.scan(false);
    app.watch = await app.device.watch();
    app.render();
    const view = app.info?.pendingView;
    if (view === 'favorites') await run('home.showFavorites');
    else if (view || (r.added.length && r.osChanged)) await run('watch.newSettings');
  } catch { /* scanning is best effort */ }
  document.addEventListener('visibilitychange', () => { if (!document.hidden) void app.refresh(); });
}

start().catch((e) => {
  document.getElementById('app')!.textContent = `Anne's Settings could not start: ${(e as Error).message ?? e}`;
});
