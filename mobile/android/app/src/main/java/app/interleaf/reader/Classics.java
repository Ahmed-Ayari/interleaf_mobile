package app.interleaf.reader;

import com.getcapacitor.*;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.*;
import java.net.URL;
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

    @PluginMethod public void download(PluginCall call) {
        String page = call.getString("page", "");
        if (!page.matches("[A-Za-z0-9_()']{1,90}") || !active.compareAndSet(false, true)) {
            call.reject("Invalid or busy");
            return;
        }
        cancelled = false;
        new Thread(() -> {
            File tmp = null;
            HttpsURLConnection c = null;
            try {
                c = (HttpsURLConnection) new URL("https://ws-export.wmcloud.org/?lang=en&page=" + page + "&format=epub").openConnection();
                connection = c;
                c.setRequestProperty("User-Agent", "Interleaf/1.1 (https://github.com/Ahmed-Ayari/interleaf_mobile)");
                c.setInstanceFollowRedirects(false);
                c.setConnectTimeout(15000);
                c.setReadTimeout(45000);
                if (cancelled || c.getResponseCode() != 200 || c.getContentType() == null ||
                    !c.getContentType().startsWith("application/epub+zip")) throw new IOException();
                long size = c.getContentLengthLong();
                final long limit = 32L * 1024 * 1024;
                if (size > limit) throw new IOException();
                tmp = File.createTempFile("incoming-", ".epub", getContext().getCacheDir());
                long count = 0, last = 0;
                try (InputStream in = c.getInputStream(); OutputStream out = new FileOutputStream(tmp)) {
                    byte[] bytes = new byte[32768];
                    int n;
                    while ((n = in.read(bytes)) != -1) {
                        count += n;
                        if (count > limit || cancelled) throw new IOException();
                        out.write(bytes, 0, n);
                        if (count - last >= 65536 || count == size) {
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
                result.put("path", tmp.getName());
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
