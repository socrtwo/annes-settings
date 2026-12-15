package io.github.socrtwo.annessettings;

// Runs in a separate process started by Shizuku with the shell user's permissions.
interface IShellService {
    // Reserved by Shizuku for stopping the service.
    void destroy() = 16777114;

    // Runs argv (no shell interpretation) and returns "<exit code>\n<combined output>".
    String exec(in String[] argv) = 1;
}
