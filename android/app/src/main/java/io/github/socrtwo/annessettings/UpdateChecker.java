package io.github.socrtwo.annessettings;

import android.content.Context;
import android.content.Intent;
import android.app.PendingIntent;
import android.net.Uri;

import androidx.core.app.NotificationCompat;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;

/**
 * Keeps the app and its settings catalog current.
 *  - Catalog: downloads public/catalog.json from the repository (regenerated weekly from the Android
 *    source by .github/workflows/catalog.yml) when it describes more keys or a newer Android version.
 *  - App: compares this version with the newest GitHub release and, in the background, notifies.
 * Nothing is installed silently: the notification opens the release page, where Android's installer
 * asks before replacing the app.
 */
public final class UpdateChecker {
    static final String REPO = "socrtwo/annes-settings";
    static final String CATALOG_URL = "https://raw.githubusercontent.com/" + REPO + "/main/public/catalog.json";
    static final String RELEASES_URL = "https://api.github.com/repos/" + REPO + "/releases/latest";

    private UpdateChecker() {}

    static String fetch(String url) throws Exception {
        HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
        c.setConnectTimeout(15000);
        c.setReadTimeout(30000);
        c.setRequestProperty("Accept", "application/json");
        c.setRequestProperty("User-Agent", "AnnesSettings");
        try {
            int code = c.getResponseCode();
            if (code == 404) return null;
            if (code != 200) throw new IllegalStateException("HTTP " + code + " from " + url);
            try (InputStream in = c.getInputStream()) {
                return Watcher.readText(in);
            }
        } finally {
            c.disconnect();
        }
    }

    public static JSONObject updateCatalog(Context ctx) throws Exception {
        JSONObject result = new JSONObject();
        String text = fetch(CATALOG_URL);
        JSONObject current = Watcher.catalog(ctx);
        if (text == null) return result.put("updated", false).put("reason", "not published yet");
        JSONObject cat = new JSONObject(text);
        if (!"annes-settings-catalog".equals(cat.optString("format")) || cat.optJSONArray("keys") == null)
            throw new IllegalStateException("The downloaded catalog is not in the expected format.");
        int curApi = current == null ? 0 : current.optInt("latestApi"), curCount = current == null ? 0 : current.optInt("count");
        boolean newer = cat.optInt("latestApi") > curApi || cat.optInt("count") != curCount;
        if (newer) Watcher.writeJson(Watcher.catalogFile(ctx), cat);
        return result.put("updated", newer).put("latestApi", cat.optInt("latestApi")).put("count", cat.optInt("count"));
    }

    /** Compares dotted versions; a suffix such as -build.7 is ignored. */
    static int compare(String a, String b) {
        String[] x = a.replaceFirst("^v", "").split("-")[0].split("\\."), y = b.replaceFirst("^v", "").split("-")[0].split("\\.");
        for (int i = 0; i < Math.max(x.length, y.length); i++) {
            int p = i < x.length ? parse(x[i]) : 0, q = i < y.length ? parse(y[i]) : 0;
            if (p != q) return Integer.compare(p, q);
        }
        return 0;
    }

    static int parse(String s) {
        try { return Integer.parseInt(s.replaceAll("\\D", "")); } catch (NumberFormatException e) { return 0; }
    }

    public static JSONObject checkApp(Context ctx, boolean notify) throws Exception {
        String mine = ctx.getPackageManager().getPackageInfo(ctx.getPackageName(), 0).versionName;
        JSONObject r = new JSONObject().put("current", mine);
        String text = fetch(RELEASES_URL);
        if (text == null) return r.put("available", false).put("reason", "no release published yet");
        JSONObject rel = new JSONObject(text);
        String tag = rel.optString("tag_name");
        r.put("latest", tag).put("url", rel.optString("html_url"));
        JSONArray assets = rel.optJSONArray("assets");
        for (int i = 0; assets != null && i < assets.length(); i++) {
            JSONObject a = assets.getJSONObject(i);
            if (a.optString("name").endsWith(".apk")) r.put("apk", a.optString("browser_download_url"));
        }
        boolean available = compare(tag, mine) > 0;
        r.put("available", available);
        if (available && notify) {
            Intent view = new Intent(Intent.ACTION_VIEW, Uri.parse(rel.optString("html_url"))).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            Watcher.post(ctx, Watcher.ID_UPDATE, new NotificationCompat.Builder(ctx, Watcher.CH_UPDATE)
                    .setSmallIcon(R.drawable.ic_stat_settings)
                    .setContentTitle("Anne's Settings " + tag.replaceFirst("^v", "") + " is available")
                    .setContentText("You have " + mine + ". Tap to open the release.")
                    .setContentIntent(PendingIntent.getActivity(ctx, 7, view, PendingIntent.FLAG_IMMUTABLE))
                    .setAutoCancel(true));
        }
        return r;
    }
}
