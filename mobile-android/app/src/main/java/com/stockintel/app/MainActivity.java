package com.stockintel.app;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.Intent;
import android.content.SharedPreferences;
import android.graphics.Color;
import android.net.Uri;
import android.os.Bundle;
import android.text.InputType;
import android.view.Gravity;
import android.view.View;
import android.view.Window;
import android.webkit.CookieManager;
import android.webkit.DownloadListener;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.EditText;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.TextView;
import android.widget.Toast;

public class MainActivity extends Activity {
    private static final String PREFS_NAME = "stockintel_prefs";
    private static final String KEY_SERVER_URL = "server_url";
    private static final String DEFAULT_SERVER_URL = "http://192.168.0.106:3000";

    private WebView webView;
    private ProgressBar progressBar;
    private LinearLayout errorOverlay;
    private TextView errorDetailText;
    private String currentServerUrl;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        Window window = getWindow();
        window.setStatusBarColor(Color.parseColor("#0E0E11"));
        window.setNavigationBarColor(Color.parseColor("#0E0E11"));

        SharedPreferences prefs = getSharedPreferences(PREFS_NAME, MODE_PRIVATE);
        currentServerUrl = prefs.getString(KEY_SERVER_URL, DEFAULT_SERVER_URL);

        FrameLayout root = new FrameLayout(this);
        root.setBackgroundColor(Color.parseColor("#09090B"));

