package com.ztesfyfi.daysmatter;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.app.AlertDialog;
import android.content.ContentValues;
import android.content.DialogInterface;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.provider.MediaStore;
import android.view.View;
import android.view.ViewGroup;
import android.webkit.JavascriptInterface;
import android.webkit.JsPromptResult;
import android.webkit.JsResult;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.ConsoleMessage;
import android.util.Log;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.EditText;
import android.widget.Toast;

import java.io.ByteArrayInputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.Charset;
import java.util.HashMap;
import java.util.Map;

/**
 * 刻度 · WebView 容器。
 *
 * 不用 file:///android_asset，而是把资源映射到一个虚拟 https 源
 * （https://appassets.local/），这样页面处于安全上下文：
 * localStorage 可靠、不会受 file:// 的各种限制。
 */
public class MainActivity extends Activity {

    private static final String HOST = "appassets.local";
    private static final String START_URL = "https://" + HOST + "/index.html";
    private static final int REQ_FILE = 0x11;

    private WebView web;
    private ValueCallback<Uri[]> pendingFileCallback;

    @SuppressLint({"SetJavaScriptEnabled", "AddJavascriptInterface"})
    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);

        web = new WebView(this);
        web.setLayoutParams(new ViewGroup.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));

        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setDatabaseEnabled(true);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setSupportZoom(false);
        s.setBuiltInZoomControls(false);
        s.setDisplayZoomControls(false);
        s.setTextZoom(100);
        s.setMediaPlaybackRequiresUserGesture(true);
        s.setLoadWithOverviewMode(false);
        s.setUseWideViewPort(false);

        web.setBackgroundColor(0xFFF2F3F5);
        web.setOverScrollMode(View.OVER_SCROLL_NEVER);
        web.setVerticalScrollBarEnabled(false);

        web.setWebViewClient(new WebViewClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                // 只允许加载 APK 内置的可信资源，阻止远程页面/脚本接触原生 JS Bridge。
                if (uri == null || !"https".equalsIgnoreCase(uri.getScheme())
                        || !HOST.equals(uri.getHost())) {
                    return new WebResourceResponse("text/plain", "utf-8", 403, "Forbidden",
                            plainHeaders(), new ByteArrayInputStream("Blocked".getBytes(Charset.forName("UTF-8"))));
                }
                return serve(uri);
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                if (uri == null) return true;
                if ("https".equalsIgnoreCase(uri.getScheme()) && HOST.equals(uri.getHost())) return false;
                // 外部网页只交给系统浏览器打开，不在带有原生 Bridge 的 WebView 内加载。
                String scheme = uri.getScheme();
                if ("https".equalsIgnoreCase(scheme) || "http".equalsIgnoreCase(scheme)) {
                    try {
                        startActivity(new Intent(Intent.ACTION_VIEW, uri));
                    } catch (Exception ignored) {
                    }
                }
                return true;
            }
        });

        web.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onConsoleMessage(ConsoleMessage message) {
                Log.e("DaysMatterWebView", message.message() + " ("
                        + message.sourceId() + ":" + message.lineNumber() + ")");
                return true;
            }

            @Override
            public boolean onJsAlert(WebView view, String url, String message, final JsResult result) {
                new AlertDialog.Builder(MainActivity.this)
                        .setMessage(message)
                        .setPositiveButton(R.string.ok, new DialogInterface.OnClickListener() {
                            @Override
                            public void onClick(DialogInterface d, int w) {
                                result.confirm();
                            }
                        })
                        .setOnCancelListener(new DialogInterface.OnCancelListener() {
                            @Override
                            public void onCancel(DialogInterface d) {
                                result.cancel();
                            }
                        })
                        .show();
                return true;
            }

            @Override
            public boolean onJsConfirm(WebView view, String url, String message, final JsResult result) {
                new AlertDialog.Builder(MainActivity.this)
                        .setMessage(message)
                        .setPositiveButton(R.string.ok, new DialogInterface.OnClickListener() {
                            @Override
                            public void onClick(DialogInterface d, int w) {
                                result.confirm();
                            }
                        })
                        .setNegativeButton(R.string.cancel, new DialogInterface.OnClickListener() {
                            @Override
                            public void onClick(DialogInterface d, int w) {
                                result.cancel();
                            }
                        })
                        .setOnCancelListener(new DialogInterface.OnCancelListener() {
                            @Override
                            public void onCancel(DialogInterface d) {
                                result.cancel();
                            }
                        })
                        .show();
                return true;
            }

            @Override
            public boolean onJsPrompt(WebView view, String url, String message, String defaultValue,
                                      final JsPromptResult result) {
                final EditText input = new EditText(MainActivity.this);
                input.setSingleLine(true);
                if (defaultValue != null) input.setText(defaultValue);
                input.setSelection(input.getText().length());

                new AlertDialog.Builder(MainActivity.this)
                        .setMessage(message)
                        .setView(input)
                        .setPositiveButton(R.string.ok, new DialogInterface.OnClickListener() {
                            @Override
                            public void onClick(DialogInterface d, int w) {
                                result.confirm(input.getText().toString());
                            }
                        })
                        .setNegativeButton(R.string.cancel, new DialogInterface.OnClickListener() {
                            @Override
                            public void onClick(DialogInterface d, int w) {
                                result.cancel();
                            }
                        })
                        .setOnCancelListener(new DialogInterface.OnCancelListener() {
                            @Override
                            public void onCancel(DialogInterface d) {
                                result.cancel();
                            }
                        })
                        .show();
                return true;
            }

            @Override
            public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback,
                                             FileChooserParams params) {
                if (pendingFileCallback != null) {
                    pendingFileCallback.onReceiveValue(null);
                }
                pendingFileCallback = callback;
                Intent pick = new Intent(Intent.ACTION_GET_CONTENT);
                pick.addCategory(Intent.CATEGORY_OPENABLE);
                pick.setType("*/*");
                try {
                    startActivityForResult(
                            Intent.createChooser(pick, getString(R.string.choose_backup)), REQ_FILE);
                    return true;
                } catch (Exception e) {
                    pendingFileCallback = null;
                    return false;
                }
            }
        });

        web.addJavascriptInterface(new Bridge(), "AndroidBridge");

        ReminderScheduler.ensureChannel(this);
        setContentView(web);
        if (state != null) {
            web.restoreState(state);
        } else {
            web.loadUrl(START_URL);
        }
    }

    /* ---------------- 资源拦截：assets/www → https://appassets.local/ ---------------- */

    private WebResourceResponse serve(Uri uri) {
        String path = uri.getPath();
        if (path == null || path.isEmpty() || "/".equals(path)) path = "/index.html";
        String rel = path.startsWith("/") ? path.substring(1) : path;
        if (rel.contains("..")) return null;

        InputStream in = openAsset(rel);
        if (in != null) return response(mimeOf(rel), charsetOf(rel), in);

        // 单页应用：没有扩展名的路径回退到首页
        if (rel.indexOf('.') < 0) {
            InputStream index = openAsset("index.html");
            if (index != null) return response("text/html", "utf-8", index);
        }
        return new WebResourceResponse("text/plain", "utf-8", 404, "Not Found",
                plainHeaders(), new ByteArrayInputStream("Not Found".getBytes(Charset.forName("UTF-8"))));
    }

    private InputStream openAsset(String rel) {
        try {
            return getAssets().open("www/" + rel);
        } catch (IOException e) {
            return null;
        }
    }

    private WebResourceResponse response(String mime, String charset, InputStream in) {
        return new WebResourceResponse(mime, charset, 200, "OK", plainHeaders(), in);
    }

    private Map<String, String> plainHeaders() {
        Map<String, String> h = new HashMap<>();
        h.put("Cache-Control", "no-store");
        // Defense in depth for the WebView that exposes AndroidBridge. Inline styles
        // are needed for dynamic CSS custom properties; scripts must come from the
        // bundled origin only, and any network egress is blocked.
        h.put("Content-Security-Policy",
                "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; "
                        + "img-src 'self' data:; connect-src 'none'; object-src 'none'; "
                        + "base-uri 'none'; form-action 'none'; frame-src 'none'");
        h.put("X-Content-Type-Options", "nosniff");
        return h;
    }

    private static String mimeOf(String rel) {
        String p = rel.toLowerCase();
        if (p.endsWith(".html") || p.endsWith(".htm")) return "text/html";
        if (p.endsWith(".css")) return "text/css";
        if (p.endsWith(".js") || p.endsWith(".mjs")) return "application/javascript";
        if (p.endsWith(".json") || p.endsWith(".webmanifest")) return "application/json";
        if (p.endsWith(".png")) return "image/png";
        if (p.endsWith(".jpg") || p.endsWith(".jpeg")) return "image/jpeg";
        if (p.endsWith(".webp")) return "image/webp";
        if (p.endsWith(".svg")) return "image/svg+xml";
        if (p.endsWith(".ico")) return "image/x-icon";
        if (p.endsWith(".woff2")) return "font/woff2";
        if (p.endsWith(".woff")) return "font/woff";
        return "application/octet-stream";
    }

    private static String charsetOf(String rel) {
        String m = mimeOf(rel);
        if (m.startsWith("text/") || m.contains("javascript") || m.contains("json")
                || m.contains("svg")) {
            return "utf-8";
        }
        return null;
    }

    /* ---------------- 原生桥：导出备份 ---------------- */

    private class Bridge {
        private static final String APP_DATA_PREFS = "daysmatter_app_data";
        private static final String APP_DATA_KEY = "state_json";
        private static final String APP_DATA_BACKUP_KEY = "state_json_backup";

        @JavascriptInterface
        public String getAppData() {
            return getSharedPreferences(APP_DATA_PREFS, MODE_PRIVATE)
                    .getString(APP_DATA_KEY, null);
        }

        @JavascriptInterface
        public boolean saveAppData(String json) {
            if (json == null || json.length() > 8 * 1024 * 1024) return false;
            android.content.SharedPreferences prefs = getSharedPreferences(APP_DATA_PREFS, MODE_PRIVATE);
            String previous = prefs.getString(APP_DATA_KEY, null);
            android.content.SharedPreferences.Editor editor = prefs.edit().putString(APP_DATA_KEY, json);
            // Keep the last good snapshot so overwrite imports and resets are recoverable.
            if (previous != null && !previous.equals(json)) {
                editor.putString(APP_DATA_BACKUP_KEY, previous);
            }
            return editor.commit();
        }

        @JavascriptInterface
        public boolean hasAppDataBackup() {
            return getSharedPreferences(APP_DATA_PREFS, MODE_PRIVATE)
                    .getString(APP_DATA_BACKUP_KEY, null) != null;
        }

        @JavascriptInterface
        public boolean restoreAppDataBackup() {
            android.content.SharedPreferences prefs = getSharedPreferences(APP_DATA_PREFS, MODE_PRIVATE);
            String backup = prefs.getString(APP_DATA_BACKUP_KEY, null);
            if (backup == null || backup.length() > 8 * 1024 * 1024) return false;
            String current = prefs.getString(APP_DATA_KEY, null);
            android.content.SharedPreferences.Editor editor = prefs.edit().putString(APP_DATA_KEY, backup);
            // Swap the pre-restore state into the backup slot so restoring is also reversible.
            if (current != null && !current.equals(backup)) {
                editor.putString(APP_DATA_BACKUP_KEY, current);
            }
            return editor.commit();
        }

        @JavascriptInterface
        public void saveText(final String name, final String content) {
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    String msg = doSave(name, content);
                    Toast.makeText(MainActivity.this, msg, Toast.LENGTH_LONG).show();
                }
            });
        }

        @JavascriptInterface
        public void updateWidget(String json) {
            try {
                CountdownWidgetProvider.updateAll(MainActivity.this, json);
            } catch (Exception ignored) {
                // Widget failures must not affect the main app.
            }
        }

        @JavascriptInterface
        public String scheduleReminders(String json) {
            try {
                ReminderScheduler.ensureChannel(MainActivity.this);
                ReminderScheduler.replace(MainActivity.this, json);
                return "已安排原生提醒";
            } catch (Exception e) {
                return "提醒安排失败：" + e.getMessage();
            }
        }

        @JavascriptInterface
        public boolean wasReminderFired(String key) {
            return ReminderReceiver.wasFired(MainActivity.this, key);
        }

        @JavascriptInterface
        public boolean hasNotificationPermission() {
            return Build.VERSION.SDK_INT < 33 || checkSelfPermission("android.permission.POST_NOTIFICATIONS") == android.content.pm.PackageManager.PERMISSION_GRANTED;
        }

        @JavascriptInterface
        public void requestNotificationPermission() {
            runOnUiThread(new Runnable() {
                @Override public void run() {
                    if (Build.VERSION.SDK_INT >= 33 && checkSelfPermission("android.permission.POST_NOTIFICATIONS") != android.content.pm.PackageManager.PERMISSION_GRANTED) {
                        requestPermissions(new String[]{"android.permission.POST_NOTIFICATIONS"}, 301);
                    }
                }
            });
        }

        @JavascriptInterface
        public void testNotification() {
            runOnUiThread(new Runnable() {
                @Override public void run() {
                    if (Build.VERSION.SDK_INT >= 33 && checkSelfPermission("android.permission.POST_NOTIFICATIONS") != android.content.pm.PackageManager.PERMISSION_GRANTED) {
                        Toast.makeText(MainActivity.this, "请先开启通知权限", Toast.LENGTH_SHORT).show();
                        return;
                    }
                    ReminderReceiver.showNotification(MainActivity.this, "刻度 · 测试通知",
                            "通知功能正常，系统提醒通道已准备就绪。", 90001);
                }
            });
        }

        @JavascriptInterface
        public boolean canScheduleExactAlarms() {
            return ReminderScheduler.canScheduleExact(MainActivity.this);
        }

        @JavascriptInterface
        public void requestExactAlarmAccess() {
            runOnUiThread(new Runnable() {
                @Override public void run() {
                    if (!ReminderScheduler.canScheduleExact(MainActivity.this)) {
                        try { ReminderScheduler.openExactAlarmSettings(MainActivity.this); }
                        catch (Exception e) { Toast.makeText(MainActivity.this, "无法打开精确闹钟设置", Toast.LENGTH_LONG).show(); }
                    }
                }
            });
        }
    }

    private String doSave(String name, String content) {
        try {
            byte[] bytes = content.getBytes(Charset.forName("UTF-8"));
            if (Build.VERSION.SDK_INT >= 29) {
                return MediaStoreSaver.save(this, name, bytes);
            }
            File dir = getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS);
            if (dir == null) dir = getFilesDir();
            File f = new File(dir, name);
            FileOutputStream fos = new FileOutputStream(f);
            fos.write(bytes);
            fos.close();
            return "已导出到 " + f.getAbsolutePath();
        } catch (Exception e) {
            return "导出失败：" + e.getMessage();
        }
    }

    /** 单独成类，避免旧系统加载到 API 29 才有的 MediaStore.Downloads。 */
    private static class MediaStoreSaver {
        static String save(Activity ctx, String name, byte[] bytes) throws IOException {
            ContentValues cv = new ContentValues();
            cv.put(MediaStore.MediaColumns.DISPLAY_NAME, name);
            cv.put(MediaStore.MediaColumns.MIME_TYPE, "application/json");
            cv.put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS);
            Uri uri = ctx.getContentResolver()
                    .insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, cv);
            if (uri == null) return "导出失败：无法写入下载目录";
            OutputStream os = ctx.getContentResolver().openOutputStream(uri);
            if (os == null) return "导出失败：无法写入下载目录";
            os.write(bytes);
            os.close();
            return "已导出到「下载/" + name + "」";
        }
    }

    /* ---------------- 返回键 ---------------- */

    @Override
    public void onBackPressed() {
        web.evaluateJavascript(
                "(function(){try{return window.__androidBack?window.__androidBack():false}catch(e){return false}})()",
                new ValueCallback<String>() {
                    @Override
                    public void onReceiveValue(String value) {
                        if (!"true".equals(value)) finish();
                    }
                });
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        if (requestCode == REQ_FILE) {
            if (pendingFileCallback == null) return;
            Uri[] out = null;
            if (resultCode == RESULT_OK && data != null) {
                if (data.getClipData() != null) {
                    int n = data.getClipData().getItemCount();
                    out = new Uri[n];
                    for (int i = 0; i < n; i++) out[i] = data.getClipData().getItemAt(i).getUri();
                } else if (data.getData() != null) {
                    out = new Uri[]{data.getData()};
                }
            }
            pendingFileCallback.onReceiveValue(out);
            pendingFileCallback = null;
            return;
        }
        super.onActivityResult(requestCode, resultCode, data);
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (web != null) {
            web.postDelayed(new Runnable() {
                @Override public void run() {
                    if (web != null) web.evaluateJavascript(
                            "try{if(window.refreshDateState)refreshDateState();if(window.updateNotifyUI)updateNotifyUI();if(window.syncNativeReminders)syncNativeReminders()}catch(e){}",
                            null);
                }
            }, 350);
        }
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] grantResults) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        if (requestCode == 301 && web != null) {
            web.evaluateJavascript("try{if(window.updateNotifyUI)updateNotifyUI();if(window.syncNativeReminders)syncNativeReminders()}catch(e){}", null);
        }
    }

    @Override
    protected void onSaveInstanceState(Bundle out) {
        super.onSaveInstanceState(out);
        web.saveState(out);
    }

    @Override
    protected void onDestroy() {
        if (web != null) {
            web.loadUrl("about:blank");
            web.destroy();
            web = null;
        }
        super.onDestroy();
    }
}
