package app.interleaf.reader;

import android.database.Cursor;
import android.database.sqlite.SQLiteDatabase;
import android.content.ContentValues;
import com.getcapacitor.*;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "ReadingStore")
public class ReadingStore extends Plugin {
    private SQLiteDatabase db;
    private volatile android.net.Uri pending;

    @Override protected void handleOnNewIntent(android.content.Intent intent) {
        android.net.Uri uri = intent.getData();
        if (!android.content.Intent.ACTION_VIEW.equals(intent.getAction()) ||
            uri == null || !"content".equals(uri.getScheme()) ||
            (!"application/epub+zip".equals(intent.getType()) && !"application/pdf".equals(intent.getType())) ||
            (intent.getFlags() & android.content.Intent.FLAG_GRANT_READ_URI_PERMISSION) == 0 ||
            (getContext().getPackageName()+".fileprovider").equals(uri.getAuthority())) return;
        pending = uri;
        notifyListeners("epub", new JSObject(), true);
    }

    @PluginMethod public void incoming(PluginCall call) {
        android.net.Uri uri = pending;
        pending = null;
        if (uri == null) {call.resolve(new JSObject());return;}
        java.io.File file;
        try {
            file = java.io.File.createTempFile("incoming-", ".epub", getContext().getCacheDir());
        } catch (java.io.IOException e) {call.reject("Cannot stage EPUB", e);return;}
        try (java.io.InputStream in = getContext().getContentResolver().openInputStream(uri);
             java.io.OutputStream out = new java.io.FileOutputStream(file)) {
            byte[] buffer = new byte[65536];
            int n;
            long total = 0;
            while ((n = in.read(buffer)) != -1) {
                total += n;
                if(total > 300L*1024*1024) throw new java.io.IOException("File too large");
                out.write(buffer,0,n);
            }
            JSObject result = new JSObject();
            result.put("path", file.getName());
            call.resolve(result);
        } catch(Exception e) {file.delete();call.reject("Cannot read EPUB",e);}
    }

    // Verify private storage directly instead of materializing a second WebView blob.
    @PluginMethod public void verifyImport(PluginCall call) {
        String id = call.getString("id", "");
        String staged = call.getString("staged", "");
        if (!id.matches("[a-f0-9]{64}") || (!staged.isEmpty() && !staged.matches("incoming-[0-9]+\\.epub"))) {
            call.reject("Invalid import path");
            return;
        }
        java.io.File folder = new java.io.File(getContext().getFilesDir(), "epubs");
        java.io.File target = new java.io.File(folder, id + ".epub");
        java.io.File source = staged.isEmpty() ? target : new java.io.File(getContext().getCacheDir(), staged);
        try {
            java.security.MessageDigest hash = java.security.MessageDigest.getInstance("SHA-256");
            try (java.io.InputStream stream = new java.io.FileInputStream(source)) {
                byte[] block = new byte[65536];
                int count;
                while ((count = stream.read(block)) != -1) hash.update(block, 0, count);
            }
            String actual = new java.math.BigInteger(1, hash.digest()).toString(16);
            if (!id.equals(String.format("%64s", actual).replace(' ', '0'))) {
                call.reject("Incomplete EPUB");
                return;
            }
            if (!staged.isEmpty()) {
                if (!folder.isDirectory() && !folder.mkdirs()) throw new java.io.IOException();
                if (!source.renameTo(target)) throw new java.io.IOException();
            }
            call.resolve();
        } catch (Exception e) {call.reject("Cannot verify EPUB", e);}
    }

    @PluginMethod public void remove(PluginCall call) {
        db.delete("reading","id=?",new String[]{call.getString("id")});
        call.resolve();
    }

    @Override public void load() {
        db = getContext().openOrCreateDatabase("reading.db", 0, null);
        db.execSQL("CREATE TABLE IF NOT EXISTS settings(name TEXT PRIMARY KEY, value TEXT NOT NULL)");
        handleOnNewIntent(getActivity().getIntent());
        db.execSQL("CREATE TABLE IF NOT EXISTS reading(id TEXT PRIMARY KEY, record TEXT NOT NULL)");
    }

    @PluginMethod public void readSettings(PluginCall call) {
        try (Cursor rows = db.rawQuery("SELECT name,value FROM settings", null)) {
            JSObject values = new JSObject();
            while (rows.moveToNext()) values.put(rows.getString(0), rows.getString(1));
            JSObject result = new JSObject();
            result.put("values", values);
            call.resolve(result);
        } catch (Exception e) {
            call.reject("Cannot read settings", e);
        }
    }

    @PluginMethod public void updateSettings(PluginCall call) {
        try {
            JSObject changes = call.getObject("changes");
            db.beginTransaction();
            try {
                java.util.Iterator<String> keys = changes.keys();
                while (keys.hasNext()) {
                    String key = keys.next();
                    if (changes.isNull(key)) db.delete("settings", "name=?", new String[]{key});
                    else db.execSQL("INSERT OR REPLACE INTO settings(name,value) VALUES(?,?)",
                            new Object[]{key, changes.getString(key)});
                }
                db.setTransactionSuccessful();
            } finally {
                db.endTransaction();
            }
            call.resolve();
        } catch (Exception e) {
            call.reject("Cannot save settings", e);
        }
    }

    @PluginMethod public void list(PluginCall call) {
        try (Cursor rows = db.rawQuery("SELECT record FROM reading", null)) {
            JSArray records = new JSArray();
            while (rows.moveToNext()) records.put(new JSObject(rows.getString(0)));
            JSObject result = new JSObject();
            result.put("records", records);
            call.resolve(result);
        } catch (Exception e) {
            call.reject("Cannot load reading records", e);
        }
    }

    @PluginMethod public void put(PluginCall call) {
        try {
            JSObject record = call.getObject("record");
            ContentValues row = new ContentValues();
            row.put("id", record.getString("id"));
            row.put("record", record.toString());
            db.replaceOrThrow("reading", null, row);
            call.resolve();
        } catch (Exception e) {
            call.reject("Cannot save reading record", e);
        }
    }

    @Override protected void handleOnDestroy() {
        if (db != null) db.close();
    }
}