        webView = new WebView(this);
        configureWebView(webView);
        root.addView(webView, new FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.MATCH_PARENT
        ));

        progressBar = new ProgressBar(this, null, android.R.attr.progressBarStyleHorizontal);
        progressBar.setIndeterminate(false);
        progressBar.setMax(100);
        progressBar.setVisibility(View.GONE);
        FrameLayout.LayoutParams progLp = new FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT, 8
        );
        progLp.gravity = Gravity.TOP;
        root.addView(progressBar, progLp);

        errorOverlay = buildErrorOverlay();
        errorOverlay.setVisibility(View.GONE);
        root.addView(errorOverlay, new FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.MATCH_PARENT
        ));

        // Subtle floating Server Settings button at bottom-right (tap to change LAN IP/URL)
        TextView serverFab = new TextView(this);
        serverFab.setText("Server URL");
        serverFab.setTextColor(Color.parseColor("#CBD5E1"));
        serverFab.setTextSize(11f);
        serverFab.setPadding(24, 14, 24, 14);
        serverFab.setBackgroundColor(Color.parseColor("#CC1E293B"));
        serverFab.setOnClickListener(v -> showServerUrlDialog());
        FrameLayout.LayoutParams fabLp = new FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.WRAP_CONTENT,
                FrameLayout.LayoutParams.WRAP_CONTENT
        );
        fabLp.gravity = Gravity.BOTTOM | Gravity.END;
        fabLp.setMargins(0, 0, 24, 28);
        root.addView(serverFab, fabLp);

        setContentView(root);
        loadAppUrl(currentServerUrl);
    }

    private void configureWebView(WebView view) {
        WebSettings settings = view.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(true);
        settings.setUseWideViewPort(true);
        settings.setLoadWithOverviewMode(true);
        settings.setBuiltInZoomControls(false);
        settings.setSupportZoom(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_ALWAYS_ALLOW);
        settings.setCacheMode(WebSettings.LOAD_DEFAULT);

        CookieManager.getInstance().setAcceptCookie(true);
        CookieManager.getInstance().setAcceptThirdPartyCookies(view, true);

        view.setWebChromeClient(new WebChromeClient() {
            @Override
            public void onProgressChanged(WebView view, int newProgress) {
                if (newProgress < 100) {
                    progressBar.setVisibility(View.VISIBLE);
                    progressBar.setProgress(newProgress);
                } else {
                    progressBar.setVisibility(View.GONE);
                }
            }
        });

        view.setDownloadListener(new DownloadListener() {
            @Override
            public void onDownloadStart(String url, String userAgent, String contentDisposition, String mimetype, long contentLength) {
                try {
                    Intent i = new Intent(Intent.ACTION_VIEW, Uri.parse(url));
                    startActivity(i);
                } catch (Exception e) {
                    Toast.makeText(MainActivity.this, "Cannot open download link", Toast.LENGTH_SHORT).show();
                }
            }
        });

        view.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                Uri serverUri = Uri.parse(currentServerUrl);
                if (uri.getHost() != null && serverUri.getHost() != null
                        && uri.getHost().equalsIgnoreCase(serverUri.getHost())) {
                    return false;
                }
                try {
                    startActivity(new Intent(Intent.ACTION_VIEW, uri));
                    return true;
                } catch (Exception ignored) {
                    return false;
                }
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                super.onPageFinished(view, url);
            }

            @Override
            public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
                if (request.isForMainFrame()) {
                    errorDetailText.setText(
                            "Could not connect to:\n" + currentServerUrl +
                            "\n\nEnsure your phone and computer are on the same Wi-Fi, " +
                            "the StockIntel server is running, or tap 'Change Server URL' below."
                    );
                    errorOverlay.setVisibility(View.VISIBLE);
                }
            }
        });
    }

    private LinearLayout buildErrorOverlay() {
        LinearLayout layout = new LinearLayout(this);
        layout.setOrientation(LinearLayout.VERTICAL);
        layout.setGravity(Gravity.CENTER);
        layout.setPadding(64, 64, 64, 64);
        layout.setBackgroundColor(Color.parseColor("#09090B"));

        TextView title = new TextView(this);
        title.setText("StockIntel AI");
        title.setTextColor(Color.WHITE);
        title.setTextSize(22f);
        title.setGravity(Gravity.CENTER);
        layout.addView(title);

        errorDetailText = new TextView(this);
        errorDetailText.setTextColor(Color.parseColor("#94A3B8"));
        errorDetailText.setTextSize(14f);
        errorDetailText.setGravity(Gravity.CENTER);
        errorDetailText.setPadding(0, 32, 0, 48);
        layout.addView(errorDetailText);

        Button retryBtn = new Button(this);
        retryBtn.setText("Retry Connection");
        retryBtn.setBackgroundColor(Color.parseColor("#4F46E5"));
        retryBtn.setTextColor(Color.WHITE);
        retryBtn.setOnClickListener(v -> loadAppUrl(currentServerUrl));
        layout.addView(retryBtn);

        Button configBtn = new Button(this);
        configBtn.setText("Change Server URL");
        configBtn.setBackgroundColor(Color.parseColor("#1E293B"));
        configBtn.setTextColor(Color.WHITE);
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.WRAP_CONTENT,
                LinearLayout.LayoutParams.WRAP_CONTENT
        );
        lp.setMargins(0, 24, 0, 0);
        configBtn.setLayoutParams(lp);
        configBtn.setOnClickListener(v -> showServerUrlDialog());
        layout.addView(configBtn);

        return layout;
    }

    private void loadAppUrl(String url) {
        errorOverlay.setVisibility(View.GONE);
        webView.loadUrl(url);
    }

    private void showServerUrlDialog() {
        final EditText input = new EditText(this);
        input.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_URI);
        input.setText(currentServerUrl);
        input.setSelection(input.getText().length());

        new AlertDialog.Builder(this)
                .setTitle("StockIntel Server URL")
                .setMessage("Enter LAN or hosted URL (e.g. http://192.168.0.106:3000):")
                .setView(input)
                .setPositiveButton("Connect", (dialog, which) -> {
                    String entered = input.getText().toString().trim();
                    if (!entered.isEmpty()) {
                        if (!entered.startsWith("http://") && !entered.startsWith("https://")) {
                            entered = "http://" + entered;
                        }
                        if (entered.endsWith("/")) {
                            entered = entered.substring(0, entered.length() - 1);
                        }
                        currentServerUrl = entered;
                        getSharedPreferences(PREFS_NAME, MODE_PRIVATE)
                                .edit()
                                .putString(KEY_SERVER_URL, currentServerUrl)
                                .apply();
                        loadAppUrl(currentServerUrl);
                    }
                })
                .setNegativeButton("Cancel", null)
                .show();
    }

    @Override
    public void onBackPressed() {
        if (webView != null && webView.canGoBack()) {
            webView.goBack();
        } else {
            super.onBackPressed();
        }
    }
}
