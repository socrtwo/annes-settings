package io.github.socrtwo.annessettings;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/**
 * After a restart (an Android update always ends with one) and after Anne's Settings itself is updated,
 * queue a scan and make sure the daily check is scheduled.
 */
public class BootReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context context, Intent intent) {
        String a = intent.getAction();
        if (Intent.ACTION_BOOT_COMPLETED.equals(a) || Intent.ACTION_MY_PACKAGE_REPLACED.equals(a)) {
            if (!Watcher.prefs(context).getBoolean("background", true)) return;
            Watcher.schedule(context);
            Watcher.scanSoon(context);
        }
    }
}
