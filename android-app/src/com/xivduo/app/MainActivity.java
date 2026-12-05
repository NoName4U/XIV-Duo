package com.xivduo.app;

import android.app.Activity;
import android.content.Context;
import android.hardware.display.DisplayManager;
import android.os.Bundle;
import android.os.Handler;
import android.util.DisplayMetrics;
import android.view.Display;
import android.view.KeyEvent;
import android.view.WindowManager;
import android.view.inputmethod.InputMethodManager;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.TextView;
import android.widget.Toast;

/**
 * FFXIV companion for the second (lower) screen of a dual-screen Android handheld.
 * 1) Moves its own window to the second screen (presentation display, else any non-main display).
 * 2) If a saved PC answers, opens the companion right away; otherwise shows the connect screen.
 */
public class MainActivity extends Activity {

    static final String PREFS = "xivduo";
    static final String KEY_LAST = "lastUrl";
    static final String PICKER = "file:///android_asset/picker.html";

    private WebView web;
    private Discovery discovery;
    private final Handler main = new Handler(android.os.Looper.getMainLooper());
    private android.content.SharedPreferences prefs;
    private volatile String activeUrl = null;
    private boolean probing = false;
    private static volatile boolean sSecondaryResumed = false;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        if (getIntent().hasExtra("on-secondary")) sSecondaryResumed = true;
        if (!relocateToSecondScreen()) return; // restarted on the lower screen

        prefs = getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        discovery = new Discovery(this);

