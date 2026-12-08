package com.xivduo.app;

import android.app.Activity;
import android.app.ActivityOptions;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.pm.PackageInstaller;
import android.net.Uri;
import android.os.Handler;
import android.provider.Settings;
import android.webkit.WebView;
import android.widget.Toast;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;

/**
 * In-app updates: asks GitHub for the latest release, and when it is newer than this build,
 * downloads its APK and hands it to Android's installer (the user still confirms the install).
 * The page follows along through DuoNative.updateInfo() and window.onDuoUpdate(info).
 */
final class Updater {

    static final String LATEST = "https://api.github.com/repos/NoName4U/XIV-Duo/releases/latest";
    static final String ASSET = "xivduo-companion.apk";
    static final String ACTION = "com.xivduo.app.INSTALL_RESULT";
    static final String KEY_CHECKED = "updateChecked";
    static final long AUTO_EVERY = 6 * 3600_000L;

    private final Activity act;
    private final WebView web;
    private final Handler main;
    private final String current;
    private boolean receiverOn = false;

    // what the page shows: idle | checking | current | available | permission | downloading | installing | error
    private volatile String state = "idle";
    private volatile String latest = "";
    private volatile String apkUrl = "";
    private volatile int progress = 0;
    private volatile String error = "";

    Updater(Activity act, WebView web, Handler main) {
        this.act = act;
        this.web = web;
        this.main = main;
        String v = "0";
        try { v = act.getPackageManager().getPackageInfo(act.getPackageName(), 0).versionName; } catch (Exception ignored) { }
        current = v;
    }

    String info() {
        try {
            return new JSONObject().put("state", state).put("current", current).put("latest", latest)
                    .put("progress", progress).put("error", error).toString();
        } catch (Exception e) {
            return "{}";
        }
    }

    private void set(String s) {
        state = s;
        final String js = "window.onDuoUpdate&&window.onDuoUpdate(" + info() + ")";
        main.post(new Runnable() { @Override public void run() { web.evaluateJavascript(js, null); } });
    }

    /** On app start, at most every few hours: a toast when a new version is out. */
    void autoCheck(android.content.SharedPreferences prefs) {
        long now = System.currentTimeMillis();
        if (now - prefs.getLong(KEY_CHECKED, 0) < AUTO_EVERY) return;
        prefs.edit().putLong(KEY_CHECKED, now).apply();
        check(true);
    }

    void check(final boolean quiet) {
        if (state.equals("checking") || state.equals("downloading") || state.equals("installing")) return;
        set("checking");
        new Thread(new Runnable() { @Override public void run() {
            try {
                JSONObject rel = new JSONObject(get(LATEST));
                String tag = rel.optString("tag_name", "").replaceFirst("^[vV]", "");
                String url = "";
                JSONArray assets = rel.optJSONArray("assets");
                for (int i = 0; assets != null && i < assets.length(); i++) {
                    JSONObject a = assets.getJSONObject(i);
                    if (ASSET.equals(a.optString("name"))) url = a.optString("browser_download_url");
                }
                latest = tag;
                apkUrl = url;
                boolean newer = !url.isEmpty() && newer(tag, current);
                set(newer ? "available" : "current");
                if (newer && quiet) main.post(new Runnable() { @Override public void run() {
                    Toast.makeText(act, "XIV Duo " + latest + " is available: update from the connect screen or Settings",
                            Toast.LENGTH_LONG).show();
                }});
            } catch (Exception e) {
                error = quiet ? "" : "Couldn't reach GitHub";
                set(quiet ? "idle" : "error");
            }
        }}, "update-check").start();
    }

