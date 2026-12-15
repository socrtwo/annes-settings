// Plain names, explanations and categories, so settings read the way they do in Android's Settings app.
import type { Entry, Table } from './types';
import { controlFor, type Control } from './controls';

export interface Category { id: string; name: string; icon: string; blurb: string }

export const CATEGORIES: Category[] = [
  { id: 'network', name: 'Network & internet', icon: 'wifi', blurb: 'Wi‑Fi, mobile data, airplane mode, Private DNS, hotspot' },
  { id: 'devices', name: 'Connected devices', icon: 'devices_other', blurb: 'Bluetooth, NFC, USB, casting, hearing aids' },
  { id: 'apps', name: 'Apps', icon: 'apps', blurb: 'Default apps, installs, app behavior' },
  { id: 'notifications', name: 'Notifications', icon: 'notifications', blurb: 'Do Not Disturb, pop-ups, lock-screen notifications' },
  { id: 'battery', name: 'Battery', icon: 'battery_full', blurb: 'Battery Saver, power, charging, idle' },
  { id: 'storage', name: 'Storage', icon: 'storage', blurb: 'Storage manager, cache, file system' },
  { id: 'sound', name: 'Sound & vibration', icon: 'volume_up', blurb: 'Volumes, ringtones, touch sounds, vibration' },
  { id: 'display', name: 'Display', icon: 'brightness_6', blurb: 'Brightness, timeout, dark theme, font size, rotation' },
  { id: 'accessibility', name: 'Accessibility', icon: 'accessibility_new', blurb: 'Magnification, captions, color correction, services' },
  { id: 'security', name: 'Security & privacy', icon: 'lock', blurb: 'Screen lock, passwords, autofill, permissions' },
  { id: 'location', name: 'Location', icon: 'location_on', blurb: 'Location mode and providers' },
  { id: 'system', name: 'System', icon: 'settings', blurb: 'Languages, keyboard, date & time, gestures, backup, users' },
  { id: 'developer', name: 'Developer options', icon: 'code', blurb: 'USB debugging, animation scales, debugging aids' },
  { id: 'flags', name: 'Feature flags', icon: 'flag', blurb: 'Device config flags, reached through Shizuku' },
  { id: 'other', name: 'Other', icon: 'more_horiz', blurb: 'Everything else, including manufacturer settings' },
];

