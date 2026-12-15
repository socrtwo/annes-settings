package io.github.socrtwo.annessettings;

import android.Manifest;
import android.content.ContentResolver;
import android.content.Context;
import android.content.pm.PackageManager;
import android.database.Cursor;
import android.net.Uri;
import android.provider.Settings;

import java.util.ArrayList;
import java.util.Collection;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * Reads and writes the three tables of Android's settings provider.
 *
 * Reading uses the strongest method available:
 *   shell    – "settings list" through Shizuku: every key, hidden or not.
 *   provider – a query of the whole table through the content resolver: what Android lets an app see.
 *   probe    – each documented key read one by one (used for keys the query did not return).
 * On Android 12 and later, apps cannot read hidden keys that are not marked @Readable; those are reported
 * as unreadable rather than missing.
 *
 * Writing: Settings.System needs "Modify system settings" and accepts only public keys; Settings.Secure and
 * Settings.Global need WRITE_SECURE_SETTINGS (granted once with adb or Shizuku). With Shizuku, writes go
 * through "settings put", which also creates and deletes keys.
 */
public final class SettingsAccess {
    public static final String[] TABLES = {"system", "secure", "global"};

    private SettingsAccess() {}

    public static Uri uri(String table) {
        switch (table) {
            case "system": return Settings.System.CONTENT_URI;
            case "secure": return Settings.Secure.CONTENT_URI;
            case "global": return Settings.Global.CONTENT_URI;
            default: throw new IllegalArgumentException("Unknown settings table: " + table);
        }
    }

    public static String tableOf(Uri uri) {
        List<String> seg = uri.getPathSegments();
        return seg.isEmpty() ? null : seg.get(0);
    }

    public static final class Listing {
        public final Map<String, String> values = new LinkedHashMap<>();
        public final List<String> unreadable = new ArrayList<>();
        public String method = "probe";
    }

    public static int rank(String method) {
        return "shell".equals(method) ? 2 : "provider".equals(method) ? 1 : 0;
    }

    /** Parses the output of "settings list". */
    static void parseList(String out, Map<String, String> into) {
        for (String line : out.split("\n")) {
            if (line.isEmpty()) continue;
            int eq = line.indexOf('=');
            if (eq <= 0) continue;
            String value = line.substring(eq + 1);
            into.put(line.substring(0, eq), "null".equals(value) ? null : value);
        }
    }

    public static final String CONFIG = "config";

    /** Device config flags ("namespace/flag"), which only the shell can read or write. */
    static Listing listConfig(Context ctx) {
        Listing r = new Listing();
        ShellClient shell = ShellClient.get(ctx);
        if (!shell.granted()) { r.method = "unavailable"; return r; }
        try {
            ShellClient.Result res = shell.exec("device_config", "list");
            if (res.code == 0) { parseList(res.output, r.values); r.method = "shell"; }
            else r.method = "unavailable";
        } catch (Exception e) {
            r.method = "unavailable";
        }
        return r;
    }

    static String[] splitFlag(String key) {
        int slash = key.indexOf('/');
        if (slash <= 0 || slash == key.length() - 1) throw new IllegalArgumentException("A device config flag is namespace/flag, for example runtime_native/usap_pool_enabled.");
        return new String[]{key.substring(0, slash), key.substring(slash + 1)};
    }

    public static Listing list(Context ctx, String table, Collection<String> probeKeys, boolean useShell) {
        if (CONFIG.equals(table)) return listConfig(ctx);
        Listing r = new Listing();
        if (useShell) {
            ShellClient shell = ShellClient.get(ctx);
            if (shell.granted()) {
                try {
                    ShellClient.Result res = shell.exec("settings", "list", table);
                    if (res.code == 0) {
                        parseList(res.output, r.values);
                        r.method = "shell";
                        return r;
                    }
                } catch (Exception ignored) {
                    // fall back to what the app can read itself
                }
            }
        }
        ContentResolver cr = ctx.getContentResolver();
        try (Cursor c = cr.query(uri(table), new String[]{"name", "value"}, null, null, null)) {
            if (c != null) {
                int ni = c.getColumnIndex("name"), vi = c.getColumnIndex("value");
                while (c.moveToNext()) {
                    String n = ni >= 0 ? c.getString(ni) : null;
                    if (n != null) r.values.put(n, vi >= 0 ? c.getString(vi) : null);
                }
                if (!r.values.isEmpty()) r.method = "provider";
            }
        } catch (Exception ignored) {
            // some versions refuse whole-table queries; probing below still works
        }
        if (probeKeys != null) {
            for (String k : probeKeys) {
                if (r.values.containsKey(k)) continue;
                try {
                    String v = get(ctx, table, k);
                    if (v != null) r.values.put(k, v);
                } catch (SecurityException se) {
                    r.unreadable.add(k);
                } catch (Exception ignored) {
                }
            }
        }
        return r;
    }

