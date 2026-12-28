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
import java.security.MessageDigest;
import java.util.Arrays;
import java.util.concurrent.Executors;
import java.util.concurrent.ExecutorService;
import javax.net.ssl.HttpsURLConnection;
import org.json.JSONObject;

@CapacitorPlugin(name = "AppUpdates")
public class AppUpdates extends Plugin {
    private static final String REPO = "Ahmed-Ayari/interleaf_mobile";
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
    private static boolean fetch(String url, OutputStream out, long limit, String digest) throws Exception {
        MessageDigest hash = MessageDigest.getInstance("SHA-256");
        for (int i = 0; i < 4; i++) {
            URL target = new URL(url);
            String host = target.getHost();
            if (!"https".equals(target.getProtocol()) || !(host.equals("api.github.com")
                    || host.equals("github.com") || host.equals("release-assets.githubusercontent.com")
                    || host.equals("objects.githubusercontent.com"))) throw new IOException();
            HttpsURLConnection connection = (HttpsURLConnection) target.openConnection();
            try {
                connection.setInstanceFollowRedirects(false);
                connection.setConnectTimeout(10000);
                connection.setReadTimeout(20000);
                connection.setRequestProperty("User-Agent", "Interleaf-Android");
                int code = connection.getResponseCode();
                if (code == 404 && digest == null) return false;
                if (code == 302 || code == 301 || code == 307) {
                    url = connection.getHeaderField("Location");
                    continue;
                }
                if (code != 200) throw new IOException();
                try (InputStream in = connection.getInputStream()) {
                    byte[] buffer = new byte[65536];
                    int n;
                    long total = 0;
                    while ((n = in.read(buffer)) != -1) {
                        if ((total += n) > limit) throw new IOException();
                        out.write(buffer, 0, n);
                        hash.update(buffer, 0, n);
                    }
                    if (digest != null && (total != limit || !digest.equals(
                            String.format(java.util.Locale.ROOT, "sha256:%064x", new java.math.BigInteger(1, hash.digest())))))
                        throw new IOException("Incomplete update");
                    return true;
                }
            } finally { connection.disconnect(); }
        }
        throw new IOException();
    }
    private String check(boolean manual) throws Exception {
        Context c = getContext();
        SharedPreferences p = prefs(c);
        PackageInfo current = installed();
        String version = p.getString("version", "");
        if (apk(c).exists() && ReleaseVersion.newer(version, current.versionName)) return "ready";
        clear(c);
        if (!manual) {
            long elapsed = System.currentTimeMillis() - p.getLong("checked", 0);
            long retry = System.currentTimeMillis() - p.getLong("lastAttempt", 0);
            if (!p.getBoolean("auto", true) || (elapsed >= 0 && elapsed < DAY)
                    || (retry >= 0 && retry < 3600000L)
                    || c.getSystemService(ConnectivityManager.class).isActiveNetworkMetered()) return "idle";
        }
        p.edit().putLong("lastAttempt", System.currentTimeMillis()).apply();
        ByteArrayOutputStream metadata = new ByteArrayOutputStream();
        if (!fetch("https://api.github.com/repos/" + REPO + "/releases/latest", metadata, 1048576, null)) {
            p.edit().putLong("checked", System.currentTimeMillis()).apply();
            return "none";
        }
        JSONObject release = new JSONObject(metadata.toString("UTF-8"));
        String tag = release.getString("tag_name");
        if (release.getBoolean("draft") || release.getBoolean("prerelease") || !tag.startsWith("android-v"))
            return "none";
        version = tag.substring("android-v".length());
        if (!ReleaseVersion.valid(version)) throw new IOException();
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
            if (bytes <= 0 || bytes > 104857600L) throw new IOException();
            File temp = new File(c.getCacheDir(), "interleaf-update-part.apk");
            try {
                try (FileOutputStream out = new FileOutputStream(temp)) {
                    fetch("https://github.com/" + REPO + "/releases/download/" + tag + "/" + name,
                        out, bytes, asset.getString("digest"));
                }
                verify(c, temp, version, current);
                if (!temp.renameTo(apk(c))) throw new IOException();
                p.edit().putString("version", version).putLong("checked", System.currentTimeMillis()).apply();
                return "ready";
            } finally { temp.delete(); }
        }
        throw new IOException();
    }
    @PluginMethod public void status(PluginCall call) {
        IO.execute(() -> {
            JSObject result = new JSObject();
            Context c = getContext();
            try {
                boolean debug = !enabled();
                String state = debug ? "debug" : call.getBoolean("check", false)
                    ? check(call.getBoolean("manual", false)) : "idle";
                String version = prefs(c).getString("version", "");
                result.put("current", installed().versionName);
                if (apk(c).exists() && ReleaseVersion.newer(version, installed().versionName)) {
                    state = allowed() ? "ready" : "permission";
                    result.put("version", version);
                }
                result.put("state", state);
                result.put("automatic", Build.VERSION.SDK_INT >= 31 && allowed()
                    && !prefs(c).getBoolean("attempted", false));
            } catch (Exception e) { result.put("state", "failed"); }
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
                    verify(c, apk(c), prefs(c).getString("version",""), installed());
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
