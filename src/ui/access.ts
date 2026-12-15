// The Access page: permissions, Shizuku and the app's own options, as switches and status rows.
import { app } from './app';
import { h, icon } from './dom';
import { actionRow, switchRow } from './controls';
import { run } from './registry';
import { toast } from './dialogs';

let syncMode: string | null = null;

export function renderAccessPage(): HTMLElement {
  const a = app.info?.access;
  const w = app.watch;
  const native = app.device?.native;
  const page = h('div.accesspage');
  if (!a) return page;
  const btn = (label: string, f: () => unknown, primary = false) => h(primary ? 'button.primary.small' : 'button.small', { onclick: async () => { try { await f(); } catch (e) { toast((e as Error).message, 6000); } } }, label);
  const refresh = async () => { await app.refresh(); };

  if (!native) page.append(h('p.muted.pad', 'This is the browser version with demonstration data. On Android these rows show and change the app\'s real access.'));

  const shizukuStatus = a.shizukuGranted ? 'Running and allowed' : a.shizukuRunning ? 'Running, not yet allowed' : 'Not running or not installed';
  page.append(h('section.group', h('h3.grouphead', 'Shizuku'),
    actionRow('Shizuku', shizukuStatus,
      'Gives Anne\'s Settings the same access as adb: it reads hidden settings, adds and deletes keys, and reaches feature flags. Start Shizuku with wireless debugging after each restart.',
      a.shizukuGranted ? [] : [btn(a.shizukuRunning ? 'Allow' : 'Set up', () => run('access.shizuku'), true)]),
    switchRow('Use Shizuku when it is running', 'Read and change settings through Shizuku whenever it is available. Off: use only the app\'s own permissions.', a.useShell,
      async (on) => { await app.device.setUseShell(on); await refresh(); }),
    switchRow('Keep my flag changes', 'Stops Google\'s servers from overwriting device config flags you change. Turn off to let flags update normally again.',
      syncMode === 'persistent', async (on) => { await app.device.setConfigSync(on ? 'persistent' : 'none'); syncMode = on ? 'persistent' : 'none'; toast(on ? 'Flag changes will be kept' : 'Flags may update from Google again'); app.render(); },
      !a.shizukuGranted && native),
  ));
  if (syncMode === null) void app.device.getConfigSync().then((m) => { syncMode = m; if (app.page.kind === 'access') app.render(); }).catch(() => { syncMode = 'unknown'; });

  page.append(h('section.group', h('h3.grouphead', 'Permissions'),
    actionRow('Modify system settings', a.writeSystem ? 'Allowed' : 'Not allowed',
      'Lets the app change public System settings such as brightness, screen timeout and font size.',
      [btn(a.writeSystem ? 'Change' : 'Allow', () => run('access.writeSystem'), !a.writeSystem)]),
    actionRow('Change Secure and Global settings', a.writeSecure ? 'Granted' : 'Not granted',
      'The WRITE_SECURE_SETTINGS permission. It can be granted only once from a computer or Termux with adb, or through Shizuku, and lasts until the app is uninstalled.',
      a.writeSecure ? [] : [
        ...(a.shizukuGranted ? [btn('Grant with Shizuku', () => run('access.shizukuGrant'), true)] : []),
        btn('ADB steps', () => run('access.adbGrant')),
      ]),
    actionRow('Notifications', a.notifications ? 'Allowed' : 'Not allowed',
      'Needed to tell you about new settings after an Android update and about app updates.',
      a.notifications ? [] : [btn('Allow', async () => { await app.device.requestNotifications(); await refresh(); }, true)]),
  ));

  page.append(h('section.group', h('h3.grouphead', 'Checks and updates'),
    switchRow('Check for new settings in the background', 'After every restart, after Android updates and once a day. You get a notification when settings appear.', !!w?.background,
      async (on) => { if (on) await app.device.requestNotifications(); await app.device.setWatchOptions({ background: on }); app.watch = await app.device.watch(); app.render(); }),
    switchRow('Notify when a favorite setting changes', 'Tells you when the system or another app changes a setting you marked as a favorite.', !!w?.notifyValues,
      async (on) => { if (on) await app.device.requestNotifications(); await app.device.setWatchOptions({ notifyValues: on }); app.watch = await app.device.watch(); app.render(); }),
    switchRow('Check GitHub for updates daily', 'Downloads newer setting descriptions and tells you when a new version of the app is out.', !!w?.autoUpdate,
      async (on) => { if (on) await app.device.requestNotifications(); await app.device.setWatchOptions({ autoUpdate: on }); app.watch = await app.device.watch(); app.render(); }),
    actionRow('Check now', w?.lastScan ? `Last checked ${new Date(w.lastScan).toLocaleString()}` : 'Not checked yet', 'Looks for new settings and for updates right away.',
      [btn('New settings', () => run('watch.scan')), btn('App update', () => run('tools.checkUpdate'))]),
    actionRow('Test write access', '', 'Writes a setting\'s current value back unchanged in each table, to show which tables you can change.', [btn('Test', () => run('access.test'))]),
  ));

  page.append(h('section.group', h('h3.grouphead', 'Lists'),
    switchRow('Switches and drop-downs in lists', 'Change common settings with one tap, without opening them.', app.view.inline, (on) => app.setView({ inline: on })),
    switchRow('Explanations in lists', 'A sentence under each setting saying what it does.', app.view.descriptions, (on) => app.setView({ descriptions: on })),
  ));
  page.append(h('p.muted.pad', icon('info'), ' Every change is recorded; Revert puts the earlier value back.'));
  return page;
}