// [category, pattern on the key] — first match wins
const RULES: [string, RegExp][] = [
  ['developer', /^(adb|development|debug|show_touches|pointer_location|animator_duration|window_animation|transition_animation|stay_on_while|always_finish|wait_for_debugger|mock_location|gpu|hwui|strict_mode|hidden_api|art_|dex2oat|show_(cpu|surface|hw|layout|non_rect)|overlay_display|enable_gpu|force_(rtl|resizable|desktop|allow_on_external)|enable_freeform|show_first_crash|bugreport|usb_audio_automatic|verifier_verify_adb|app_standby_enabled|debug_view|forced_app_standby|anr_show|disable_window_blurs|enable_non_resizable|development_settings)/],
  ['network', /(wifi|wlan|mobile_data|data_roaming|^data_|network|airplane|private_dns|tether|vpn|captive|ethernet|cellular|cell_|roaming|^sim|_sim_|multi_sim|ims|wfc|volte|vt_ims|carrier|preferred_network|apn|dns|ntp|proxy|http_proxy|connectivity|tcp_|netstats|lte|_5g|nr_|euicc|esim)/],
  ['devices', /(bluetooth|^bt_|_bt_|nfc|usb|cast|hearing_aid|wireless_display|wifi_display|midi|dock|hdmi|bluetooth|audio_device|car_)/],
  ['notifications', /(notification|zen_|^zen|heads_up|badg|lock_screen_show|lock_screen_allow|snooze|dnd|bubble|lockscreen_notif|people_space|conversation)/],
  ['battery', /(battery|low_power|power_save|^power|charging|charge|adaptive_battery|app_standby|device_idle|doze_|^idle|plugged|wakeup|wake_lock|thermal|sleep_)/],
  ['storage', /(storage|sys_storage|cache|fstrim|disk|sdcard|external_storage|trim|ota|download)/],
  ['sound', /(volume|sound|ringtone|ringer|vibrat|haptic|dtmf|alarm_alert|notification_sound|mute|audio|speaker|mic|spatial|encoded_surround|media_|hearing)/],
  ['display', /(screen|brightness|display|font|night|dark|rotation|refresh_rate|density|color|theme|wallpaper|doze|ambient|aod|always_on|peak_refresh|min_refresh|hdr|dim_|reduce_bright|ui_night|camera_double|smooth|text_size|accelerometer)/],
  ['accessibility', /(accessibility|magnif|caption|high_text|select_to_speak|talkback|color_correction|daltonizer|color_inversion|bold_text|reduce_motion|tts|speech|long_press_timeout|multi_press|touch_exploration|one_handed|autoclick|mono_audio|button_hold)/],
  ['location', /(location|gps|geo|assisted_gps)/],
  ['security', /(lock|password|pattern|credential|autofill|verifier|unknown_sources|install_non_market|biometric|face_|fingerprint|trust|secure_|security|encrypt|keyguard|smart_lock|permission|privacy|camera_access|clipboard|sensor_privacy|safety|screen_capture|adb_allowed_connection)/],
  ['apps', /(package|^app_|_app_|install|instant_app|default_|launcher|assistant|browser|dialer|sms_default|home_|recents|activity_|task_|multi_window|freeform)/],
  ['system', /(time|date|locale|language|ime|input_method|keyboard|backup|user|setup|navigation|gesture|swipe|one_handed|^tts|spell|show_ime|default_input|assist|search|device_name|bugreport|edge|button|key|^qs_|sysui|print|emergency|sos|feedback|crash|anr|logging|telemetry|setup_wizard|deprovisioned|provisioned|boot|reboot|update|auto_time)/],
];

