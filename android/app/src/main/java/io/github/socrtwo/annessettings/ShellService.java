package io.github.socrtwo.annessettings;

import android.content.Context;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;

/**
 * The Shizuku user service. Shizuku starts it in its own process as the shell user (uid 2000), the same
 * identity "adb shell" has, so "settings list/put/delete" and "pm grant" work as they do from a computer.
 * Commands are passed as an argument vector and never through a shell, so values are not interpreted.
 */
public class ShellService extends IShellService.Stub {

    public ShellService() {}

    public ShellService(Context context) {}

    @Override
    public void destroy() {
        System.exit(0);
    }

    @Override
    public String exec(String[] argv) {
        try {
            Process p = new ProcessBuilder(argv).redirectErrorStream(true).start();
            p.getOutputStream().close();
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            try (InputStream in = p.getInputStream()) {
                byte[] buf = new byte[16384];
                int n;
                while ((n = in.read(buf)) > 0) out.write(buf, 0, n);
            }
            int code = p.waitFor();
            return code + "\n" + out.toString("UTF-8");
        } catch (Exception e) {
            return "-1\n" + e;
        }
    }
}
