package app.interleaf.reader;

import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.*;
import android.net.ConnectivityManager;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import androidx.core.content.FileProvider;
import com.getcapacitor.*;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.*;
import java.net.URL;
import java.net.SocketTimeoutException;
import java.net.UnknownHostException;
import java.security.MessageDigest;
import java.util.Arrays;
import java.util.concurrent.Executors;
import java.util.concurrent.ExecutorService;
import javax.net.ssl.HttpsURLConnection;
import org.json.JSONObject;

@CapacitorPlugin(name = "AppUpdates")
public class AppUpdates extends Plugin {
    private static final String REPO = "Ahmed-Ayari/interleaf_mobile";
    private static final String FALLBACK = "https://interleaf-books.vercel.app/api/updates";
    private static final ExecutorService IO = Executors.newSingleThreadExecutor();
    private static final long DAY = 86400000L;
    private volatile boolean idle, stopped;
    private static File apk(Context c) { return new File(c.getCacheDir(), "interleaf-update.apk"); }
    private static SharedPreferences prefs(Context c) {
        return c.getSharedPreferences("updates", Context.MODE_PRIVATE);
    }
    static void clear(Context c) {
        apk(c).delete();
        prefs(c).edit().remove("version").remove("attempted").apply();
    }
    private boolean enabled() {
        return (getContext().getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE) == 0;
    }
    private boolean allowed() {
        return Build.VERSION.SDK_INT < 26 || getContext().getPackageManager().canRequestPackageInstalls();
    }
    private PackageInfo installed() throws Exception {
        Context c = getContext();
        return c.getPackageManager().getPackageInfo(c.getPackageName(), PackageManager.GET_SIGNATURES);
    }
    // Require the exact current signing identity as well as Android's install-time verification.
    static void verify(Context c, File file, String version, PackageInfo current) throws IOException {
        PackageInfo next = c.getPackageManager().getPackageArchiveInfo(file.getPath(), PackageManager.GET_SIGNATURES);
        if (next == null || !c.getPackageName().equals(next.packageName)
                || !ReleaseVersion.newer(version, current.versionName) || !version.equals(next.versionName)
                || next.versionCode <= current.versionCode || next.signatures == null
                || next.signatures.length != 1 || !Arrays.equals(current.signatures, next.signatures)
                || (next.applicationInfo.flags & ApplicationInfo.FLAG_DEBUGGABLE) != 0)
            throw new IOException("Invalid update");
    }
    private static class UpdateFailure extends IOException {
        final String code;
        final boolean retryable;
        UpdateFailure(String code, boolean retryable) {
            super(code);
            this.code = code;
            this.retryable = retryable;
        }
    }
    private volatile boolean cancelled;
    private volatile HttpsURLConnection activeDownload;

    @PluginMethod public void cancel(PluginCall call) {
        cancelled = true;
        HttpsURLConnection connection = activeDownload;
        if (connection != null) new Thread(connection::disconnect).start();
        call.resolve();
    }

    private void ensureActive() throws UpdateFailure {
        if (cancelled) throw new UpdateFailure("cancelled", false);
    }

