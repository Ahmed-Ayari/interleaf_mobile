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
            !"application/epub+zip".equals(intent.getType()) ||
            (intent.getFlags() & android.content.Intent.FLAG_GRANT_READ_URI_PERMISSION) == 0 ||
            (getContext().getPackageName()+".fileprovider").equals(uri.getAuthority())) return;
        pending = uri;
        notifyListeners("epub", new JSObject(), true);
    }

    @PluginMethod public void incoming(PluginCall call) {
        android.net.Uri uri = pending;
        pending = null;
        if (uri == null) {call.resolve(new JSObject());return;}
        java.io.File file = new java.io.File(getContext().getCacheDir(), "incoming.epub");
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
            result.put("path",file.getAbsolutePath());
            call.resolve(result);
        } catch(Exception e) {file.delete();call.reject("Cannot read EPUB",e);}
    }

    @PluginMethod public void remove(PluginCall call) {
        db.delete("reading","id=?",new String[]{call.getString("id")});
        call.resolve();
    }

    @Override public void load() {
        db = getContext().openOrCreateDatabase("reading.db", 0, null);
        handleOnNewIntent(getActivity().getIntent());
        db.execSQL("CREATE TABLE IF NOT EXISTS reading(id TEXT PRIMARY KEY, record TEXT NOT NULL)");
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