        FrameLayout root = new FrameLayout(this);
        web = new WebView(this);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setAllowFileAccess(true);
        s.setTextZoom(100);
        web.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
                return false;
            }

            @Override
            public void onReceivedError(WebView v, android.webkit.WebResourceRequest r,
                                        android.webkit.WebResourceError e) {
                if (r.isForMainFrame() && activeUrl != null) {
                    main.post(new Runnable() {
                        @Override public void run() {
                            Toast.makeText(MainActivity.this, "Lost the connection to the PC", Toast.LENGTH_SHORT).show();
                            showPicker();
                        }
                    });
                }
            }

            @Override
            public void onPageFinished(WebView v, String url) {
                // The window starts without input focus (the connect screen too); it only takes focus when a
                // text field is tapped (requestTextFocus). A focusable window would push the game to the background.
                setInputFocusable(false);
            }
        });
        web.addJavascriptInterface(new NativeApi(), "DuoNative");
        root.addView(web, new FrameLayout.LayoutParams(-1, -1));
        setContentView(root);

        discovery.startNsd();
        String last = prefs.getString(KEY_LAST, "");
        if (!last.isEmpty()) {
            discovery.testAlive(last, new Discovery.AliveCallback() {
                @Override public void onResult(final boolean alive) {
                    main.post(new Runnable() {
                        @Override public void run() {
                            if (alive) openEndpoint(last);
                            else loadInitialPicker();
                        }
                    });
                }
            });
        } else {
            loadInitialPicker();
        }
    }

    private void loadInitialPicker() {
        web.loadUrl(PICKER);
        main.postDelayed(new Runnable() {
            @Override public void run() {
                if (activeUrl == null) discovery.scan(0);
            }
        }, 300);
    }

    /**
     * Tries to move to the second screen without closing itself first: finish() only once the new
     * instance has resumed (a static handshake). Some vendors silently refuse startActivity with a
     * launchDisplayId (the 0.4.16/17 "flicker"); then we keep running here.
     * Returns false only when another instance has surely taken over (finish scheduled).
     */
    private boolean relocateToSecondScreen() {
        final int target = findSecondScreen();
        if (target < 0) return true; // no second screen: run where we are
        final long id = target;
        if (getDisplay().getDisplayId() == id) return true; // already on the second screen
        if (getIntent().hasExtra("on-secondary")) return true; // the extra was ignored: run where we are
        sSecondaryResumed = false;
        try {
            android.app.ActivityOptions opts = android.app.ActivityOptions.makeBasic();
            opts.setLaunchDisplayId((int) id);
            startActivity(getIntent().putExtra("on-secondary", true), opts.toBundle());
        } catch (Exception e) {
            return true; // not allowed: run on this screen
        }
        main.postDelayed(new Runnable() {
            @Override public void run() {
                if (sSecondaryResumed) finish(); // the instance on the lower screen took over
                // otherwise the vendor refused the launch: keep running here
            }
        }, 1200);
        return true;
    }

    /**
     * Picks the second screen. The AYN Thor exposes its lower screen as a "presentation" display;
     * other dual-screen handhelds (e.g. Retroid Pocket Duo) may expose it only as a plain secondary
     * display, so fall back to any display that isn't the main one. Returns -1 when there's none.
     */
    private int findSecondScreen() {
        DisplayManager dm = (DisplayManager) getSystemService(Context.DISPLAY_SERVICE);
        Display[] pres = dm.getDisplays(DisplayManager.DISPLAY_CATEGORY_PRESENTATION);
        if (pres != null && pres.length > 0) return pres[0].getDisplayId();
        for (Display d : dm.getDisplays()) {
            if (d.getDisplayId() != Display.DEFAULT_DISPLAY && d.getState() != Display.STATE_OFF)
                return d.getDisplayId();
        }
        return -1;
    }

    /** True when this window is on a second screen (the game/stream has the main one). */
    private boolean onSecondScreen() {
        Display d = getDisplay();
        return d != null && d.getDisplayId() != Display.DEFAULT_DISPLAY;
    }

    private void showPicker() {
        activeUrl = null;
        web.loadUrl(PICKER);
    }

    private void openEndpoint(String url) {
        activeUrl = url;
        prefs.edit().putString(KEY_LAST, url).apply();
        web.loadUrl(url);
        setInputFocusable(false); // the companion doesn't take focus from the game (top screen)
        startProbing();
    }

    private void startProbing() {
        if (probing) return;
        probing = true;
        main.postDelayed(new Runnable() {
            @Override
            public void run() {
                if (activeUrl == null || isFinishing() || isDestroyed()) { probing = false; return; }
                try {
                    final Runnable self = this;
                    discovery.testAlive(activeUrl, new Discovery.AliveCallback() {
                        @Override public void onResult(boolean alive) {
                            if (isFinishing() || isDestroyed()) return;
                            if (!alive) {
                                main.post(new Runnable() {
                                    @Override public void run() { showPicker(); }
                                });
                            } else {
                                main.postDelayed(self, 4000);
                            }
                        }
                    });
                } catch (java.util.concurrent.RejectedExecutionException e) {
                    probing = false; // discovery already finished in this instance
                }
            }
        }, 4000);
    }

    @Override
    protected void onNewIntent(android.content.Intent intent) {
        super.onNewIntent(intent);
        if (intent.hasExtra("on-secondary")) sSecondaryResumed = true;
        setIntent(intent);
    }

    @Override
    protected void onDestroy() {
        main.removeCallbacksAndMessages(null); // drop pending runnables (probe/relocate)
        probing = false;
        if (discovery != null) discovery.stop(); // relocate() can finish the activity before it starts
        super.onDestroy();
    }

    /**
     * Gives the lower-screen window input focus or not.
     * true (connect screen / typing): takes focus so the keyboard can open. false (companion): the window
     * doesn't take focus from the game on the top screen, so controller and keyboard go to FFXIV. Touch still works.
     */
    private void setInputFocusable(final boolean on) {
        runOnUiThread(new Runnable() { @Override public void run() {
            // Single-screen phone (nothing to protect on another screen): stay a normal app.
            if (on || !onSecondScreen()) {
                getWindow().clearFlags(WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE);
            } else {
                getWindow().addFlags(WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE);
            }
        }});
    }

    @Override
    public boolean onKeyDown(int keyCode, KeyEvent event) {
        int source = event.getSource();
        // SOURCE_KEYBOARD=0x1, SOURCE_JOYSTICK=0x10, SOURCE_GAMEPAD=0x20 (missing from this android.jar)
        boolean fromController = (source & (0x1 | 0x10 | 0x20)) != 0;
        // KEYCODE_BUTTON_A..Z exist in this jar (BUTTON_T doesn't); the gaps between them never occur
        boolean isGamepadKey = (keyCode >= KeyEvent.KEYCODE_BUTTON_A && keyCode <= KeyEvent.KEYCODE_BUTTON_Z)
                || keyCode == KeyEvent.KEYCODE_DPAD_CENTER;
        boolean isCompanion = activeUrl != null && !PICKER.equals(activeUrl) && onSecondScreen();
        if (fromController && isGamepadKey
                && keyCode != KeyEvent.KEYCODE_BACK
                && keyCode != KeyEvent.KEYCODE_VOLUME_UP
                && keyCode != KeyEvent.KEYCODE_VOLUME_DOWN
                && isCompanion) {
            return true; // swallow the key: the game on the top screen keeps the controller; this screen is touch only
        }
        return super.onKeyDown(keyCode, event);
    }

    /** Objects exposed to picker.html. */
    private class NativeApi {

        @android.webkit.JavascriptInterface
        public String getState() {
            return discovery.stateJson();
        }

        @android.webkit.JavascriptInterface
        public void scan() {
            discovery.scan(0);
        }

        @android.webkit.JavascriptInterface
        public void open(final String url) {
            main.post(new Runnable() {
                @Override public void run() { openEndpoint(url); }
            });
        }

        @android.webkit.JavascriptInterface
        public void openDemo() {
            main.post(new Runnable() { @Override public void run() {
                activeUrl = "demo";
                web.loadUrl("file:///android_asset/companion/index.html?demo=1");
                setInputFocusable(false); // demo mode is a companion screen too
            }});
        }

        @android.webkit.JavascriptInterface
        public void log(String msg) {
            android.util.Log.i("ThorXivJS", msg);
        }

        @android.webkit.JavascriptInterface
        public void requestTextFocus() {
            runOnUiThread(new Runnable() { @Override public void run() {
                setInputFocusable(true);
                InputMethodManager imm = (InputMethodManager) getSystemService(Context.INPUT_METHOD_SERVICE);
                imm.showSoftInput(web, InputMethodManager.SHOW_IMPLICIT);
            }});
        }

        @android.webkit.JavascriptInterface
        public void releaseTextFocus() {
            runOnUiThread(new Runnable() { @Override public void run() {
                // hide the keyboard before the window gives up focus
                InputMethodManager imm = (InputMethodManager) getSystemService(Context.INPUT_METHOD_SERVICE);
                imm.hideSoftInputFromWindow(web.getWindowToken(), 0);
                setInputFocusable(false);
            }});
        }
    }
}
