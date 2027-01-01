package io.github.purdygeorgeedward_dev.drawinghandsetup;

import android.content.ContentProvider;
import android.content.ContentValues;
import android.content.Context;
import android.database.Cursor;
import android.database.MatrixCursor;
import android.net.Uri;
import android.os.ParcelFileDescriptor;
import android.provider.OpenableColumns;

import java.io.File;
import java.io.FileNotFoundException;

/** Serves exactly one file, the saved .xpi, read-only. */
public class XpiProvider extends ContentProvider {
    static final String NAME = "claude-drawing-hand.xpi";
    static final String TYPE = "application/x-xpinstall";

    static File file(Context c) { return new File(c.getFilesDir(), NAME); }

    static Uri uri(Context c) { return Uri.parse("content://" + c.getPackageName() + ".files/" + NAME); }

    @Override public boolean onCreate() { return true; }

    @Override public String getType(Uri uri) { return TYPE; }

    @Override public ParcelFileDescriptor openFile(Uri uri, String mode) throws FileNotFoundException {
        if (!"r".equals(mode)) throw new FileNotFoundException("read-only");
        return ParcelFileDescriptor.open(file(getContext()), ParcelFileDescriptor.MODE_READ_ONLY);
    }

    @Override public Cursor query(Uri uri, String[] columns, String where, String[] args, String order) {
        if (columns == null) columns = new String[] {OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE};
        MatrixCursor cursor = new MatrixCursor(columns);
        MatrixCursor.RowBuilder row = cursor.newRow();
        for (String c : columns) {
            row.add(c.equals(OpenableColumns.DISPLAY_NAME) ? NAME
                : c.equals(OpenableColumns.SIZE) ? (Object) file(getContext()).length() : null);
        }
        return cursor;
    }

    @Override public Uri insert(Uri uri, ContentValues v) { throw new UnsupportedOperationException(); }
    @Override public int delete(Uri uri, String w, String[] a) { throw new UnsupportedOperationException(); }
    @Override public int update(Uri uri, ContentValues v, String w, String[] a) { throw new UnsupportedOperationException(); }
}
