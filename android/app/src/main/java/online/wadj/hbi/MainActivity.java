package online.wadj.hbi;

import android.annotation.SuppressLint;
import android.app.DownloadManager;
import android.content.ActivityNotFoundException;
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
import android.view.View;
import android.view.WindowManager;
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

public class MainActivity extends AppCompatActivity {
    private static final String APP_ORIGIN = "https://hbi.wadj.online";
    private static final String APP_HOST = "hbi.wadj.online";
    private static final String DEFAULT_URL = APP_ORIGIN + "/mobile-bench";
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
    private ValueCallback<Uri[]> filePathCallback;
    private ActivityResultLauncher<Intent> fileChooserLauncher;
    private boolean mainFrameFailed = false;
    private boolean renderProcessCrashed = false;
    private String lastRequestedUrl = DEFAULT_URL;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        EdgeToEdge.enable(this);
        super.onCreate(savedInstanceState);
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

        retryButton.setOnClickListener(v -> {
            if (renderProcessCrashed) {
                recreate();
                return;
            }
            loadTarget(lastRequestedUrl);
        });
        loginButton.setOnClickListener(v -> loadTarget(LOGIN_URL));
        browserButton.setOnClickListener(v -> openExternal(Uri.parse(lastRequestedUrl)));

        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                if (errorOverlay.getVisibility() == View.VISIBLE && webView.canGoBack()) {
                    errorOverlay.setVisibility(View.GONE);
                    webView.goBack();
                } else if (webView.canGoBack()) {
                    webView.goBack();
                } else {
                    setEnabled(false);
                    getOnBackPressedDispatcher().onBackPressed();
                }
            }
        });

        String initialUrl = resolveSafeLaunchUrl(getIntent());
        if (savedInstanceState != null) {
            webView.restoreState(savedInstanceState);
            hideSplash();
        } else {
            loadTarget(initialUrl);
        }
    }

    @Override
    protected void onNewIntent(@NonNull Intent intent) {
        super.onNewIntent(intent);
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
            String url = webView.getUrl();
            // Avoid accidental reloads during frantic live bench taps.
            if (url != null && (url.contains("/mobile-bench") || url.contains("mode=bench"))) {
                return true;
            }
            return webView.canScrollVertically(-1);
        });
        swipeRefresh.setOnRefreshListener(() -> {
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
    }

    private void loadTarget(String url) {
        String safeUrl = isTrustedAppUrl(url) ? url : DEFAULT_URL;
        lastRequestedUrl = safeUrl;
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

    private void hideSplash() {
        mainHandler.removeCallbacks(hideSplashRunnable);
        if (splashOverlay.getVisibility() == View.VISIBLE) {
            splashOverlay.animate()
                    .alpha(0f)
                    .setDuration(220)
                    .withEndAction(() -> {
                        splashOverlay.setVisibility(View.GONE);
                        splashOverlay.setAlpha(1f);
                    })
                    .start();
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
        return "https".equalsIgnoreCase(uri.getScheme()) && APP_HOST.equalsIgnoreCase(uri.getHost());
    }

    private boolean isNetworkConnected() {
        ConnectivityManager cm = (ConnectivityManager) getSystemService(Context.CONNECTIVITY_SERVICE);
        if (cm == null) return true;
        NetworkCapabilities caps = cm.getNetworkCapabilities(cm.getActiveNetwork());
        return caps != null && caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET);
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
            openExternal(uri);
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
            renderProcessCrashed = true;
            mainFrameFailed = true;
            showError(R.string.error_title, R.string.error_body);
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
        webView.saveState(outState);
    }

    @Override
    protected void onResume() {
        super.onResume();
        webView.onResume();
    }

    @Override
    protected void onPause() {
        webView.onPause();
        CookieManager.getInstance().flush();
        super.onPause();
    }

    @Override
    protected void onDestroy() {
        mainHandler.removeCallbacks(hideSplashRunnable);
        if (filePathCallback != null) {
            filePathCallback.onReceiveValue(null);
            filePathCallback = null;
        }
        webView.destroy();
        super.onDestroy();
    }
}
