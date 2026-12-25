package online.wadj.hbi;

import android.animation.Animator;
import android.animation.AnimatorSet;
import android.animation.ObjectAnimator;
import android.animation.ValueAnimator;
import android.annotation.SuppressLint;
import android.app.DownloadManager;
import android.content.ActivityNotFoundException;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.graphics.Bitmap;
import android.graphics.Color;
import android.net.ConnectivityManager;
import android.net.NetworkCapabilities;
import android.net.Uri;
import android.net.http.SslError;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.os.Handler;
import android.os.Looper;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.os.VibratorManager;
import android.provider.Settings;
import android.view.HapticFeedbackConstants;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowManager;
import android.view.animation.AccelerateDecelerateInterpolator;
import android.view.animation.DecelerateInterpolator;
import android.view.animation.LinearInterpolator;
import android.webkit.CookieManager;
import android.webkit.DownloadListener;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.SslErrorHandler;
import android.webkit.URLUtil;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.ProgressBar;
import android.widget.ScrollView;
import android.widget.TextView;
import android.widget.Toast;

import androidx.activity.EdgeToEdge;
import androidx.activity.OnBackPressedCallback;
import androidx.activity.result.ActivityResultLauncher;
import androidx.activity.result.contract.ActivityResultContracts;
import androidx.annotation.NonNull;
import androidx.appcompat.app.AppCompatActivity;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import androidx.swiperefreshlayout.widget.SwipeRefreshLayout;
import androidx.webkit.WebMessageCompat;
import androidx.webkit.WebViewCompat;
import androidx.webkit.WebViewFeature;

import java.util.ArrayList;
import java.util.Collections;
import java.util.List;

public class MainActivity extends AppCompatActivity {
    private static final String APP_ORIGIN = "https://hbi.wadj.online";
    private static final String APP_HOST = "hbi.wadj.online";
    private static final String DEFAULT_URL = APP_ORIGIN + "/mobile-bench";
    private static final String LEGACY_BENCH_ACTION = "online.wadj.hbi.OPEN_LEGACY_BENCH";
    private static final String LAST_URL_STATE = "sesen.lastRequestedUrl";
    private static final String HAPTICS_CHANNEL = "SesenNativeHaptics";
    private static final String LOGIN_URL = APP_ORIGIN + "/login";
    private static final long SPLASH_TIMEOUT_MS = 12_000L;

    private FrameLayout rootContainer;
    private SwipeRefreshLayout swipeRefresh;
    private WebView webView;
    private ProgressBar progressBar;
    private View splashOverlay;
    private ScrollView errorOverlay;
    private TextView errorTitle;
    private TextView errorBody;

    private final Handler mainHandler = new Handler(Looper.getMainLooper());
    private final Runnable hideSplashRunnable = this::hideSplash;
    private final List<Animator> splashAnimators = new ArrayList<>();
    private ValueCallback<Uri[]> filePathCallback;
    private ActivityResultLauncher<Intent> fileChooserLauncher;
    private boolean mainFrameFailed = false;
    private String lastRequestedUrl = DEFAULT_URL;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        EdgeToEdge.enable(this);
        super.onCreate(savedInstanceState);
        if (openLegacyBench(getIntent())) {
            finish();
            return;
        }
        setContentView(R.layout.activity_main);

        configureSystemBars();

        rootContainer = findViewById(R.id.rootContainer);
        swipeRefresh = findViewById(R.id.swipeRefresh);
        webView = findViewById(R.id.webView);
        progressBar = findViewById(R.id.progressBar);
        splashOverlay = findViewById(R.id.splashOverlay);
        errorOverlay = findViewById(R.id.errorOverlay);
        errorTitle = findViewById(R.id.errorTitle);
        errorBody = findViewById(R.id.errorBody);

        Button retryButton = findViewById(R.id.retryButton);
        Button loginButton = findViewById(R.id.loginButton);
        Button browserButton = findViewById(R.id.browserButton);

        ViewCompat.setOnApplyWindowInsetsListener(rootContainer, (view, windowInsets) -> {
            Insets bars = windowInsets.getInsets(
                    WindowInsetsCompat.Type.systemBars()
                            | WindowInsetsCompat.Type.displayCutout()
                            | WindowInsetsCompat.Type.ime()
            );
            view.setPadding(bars.left, bars.top, bars.right, bars.bottom);
            return WindowInsetsCompat.CONSUMED;
        });

