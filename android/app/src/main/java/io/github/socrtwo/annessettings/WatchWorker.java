package io.github.socrtwo.annessettings;

import android.content.Context;

import androidx.annotation.NonNull;
import androidx.work.Worker;
import androidx.work.WorkerParameters;

/** The background check: new settings, favorite values, and (if allowed) app and catalog updates. */
public class WatchWorker extends Worker {
    public WatchWorker(@NonNull Context context, @NonNull WorkerParameters params) {
        super(context, params);
    }

    @NonNull
    @Override
    public Result doWork() {
        Context ctx = getApplicationContext();
        boolean auto = Watcher.prefs(ctx).getBoolean("autoUpdate", false);
        if (auto) {
            try { UpdateChecker.updateCatalog(ctx); } catch (Exception ignored) { }
        }
        try {
            Watcher.scan(ctx, true);
        } catch (Exception e) {
            return Result.retry();
        }
        if (auto) {
            try { UpdateChecker.checkApp(ctx, true); } catch (Exception ignored) { }
        }
        return Result.success();
    }
}
