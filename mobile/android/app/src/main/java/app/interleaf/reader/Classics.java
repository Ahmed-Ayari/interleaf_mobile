package app.interleaf.reader;

import com.getcapacitor.*;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.*;
import java.net.URL;
import java.net.URI;
import javax.net.ssl.HttpsURLConnection;
import java.util.concurrent.atomic.AtomicBoolean;

@CapacitorPlugin(name = "Classics")
public class Classics extends Plugin {
    private final AtomicBoolean active = new AtomicBoolean();
    private volatile boolean cancelled;
    private volatile HttpsURLConnection connection;

    private void stop() {
        cancelled = true;
        HttpsURLConnection c = connection;
        if (c != null) new Thread(c::disconnect).start();
    }

    @Override protected void handleOnDestroy() { stop(); }

    @PluginMethod public void cancel(PluginCall call) {
        stop();
        call.resolve();
    }

    static URL source(String page, String link) throws IOException {
        if (link.isEmpty()) {
            if (!page.matches("[A-Za-z0-9_()']{1,90}")) throw new IOException();
            return new URL("https://ws-export.wmcloud.org/?lang=en&page=" + page + "&format=epub");
        }
        if (!page.isEmpty() || link.length() > 4096) throw new IOException();
        URI uri;
        try { uri = URI.create(link); }
        catch (IllegalArgumentException e) { throw new IOException(); }
        if (!"https".equalsIgnoreCase(uri.getScheme()) || uri.getHost() == null
                || uri.getRawUserInfo() != null || uri.getRawFragment() != null
                || uri.getPort() > 65535) throw new IOException();
        return uri.toURL();
    }

    static boolean accepts(String type, boolean direct) {
        if (type == null) return false;
        String mime = type.split(";", 2)[0].trim();
        return "application/pdf".equalsIgnoreCase(mime) || "application/epub+zip".equalsIgnoreCase(mime)
                || (direct && "application/octet-stream".equalsIgnoreCase(mime));
    }

    static URL redirect(URL from, String location) throws IOException {
        if (location == null || location.trim().isEmpty()) throw new IOException();
        URL to = source("", new URL(from, location).toExternalForm());
        int port = from.getPort() == -1 ? 443 : from.getPort();
        if (!from.getHost().equalsIgnoreCase(to.getHost())
                || port != (to.getPort() == -1 ? 443 : to.getPort())) throw new IOException();
        return to;
    }

    @PluginMethod public void catalog(PluginCall call) { request(call, true); }
    @PluginMethod public void download(PluginCall call) { request(call, false); }

    private void request(PluginCall call, boolean feed) {
        String page = call.getString("page", "");
        String link = call.getString("url", "");
        boolean catalog = feed || call.getBoolean("catalog", false);
        if ((catalog && link.isEmpty()) || !active.compareAndSet(false, true)) {
            call.reject("Invalid or busy");
            return;
        }
        cancelled = false;
        new Thread(() -> {
            File tmp = null;
            HttpsURLConnection c = null;
            try {
                URL target = source(page, link);
                for (int redirects = 0; ; redirects++) {
                    if (cancelled) throw new IOException();
                    c = (HttpsURLConnection) target.openConnection();
                    connection = c;
                    c.setRequestProperty("User-Agent", "Interleaf (https://github.com/Ahmed-Ayari/interleaf_mobile)");
                    c.setInstanceFollowRedirects(false);
                    c.setConnectTimeout(15000);
                    c.setReadTimeout(feed ? 15000 : 45000);
                    int status = c.getResponseCode();
                    if (status == 200) break;
                    if (!catalog || redirects >= 3 || !(status == 301 || status == 302
                            || status == 303 || status == 307 || status == 308)) throw new IOException();
                    target = redirect(target, c.getHeaderField("Location"));
                    c.disconnect();
                }
                if (cancelled || (!feed && !accepts(c.getContentType(), !link.isEmpty()))) throw new IOException();
                long size = c.getContentLengthLong();
                final long limit = (feed ? 2L : 32L) * 1024 * 1024;
                if (size > limit) throw new IOException();
                ByteArrayOutputStream xml = feed ? new ByteArrayOutputStream() : null;
                if (!feed) tmp = File.createTempFile("incoming-", ".epub", getContext().getCacheDir());
                long count = 0, last = 0;
                try (InputStream in = c.getInputStream(); OutputStream out = feed ? xml : new FileOutputStream(tmp)) {
                    byte[] bytes = new byte[32768];
                    int n;
                    while ((n = in.read(bytes)) != -1) {
                        count += n;
                        if (count > limit || cancelled) throw new IOException();
                        out.write(bytes, 0, n);
                        if (!feed && (count - last >= 65536 || count == size)) {
                            last = count;
                            JSObject event = new JSObject();
                            event.put("bytes", count);
                            event.put("size", size);
                            notifyListeners("progress", event);
                        }
                    }
                }
                if (cancelled || count == 0 || (size > 0 && size != count)) throw new IOException();
                JSObject result = new JSObject();
                if (feed) {
                    result.put("xml", xml.toString("UTF-8"));
                    result.put("url", target.toString());
                } else result.put("path", tmp.getName());
                tmp = null;
                call.resolve(result);
            } catch (Exception e) {
                call.reject(cancelled ? "Cancelled" : "Download failed");
            } finally {
                if (tmp != null) tmp.delete();
                connection = null;
                active.set(false);
                if (c != null) c.disconnect();
            }
        }, "Interleaf-EPUB").start();
    }
}
