package io.github.socrtwo.annessettings;

import android.Manifest;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageInfo;
import android.database.ContentObserver;
import android.net.Uri;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.provider.Settings;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;

import org.json.JSONObject;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

import rikka.shizuku.Shizuku;

/** The bridge between the web interface and Android's settings provider. */
@CapacitorPlugin(
        name = "AnnesSettings",
        permissions = {@Permission(alias = "notifications", strings = {Manifest.permission.POST_NOTIFICATIONS})}
)
public class SettingsPlugin extends Plugin {
    static volatile String pendingView;
    private static SettingsPlugin current;

    private final ExecutorService worker = Executors.newSingleThreadExecutor();
    private ContentObserver observer;
    private final Shizuku.OnRequestPermissionResultListener shizukuListener = (code, result) -> {
        JSObject o = new JSObject();
        o.put("granted", result == android.content.pm.PackageManager.PERMISSION_GRANTED);
        notifyListeners("shizukuPermission", o);
    };

    @Override
    public void load() {
        current = this;
        try { Shizuku.addRequestPermissionResultListener(shizukuListener); } catch (Throwable ignored) { }
        Watcher.schedule(getContext());
    }

    @Override
    protected void handleOnDestroy() {
        try { Shizuku.removeRequestPermissionResultListener(shizukuListener); } catch (Throwable ignored) { }
        stopObserver();
        worker.shutdown();
        if (current == this) current = null;
    }

    static void openView(String view) {
        SettingsPlugin p = current;
        if (p == null) { pendingView = view; return; }
        JSObject o = new JSObject();
        o.put("view", view);
        p.notifyListeners("openView", o, true);
    }

    private interface Job { void run(PluginCall call) throws Exception; }

    private void async(PluginCall call, Job job) {
        worker.execute(() -> {
            try {
                job.run(call);
            } catch (SecurityException e) {
                call.reject(e.getMessage(), "ACCESS");
            } catch (Exception e) {
                call.reject(e.getMessage() == null ? e.toString() : e.getMessage(), "FAILED");
            }
        });
    }

    private static JSObject toJS(JSONObject o) throws Exception {
        return o == null ? null : new JSObject(o.toString());
    }

    // ---------------------------------------------------------------- device and access

    @PluginMethod
    public void getInfo(PluginCall call) {
        async(call, c -> {
            JSObject o = new JSObject();
            PackageInfo pi = getContext().getPackageManager().getPackageInfo(getContext().getPackageName(), 0);
            o.put("appVersion", pi.versionName);
            o.put("packageName", getContext().getPackageName());
            o.put("sdk", Build.VERSION.SDK_INT);
            o.put("release", Build.VERSION.RELEASE);
            o.put("securityPatch", Build.VERSION.SECURITY_PATCH);
            o.put("fingerprint", Build.FINGERPRINT);
            o.put("manufacturer", Build.MANUFACTURER);
            o.put("model", Build.MODEL);
            o.put("device", Build.DEVICE);
            o.put("pendingView", pendingView);
            pendingView = null;
            o.put("access", access());
            c.resolve(o);
        });
    }

    private JSObject access() {
        ShellClient shell = ShellClient.get(getContext());
        JSObject a = new JSObject();
        a.put("writeSystem", SettingsAccess.canWriteSystem(getContext()));
        a.put("writeSecure", SettingsAccess.hasWriteSecure(getContext()));
        a.put("shizukuRunning", shell.available());
        a.put("shizukuGranted", shell.granted());
        a.put("useShell", Watcher.prefs(getContext()).getBoolean("useShell", true));
        a.put("notifications", Watcher.mayNotify(getContext()));
        return a;
    }

    @PluginMethod
    public void getAccess(PluginCall call) {
        async(call, c -> c.resolve(access()));
    }

    @PluginMethod
    public void openWriteSettings(PluginCall call) {
        Intent i = new Intent(Settings.ACTION_MANAGE_WRITE_SETTINGS, Uri.parse("package:" + getContext().getPackageName()));
        startOrReject(call, i);
    }