    void install() {
        if (!state.equals("available") && !state.equals("permission") && !state.equals("error")) return;
        if (apkUrl.isEmpty()) { check(false); return; }
        if (!act.getPackageManager().canRequestPackageInstalls()) {
            // Android asks once per app: "Allow from this source"
            set("permission");
            try {
                act.startActivity(new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                        Uri.parse("package:" + act.getPackageName())));
            } catch (Exception ignored) { }
            return;
        }
        progress = 0;
        set("downloading");
        new Thread(new Runnable() { @Override public void run() {
            PackageInstaller pi = act.getPackageManager().getPackageInstaller();
            PackageInstaller.Session session = null;
            int id = -1;
            try {
                HttpURLConnection c = open(apkUrl);
                long total = c.getContentLengthLong();
                PackageInstaller.SessionParams p = new PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL);
                p.setAppPackageName(act.getPackageName());
                if (total > 0) p.setSize(total);
                id = pi.createSession(p);
                session = pi.openSession(id);
                try (InputStream in = c.getInputStream(); OutputStream out = session.openWrite(ASSET, 0, total)) {
                    byte[] buf = new byte[64 * 1024];
                    long done = 0;
                    int n, shown = -1;
                    while ((n = in.read(buf)) > 0) {
                        out.write(buf, 0, n);
                        done += n;
                        int pct = total > 0 ? (int) (done * 100 / total) : 0;
                        if (pct / 5 != shown) { shown = pct / 5; progress = pct; set("downloading"); }
                    }
                    session.fsync(out);
                }
                listen();
                Intent result = new Intent(ACTION).setPackage(act.getPackageName());
                PendingIntent pend = PendingIntent.getBroadcast(act, id, result,
                        PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_MUTABLE);
                session.commit(pend.getIntentSender());
                session.close();
                set("installing");
            } catch (Exception e) {
                if (session != null) session.abandon();
                error = "Download failed";
                set("error");
            }
        }}, "update-install").start();
    }

    /** Back from the "install unknown apps" setting: the button is live again. */
    void onResume() {
        if (state.equals("permission") && act.getPackageManager().canRequestPackageInstalls()) set("available");
    }

    void stop() {
        if (receiverOn) { act.unregisterReceiver(receiver); receiverOn = false; }
    }

    private void listen() {
        if (receiverOn) return;
        act.registerReceiver(receiver, new IntentFilter(ACTION), Context.RECEIVER_NOT_EXPORTED);
        receiverOn = true;
    }

    private final BroadcastReceiver receiver = new BroadcastReceiver() {
        @Override public void onReceive(Context ctx, Intent i) {
            int status = i.getIntExtra(PackageInstaller.EXTRA_STATUS, PackageInstaller.STATUS_FAILURE);
            if (status == PackageInstaller.STATUS_PENDING_USER_ACTION) {
                Intent confirm = i.getParcelableExtra(Intent.EXTRA_INTENT, Intent.class);
                if (confirm == null) return;
                // keep Android's "update this app?" dialog on the screen the user is tapping
                try {
                    ActivityOptions o = ActivityOptions.makeBasic().setLaunchDisplayId(act.getDisplay().getDisplayId());
                    act.startActivity(confirm, o.toBundle());
                } catch (Exception e) {
                    act.startActivity(confirm.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
                }
            } else if (status == PackageInstaller.STATUS_FAILURE_ABORTED) {
                set("available"); // cancelled: offer it again
            } else if (status != PackageInstaller.STATUS_SUCCESS) {
                String m = i.getStringExtra(PackageInstaller.EXTRA_STATUS_MESSAGE);
                error = status == PackageInstaller.STATUS_FAILURE_CONFLICT || status == PackageInstaller.STATUS_FAILURE_INCOMPATIBLE
                        ? "Android refused the update (different signature?): install it from GitHub instead"
                        : (m == null ? "Install failed" : m);
                set("error");
            }
            // success: Android restarts the app on the new version
        }
    };

    static boolean newer(String a, String b) {
        String[] x = a.split("[.\\-+]"), y = b.split("[.\\-+]");
        for (int i = 0; i < Math.max(x.length, y.length); i++) {
            int p = i < x.length ? num(x[i]) : 0, q = i < y.length ? num(y[i]) : 0;
            if (p != q) return p > q;
        }
        return false;
    }

    private static int num(String s) {
        try { return Integer.parseInt(s.replaceAll("\\D.*$", "")); } catch (Exception e) { return 0; }
    }

    private static HttpURLConnection open(String url) throws java.io.IOException {
        // follow redirects by hand: GitHub sends release downloads to another host
        for (int hops = 0; hops < 5; hops++) {
            HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
            c.setConnectTimeout(10_000);
            c.setReadTimeout(20_000);
            c.setInstanceFollowRedirects(false);
            c.setRequestProperty("User-Agent", "XIV-Duo-App");
            c.setRequestProperty("Accept", url.startsWith("https://api.github.com") ? "application/vnd.github+json" : "*/*");
            int code = c.getResponseCode();
            if (code >= 300 && code < 400 && c.getHeaderField("Location") != null) {
                url = new URL(new URL(url), c.getHeaderField("Location")).toString();
                c.disconnect();
                continue;
            }
            if (code != 200) throw new java.io.IOException("HTTP " + code);
            return c;
        }
        throw new java.io.IOException("too many redirects");
    }

    private static String get(String url) throws java.io.IOException {
        HttpURLConnection c = open(url);
        try (InputStream in = c.getInputStream()) {
            java.io.ByteArrayOutputStream b = new java.io.ByteArrayOutputStream();
            byte[] buf = new byte[16 * 1024];
            int n;
            while ((n = in.read(buf)) > 0) b.write(buf, 0, n);
            return b.toString("UTF-8");
        }
    }
}
