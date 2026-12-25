package id.absenta.app;

import android.content.Intent;
import android.content.res.Configuration;
import android.os.Build;
import android.os.Bundle;
import android.view.View;
import android.webkit.WebSettings;
import android.webkit.WebView;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowInsetsCompat;
import com.getcapacitor.BridgeActivity;
import org.json.JSONObject;

public class MainActivity extends BridgeActivity {
    private void notifyWebViewMultiWindow(boolean active) {
        if (this.bridge != null && this.bridge.getWebView() != null) {
            final WebView webView = this.bridge.getWebView();
            webView.post(() -> {
                String js = "try{window.__ABSENTA_MULTI_WINDOW__=" + (active ? "true" : "false")
                          + ";window.dispatchEvent(new CustomEvent('absenta:multiwindow',{detail:{active:"
                          + (active ? "true" : "false") + "}}));}catch(e){}";
                webView.evaluateJavascript(js, null);
            });
        }
    }

    @Override
    public void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        if (this.bridge != null && this.bridge.getWebView() != null) {
            final WebView webView = this.bridge.getWebView();
            WebSettings settings = webView.getSettings();
            settings.setMediaPlaybackRequiresUserGesture(false);
            settings.setJavaScriptCanOpenWindowsAutomatically(true);

            // Terapkan Safe-Area Insets untuk HP berponi (Display Cutout / Status Bar) & Navigasi Bawah Android
            View rootView = getWindow().getDecorView().findViewById(android.R.id.content);
            if (rootView != null) {
                ViewCompat.setOnApplyWindowInsetsListener(rootView, (v, windowInsets) -> {
                    Insets insets = windowInsets.getInsets(
                        WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout()
                    );
                    float density = v.getResources().getDisplayMetrics().density;
                    int topDp = Math.max(28, Math.round(insets.top / (density > 0 ? density : 1f)));
                    int bottomDp = Math.max(20, Math.round(insets.bottom / (density > 0 ? density : 1f)));

                    // Sinkronkan ukuran poni kamera (top) & bilah navigasi sistem (bottom) ke CSS variable di WebView
                    webView.post(() -> {
                        String js = "try{document.documentElement.classList.add('is-native-apk');"
                                  + "document.documentElement.style.setProperty('--native-safe-top','" + topDp + "px');"
                                  + "document.documentElement.style.setProperty('--native-safe-bottom','" + bottomDp + "px');}catch(e){}";
                        webView.evaluateJavascript(js, null);
                    });
                    return windowInsets;
                });
            }
        }
        forwardNativeCallIntentToWebView(getIntent());
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        forwardNativeCallIntentToWebView(intent);
    }

    private void forwardNativeCallIntentToWebView(Intent intent) {
        if (intent == null) return;
        String action = intent.getStringExtra("absenta_call_action");
        if (action == null || action.isEmpty()) return;

        final String callId = intent.getStringExtra("callId") != null ? intent.getStringExtra("callId") : "";
        final String callerId = intent.getStringExtra("callerId") != null ? intent.getStringExtra("callerId") : "";
        final String callType = intent.getStringExtra("callType") != null ? intent.getStringExtra("callType") : "AUDIO";
        final String threadId = intent.getStringExtra("threadId") != null ? intent.getStringExtra("threadId") : "";

        // Hapus extra agar tidak diproses dua kali
        intent.removeExtra("absenta_call_action");

        if (this.bridge != null && this.bridge.getWebView() != null) {
            final WebView webView = this.bridge.getWebView();
            try {
                JSONObject payload = new JSONObject();
                payload.put("action", action);
                payload.put("callId", callId);
                payload.put("callerId", callerId);
                payload.put("callType", callType);
                payload.put("threadId", threadId);
                final String jsonStr = payload.toString();

                webView.postDelayed(() -> {
                    String js = "try{window.__ABSENTA_PENDING_CALL_ACTION__=" + jsonStr
                              + ";window.dispatchEvent(new CustomEvent('absenta:native-call-action',{detail:"
                              + jsonStr + "}));}catch(e){}";
                    webView.evaluateJavascript(js, null);
                }, 400);
            } catch (Exception ignored) {}
        }
    }

    @Override
    public void onResume() {
        super.onResume();
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
            notifyWebViewMultiWindow(isInMultiWindowMode());
        }
    }

    @Override
    public void onMultiWindowModeChanged(boolean isInMultiWindowMode, Configuration newConfig) {
        super.onMultiWindowModeChanged(isInMultiWindowMode, newConfig);
        notifyWebViewMultiWindow(isInMultiWindowMode);
    }

    @Override
    @SuppressWarnings("deprecation")
    public void onMultiWindowModeChanged(boolean isInMultiWindowMode) {
        super.onMultiWindowModeChanged(isInMultiWindowMode);
        notifyWebViewMultiWindow(isInMultiWindowMode);
    }
}