/** Hand-written names and explanations for settings people change most. */
const KNOWN: Record<string, [string, string]> = {
  'system/screen_brightness': ['Brightness', 'How bright the screen is when Adaptive brightness is off. 0 is darkest, 255 brightest.'],
  'system/screen_brightness_mode': ['Adaptive brightness', 'Lets the phone set brightness from the light around you. Turn it off to set brightness yourself.'],
  'system/screen_off_timeout': ['Screen timeout', 'How long the screen stays on after you stop touching the phone.'],
  'system/font_scale': ['Font size', 'Makes text larger or smaller in every app. 1× is the normal size.'],
  'system/accelerometer_rotation': ['Auto-rotate screen', 'Turns the screen sideways when you turn the phone. When off, the screen stays in the orientation below.'],
  'system/user_rotation': ['Locked orientation', 'The screen orientation used when Auto-rotate is off.'],
  'system/time_12_24': ['Use 24-hour format', 'Shows times as 13:00 instead of 1:00 PM. When not set, the phone follows your language and region.'],
  'system/haptic_feedback_enabled': ['Touch vibration', 'Short vibrations when you tap keys, buttons and the navigation bar.'],
  'system/sound_effects_enabled': ['Touch sounds', 'Plays a click when you tap the screen.'],
  'system/dtmf_tone': ['Dial pad tones', 'Plays a tone for each number you tap on the dial pad.'],
  'system/lockscreen_sounds_enabled': ['Screen locking sound', 'Plays a sound when the screen locks and unlocks.'],
  'system/vibrate_when_ringing': ['Vibrate for calls', 'Vibrates as well as ringing when a call comes in.'],
  'system/pointer_speed': ['Pointer speed', 'How fast a mouse or trackpad pointer moves. 0 is the default.'],
  'system/show_touches': ['Show taps', 'Draws a circle where you touch the screen. Useful for screen recordings.'],
  'system/pointer_location': ['Pointer location', 'Shows an overlay with the exact position of each touch.'],
  'system/peak_refresh_rate': ['Peak refresh rate', 'The highest refresh rate the screen may use. Higher looks smoother and uses more battery.'],
  'system/min_refresh_rate': ['Minimum refresh rate', 'Keeps the screen at or above this refresh rate. Raising it smooths scrolling but uses more battery.'],
  'global/airplane_mode_on': ['Airplane mode', 'Turns off all radios. Android may not react to this value alone; use the quick setting to switch it fully.'],
  'global/adb_enabled': ['USB debugging', 'Lets a computer connected by USB run adb commands on this phone.'],
  'global/adb_wifi_enabled': ['Wireless debugging', 'Lets a computer on the same Wi‑Fi run adb commands on this phone.'],
  'global/development_settings_enabled': ['Developer options', 'Shows the Developer options menu in Settings.'],
  'global/stay_on_while_plugged_in': ['Stay awake', 'Keeps the screen on while charging from the sources checked here.'],
  'global/window_animation_scale': ['Window animation scale', 'Speed of window open and close animations. Lower is faster; Off removes them.'],
  'global/transition_animation_scale': ['Transition animation scale', 'Speed of animations between screens. Lower is faster; Off removes them.'],
  'global/animator_duration_scale': ['Animator duration scale', 'Speed of animations inside apps. Lower is faster; Off removes them.'],
  'global/always_finish_activities': ["Don't keep activities", 'Closes each app screen as soon as you leave it. For testing apps; it makes everyday use slower.'],
  'global/private_dns_mode': ['Private DNS', 'Encrypts the phone\'s DNS lookups. Automatic uses Private DNS when the network supports it; a provider hostname always uses that server.'],
  'global/private_dns_specifier': ['Private DNS provider hostname', 'The DNS-over-TLS server used when Private DNS is set to a provider, for example dns.google or one.one.one.one.'],
  'global/mobile_data': ['Mobile data', 'Uses the cellular network for internet when Wi‑Fi is not available.'],
  'global/data_roaming': ['Roaming', 'Uses mobile data on other carriers\' networks when you travel. Charges may apply.'],
  'global/wifi_on': ['Wi‑Fi', 'Whether Wi‑Fi is on. Android may not react to this value alone; use the quick setting to switch it fully.'],
  'global/bluetooth_on': ['Bluetooth', 'Whether Bluetooth is on. Android may not react to this value alone; use the quick setting to switch it fully.'],
  'global/low_power': ['Battery Saver', 'Limits background activity and visual effects to make the battery last longer.'],
  'global/low_power_trigger_level': ['Battery Saver schedule', 'Turns Battery Saver on automatically at this battery percentage. 0 means never.'],
  'global/auto_time': ['Set time automatically', 'Gets the time from the network.'],
  'global/auto_time_zone': ['Set time zone automatically', 'Gets the time zone from the network or your location.'],
  'global/zen_mode': ['Do Not Disturb', 'Silences interruptions. Priority only lets your chosen people and alarms through.'],
  'global/heads_up_notifications_enabled': ['Pop-up notifications', 'Shows new notifications briefly at the top of the screen.'],
  'global/mobile_data_always_on': ['Mobile data always active', 'Keeps mobile data ready while on Wi‑Fi so switching is faster. Uses a little more battery.'],
  'global/wifi_scan_always_enabled': ['Wi‑Fi scanning', 'Lets apps and location services look for Wi‑Fi networks even when Wi‑Fi is off, to improve location.'],
  'global/ble_scan_always_enabled': ['Bluetooth scanning', 'Lets apps and location services look for Bluetooth devices even when Bluetooth is off.'],
  'global/package_verifier_enable': ['Scan apps with Play Protect', 'Checks apps for harmful behavior before and after installing.'],
  'global/device_name': ['Device name', 'The name other devices see over Bluetooth, Wi‑Fi Direct and hotspot.'],
  'global/usb_mass_storage_enabled': ['USB mass storage', 'Shares storage over USB as a drive (old Android versions).'],
  'global/automatic_power_save_mode': ['Battery Saver schedule type', 'Whether Battery Saver turns on at a percentage or from your routine.'],
  'global/wifi_sleep_policy': ['Keep Wi‑Fi on during sleep', 'Whether Wi‑Fi stays connected while the screen is off (old Android versions).'],
  'global/network_recommendations_enabled': ['Connect to public networks', 'Connects automatically to high-quality open Wi‑Fi networks.'],
  'secure/location_mode': ['Location', 'Whether apps can use your location, and which sources Android uses to find it.'],
  'secure/ui_night_mode': ['Dark theme', 'Uses dark backgrounds to rest your eyes and save battery on OLED screens.'],
  'secure/night_display_activated': ['Night Light', 'Tints the screen amber to make it easier to look at in dim light.'],
  'secure/night_display_auto_mode': ['Night Light schedule', 'Turns Night Light on automatically: never, at a custom time, or from sunset to sunrise.'],
  'secure/night_display_color_temperature': ['Night Light intensity', 'Color temperature of Night Light in kelvin. Lower is warmer.'],
  'secure/navigation_mode': ['System navigation', 'Gestures, 2-button or 3-button navigation. Changing only this value may not switch the navigation bar; use Settings ▸ System ▸ Gestures.'],
  'secure/long_press_timeout': ['Touch & hold delay', 'How long you hold a finger down before it counts as a long press.'],
  'secure/multi_press_timeout': ['Multi-tap delay', 'Time allowed between taps for double and triple taps.'],
  'secure/accessibility_display_magnification_enabled': ['Magnify with triple-tap', 'Triple-tap the screen to zoom in.'],
  'secure/accessibility_display_magnification_scale': ['Magnification zoom', 'How far magnification zooms in.'],
  'secure/accessibility_display_inversion_enabled': ['Color inversion', 'Turns light colors dark and dark colors light.'],
  'secure/accessibility_display_daltonizer_enabled': ['Color correction', 'Adjusts colors for color blindness.'],
  'secure/accessibility_captioning_enabled': ['Captions', 'Shows captions in apps that support them.'],
  'secure/high_text_contrast_enabled': ['High-contrast text', 'Draws text with an outline so it stands out.'],
  'secure/enabled_accessibility_services': ['Accessibility services', 'Accessibility services that are turned on (for example TalkBack). Removing one turns it off.'],
  'secure/enabled_input_methods': ['Enabled keyboards', 'Keyboards that are turned on, in order.'],
  'secure/default_input_method': ['Default keyboard', 'The keyboard used when you type.'],
  'secure/show_ime_with_hard_keyboard': ['Use on-screen keyboard', 'Keeps the on-screen keyboard on the screen while a physical keyboard is connected.'],
  'secure/sysui_qs_tiles': ['Quick Settings tiles', 'The tiles in the Quick Settings panel, in order.'],
  'secure/display_density_forced': ['Display size', 'Screen density in dots per inch. Higher makes everything smaller. Not set means the phone\'s default.'],
  'secure/doze_always_on': ['Always show time and info', 'Shows the clock and notifications on the lock screen while the screen is off. Uses more battery.'],
  'secure/doze_enabled': ['Wake screen for notifications', 'Lights up the lock screen when a notification arrives.'],
  'secure/doze_pulse_on_pick_up': ['Lift to check phone', 'Wakes the screen when you pick the phone up.'],
  'secure/doze_tap_gesture': ['Tap to check phone', 'Wakes the screen when you tap it.'],
  'secure/camera_double_tap_power_gesture_disabled': ['Turn off double-press power for camera', 'When on, pressing the power button twice no longer opens the camera.'],
  'secure/lock_screen_show_notifications': ['Notifications on lock screen', 'Shows notifications on the lock screen.'],
  'secure/lock_screen_allow_private_notifications': ['Sensitive notifications', 'Shows the content of notifications on the lock screen, not just that one arrived.'],
  'secure/notification_badging': ['Notification dot on app icon', 'Shows a dot on app icons that have notifications.'],
  'secure/bluetooth_name': ['Bluetooth name', 'The name nearby devices see.'],
  'secure/android_id': ['Android ID', 'An identifier unique to this phone, user and app signing key. Changing it can break app logins.'],
  'secure/install_non_market_apps': ['Unknown sources', 'Allows installing apps from outside the Play Store (Android 7 and earlier).'],
  'secure/screensaver_enabled': ['Screen saver', 'Shows a screen saver while charging or docked.'],
  'secure/skip_gesture': ['Skip songs with a gesture', 'Skips the current song with a gesture where supported.'],
  'secure/assist_gesture_enabled': ['Squeeze for Assistant', 'Squeezing the phone opens the Assistant (some Pixel phones).'],
  'secure/tts_default_rate': ['Speech rate', 'How fast text-to-speech talks. 100 is normal.'],
  'secure/tts_default_pitch': ['Speech pitch', 'How high text-to-speech sounds. 100 is normal.'],
  'secure/spell_checker_enabled': ['Spell checker', 'Underlines misspelled words while you type.'],
  'secure/backup_enabled': ['Backup', 'Backs up app data and settings.'],
};