        fileChooserLauncher = registerForActivityResult(
                new ActivityResultContracts.StartActivityForResult(),
                result -> {
                    if (filePathCallback == null) return;
                    Uri[] uris = null;
                    if (result.getResultCode() == RESULT_OK && result.getData() != null) {
                        uris = WebChromeClient.FileChooserParams.parseResult(
                                result.getResultCode(),
                                result.getData()
                        );
                    }
                    filePathCallback.onReceiveValue(uris);
                    filePathCallback = null;
                }
        );

        configureSwipeRefresh();
        configureWebView();

        retryButton.setOnClickListener(v -> loadTarget(lastRequestedUrl));
        loginButton.setOnClickListener(v -> loadTarget(LOGIN_URL));
        browserButton.setOnClickListener(v -> openInBrowser(lastRequestedUrl));

        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                if (webView != null && webView.canGoBack()) {
                    errorOverlay.setVisibility(View.GONE);
                    webView.goBack();
                } else {
                    setEnabled(false);
                    getOnBackPressedDispatcher().onBackPressed();
                }
            }
        });

        String initialUrl = resolveSafeLaunchUrl(getIntent());
        if (savedInstanceState != null) {
            initialUrl = savedInstanceState.getString(LAST_URL_STATE, initialUrl);
            if (webView.restoreState(savedInstanceState) != null) {
                lastRequestedUrl = isTrustedAppUrl(initialUrl) ? initialUrl : DEFAULT_URL;
                hideSplash();
                return;
            }
        }
        startSplashAnimations();
        loadTarget(initialUrl);
    }

    @Override
    protected void onNewIntent(@NonNull Intent intent) {
        super.onNewIntent(intent);
        if (openLegacyBench(intent)) return;
        setIntent(intent);
        String url = resolveSafeLaunchUrl(intent);
        if (isTrustedAppUrl(url)) {
            loadTarget(url);
        }
    }

    private void configureSystemBars() {
        WindowInsetsControllerCompat controller =
                new WindowInsetsControllerCompat(getWindow(), getWindow().getDecorView());
        controller.setAppearanceLightStatusBars(false);
        controller.setAppearanceLightNavigationBars(false);
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.VANILLA_ICE_CREAM) {
            getWindow().setStatusBarColor(Color.parseColor("#080E12"));
            getWindow().setNavigationBarColor(Color.parseColor("#080E12"));
        }
    }

    private void configureSwipeRefresh() {
        swipeRefresh.setColorSchemeResources(R.color.sesen_cyan, R.color.sesen_gold);
        swipeRefresh.setProgressBackgroundColorSchemeResource(R.color.sesen_panel);
        swipeRefresh.setOnChildScrollUpCallback((parent, child) -> {
            if (webView == null) return true;
            String url = webView.getUrl();
            // Avoid accidental reloads during frantic live bench taps.
            if (url != null && (url.contains("/mobile-bench") || url.contains("mode=bench"))) {
                return true;
            }
            return webView.canScrollVertically(-1);
        });
        swipeRefresh.setOnRefreshListener(() -> {
            if (webView == null) {
                swipeRefresh.setRefreshing(false);
                return;
            }
            mainFrameFailed = false;
            errorOverlay.setVisibility(View.GONE);
            webView.reload();
        });
    }

    @SuppressLint("SetJavaScriptEnabled")
    private void configureWebView() {
        webView.setBackgroundColor(Color.parseColor("#080E12"));
        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(true);
        settings.setLoadWithOverviewMode(true);
        settings.setUseWideViewPort(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        settings.setMediaPlaybackRequiresUserGesture(false);
        settings.setSupportMultipleWindows(false);
        settings.setCacheMode(WebSettings.LOAD_DEFAULT);

        CookieManager.getInstance().setAcceptCookie(true);
        CookieManager.getInstance().setAcceptThirdPartyCookies(webView, false);

        webView.setWebViewClient(new SesenWebViewClient());
        webView.setWebChromeClient(new SesenWebChromeClient());
        webView.setDownloadListener(new SesenDownloadListener());
        configureHaptics(webView);
    }

    private void configureHaptics(WebView view) {
        if (!WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)
                || !WebViewFeature.isFeatureSupported(WebViewFeature.DOCUMENT_START_SCRIPT)) return;

        WebViewCompat.addWebMessageListener(
                view, HAPTICS_CHANNEL, Collections.singleton(APP_ORIGIN),
                (source, message, origin, isMainFrame, reply) -> {
                    if (source == webView && isMainFrame && isTrustedAppUrl(origin.toString())
                            && message.getType() == WebMessageCompat.TYPE_STRING) {
                        triggerHaptic(source, message.getData());
                    }
                });
        WebViewCompat.addDocumentStartJavaScript(view,
                "if (window.top === window && window." + HAPTICS_CHANNEL + ") {"
                        + "window.SesenHaptics = { trigger(kind) { window." + HAPTICS_CHANNEL
                        + ".postMessage(kind); } }; }",
                Collections.singleton(APP_ORIGIN));
    }

    private void triggerHaptic(WebView view, String kind) {
        if (kind == null) return;
        switch (kind) {
            case "tap":
                view.performHapticFeedback(HapticFeedbackConstants.CLOCK_TICK);
                break;
            case "goal":
                vibratePattern(view, new long[]{0, 18, 30, 28});
                break;
            case "save":
                vibratePattern(view, new long[]{0, 16, 24, 16});
                break;
            case "warning":
                vibratePattern(view, new long[]{0, 35, 40, 35});
                break;
            case "undo":
                view.performHapticFeedback(HapticFeedbackConstants.VIRTUAL_KEY);
                break;
            case "error":
                vibratePattern(view, new long[]{0, 50, 35, 50});
                break;
            default:
                break;
        }
    }

    private void vibratePattern(WebView view, long[] timings) {
        try {
            Vibrator vibrator;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                VibratorManager vm = (VibratorManager) getSystemService(Context.VIBRATOR_MANAGER_SERVICE);
                vibrator = vm != null ? vm.getDefaultVibrator() : null;
            } else {
                vibrator = (Vibrator) getSystemService(Context.VIBRATOR_SERVICE);
            }
            if (vibrator == null || !vibrator.hasVibrator()) {
                view.performHapticFeedback(HapticFeedbackConstants.CLOCK_TICK);
                return;
            }
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                vibrator.vibrate(VibrationEffect.createWaveform(timings, -1));
            } else {
                vibrator.vibrate(timings, -1);
            }
        } catch (RuntimeException ignored) {
            view.performHapticFeedback(HapticFeedbackConstants.CLOCK_TICK);
        }
    }

    private void loadTarget(String url) {
        String safeUrl = isTrustedAppUrl(url) ? url : DEFAULT_URL;
        lastRequestedUrl = safeUrl;
        if (webView == null) {
            recreate();
            return;
        }
        mainFrameFailed = false;
        errorOverlay.setVisibility(View.GONE);
        progressBar.setVisibility(View.VISIBLE);

        // Allow cached service-worker offline bench to try loading even offline.
        boolean offline = !isNetworkConnected();
        webView.getSettings().setCacheMode(
                offline ? WebSettings.LOAD_CACHE_ELSE_NETWORK : WebSettings.LOAD_DEFAULT
        );

        scheduleSplashTimeout();
        webView.loadUrl(safeUrl);
    }

    private void scheduleSplashTimeout() {
        mainHandler.removeCallbacks(hideSplashRunnable);
        mainHandler.postDelayed(hideSplashRunnable, SPLASH_TIMEOUT_MS);
    }

    private void startSplashAnimations() {
        stopSplashAnimations();
        float scale = 1f;
        try {
            scale = Settings.Global.getFloat(
                    getContentResolver(),
                    Settings.Global.ANIMATOR_DURATION_SCALE,
                    1f
            );
        } catch (RuntimeException ignored) {
            scale = 1f;
        }
        if (scale == 0f) return;

        View glow = findViewById(R.id.splashGlow);
        View ringCyan = findViewById(R.id.splashRingCyan);
        View ringGold = findViewById(R.id.splashRingGold);
        View emblem = findViewById(R.id.splashEmblem);
        View lockup = findViewById(R.id.splashLockup);
        View tagline = findViewById(R.id.splashTagline);
        View barTrack = findViewById(R.id.splashBarTrack);
        View barBeam = findViewById(R.id.splashBarBeam);
        View status = findViewById(R.id.splashStatus);

        // Staggered entrance (crisp lift + fade)
        View[] entranceViews = {emblem, lockup, tagline, status};
        for (int i = 0; i < entranceViews.length; i++) {
            View v = entranceViews[i];
            if (v == null) continue;
            v.setAlpha(0f);
            v.setTranslationY(20f);
            v.animate()
                    .alpha(1f)
                    .translationY(0f)
                    .setDuration(420)
                    .setStartDelay(i * 80L)
                    .setInterpolator(new DecelerateInterpolator())
                    .start();
        }

        // Outer cyan ring clockwise rotation
        if (ringCyan != null) {
            ObjectAnimator rotCyan = ObjectAnimator.ofFloat(ringCyan, View.ROTATION, 0f, 360f);
            rotCyan.setDuration(3200);
            rotCyan.setRepeatCount(ValueAnimator.INFINITE);
            rotCyan.setInterpolator(new LinearInterpolator());
            rotCyan.start();
            splashAnimators.add(rotCyan);
        }

        // Inner gold ring counter-clockwise rotation
        if (ringGold != null) {
            ObjectAnimator rotGold = ObjectAnimator.ofFloat(ringGold, View.ROTATION, 360f, 0f);
            rotGold.setDuration(4600);
            rotGold.setRepeatCount(ValueAnimator.INFINITE);
            rotGold.setInterpolator(new LinearInterpolator());
            rotGold.start();
            splashAnimators.add(rotGold);
        }

        // Ambient breathing glow behind lotus emblem
        if (glow != null) {
            ObjectAnimator sx = ObjectAnimator.ofFloat(glow, View.SCALE_X, 0.90f, 1.12f);
            ObjectAnimator sy = ObjectAnimator.ofFloat(glow, View.SCALE_Y, 0.90f, 1.12f);
            ObjectAnimator al = ObjectAnimator.ofFloat(glow, View.ALPHA, 0.65f, 1.0f);
            for (ObjectAnimator anim : new ObjectAnimator[]{sx, sy, al}) {
                anim.setDuration(1900);
                anim.setRepeatCount(ValueAnimator.INFINITE);
                anim.setRepeatMode(ValueAnimator.REVERSE);
                anim.setInterpolator(new AccelerateDecelerateInterpolator());
            }
            AnimatorSet glowSet = new AnimatorSet();
            glowSet.playTogether(sx, sy, al);
            glowSet.start();
            splashAnimators.add(glowSet);
        }

        // Subtle lotus float
        if (emblem != null) {
            ObjectAnimator bob = ObjectAnimator.ofFloat(emblem, View.TRANSLATION_Y, -4f, 4f);
            bob.setDuration(2100);
            bob.setRepeatCount(ValueAnimator.INFINITE);
            bob.setRepeatMode(ValueAnimator.REVERSE);
            bob.setInterpolator(new AccelerateDecelerateInterpolator());
            bob.start();
            splashAnimators.add(bob);
        }

        // Shimmer loading beam sweep
        if (barTrack != null && barBeam != null) {
            barTrack.post(() -> {
                if (splashOverlay.getVisibility() != View.VISIBLE) return;
                float distance = Math.max(220f, barTrack.getWidth() + barBeam.getWidth());
                ObjectAnimator sweep = ObjectAnimator.ofFloat(
                        barBeam,
                        View.TRANSLATION_X,
                        -barBeam.getWidth(),
                        distance
                );
                sweep.setDuration(1250);
                sweep.setRepeatCount(ValueAnimator.INFINITE);
                sweep.setInterpolator(new AccelerateDecelerateInterpolator());
                sweep.start();
                splashAnimators.add(sweep);
            });
        }

        // Soft pulsing loading status
        if (status != null) {
            ObjectAnimator pulse = ObjectAnimator.ofFloat(status, View.ALPHA, 0.55f, 1.0f);
            pulse.setDuration(1200);
            pulse.setRepeatCount(ValueAnimator.INFINITE);
            pulse.setRepeatMode(ValueAnimator.REVERSE);
            pulse.start();
            splashAnimators.add(pulse);
        }
    }

    private void stopSplashAnimations() {
        for (Animator animator : splashAnimators) {
            animator.cancel();
        }
        splashAnimators.clear();
    }

    private void hideSplash() {
        mainHandler.removeCallbacks(hideSplashRunnable);
        if (splashOverlay.getVisibility() == View.VISIBLE) {
            splashOverlay.animate()
                    .alpha(0f)
                    .setDuration(240)
                    .withEndAction(() -> {
                        stopSplashAnimations();
                        splashOverlay.setVisibility(View.GONE);
                        splashOverlay.setAlpha(1f);
                    })
                    .start();
        } else {
            stopSplashAnimations();
        }
    }

    private void showError(int titleRes, int bodyRes) {
        swipeRefresh.setRefreshing(false);
        progressBar.setVisibility(View.GONE);
        hideSplash();
        errorTitle.setText(titleRes);
        errorBody.setText(bodyRes);
        errorOverlay.setVisibility(View.VISIBLE);
    }

    private void updateKeepScreenOn(String url) {
        boolean isBench = url != null && (url.contains("/mobile-bench") || url.contains("mode=bench"));
        if (isBench) {
            getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        } else {
            getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        }
    }

    private String resolveSafeLaunchUrl(Intent intent) {
        if (intent != null && Intent.ACTION_VIEW.equals(intent.getAction())) {
            Uri data = intent.getData();
            if (data != null && isTrustedAppUrl(data.toString())) {
                return data.toString();
            }
        }
        return DEFAULT_URL;
    }

    private boolean isTrustedAppUrl(String url) {
        if (url == null) return false;
        Uri uri = Uri.parse(url);
        return "https".equalsIgnoreCase(uri.getScheme())
                && APP_HOST.equalsIgnoreCase(uri.getHost())
                && (uri.getPort() == -1 || uri.getPort() == 443)
                && uri.getUserInfo() == null;
    }

    private boolean isNetworkConnected() {
        ConnectivityManager cm = (ConnectivityManager) getSystemService(Context.CONNECTIVITY_SERVICE);
        if (cm == null) return true;
        NetworkCapabilities caps = cm.getNetworkCapabilities(cm.getActiveNetwork());
        return caps != null && caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET);
    }

    private boolean openLegacyBench(Intent intent) {
        if (intent == null || !LEGACY_BENCH_ACTION.equals(intent.getAction())) return false;
        openInBrowser(DEFAULT_URL);
        return true;
    }

    private void openInBrowser(String url) {
        Intent open = new Intent(Intent.ACTION_VIEW, Uri.parse(url));
        open.addCategory(Intent.CATEGORY_BROWSABLE);
        Intent chooser = Intent.createChooser(open, getString(R.string.open_in_browser));
        chooser.putExtra(Intent.EXTRA_EXCLUDE_COMPONENTS,
                new ComponentName[]{getComponentName()});
        try {
            startActivity(chooser);
        } catch (ActivityNotFoundException ignored) {
            Toast.makeText(this, R.string.error_title, Toast.LENGTH_SHORT).show();
        }
    }

    private void openExternal(Uri uri) {
        if (uri == null) return;
        String scheme = uri.getScheme();
        if (!"https".equalsIgnoreCase(scheme)
                && !"http".equalsIgnoreCase(scheme)
                && !"mailto".equalsIgnoreCase(scheme)
                && !"tel".equalsIgnoreCase(scheme)) {
            return;
        }
        try {
            startActivity(new Intent(Intent.ACTION_VIEW, uri));
        } catch (ActivityNotFoundException ignored) {
            Toast.makeText(this, R.string.error_title, Toast.LENGTH_SHORT).show();
        }
    }

    private class SesenWebViewClient extends WebViewClient {
        @Override
        public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
            Uri uri = request.getUrl();
            if (isTrustedAppUrl(uri.toString())) {
                return false;
            }
            if (request.isForMainFrame()) openExternal(uri);
            return true;
        }

        @Override
        public void onPageStarted(WebView view, String url, Bitmap favicon) {
            super.onPageStarted(view, url, favicon);
            if (isTrustedAppUrl(url)) {
                lastRequestedUrl = url;
            }
            updateKeepScreenOn(url);
            progressBar.setVisibility(View.VISIBLE);
        }

        @Override
        public void onPageFinished(WebView view, String url) {
            super.onPageFinished(view, url);
            swipeRefresh.setRefreshing(false);
            progressBar.setVisibility(View.GONE);
            updateKeepScreenOn(url);
            if (!mainFrameFailed) {
                errorOverlay.setVisibility(View.GONE);
                hideSplash();
            }
            CookieManager.getInstance().flush();
        }

        @Override
        public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
            super.onReceivedError(view, request, error);
            if (!request.isForMainFrame()) return;
            mainFrameFailed = true;
            if (!isNetworkConnected()) {
                showError(R.string.offline_title, R.string.offline_body);
            } else {
                showError(R.string.error_title, R.string.error_body);
            }
        }

        @Override
        public void onReceivedHttpError(WebView view, WebResourceRequest request, WebResourceResponse errorResponse) {
            super.onReceivedHttpError(view, request, errorResponse);
            if (request.isForMainFrame() && errorResponse.getStatusCode() >= 500) {
                mainFrameFailed = true;
                showError(R.string.error_title, R.string.error_body);
            }
        }

        @Override
        public void onReceivedSslError(WebView view, SslErrorHandler handler, SslError error) {
            // Never bypass TLS certificate verification.
            handler.cancel();
            mainFrameFailed = true;
            showError(R.string.ssl_error_title, R.string.ssl_error_body);
        }

        @Override
        public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
            if (view == webView) {
                mainFrameFailed = true;
                disposeWebView();
                showError(R.string.error_title, R.string.error_body);
            }
            return true;
        }
    }

    private class SesenWebChromeClient extends WebChromeClient {
        @Override
        public void onProgressChanged(WebView view, int newProgress) {
            progressBar.setProgress(newProgress);
            if (newProgress >= 100) {
                progressBar.setVisibility(View.GONE);
            }
        }

        @Override
        public boolean onShowFileChooser(
                WebView webView,
                ValueCallback<Uri[]> filePathCallback,
                FileChooserParams fileChooserParams
        ) {
            if (MainActivity.this.filePathCallback != null) {
                MainActivity.this.filePathCallback.onReceiveValue(null);
            }
            MainActivity.this.filePathCallback = filePathCallback;
            try {
                fileChooserLauncher.launch(fileChooserParams.createIntent());
                return true;
            } catch (ActivityNotFoundException e) {
                MainActivity.this.filePathCallback = null;
                return false;
            }
        }
    }

    private class SesenDownloadListener implements DownloadListener {
        @Override
        public void onDownloadStart(
                String url,
                String userAgent,
                String contentDisposition,
                String mimeType,
                long contentLength
        ) {
            if (url == null || !url.startsWith("https://")) return;
            try {
                DownloadManager.Request req = new DownloadManager.Request(Uri.parse(url));
                req.setMimeType(mimeType);
                req.addRequestHeader("User-Agent", userAgent);
                req.setNotificationVisibility(
                        DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED
                );
                req.setDestinationInExternalPublicDir(
                        Environment.DIRECTORY_DOWNLOADS,
                        URLUtil.guessFileName(url, contentDisposition, mimeType)
                );
                DownloadManager dm = (DownloadManager) getSystemService(DOWNLOAD_SERVICE);
                if (dm != null) dm.enqueue(req);
            } catch (RuntimeException e) {
                openExternal(Uri.parse(url));
            }
        }
    }

    @Override
    protected void onSaveInstanceState(@NonNull Bundle outState) {
        super.onSaveInstanceState(outState);
        outState.putString(LAST_URL_STATE, lastRequestedUrl);
        if (webView != null) webView.saveState(outState);
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (webView != null) webView.onResume();
    }

    @Override
    protected void onPause() {
        if (webView != null) webView.onPause();
        CookieManager.getInstance().flush();
        super.onPause();
    }

    private void disposeWebView() {
        WebView previous = webView;
        webView = null;
        if (previous == null) return;
        if (filePathCallback != null) {
            filePathCallback = null;
        }
        if (previous.getParent() instanceof ViewGroup) {
            ((ViewGroup) previous.getParent()).removeView(previous);
        }
        previous.destroy();
    }

    @Override
    protected void onDestroy() {
        mainHandler.removeCallbacks(hideSplashRunnable);
        stopSplashAnimations();
        if (filePathCallback != null) filePathCallback.onReceiveValue(null);
        disposeWebView();
        super.onDestroy();
    }
}
