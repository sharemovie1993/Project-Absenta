package id.absenta.app;

import android.Manifest;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.content.res.Configuration;
import android.os.Build;
import android.os.Bundle;
import android.view.View;
import android.webkit.PermissionRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import androidx.core.app.ActivityCompat;
import androidx.core.content.ContextCompat;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowInsetsCompat;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.BridgeWebChromeClient;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import org.json.JSONObject;

public class MainActivity extends BridgeActivity {
    private static final int REQ_MEDIA_PERMISSIONS = 9401;
    private PermissionRequest pendingWebViewPermissionRequest = null;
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

            // Tangani izin WebRTC (Mikrofon & Kamera) WebView secara langsung agar tidak ditolak saat izin Android sudah diberikan
            webView.setWebChromeClient(new BridgeWebChromeClient(this.bridge) {
                @Override
                public void onPermissionRequest(final PermissionRequest request) {
                    runOnUiThread(() -> {
                        List<String> resources = Arrays.asList(request.getResources());
                        List<String> missingPermissions = new ArrayList<>();

                        if (resources.contains(PermissionRequest.RESOURCE_AUDIO_CAPTURE)) {
                            if (ContextCompat.checkSelfPermission(MainActivity.this, Manifest.permission.RECORD_AUDIO)
                                    != PackageManager.PERMISSION_GRANTED) {
                                missingPermissions.add(Manifest.permission.RECORD_AUDIO);
                            }
                        }
                        if (resources.contains(PermissionRequest.RESOURCE_VIDEO_CAPTURE)) {
                            if (ContextCompat.checkSelfPermission(MainActivity.this, Manifest.permission.CAMERA)
                                    != PackageManager.PERMISSION_GRANTED) {
                                missingPermissions.add(Manifest.permission.CAMERA);
                            }
                        }

                        if (missingPermissions.isEmpty()) {
                            request.grant(request.getResources());
                        } else {
                            if (pendingWebViewPermissionRequest != null) {
                                try {
                                    pendingWebViewPermissionRequest.deny();
                                } catch (Exception ignored) {}
                            }
                            pendingWebViewPermissionRequest = request;
                            ActivityCompat.requestPermissions(
                                MainActivity.this,
                                missingPermissions.toArray(new String[0]),
                                REQ_MEDIA_PERMISSIONS
                            );
                        }
                    });
                }
            });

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
        final String callerName = intent.getStringExtra("callerName") != null ? intent.getStringExtra("callerName") : "";
        final String callerRole = intent.getStringExtra("callerRole") != null ? intent.getStringExtra("callerRole") : "";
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
                payload.put("callerName", callerName);
                payload.put("callerRole", callerRole);
                payload.put("callType", callType);
                payload.put("threadId", threadId);
                final String jsonStr = payload.toString();
                final String actionKey = action + ":" + (callId.isEmpty() ? "default" : callId);

                final Runnable dispatchJs = () -> {
                    String js = "try{"
                              + "if(window.__ABSENTA_CALL_ACTION_CONSUMED__!==" + JSONObject.quote(actionKey) + "){"
                              + "window.__ABSENTA_PENDING_CALL_ACTION__=" + jsonStr + ";"
                              + "window.dispatchEvent(new CustomEvent('absenta:native-call-action',{detail:" + jsonStr + "}));"
                              + "}"
                              + "}catch(e){}";
                    webView.evaluateJavascript(js, null);
                };

                // Kirim bertahap agar aman untuk warm-resume (400ms) maupun cold-start dari lockscreen (1.5s & 3s)
                webView.postDelayed(dispatchJs, 400);
                webView.postDelayed(dispatchJs, 1500);
                webView.postDelayed(dispatchJs, 3000);
            } catch (Exception ignored) {}
        }
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] grantResults) {
        if (requestCode == REQ_MEDIA_PERMISSIONS && pendingWebViewPermissionRequest != null) {
            final PermissionRequest req = pendingWebViewPermissionRequest;
            pendingWebViewPermissionRequest = null;
            boolean allGranted = grantResults != null && grantResults.length > 0;
            if (allGranted) {
                for (int res : grantResults) {
                    if (res != PackageManager.PERMISSION_GRANTED) {
                        allGranted = false;
                        break;
                    }
                }
            }
            final boolean granted = allGranted;
            runOnUiThread(() -> {
                try {
                    if (granted) {
                        req.grant(req.getResources());
                    } else {
                        req.deny();
                    }
                } catch (Exception ignored) {}
            });
            return;
        }
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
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