const WORDS: Record<string, string> = {
  wifi: 'Wi‑Fi', adb: 'ADB', nfc: 'NFC', gps: 'GPS', ui: 'UI', dns: 'DNS', vpn: 'VPN', tts: 'Text-to-speech', ime: 'keyboard', qs: 'Quick Settings',
  hdr: 'HDR', usb: 'USB', bt: 'Bluetooth', ble: 'Bluetooth LE', sms: 'SMS', mms: 'MMS', lte: 'LTE', ims: 'IMS', wfc: 'Wi‑Fi calling', volte: 'VoLTE',
  ms: '(ms)', id: 'ID', url: 'URL', uri: 'URI', sim: 'SIM', esim: 'eSIM', apn: 'APN', cpu: 'CPU', gpu: 'GPU', ota: 'OTA', tcp: 'TCP', ip: 'IP',
  hwui: 'HWUI', rtl: 'RTL', aod: 'Always-on display', dnd: 'Do Not Disturb', sysui: 'System UI', pkg: 'package', db: 'database', min: 'minimum', max: 'maximum',
  num: 'number', config: 'configuration', btn: 'button', vr: 'VR', nr: '5G', '5g': '5G', http: 'HTTP', ntp: 'NTP', sip: 'SIP', ttl: 'TTL', zen: 'Do Not Disturb',
};

