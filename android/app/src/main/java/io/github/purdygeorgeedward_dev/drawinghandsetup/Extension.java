package io.github.purdygeorgeedward_dev.drawinghandsetup;

import android.content.ContentResolver;
import android.content.ContentUris;
import android.content.ContentValues;
import android.content.Context;
import android.database.Cursor;
import android.net.Uri;
import android.provider.MediaStore;

import org.json.JSONObject;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;

/** Gets the newest extension file (or the copy inside the app when offline) and puts it in Downloads. */
final class Extension {
    private static final String PACKAGES =
        "https://raw.githubusercontent.com/purdygeorgeedward-dev/claudes-drawing-hand/main/packages/";
    private static final int MAX_BYTES = 20 * 1024 * 1024;

    final String name;    // the name it really got in Downloads
    final String version;
    final boolean latest; // false: the copy that came with the app

    private Extension(String name, String version, boolean latest) {
        this.name = name;
        this.version = version;
        this.latest = latest;
    }

    static Extension save(Context context, String ext) throws Exception {
        String name = "claude-drawing-hand." + ext;
        byte[] data;
        String version;
        boolean latest = true;
        try {
            data = download(PACKAGES + name);
            version = version(data);
        } catch (Exception e) {
            latest = false;
            // The .zip and .xpi are the same file under two names, so the app carries one.
            try (InputStream in = context.getAssets().open("packages/claude-drawing-hand.zip")) {
                data = readAll(in);
            }
            version = version(data);
        }
        if (ext.equals("xpi")) {
            try (OutputStream out = new FileOutputStream(XpiProvider.file(context))) { out.write(data); }
        }
        return new Extension(toDownloads(context, name, ext, data), version, latest);
    }

    private static byte[] download(String url) throws IOException {
        HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
        c.setConnectTimeout(10000);
        c.setReadTimeout(15000);
        try (InputStream in = c.getInputStream()) {
            if (c.getResponseCode() != 200) throw new IOException("HTTP " + c.getResponseCode());
            return readAll(in);
        } finally {
            c.disconnect();
        }
    }

    private static byte[] readAll(InputStream in) throws IOException {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        byte[] buf = new byte[16384];
        for (int n; (n = in.read(buf)) > 0; ) {
            out.write(buf, 0, n);
            if (out.size() > MAX_BYTES) throw new IOException("too big");
        }
        return out.toByteArray();
    }

    /** Reads the version, which also proves this is a whole extension and not an error page. */
    private static String version(byte[] data) throws Exception {
        String version = null;
        try (ZipInputStream zip = new ZipInputStream(new ByteArrayInputStream(data))) {
            for (ZipEntry e; (e = zip.getNextEntry()) != null; ) {
                byte[] body = readAll(zip);
                if (e.getName().equals("manifest.json")) {
                    version = new JSONObject(new String(body, StandardCharsets.UTF_8)).getString("version");
                }
            }
        }
        if (version == null) throw new IOException("no manifest.json");
        return version;
    }

    private static String toDownloads(Context context, String name, String ext, byte[] data) throws IOException {
        ContentResolver r = context.getContentResolver();
        Uri downloads = MediaStore.Downloads.EXTERNAL_CONTENT_URI;
        String[] id = {MediaStore.Downloads._ID};
        // Replace this app's own earlier copies. Android hides files that other apps saved.
        try (Cursor c = r.query(downloads, id, MediaStore.Downloads.DISPLAY_NAME + " LIKE ? AND "
                + MediaStore.Downloads.OWNER_PACKAGE_NAME + " = ?",
                new String[] {"claude-drawing-hand%." + ext, context.getPackageName()}, null)) {
            while (c != null && c.moveToNext()) r.delete(ContentUris.withAppendedId(downloads, c.getLong(0)), null, null);
        }
        ContentValues v = new ContentValues();
        v.put(MediaStore.Downloads.DISPLAY_NAME, name);
        v.put(MediaStore.Downloads.MIME_TYPE, ext.equals("zip") ? "application/zip" : XpiProvider.TYPE);
        v.put(MediaStore.Downloads.IS_PENDING, 1);
        Uri uri = r.insert(downloads, v);
        if (uri == null) throw new IOException("Downloads is not available");
        try {
            try (OutputStream out = r.openOutputStream(uri)) { out.write(data); }
            v.clear();
            v.put(MediaStore.Downloads.IS_PENDING, 0);
            r.update(uri, v, null, null);
        } catch (IOException | RuntimeException e) {
            r.delete(uri, null, null);
            throw e;
        }
        // Android adds " (1)" when another app already saved a file with this name.
        try (Cursor c = r.query(uri, new String[] {MediaStore.Downloads.DISPLAY_NAME}, null, null, null)) {
            if (c != null && c.moveToFirst()) return c.getString(0);
        }
        return name;
    }
}