    private void progress(String state, long received, long size, int attempt) {
        JSObject event = new JSObject();
        event.put("state", state);
        event.put("progress", size == 0 ? 0 : received * 100 / size);
        event.put("received", received);
        event.put("size", size);
        event.put("attempt", attempt);
        notifyListeners("updateProgress", event);
    }
    private boolean fetch(String url, OutputStream out, long limit, String digest, int attempt) throws Exception {
        MessageDigest hash = MessageDigest.getInstance("SHA-256");
        for (int i = 0; i < 4; i++) {
            URL target = new URL(url);
            String host = target.getHost();
            if (!"https".equals(target.getProtocol()) || !(host.equals("api.github.com")
                    || host.equals("github.com") || host.equals("release-assets.githubusercontent.com")
                    || host.equals("objects.githubusercontent.com")
                    || host.equals("interleaf-books.vercel.app"))) throw new UpdateFailure("invalidResponse", false);
            HttpsURLConnection connection = (HttpsURLConnection) target.openConnection();
            try {
                if (digest != null) {
                    activeDownload = connection;
                    ensureActive();
                }
                connection.setInstanceFollowRedirects(false);
                connection.setConnectTimeout(10000);
                connection.setReadTimeout(20000);
                connection.setRequestProperty("User-Agent", "Interleaf-Android");
                int code = connection.getResponseCode();
                if (digest == null && ((code == 404 && host.equals("api.github.com"))
                        || (code == 204 && host.equals("interleaf-books.vercel.app")))) return false;
                if (code == 302 || code == 301 || code == 307 || code == 308) {
                    String location = connection.getHeaderField("Location");
                    if (location == null) throw new UpdateFailure("invalidResponse", false);
                    url = new URL(target, location).toString();
                    continue;
                }
                if (code == 403 || code == 429) throw new UpdateFailure("rateLimited", code == 429);
                if (code != 200) throw new UpdateFailure(code >= 500 ? "server" : "fileUnavailable", code >= 500);
                try (InputStream in = connection.getInputStream()) {
                    byte[] buffer = new byte[65536];
                    int n;
                    long total = 0;
                    int previous = -1;
                    while ((n = in.read(buffer)) != -1) {
                        if ((total += n) > limit) throw new UpdateFailure("invalidResponse", false);
                        if (digest != null) ensureActive();
                        try { out.write(buffer, 0, n); }
                        catch (IOException e) { throw new UpdateFailure("storage", false); }
                        hash.update(buffer, 0, n);
                        if (digest != null) {
                            int percent = (int) (total * 100 / limit);
                            if (percent != previous) {
                                progress("downloading", total, limit, attempt);
                                previous = percent;
                            }
                        }
                    }
                    if (digest != null && total != limit) throw new UpdateFailure("interrupted", true);
                    if (digest != null && !digest.equals(
                            String.format(java.util.Locale.ROOT, "sha256:%064x", new java.math.BigInteger(1, hash.digest()))))
                        throw new UpdateFailure("checksum", false);
                    return true;
                }
            } finally { activeDownload = null; connection.disconnect(); }
        }
        throw new UpdateFailure("invalidResponse", false);
    }
    private boolean retryable(IOException e) {
        return !(e instanceof UpdateFailure) || ((UpdateFailure) e).retryable;
    }
    private JSONObject metadata(String url, int attempts) throws Exception {
        for (int attempt = 1; ; attempt++) {
            try (ByteArrayOutputStream out = new ByteArrayOutputStream()) {
                progress(url.equals(FALLBACK) ? "fallback" : "checking", 0, 0, attempt);
                if (!fetch(url, out, 1048576, null, attempt)) return null;
                return new JSONObject(out.toString("UTF-8"));
            } catch (IOException e) {
                if (attempt >= attempts || !retryable(e)) throw e;
                Thread.sleep(1000L * attempt);
            }
        }
    }
    private void download(String url, File file, long bytes, String digest) throws Exception {
        for (int attempt = 1; ; attempt++) {
            ensureActive();
            progress("downloading", 0, bytes, attempt);
            try (FileOutputStream out = new FileOutputStream(file)) {
                fetch(url, out, bytes, digest, attempt);
                return;
            } catch (IOException e) {
                ensureActive();
                if (e instanceof FileNotFoundException) throw new UpdateFailure("storage", false);
                if (attempt >= 3 || !retryable(e)) throw e;
                Thread.sleep(1000L * attempt);
            }
        }
    }
    private String check(boolean manual) throws Exception {
        Context c = getContext();
        SharedPreferences p = prefs(c);
        PackageInfo current = installed();
        String version = p.getString("version", "");
        if (apk(c).exists() && ReleaseVersion.newer(version, current.versionName)) {
            try {
                verify(c, apk(c), version, current);
                return "ready";
            } catch (IOException e) {
                clear(c);
            }
        }
        clear(c);
        if (!manual) {
            long elapsed = System.currentTimeMillis() - p.getLong("checked", 0);
            long retry = System.currentTimeMillis() - p.getLong("lastAttempt", 0);
            if (!p.getBoolean("auto", true) || (elapsed >= 0 && elapsed < DAY)
                    || (retry >= 0 && retry < 3600000L)
                    || c.getSystemService(ConnectivityManager.class).isActiveNetworkMetered()) return "idle";
        }
        p.edit().putLong("lastAttempt", System.currentTimeMillis()).apply();
        JSONObject release;
        try {
            release = metadata("https://api.github.com/repos/" + REPO + "/releases/latest", 3);
        } catch (IOException | org.json.JSONException e) {
            release = metadata(FALLBACK, 2);
        }
        if (release == null) {
            p.edit().putLong("checked", System.currentTimeMillis()).apply();
            return "none";
        }
        String tag = release.getString("tag_name");
        if (release.getBoolean("draft") || release.getBoolean("prerelease") || !tag.startsWith("android-v"))
            return "none";
        version = tag.substring("android-v".length());
        if (!ReleaseVersion.valid(version)) throw new UpdateFailure("invalidResponse", false);
        if (!ReleaseVersion.newer(version, current.versionName)) {
            p.edit().putLong("checked", System.currentTimeMillis()).apply();
            return "current";
        }
        String name = "Interleaf-" + version + ".apk";
        org.json.JSONArray assets = release.getJSONArray("assets");
        for (int i = 0; i < assets.length(); i++) {
            JSONObject asset = assets.getJSONObject(i);
            if (!name.equals(asset.getString("name"))) continue;
            long bytes = asset.getLong("size");
            String digest = asset.optString("digest");
            if (bytes <= 0 || bytes > 104857600L || !digest.matches("sha256:[0-9a-f]{64}"))
                throw new UpdateFailure("invalidResponse", false);
            File temp = new File(c.getCacheDir(), "interleaf-update-part.apk");
            try {
                cancelled = false;
                download("https://github.com/" + REPO + "/releases/download/" + tag + "/" + name,
                    temp, bytes, digest);
                ensureActive();
                progress("verifying", bytes, bytes, 1);
                try { verify(c, temp, version, current); }
                catch (IOException e) { throw new UpdateFailure("signature", false); }
                ensureActive();
                if (!temp.renameTo(apk(c))) throw new UpdateFailure("storage", false);
                p.edit().putString("version", version).putLong("checked", System.currentTimeMillis()).apply();
                return "ready";
            } finally { temp.delete(); }
        }
        throw new UpdateFailure("fileUnavailable", false);
    }
    @PluginMethod public void status(PluginCall call) {
        IO.execute(() -> {
            JSObject result = new JSObject();
            Context c = getContext();
            try {
                result.put("current", installed().versionName);
                boolean debug = !enabled();
                String state = debug ? "debug" : call.getBoolean("check", false)
                    ? check(call.getBoolean("manual", false)) : "idle";
                String version = prefs(c).getString("version", "");
                if (apk(c).exists() && ReleaseVersion.newer(version, installed().versionName)) {
                    state = allowed() ? "ready" : "permission";
                    result.put("version", version);
                }
                result.put("state", state);
                result.put("automatic", Build.VERSION.SDK_INT >= 31 && allowed()
                    && !prefs(c).getBoolean("attempted", false));
            } catch (Exception e) {
                result.put("state", "failed");
                result.put("error", e instanceof UpdateFailure ? ((UpdateFailure) e).code
                    : e instanceof SocketTimeoutException ? "timeout"
                    : e instanceof UnknownHostException ? "connection"
                    : e instanceof org.json.JSONException ? "invalidResponse" : "connection");
            }
            call.resolve(result);
        });
    }
    @PluginMethod public void configure(PluginCall call) {
        idle = call.getBoolean("idle", false);
        prefs(getContext()).edit().putBoolean("auto", call.getBoolean("auto", true)).apply();
        call.resolve();
    }
    @PluginMethod public void install(PluginCall call) {
        IO.execute(() -> {
            Context c = getContext();
            try {
                if (!enabled()) throw new IOException();
                Intent intent;
                if (Build.VERSION.SDK_INT >= 26 && !allowed()) {
                    intent = new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + c.getPackageName()));
                } else {
                    try { verify(c, apk(c), prefs(c).getString("version",""), installed()); }
                    catch (IOException e) {
                        clear(c);
                        call.reject("signature");
                        return;
                    }
                    Uri uri = FileProvider.getUriForFile(c, c.getPackageName() + ".fileprovider", apk(c));
                    intent = new Intent(Intent.ACTION_VIEW).setDataAndType(uri, "application/vnd.android.package-archive")
                        .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                }
                c.startActivity(intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
                call.resolve();
            } catch (Exception e) { call.reject("Installer unavailable"); }
        });
    }
    @Override protected void handleOnResume() { stopped = false; }
    @Override protected void handleOnStop() {
        stopped = true;
        if (Build.VERSION.SDK_INT < 31 || !idle || !enabled()) return;
        IO.execute(() -> {
            Context c = getContext();
            SharedPreferences p = prefs(c);
            if (!stopped || !idle || !allowed() || !p.getBoolean("auto", true)
                    || p.getBoolean("attempted", false) || !apk(c).exists()) return;
            try {
                verify(c, apk(c), p.getString("version", ""), installed());
                PackageInstaller installer = c.getPackageManager().getPackageInstaller();
                PackageInstaller.SessionParams params = new PackageInstaller.SessionParams(
                    PackageInstaller.SessionParams.MODE_FULL_INSTALL);
                params.setAppPackageName(c.getPackageName());
                params.setRequireUserAction(PackageInstaller.SessionParams.USER_ACTION_NOT_REQUIRED);
                int id = installer.createSession(params);
                try (PackageInstaller.Session session = installer.openSession(id)) {
                    try (InputStream input = new FileInputStream(apk(c));
                         OutputStream output = session.openWrite("base.apk", 0, apk(c).length())) {
                        byte[] buffer = new byte[65536];
                        int n;
                        while ((n = input.read(buffer)) != -1) output.write(buffer, 0, n);
                        session.fsync(output);
                    }
                    if (!stopped || !idle || !p.getBoolean("auto", true)) { session.abandon(); return; }
                    Intent result = new Intent(c, UpdateResult.class).setAction("app.interleaf.reader.UPDATE_RESULT");
                    PendingIntent callback = PendingIntent.getBroadcast(c, id, result, PendingIntent.FLAG_MUTABLE);
                    p.edit().putBoolean("attempted", true).apply();
                    session.commit(callback.getIntentSender());
                } catch (Exception e) { installer.abandonSession(id); }
            } catch (Exception e) { /* A verified APK remains available for explicit installation. */ }
        });
    }
}
