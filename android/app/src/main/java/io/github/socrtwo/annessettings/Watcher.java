package io.github.socrtwo.annessettings;

import android.Manifest;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.os.Build;

import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;
import androidx.work.ExistingPeriodicWorkPolicy;
import androidx.work.ExistingWorkPolicy;
import androidx.work.OneTimeWorkRequest;
import androidx.work.PeriodicWorkRequest;
import androidx.work.WorkManager;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.TimeUnit;

/**
 * Finds settings that appear or disappear, above all after an Android update.
 *
 * A baseline (files/baseline.json) records which keys each table had, the build fingerprint and the read
 * method. A scan reads the tables again and compares. New keys are added to files/pending.json, which the app
 * shows under Watch ▸ New Settings until the user accepts them, and a notification is posted.
 * Scans run when the app opens, after every restart (BootReceiver), after the app itself is updated, and
 * once a day (WatchWorker).
 */
public final class Watcher {
    public static final String PREFS = "watch";
    static final String CH_NEW = "new_settings";
    static final String CH_VALUES = "value_changes";
    static final String CH_UPDATE = "app_update";
    static final int ID_NEW = 1001, ID_VALUES = 1002, ID_UPDATE = 1003;

    private Watcher() {}

    public static SharedPreferences prefs(Context ctx) {
        return ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    // ---------------------------------------------------------------- files

    static String readText(InputStream in) throws Exception {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        byte[] buf = new byte[65536];
        int n;
        while ((n = in.read(buf)) > 0) out.write(buf, 0, n);
        return out.toString("UTF-8");
    }

    static JSONObject readJson(File f) {
        if (!f.isFile()) return null;
        try (InputStream in = new FileInputStream(f)) {
            return new JSONObject(readText(in));
        } catch (Exception e) {
            return null;
        }
    }

    static void writeJson(File f, JSONObject o) throws Exception {
        File tmp = new File(f.getPath() + ".tmp");
        try (FileOutputStream out = new FileOutputStream(tmp)) {
            out.write(o.toString().getBytes(StandardCharsets.UTF_8));
        }
        if (!tmp.renameTo(f)) throw new IllegalStateException("could not write " + f.getName());
    }

    static File baselineFile(Context c) { return new File(c.getFilesDir(), "baseline.json"); }
    static File pendingFile(Context c) { return new File(c.getFilesDir(), "pending.json"); }
    public static File catalogFile(Context c) { return new File(c.getFilesDir(), "catalog.json"); }

    /** The downloaded catalog if there is one, otherwise the one packaged with the app. */
    public static JSONObject catalog(Context ctx) {
        JSONObject downloaded = readJson(catalogFile(ctx));
        JSONObject bundled = null;
        try (InputStream in = ctx.getAssets().open("public/catalog.json")) {
            bundled = new JSONObject(readText(in));
        } catch (Exception ignored) {
        }
        if (downloaded == null) return bundled;
        if (bundled == null) return downloaded;
        return downloaded.optInt("latestApi") >= bundled.optInt("latestApi") && downloaded.optInt("count") >= bundled.optInt("count") ? downloaded : bundled;
    }

    static Map<String, List<String>> catalogKeys(JSONObject cat) {
        Map<String, List<String>> m = new HashMap<>();
        for (String t : SettingsAccess.TABLES) m.put(t, new ArrayList<>());
        if (cat == null) return m;
        JSONArray keys = cat.optJSONArray("keys");
        if (keys == null) return m;
        for (int i = 0; i < keys.length(); i++) {
            JSONObject k = keys.optJSONObject(i);
            if (k == null || k.has("removedAfter")) continue;
            List<String> l = m.get(k.optString("ns"));
            if (l != null) l.add(k.optString("key"));
        }
        return m;
    }

    // ---------------------------------------------------------------- scan

    public static synchronized JSONObject scan(Context ctx, boolean notify) throws Exception {
        SharedPreferences p = prefs(ctx);
        JSONObject cat = catalog(ctx);
        Map<String, List<String>> probe = catalogKeys(cat);
        boolean shell = p.getBoolean("useShell", true);

        JSONObject now = new JSONObject();
        JSONObject nowKeys = new JSONObject();
        JSONObject nowValues = new JSONObject();
        String method = "shell";
        for (String t : SettingsAccess.TABLES) {
            SettingsAccess.Listing l = SettingsAccess.list(ctx, t, probe.get(t), shell);
            if (SettingsAccess.rank(l.method) < SettingsAccess.rank(method)) method = l.method;
            JSONArray arr = new JSONArray();
            JSONObject vals = new JSONObject();
            for (Map.Entry<String, String> e : l.values.entrySet()) {
                arr.put(e.getKey());
                vals.put(e.getKey(), e.getValue() == null ? JSONObject.NULL : e.getValue());
            }
            nowKeys.put(t, arr);
            nowValues.put(t, vals);
        }
        now.put("fingerprint", Build.FINGERPRINT);
        now.put("sdk", Build.VERSION.SDK_INT);
        now.put("release", Build.VERSION.RELEASE);
        now.put("patch", Build.VERSION.SECURITY_PATCH);
        now.put("method", method);
        now.put("time", System.currentTimeMillis());
        now.put("keys", nowKeys);

        JSONObject base = readJson(baselineFile(ctx));
        JSONObject result = new JSONObject();
        result.put("method", method);
        result.put("fingerprint", Build.FINGERPRINT);
        p.edit().putLong("lastScan", System.currentTimeMillis()).apply();

        if (base == null) {
            now.put("favorites", favoriteValues(p, nowValues));
            writeJson(baselineFile(ctx), now);
            result.put("baselineCreated", true);
            result.put("added", new JSONArray());
            result.put("removed", new JSONArray());
            return result;
        }

        boolean osChanged = !Build.FINGERPRINT.equals(base.optString("fingerprint"));
        int baseRank = SettingsAccess.rank(base.optString("method"));
        int nowRank = SettingsAccess.rank(method);
        JSONObject baseKeys = base.optJSONObject("keys");

        JSONArray added = new JSONArray();
        JSONArray removed = new JSONArray();
        boolean silentRebase = nowRank > baseRank && !osChanged; // a stronger read method sees more keys; that is not news
        for (String t : SettingsAccess.TABLES) {
            Set<String> before = toSet(baseKeys == null ? null : baseKeys.optJSONArray(t));
            Set<String> after = toSet(nowKeys.optJSONArray(t));
            if (!silentRebase) {
                for (String k : after) if (!before.contains(k)) {
                    JSONObject o = new JSONObject();
                    o.put("ns", t);
                    o.put("key", k);
                    Object v = nowValues.getJSONObject(t).opt(k);
                    o.put("value", v == null ? JSONObject.NULL : v);
                    added.put(o);
                }
            }
            if (nowRank >= baseRank) {
                for (String k : before) if (!after.contains(k)) {
                    JSONObject o = new JSONObject();
                    o.put("ns", t);
                    o.put("key", k);
                    removed.put(o);
                }
            }
        }

        // keys the Android source says this version added, whether or not this app can read them
        JSONArray documented = new JSONArray();
        int oldSdk = base.optInt("sdk", Build.VERSION.SDK_INT);
        if (cat != null && Build.VERSION.SDK_INT > oldSdk) {
            JSONArray keys = cat.optJSONArray("keys");
            for (int i = 0; keys != null && i < keys.length(); i++) {
                JSONObject k = keys.getJSONObject(i);
                int since = k.optInt("since");
                if (since > oldSdk && since <= Build.VERSION.SDK_INT) documented.put(new JSONObject().put("ns", k.optString("ns")).put("key", k.optString("key")));
            }
        }

        // favorites whose value changed since the last scan
        JSONObject oldFav = base.optJSONObject("favorites");
        JSONObject newFav = favoriteValues(p, nowValues);
        JSONArray favChanged = new JSONArray();
        if (oldFav != null) {
            JSONArray names = newFav.names();
            for (int i = 0; names != null && i < names.length(); i++) {
                String id = names.getString(i);
                if (!oldFav.has(id)) continue;
                String a = String.valueOf(oldFav.opt(id)), b = String.valueOf(newFav.opt(id));
                if (!a.equals(b)) favChanged.put(new JSONObject().put("id", id).put("from", oldFav.opt(id)).put("to", newFav.opt(id)));
            }
        }

        // merge into pending
        if (added.length() > 0 || removed.length() > 0 || documented.length() > 0) {
            JSONObject pending = readJson(pendingFile(ctx));
            if (pending == null) {
                pending = new JSONObject();
                pending.put("fromFingerprint", base.optString("fingerprint"));
                pending.put("fromSdk", oldSdk);
                pending.put("fromRelease", base.optString("release"));
                pending.put("added", new JSONArray());
                pending.put("removed", new JSONArray());
                pending.put("documented", new JSONArray());
            }
            pending.put("toFingerprint", Build.FINGERPRINT);
            pending.put("toSdk", Build.VERSION.SDK_INT);
            pending.put("toRelease", Build.VERSION.RELEASE);
            pending.put("osChanged", pending.optBoolean("osChanged") || osChanged);
            pending.put("time", System.currentTimeMillis());
            appendUnique(pending.getJSONArray("added"), added);
            appendUnique(pending.getJSONArray("removed"), removed);
            appendUnique(pending.getJSONArray("documented"), documented);
            writeJson(pendingFile(ctx), pending);
        }

        // the new baseline: if this read was weaker, keep the keys it could not see
        if (nowRank < baseRank && baseKeys != null) {
            for (String t : SettingsAccess.TABLES) {
                Set<String> merged = toSet(baseKeys.optJSONArray(t));
                merged.addAll(toSet(nowKeys.optJSONArray(t)));
                nowKeys.put(t, new JSONArray(merged));
            }
            now.put("method", base.optString("method"));
        }
        now.put("favorites", newFav);
        writeJson(baselineFile(ctx), now);

        result.put("osChanged", osChanged);
        result.put("added", added);
        result.put("removed", removed);
        result.put("documented", documented);
        result.put("favoritesChanged", favChanged);

        if (notify) {
            if (added.length() > 0 || documented.length() > 0) notifyNew(ctx, added, documented, osChanged);
            if (favChanged.length() > 0 && p.getBoolean("notifyValues", false)) notifyValues(ctx, favChanged);
        }
        return result;
    }

    static Set<String> toSet(JSONArray a) {
        Set<String> s = new HashSet<>();
        for (int i = 0; a != null && i < a.length(); i++) s.add(a.optString(i));
        return s;
    }

    static void appendUnique(JSONArray into, JSONArray add) throws Exception {
        Set<String> seen = new HashSet<>();
        for (int i = 0; i < into.length(); i++) {
            JSONObject o = into.getJSONObject(i);
            seen.add(o.optString("ns") + "/" + o.optString("key"));
        }
        for (int i = 0; i < add.length(); i++) {
            JSONObject o = add.getJSONObject(i);
            if (seen.add(o.optString("ns") + "/" + o.optString("key"))) into.put(o);
        }
    }

    static JSONObject favoriteValues(SharedPreferences p, JSONObject values) throws Exception {
        JSONObject out = new JSONObject();
        JSONArray fav = new JSONArray(p.getString("favorites", "[]"));
        for (int i = 0; i < fav.length(); i++) {
            String id = fav.optString(i);
            int slash = id.indexOf('/');
            if (slash < 0) continue;
            JSONObject t = values.optJSONObject(id.substring(0, slash));
            if (t == null) continue;
            Object v = t.opt(id.substring(slash + 1));
            out.put(id, v == null ? JSONObject.NULL : v);
        }
        return out;
    }

    public static JSONObject pending(Context ctx) {
        return readJson(pendingFile(ctx));
    }

    public static JSONObject baselineInfo(Context ctx) throws Exception {
        JSONObject b = readJson(baselineFile(ctx));
        if (b == null) return null;
        JSONObject o = new JSONObject();
        for (String f : new String[]{"fingerprint", "sdk", "release", "patch", "method", "time"}) o.put(f, b.opt(f));
        int count = 0;
        JSONObject keys = b.optJSONObject("keys");
        for (String t : SettingsAccess.TABLES) count += keys == null || keys.optJSONArray(t) == null ? 0 : keys.optJSONArray(t).length();
        o.put("count", count);
        return o;
    }

    /** Clears New Settings and records the device as it is now. */
    public static void acknowledge(Context ctx) throws Exception {
        //noinspection ResultOfMethodCallIgnored
        pendingFile(ctx).delete();
        //noinspection ResultOfMethodCallIgnored
        baselineFile(ctx).delete();
        scan(ctx, false);
        NotificationManagerCompat.from(ctx).cancel(ID_NEW);
    }

    // ---------------------------------------------------------------- scheduling

    public static void schedule(Context ctx) {
        WorkManager wm = WorkManager.getInstance(ctx);
        if (!prefs(ctx).getBoolean("background", true)) {
            wm.cancelUniqueWork("daily-scan");
            return;
        }
        PeriodicWorkRequest req = new PeriodicWorkRequest.Builder(WatchWorker.class, 24, TimeUnit.HOURS).build();
        wm.enqueueUniquePeriodicWork("daily-scan", ExistingPeriodicWorkPolicy.KEEP, req);
    }

    public static void scanSoon(Context ctx) {
        WorkManager.getInstance(ctx).enqueueUniqueWork("scan-now", ExistingWorkPolicy.REPLACE,
                new OneTimeWorkRequest.Builder(WatchWorker.class).build());
    }

    // ---------------------------------------------------------------- notifications

    static void channels(Context ctx) {
        if (Build.VERSION.SDK_INT < 26) return;
        NotificationManager nm = ctx.getSystemService(NotificationManager.class);
        nm.createNotificationChannel(new NotificationChannel(CH_NEW, "New settings", NotificationManager.IMPORTANCE_DEFAULT));
        nm.createNotificationChannel(new NotificationChannel(CH_VALUES, "Favorite setting changes", NotificationManager.IMPORTANCE_LOW));
        nm.createNotificationChannel(new NotificationChannel(CH_UPDATE, "App and catalog updates", NotificationManager.IMPORTANCE_LOW));
    }

    static boolean mayNotify(Context ctx) {
        return Build.VERSION.SDK_INT < 33 || ctx.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED;
    }

    static PendingIntent openApp(Context ctx, String view) {
        Intent i = new Intent(ctx, MainActivity.class).setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP).putExtra("annesView", view);
        return PendingIntent.getActivity(ctx, view.hashCode(), i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    @SuppressWarnings("MissingPermission")
    static void post(Context ctx, int id, NotificationCompat.Builder b) {
        if (!mayNotify(ctx)) return;
        channels(ctx);
        NotificationManagerCompat.from(ctx).notify(id, b.build());
    }

    static void notifyNew(Context ctx, JSONArray added, JSONArray documented, boolean osChanged) throws Exception {
        int n = added.length() > 0 ? added.length() : documented.length();
        String title = osChanged
                ? "Android " + Build.VERSION.RELEASE + " brought " + n + " new setting" + (n == 1 ? "" : "s")
                : n + " new setting" + (n == 1 ? "" : "s") + " appeared";
        StringBuilder text = new StringBuilder();
        JSONArray list = added.length() > 0 ? added : documented;
        for (int i = 0; i < Math.min(list.length(), 6); i++) {
            if (i > 0) text.append(", ");
            text.append(list.getJSONObject(i).optString("key"));
        }
        if (list.length() > 6) text.append(" and ").append(list.length() - 6).append(" more");
        post(ctx, ID_NEW, new NotificationCompat.Builder(ctx, CH_NEW)
                .setSmallIcon(R.drawable.ic_stat_settings)
                .setContentTitle(title)
                .setContentText(text)
                .setStyle(new NotificationCompat.BigTextStyle().bigText(text))
                .setContentIntent(openApp(ctx, "newSettings"))
                .setAutoCancel(true));
    }

    static void notifyValues(Context ctx, JSONArray changed) throws Exception {
        StringBuilder text = new StringBuilder();
        for (int i = 0; i < changed.length(); i++) {
            JSONObject c = changed.getJSONObject(i);
            if (i > 0) text.append('\n');
            text.append(c.optString("id")).append(": ").append(c.opt("from")).append(" → ").append(c.opt("to"));
        }
        post(ctx, ID_VALUES, new NotificationCompat.Builder(ctx, CH_VALUES)
                .setSmallIcon(R.drawable.ic_stat_settings)
                .setContentTitle(changed.length() == 1 ? "A favorite setting changed" : changed.length() + " favorite settings changed")
                .setContentText(text)
                .setStyle(new NotificationCompat.BigTextStyle().bigText(text))
                .setContentIntent(openApp(ctx, "favorites"))
                .setAutoCancel(true));
    }
}