    @PluginMethod
    public void openSystemScreen(PluginCall call) {
        String which = call.getString("screen", "settings");
        String action;
        switch (which) {
            case "developer": action = Settings.ACTION_APPLICATION_DEVELOPMENT_SETTINGS; break;
            case "notifications":
                Intent n = new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, getContext().getPackageName());
                startOrReject(call, n);
                return;
            case "wireless-debugging": action = "android.settings.WIRELESS_DEBUGGING_SETTINGS"; break;
            default: action = Settings.ACTION_SETTINGS;
        }
        startOrReject(call, new Intent(action));
    }

    @PluginMethod
    public void openUrl(PluginCall call) {
        startOrReject(call, new Intent(Intent.ACTION_VIEW, Uri.parse(call.getString("url", ""))));
    }

    private void startOrReject(PluginCall call, Intent i) {
        try {
            i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(i);
            call.resolve();
        } catch (ActivityNotFoundException e) {
            call.reject("This device has no screen for that.", "UNAVAILABLE");
        }
    }

    @PluginMethod
    public void requestShizuku(PluginCall call) {
        ShellClient shell = ShellClient.get(getContext());
        if (!shell.available()) {
            call.reject("Shizuku is not installed or not running. Install Shizuku, start it with wireless debugging, then try again.", "UNAVAILABLE");
            return;
        }
        if (shell.granted()) {
            JSObject o = new JSObject();
            o.put("granted", true);
            call.resolve(o);
            return;
        }
        try {
            shell.requestPermission();
        } catch (Throwable t) {
            call.reject(t.toString(), "FAILED");
            return;
        }
        JSObject o = new JSObject();
        o.put("granted", false);
        o.put("asked", true);
        call.resolve(o);
    }

    /** Uses Shizuku once to grant WRITE_SECURE_SETTINGS, so later writes work without it. */
    @PluginMethod
    public void grantSecureWithShizuku(PluginCall call) {
        async(call, c -> {
            ShellClient.Result r = ShellClient.get(getContext()).exec("pm", "grant", getContext().getPackageName(), Manifest.permission.WRITE_SECURE_SETTINGS);
            if (r.code != 0) throw new IllegalStateException(r.output.trim());
            c.resolve(access());
        });
    }

    @PluginMethod
    public void getConfigSync(PluginCall call) {
        async(call, c -> {
            JSObject o = new JSObject();
            o.put("mode", ShellClient.get(getContext()).granted() ? SettingsAccess.configSync(getContext()) : "unknown");
            c.resolve(o);
        });
    }

    @PluginMethod
    public void setConfigSync(PluginCall call) {
        async(call, c -> {
            SettingsAccess.setConfigSync(getContext(), c.getString("mode", "none"));
            c.resolve();
        });
    }

    @PluginMethod
    public void setUseShell(PluginCall call) {
        Watcher.prefs(getContext()).edit().putBoolean("useShell", call.getBoolean("value", true)).apply();
        call.resolve();
    }

    // ---------------------------------------------------------------- read and write

    @PluginMethod
    public void list(PluginCall call) {
        async(call, c -> {
            String table = c.getString("ns", "system");
            List<String> probe = new ArrayList<>();
            JSArray keys = c.getArray("probe");
            if (keys != null) for (int i = 0; i < keys.length(); i++) probe.add(keys.getString(i));
            boolean useShell = Watcher.prefs(getContext()).getBoolean("useShell", true);
            SettingsAccess.Listing l = SettingsAccess.list(getContext(), table, probe, useShell);
            JSObject values = new JSObject();
            for (Map.Entry<String, String> e : l.values.entrySet()) values.put(e.getKey(), e.getValue() == null ? JSONObject.NULL : e.getValue());
            JSObject o = new JSObject();
            o.put("ns", table);
            o.put("method", l.method);
            o.put("values", values);
            o.put("unreadable", new JSArray(l.unreadable));
            c.resolve(o);
        });
    }

    @PluginMethod
    public void get(PluginCall call) {
        async(call, c -> {
            JSObject o = new JSObject();
            String v = SettingsAccess.get(getContext(), c.getString("ns"), c.getString("key"));
            o.put("value", v == null ? JSONObject.NULL : v);
            c.resolve(o);
        });
    }

    /** value null deletes the key. Resolves with the value before the change and the method used. */
    @PluginMethod
    public void put(PluginCall call) {
        async(call, c -> {
            String table = c.getString("ns");
            String key = c.getString("key");
            Object raw = c.getData().opt("value");
            String value = raw == null || raw == JSONObject.NULL ? null : String.valueOf(raw);
            if (key == null || key.isEmpty()) throw new IllegalArgumentException("No key given.");
            String before = null;
            try { before = SettingsAccess.get(getContext(), table, key); } catch (Exception ignored) { }
            String method = SettingsAccess.put(getContext(), table, key, value, Watcher.prefs(getContext()).getBoolean("useShell", true));
            String after = null;
            try { after = SettingsAccess.get(getContext(), table, key); } catch (Exception ignored) { }
            JSObject o = new JSObject();
            o.put("before", before == null ? JSONObject.NULL : before);
            o.put("after", after == null ? JSONObject.NULL : after);
            o.put("method", method);
            c.resolve(o);
        });
    }

    // ---------------------------------------------------------------- watch

    @PluginMethod
    public void scan(PluginCall call) {
        async(call, c -> c.resolve(toJS(Watcher.scan(getContext(), c.getBoolean("notify", false)))));
    }

    @PluginMethod
    public void getWatch(PluginCall call) {
        async(call, c -> {
            SharedPreferences p = Watcher.prefs(getContext());
            JSObject o = new JSObject();
            o.put("baseline", toJS(Watcher.baselineInfo(getContext())));
            o.put("pending", toJS(Watcher.pending(getContext())));
            o.put("background", p.getBoolean("background", true));
            o.put("notifyValues", p.getBoolean("notifyValues", false));
            o.put("autoUpdate", p.getBoolean("autoUpdate", false));
            o.put("lastScan", p.getLong("lastScan", 0));
            c.resolve(o);
        });
    }

    @PluginMethod
    public void setWatchOptions(PluginCall call) {
        SharedPreferences.Editor e = Watcher.prefs(getContext()).edit();
        for (String k : new String[]{"background", "notifyValues", "autoUpdate"}) {
            Boolean v = call.getBoolean(k);
            if (v != null) e.putBoolean(k, v);
        }
        e.apply();
        Watcher.schedule(getContext());
        call.resolve();
    }

    @PluginMethod
    public void setFavorites(PluginCall call) {
        JSArray ids = call.getArray("ids", new JSArray());
        Watcher.prefs(getContext()).edit().putString("favorites", ids.toString()).apply();
        call.resolve();
    }

    @PluginMethod
    public void acknowledge(PluginCall call) {
        async(call, c -> {
            Watcher.acknowledge(getContext());
            c.resolve();
        });
    }

    @PluginMethod
    public void startObserving(PluginCall call) {
        new Handler(Looper.getMainLooper()).post(() -> {
            stopObserver();
            observer = new ContentObserver(new Handler(Looper.getMainLooper())) {
                @Override
                public void onChange(boolean selfChange, Uri uri) {
                    if (uri == null) return;
                    JSObject o = new JSObject();
                    o.put("ns", SettingsAccess.tableOf(uri));
                    o.put("key", uri.getLastPathSegment());
                    o.put("uri", uri.toString());
                    notifyListeners("settingChanged", o);
                }
            };
            for (String t : SettingsAccess.TABLES)
                getContext().getContentResolver().registerContentObserver(SettingsAccess.uri(t), true, observer);
            call.resolve();
        });
    }

    @PluginMethod
    public void stopObserving(PluginCall call) {
        new Handler(Looper.getMainLooper()).post(() -> {
            stopObserver();
            call.resolve();
        });
    }

    private void stopObserver() {
        if (observer != null) {
            try { getContext().getContentResolver().unregisterContentObserver(observer); } catch (Exception ignored) { }
            observer = null;
        }
    }

    // ---------------------------------------------------------------- updates

    @PluginMethod
    public void checkAppUpdate(PluginCall call) {
        async(call, c -> c.resolve(toJS(UpdateChecker.checkApp(getContext(), false))));
    }

    @PluginMethod
    public void updateCatalog(PluginCall call) {
        async(call, c -> c.resolve(toJS(UpdateChecker.updateCatalog(getContext()))));
    }

    /** The downloaded catalog if it is newer than the one in the app, else null. */
    @PluginMethod
    public void getDownloadedCatalog(PluginCall call) {
        async(call, c -> {
            JSObject o = new JSObject();
            JSONObject cat = Watcher.readJson(Watcher.catalogFile(getContext()));
            o.put("catalog", cat == null ? JSONObject.NULL : new JSONObject(cat.toString()));
            c.resolve(o);
        });
    }
}