export function humanize(key: string): string {
  const parts = key.replace(/[.:]/g, '_').split(/_+/).filter(Boolean);
  const out = parts.map((w, i) => {
    const l = w.toLowerCase();
    if (WORDS[l]) return WORDS[l];
    return i === 0 ? l.charAt(0).toUpperCase() + l.slice(1) : l;
  });
  let s = out.join(' ');
  s = s.replace(/^(Enable|Enabled|Is|Show) (.)/, (_, a, b) => `${a} ${b}`);
  return s.charAt(0).toUpperCase() + s.slice(1);
}

export function title(e: { ns: Table; key: string }): string {
  const k = KNOWN[`${e.ns}/${e.key}`];
  if (k) return k[0];
  if (e.ns === 'config') {
    const [space, flag] = splitFlag(e.key);
    return `${humanize(flag)} (${space.replace(/_/g, ' ')})`;
  }
  const t = humanize(e.key);
  return KNOWN_TITLES.has(t) ? `${t} (${e.key})` : t;
}

const KNOWN_TITLES = new Set(Object.values(KNOWN).map(([t]) => t));

export function splitFlag(key: string): [string, string] {
  const i = key.indexOf('/');
  return i < 0 ? ['', key] : [key.slice(0, i), key.slice(i + 1)];
}

export function category(e: { ns: Table; key: string }): string {
  if (e.ns === 'config') return 'flags';
  const k = e.key.toLowerCase();
  for (const [id, re] of RULES) if (re.test(k)) return id;
  return 'other';
}