    public static String get(Context ctx, String table, String key) {
        if (CONFIG.equals(table)) {
            String[] f = splitFlag(key);
            try {
                ShellClient.Result res = ShellClient.get(ctx).exec("device_config", "get", f[0], f[1]);
                String v = res.output.trim();
                return res.code != 0 || "null".equals(v) ? null : v;
            } catch (SecurityException e) {
                throw e;
            } catch (Exception e) {
                throw new SecurityException("Device config flags need Shizuku.");
            }
        }
        ContentResolver cr = ctx.getContentResolver();
        switch (table) {
            case "system": return Settings.System.getString(cr, key);
            case "secure": return Settings.Secure.getString(cr, key);
            case "global": return Settings.Global.getString(cr, key);
            default: throw new IllegalArgumentException("Unknown settings table: " + table);
        }
    }

    public static boolean canWriteSystem(Context ctx) {
        return Settings.System.canWrite(ctx);
    }

    public static boolean hasWriteSecure(Context ctx) {
        return ctx.checkSelfPermission(Manifest.permission.WRITE_SECURE_SETTINGS) == PackageManager.PERMISSION_GRANTED;
    }

    /**
     * Writes a value (null deletes the key when the shell is available). Returns the method used.
     * Throws SecurityException with a plain explanation when access is missing.
     */
    public static String put(Context ctx, String table, String key, String value, boolean preferShell) throws Exception {
        ShellClient shell = ShellClient.get(ctx);
        if (CONFIG.equals(table)) {
            if (!shell.granted()) throw new SecurityException("Device config flags can be changed only through Shizuku.");
            String[] f = splitFlag(key);
            ShellClient.Result res = value == null
                    ? shell.exec("device_config", "delete", f[0], f[1])
                    : shell.exec("device_config", "put", f[0], f[1], value);
            if (res.code != 0) throw new IllegalStateException(res.output.trim().isEmpty() ? "device_config exited with " + res.code : res.output.trim());
            return "shell";
        }
        uri(table);
        if (preferShell && shell.granted()) {
            ShellClient.Result res = value == null
                    ? shell.exec("settings", "delete", table, key)
                    : shell.exec("settings", "put", table, key, value);
            if (res.code != 0) throw new IllegalStateException(res.output.trim().isEmpty() ? "settings exited with " + res.code : res.output.trim());
            return "shell";
        }
        ContentResolver cr = ctx.getContentResolver();
        if (value == null) {
            if (!"system".equals(table) && !hasWriteSecure(ctx))
                throw new SecurityException("Deleting a key needs Shizuku, or WRITE_SECURE_SETTINGS granted with adb.");
            int n = cr.delete(uri(table), "name=?", new String[]{key});
            if (n == 0) throw new IllegalStateException("Android did not delete " + key + ". Use Shizuku to delete keys.");
            return "provider";
        }
        boolean ok;
        switch (table) {
            case "system":
                if (!canWriteSystem(ctx))
                    throw new SecurityException("Allow \"Modify system settings\" for Anne's Settings first (Access ▸ Allow Modify System Settings).");
                try {
                    ok = Settings.System.putString(cr, key, value);
                } catch (IllegalArgumentException e) {
                    throw new SecurityException("Android lets apps change only public System keys; " + key + " is hidden. Use Shizuku to change it.");
                }
                break;
            case "secure":
                if (!hasWriteSecure(ctx)) throw new SecurityException(secureHelp());
                ok = Settings.Secure.putString(cr, key, value);
                break;
            default:
                if (!hasWriteSecure(ctx)) throw new SecurityException(secureHelp());
                ok = Settings.Global.putString(cr, key, value);
        }
        if (!ok) throw new IllegalStateException("Android refused to write " + key + ".");
        return "provider";
    }

    /** "none", "persistent" or "until_reboot": whether the server may overwrite device config changes. */
    public static String configSync(Context ctx) {
        try {
            ShellClient.Result r = ShellClient.get(ctx).exec("device_config", "get_sync_disabled_for_tests");
            return r.code == 0 ? r.output.trim() : "unknown";
        } catch (Exception e) {
            return "unknown";
        }
    }

    public static void setConfigSync(Context ctx, String mode) throws Exception {
        if (!mode.matches("none|persistent|until_reboot")) throw new IllegalArgumentException("Unknown mode " + mode);
        ShellClient.Result r = ShellClient.get(ctx).exec("device_config", "set_sync_disabled_for_tests", mode);
        if (r.code != 0) throw new IllegalStateException(r.output.trim());
    }

    static String secureHelp() {
        return "Changing Secure and Global settings needs WRITE_SECURE_SETTINGS. Grant it once with Access ▸ Grant Secure Access with ADB, or use Shizuku.";
    }
}
