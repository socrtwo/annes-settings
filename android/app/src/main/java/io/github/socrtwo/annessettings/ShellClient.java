package io.github.socrtwo.annessettings;

import android.content.ComponentName;
import android.content.Context;
import android.content.ServiceConnection;
import android.content.pm.PackageManager;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;

import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;

import rikka.shizuku.Shizuku;

/** Connects to Shizuku and runs commands through {@link ShellService}. Never call connect() on the main thread. */
public final class ShellClient {
    public static final int SHIZUKU_REQUEST_CODE = 4711;
    private static ShellClient instance;

    private final Context app;
    private volatile IShellService service;
    private volatile CountDownLatch latch;
    private final Handler main = new Handler(Looper.getMainLooper());

    private final ServiceConnection connection = new ServiceConnection() {
        @Override
        public void onServiceConnected(ComponentName name, IBinder binder) {
            if (binder != null && binder.pingBinder()) service = IShellService.Stub.asInterface(binder);
            CountDownLatch l = latch;
            if (l != null) l.countDown();
        }

        @Override
        public void onServiceDisconnected(ComponentName name) {
            service = null;
        }
    };

    private ShellClient(Context context) {
        app = context.getApplicationContext();
    }

    public static synchronized ShellClient get(Context context) {
        if (instance == null) instance = new ShellClient(context);
        return instance;
    }

    private Shizuku.UserServiceArgs args() {
        return new Shizuku.UserServiceArgs(new ComponentName(app.getPackageName(), ShellService.class.getName()))
                .daemon(false)
                .processNameSuffix("shell")
                .debuggable(BuildConfig.DEBUG)
                .version(BuildConfig.VERSION_CODE);
    }

    /** Shizuku is installed and running. */
    public boolean available() {
        try {
            return Shizuku.pingBinder();
        } catch (Throwable t) {
            return false;
        }
    }

    /** The user allowed this app in Shizuku. */
    public boolean granted() {
        try {
            return available() && !Shizuku.isPreV11() && Shizuku.checkSelfPermission() == PackageManager.PERMISSION_GRANTED;
        } catch (Throwable t) {
            return false;
        }
    }

    public void requestPermission() {
        Shizuku.requestPermission(SHIZUKU_REQUEST_CODE);
    }

    public boolean ready() {
        IShellService s = service;
        return s != null && s.asBinder().pingBinder();
    }

    /** Binds the shell service if Shizuku allows it; waits up to timeoutMs. */
    public boolean connect(long timeoutMs) {
        if (ready()) return true;
        if (!granted()) return false;
        CountDownLatch l = new CountDownLatch(1);
        latch = l;
        main.post(() -> {
            try {
                Shizuku.bindUserService(args(), connection);
            } catch (Throwable t) {
                l.countDown();
            }
        });
        try {
            l.await(timeoutMs, TimeUnit.MILLISECONDS);
        } catch (InterruptedException ignored) {
            Thread.currentThread().interrupt();
        }
        return ready();
    }

    public static final class Result {
        public final int code;
        public final String output;

        Result(int code, String output) {
            this.code = code;
            this.output = output;
        }
    }

    public Result exec(String... argv) throws Exception {
        if (!connect(6000)) throw new IllegalStateException("Shizuku is not running or has not allowed Anne's Settings.");
        String raw = service.exec(argv);
        int nl = raw.indexOf('\n');
        int code = -1;
        try {
            code = Integer.parseInt(raw.substring(0, nl < 0 ? raw.length() : nl).trim());
        } catch (NumberFormatException ignored) {
        }
        return new Result(code, nl < 0 ? "" : raw.substring(nl + 1));
    }
}