/** Up to two sentences of Android's description, without the value tables the control already shows. */
export function cleanDescription(desc: string): string {
  let d = desc
    .replace(/\s*Type:\s*\w+\s*\([^)]*\)\.?/gi, '')
    .replace(/\s*\(?(int|boolean|float|long)\s+\d+\s*=[^)]*\)?/gi, '')
    .replace(/\s*(Supported values are|Valid values are|Values are|The valid values for this key are|Values:|Possible values)[^]*$/i, '')
    .replace(/\s*@\w+(\.\w+)*\b/g, '')
    .replace(/\b(\w+\.)+[A-Z]\w*#\w+/g, (m) => m.split('#')[1])
    .replace(/\s+/g, ' ')
    .trim();
  const sentences = (d.match(/[^.!?]+[.!?]+(\s|$)|[^.!?]+$/g) ?? [d])
    // value tables ("0 = Default 1 = Route to hearing aid") are shown by the control instead
    .filter((x, i) => i === 0 || !(/^\s*-?\d+\s*(=|==|:|-)\s/.test(x) || (x.match(/-?\d+\s*(=|==)\s/g) ?? []).length >= 2));
  d = sentences.slice(0, 2).join('').trim();
  if (d && !/[.!?]$/.test(d)) d += '.';
  return d.charAt(0).toUpperCase() + d.slice(1);
}

function controlPhrase(c: Control, name: string): string {
  const n = name.charAt(0).toLowerCase() + name.slice(1);
  switch (c.kind) {
    case 'switch': return `It looks like an on/off switch for ${n}.`;
    case 'choice': return `It takes one of ${c.options.length} values.`;
    case 'slider': case 'number': return `It holds a number${c.unit ? ` in ${c.unit}` : ''}.`;
    case 'duration': return `It holds a length of time in ${c.unit === 'ms' ? 'milliseconds' : c.unit === 's' ? 'seconds' : 'minutes'}.`;
    case 'list': return `It holds a list of ${c.item === 'package' ? 'apps' : c.item === 'component' ? 'app components' : 'items'}.`;
    case 'flags': return 'It combines several on/off options in one number.';
    case 'multi': return 'It holds a set of values.';
    default: return 'It holds text.';
  }
}

/** One or two sentences explaining the setting, and where that explanation comes from. */
export function explain(e: Entry): { text: string; source: 'written' | 'android' | 'inferred' } {
  const k = KNOWN[`${e.ns}/${e.key}`];
  if (k) return { text: k[1], source: 'written' };
  const c = controlFor(e);
  if (e.ns === 'config') {
    const [space] = splitFlag(e.key);
    return { text: `A feature flag in the "${space}" group, which Google can change from its servers to turn features on or tune them. ${controlPhrase(c, humanize(splitFlag(e.key)[1]))}`, source: 'inferred' };
  }
  const d = e.cat?.desc ? cleanDescription(e.cat.desc) : '';
  if (d.length >= 25) return { text: d, source: 'android' };
  const lead = e.cat ? 'Android\'s source does not explain this setting.' : 'This setting was added by the phone\'s maker, the carrier or an app; Android does not document it.';
  return { text: `${d ? d + ' ' : ''}${lead} ${controlPhrase(c, humanize(e.key))}`, source: 'inferred' };
}

/** Settings people change most come first in a category. */
export function priority(e: Entry): number {
  if (KNOWN[`${e.ns}/${e.key}`]) return 0;
  if (e.cat && !e.cat.hidden && !e.cat.deprecated) return 1;
  if (e.cat && !e.cat.deprecated) return 2;
  if (!e.cat && e.present) return 3;
  return 4;
}

export const isCommon = (e: Entry) => priority(e) <= 1 && (e.present || !!KNOWN[`${e.ns}/${e.key}`]);
export const known = (e: { ns: Table; key: string }) => !!KNOWN[`${e.ns}/${e.key}`];
