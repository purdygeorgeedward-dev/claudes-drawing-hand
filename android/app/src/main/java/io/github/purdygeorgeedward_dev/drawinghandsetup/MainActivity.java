package io.github.purdygeorgeedward_dev.drawinghandsetup;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Intent;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.graphics.Insets;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.util.Log;
import android.view.View;
import android.view.WindowInsets;
import android.webkit.JavascriptInterface;
import android.webkit.WebResourceRequest;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.window.OnBackInvokedDispatcher;

import org.json.JSONException;
import org.json.JSONObject;

import java.io.IOException;
import java.io.InputStream;
import java.util.Map;
import java.util.Scanner;

/** Shows the setup steps (src/main/web) and does the parts a web page can't: see Bridge. */
public class MainActivity extends Activity {
    private static final String HOME = "file:///android_asset/index.html";
    private WebView web;

    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        web = new WebView(this);
        web.setBackgroundColor(getColor(R.color.bg));
        web.getSettings().setJavaScriptEnabled(true);
        web.addJavascriptInterface(new Bridge(), "Phone");
        web.setWebViewClient(new WebViewClient() {
            // Only the app's own page may load in here, because Bridge is exposed to it.
            @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
                if (r.getUrl().toString().startsWith(HOME)) return false;
                start(new Intent(Intent.ACTION_VIEW, r.getUrl()));
                return true;
            }
        });
        FrameLayout frame = new FrameLayout(this);
        frame.addView(web);
        setContentView(frame);
        if (Build.VERSION.SDK_INT >= 30) {
            frame.setOnApplyWindowInsetsListener((v, all) -> {
                Insets i = all.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout());
                v.setPadding(i.left, i.top, i.right, i.bottom);
                return WindowInsets.CONSUMED;
            });
        } else {
            frame.setFitsSystemWindows(true);
        }
        if (Build.VERSION.SDK_INT >= 33) {
            getOnBackInvokedDispatcher().registerOnBackInvokedCallback(
                OnBackInvokedDispatcher.PRIORITY_DEFAULT, this::back);
        }
        boolean night = (getResources().getConfiguration().uiMode & 0x30) == 0x20;
        if (Build.VERSION.SDK_INT >= 30) {
            int light = android.view.WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS
                | android.view.WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS;
            getWindow().getInsetsController().setSystemBarsAppearance(night ? 0 : light, light);
        } else if (!night) {
            getWindow().getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR);
        }
        if (state == null || web.restoreState(state) == null) web.loadUrl(HOME);
    }

    @Override protected void onSaveInstanceState(Bundle state) {
        super.onSaveInstanceState(state);
        web.saveState(state);
    }

    // A browser may have been installed or removed while the app was away.
    @Override protected void onResume() {
        super.onResume();
        web.evaluateJavascript("window.onPhoneResume && onPhoneResume()", null);
    }

    @Override protected void onDestroy() {
        ((FrameLayout) web.getParent()).removeView(web);
        web.destroy();
        super.onDestroy();
    }

    private void back() {
        if (web.canGoBack()) web.goBack();
        else finish();
    }

    @SuppressWarnings("deprecation") // Android 12 and older
    @Override public void onBackPressed() { back(); }

    private boolean start(Intent intent) {
        try {
            startActivity(intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
            return true;
        } catch (ActivityNotFoundException | SecurityException e) {
            Log.w("Setup", "Could not open " + intent, e);
            return false;
        }
    }

    /** What the page can ask the phone to do. Methods run on a WebView thread. */
    private class Bridge {
        /** {"quetta": "9.1.2", ...} for each supported browser on this phone. */
        @JavascriptInterface public String installed() throws JSONException {
            JSONObject found = new JSONObject();
            for (Map.Entry<String, String> b : Browsers.PACKAGES.entrySet()) {
                try {
                    PackageInfo info = getPackageManager().getPackageInfo(b.getValue(), 0);
                    if (info.applicationInfo.enabled) found.put(b.getKey(), String.valueOf(info.versionName));
                } catch (PackageManager.NameNotFoundException e) { /* not installed */ }
            }
            return found.toString();
        }

        /** Saves the extension to Downloads, then calls onSaved(ext, result or null) in the page. */
        @JavascriptInterface public void save(String ext) {
            if (!ext.equals("zip") && !ext.equals("xpi")) return;
            new Thread(() -> {
                String result = "null";
                try {
                    Extension e = Extension.save(MainActivity.this, ext);
                    result = new JSONObject().put("name", e.name).put("version", e.version)
                        .put("latest", e.latest).toString();
                } catch (Exception e) {
                    Log.e("Setup", "Could not save the extension", e);
                }
                String js = "onSaved('" + ext + "'," + result + ")";
                runOnUiThread(() -> web.evaluateJavascript(js, null));
            }).start();
        }

        /** Opens a browser: where it was left ("browser"), at its Settings ("settings"), or at claude.ai ("claude"). */
        @JavascriptInterface public boolean open(String id, String where) {
            String pkg = Browsers.PACKAGES.get(id);
            if (pkg == null) return false;
            String link = where.equals("claude") ? "https://claude.ai/"
                : where.equals("settings") ? Browsers.settingsLink(id) : null;
            if (link != null && start(new Intent(Intent.ACTION_VIEW, Uri.parse(link)).setPackage(pkg))) return true;
            Intent launch = getPackageManager().getLaunchIntentForPackage(pkg);
            return launch != null && start(launch);
        }

        /** Iceraven accepts an .xpi straight from another app (AddonInstallIntentProcessor). No other browser does. */
        @JavascriptInterface public boolean handToIceraven() {
            if (!XpiProvider.file(MainActivity.this).exists()) return false;
            return start(new Intent(Intent.ACTION_VIEW)
                .setDataAndType(XpiProvider.uri(MainActivity.this), XpiProvider.TYPE)
                .setPackage(Browsers.PACKAGES.get("iceraven"))
                .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION));
        }

        @JavascriptInterface public void copy(String text) {
            runOnUiThread(() -> getSystemService(ClipboardManager.class)
                .setPrimaryClip(ClipData.newPlainText("Drawing Hand Setup", text)));
        }

        @JavascriptInterface public String instructions() throws IOException {
            try (InputStream in = getAssets().open("CLAUDE_INSTRUCTIONS.md");
                 Scanner s = new Scanner(in, "UTF-8").useDelimiter("\\A")) {
                return s.next();
            }
        }
    }
}
