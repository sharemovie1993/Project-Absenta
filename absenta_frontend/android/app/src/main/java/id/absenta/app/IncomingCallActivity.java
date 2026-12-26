package id.absenta.app;

import android.app.KeyguardManager;
import android.app.NotificationManager;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.media.AudioAttributes;
import android.media.Ringtone;
import android.media.RingtoneManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.view.Gravity;
import android.view.WindowManager;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.TextView;
import androidx.appcompat.app.AppCompatActivity;

/**
 * Layar penuh Panggilan Masuk (Full-Screen Incoming Call) ala WhatsApp.
 * Muncul di atas lockscreen saat HP terkunci, membunyikan nada dering telepon,
 * serta menyediakan tombol Angkat dan Tolak.
 */
public class IncomingCallActivity extends AppCompatActivity {
    private Ringtone ringtone;
    private Vibrator vibrator;
    private final Handler autoCloseHandler = new Handler(Looper.getMainLooper());
    private final Runnable autoCloseRunnable = this::finishAndCleanup;

    private String callId = "";
    private String callerId = "";
    private String callerName = "Penelepon Absenta";
    private String callerRole = "GTK / Sekolah";
    private String callType = "AUDIO";
    private String threadId = "";

    private final BroadcastReceiver cancelReceiver = new BroadcastReceiver() {
        @Override
        public void onReceive(Context context, Intent intent) {
            finishAndCleanup();
        }
    };

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        configureLockScreenFlags();

        Intent intent = getIntent();
        callId = safeExtra(intent, "callId", "");
        callerId = safeExtra(intent, "callerId", "");
        callerName = safeExtra(intent, "callerName", "Penelepon Absenta");
        callerRole = safeExtra(intent, "callerRole", "GTK / Sekolah");
        callType = safeExtra(intent, "callType", "AUDIO");
        threadId = safeExtra(intent, "threadId", "");

        setContentView(buildCallScreenView(callerName, callerRole, callType));
        startRingtoneAndVibration();

        IntentFilter filter = new IntentFilter(AbsentaCallMessagingService.ACTION_CALL_CANCELLED);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            registerReceiver(cancelReceiver, filter, Context.RECEIVER_NOT_EXPORTED);
        } else {
            registerReceiver(cancelReceiver, filter);
        }

        // Auto-tutup setelah 45 detik jika tidak diangkat
        autoCloseHandler.postDelayed(autoCloseRunnable, 45000);
    }

    @SuppressWarnings("deprecation")
    private void configureLockScreenFlags() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O_MR1) {
            setShowWhenLocked(true);
            setTurnScreenOn(true);
        } else {
            getWindow().addFlags(
                WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED |
                WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON |
                WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON |
                WindowManager.LayoutParams.FLAG_DISMISS_KEYGUARD
            );
        }
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
    }

    private LinearLayout buildCallScreenView(String callerName, String callerRole, String callType) {
        float dp = getResources().getDisplayMetrics().density;

        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setGravity(Gravity.CENTER_HORIZONTAL);
        root.setBackgroundColor(Color.parseColor("#0F172A"));
        root.setPadding((int) (28 * dp), (int) (72 * dp), (int) (28 * dp), (int) (56 * dp));

        // Badge jenis panggilan
        TextView badge = new TextView(this);
        badge.setText("VIDEO".equalsIgnoreCase(callType) ? "📹  PANGGILAN VIDEO MASUK" : "📞  PANGGILAN SUARA MASUK");
        badge.setTextColor(Color.parseColor("#34D399"));
        badge.setTextSize(12);
        badge.setTypeface(null, Typeface.BOLD);
        badge.setLetterSpacing(0.12f);
        badge.setPadding((int) (16 * dp), (int) (8 * dp), (int) (16 * dp), (int) (8 * dp));
        GradientDrawable badgeBg = new GradientDrawable();
        badgeBg.setColor(Color.parseColor("#1E293B"));
        badgeBg.setCornerRadius(999 * dp);
        badge.setBackground(badgeBg);
        root.addView(badge);

        // Lingkaran inisial penelepon
        TextView avatar = new TextView(this);
        String initial = callerName.length() > 0 ? callerName.substring(0, 1).toUpperCase() : "A";
        avatar.setText(initial);
        avatar.setTextColor(Color.WHITE);
        avatar.setTextSize(42);
        avatar.setTypeface(null, Typeface.BOLD);
        avatar.setGravity(Gravity.CENTER);
        GradientDrawable avatarBg = new GradientDrawable();
        avatarBg.setShape(GradientDrawable.OVAL);
        avatarBg.setColor(Color.parseColor("#2563EB"));
        avatar.setBackground(avatarBg);
        LinearLayout.LayoutParams avatarLp = new LinearLayout.LayoutParams((int) (112 * dp), (int) (112 * dp));
        avatarLp.topMargin = (int) (40 * dp);
        root.addView(avatar, avatarLp);

        // Nama penelepon
        TextView nameTv = new TextView(this);
        nameTv.setText(callerName);
        nameTv.setTextColor(Color.WHITE);
        nameTv.setTextSize(26);
        nameTv.setTypeface(null, Typeface.BOLD);
        nameTv.setGravity(Gravity.CENTER);
        LinearLayout.LayoutParams nameLp = new LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.WRAP_CONTENT, LinearLayout.LayoutParams.WRAP_CONTENT
        );
        nameLp.topMargin = (int) (24 * dp);
        root.addView(nameTv, nameLp);

        // Jabatan / Role
        TextView roleTv = new TextView(this);
        roleTv.setText(callerRole + " • Absenta Messenger");
        roleTv.setTextColor(Color.parseColor("#94A3B8"));
        roleTv.setTextSize(14);
        roleTv.setGravity(Gravity.CENTER);
        LinearLayout.LayoutParams roleLp = new LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.WRAP_CONTENT, LinearLayout.LayoutParams.WRAP_CONTENT
        );
        roleLp.topMargin = (int) (6 * dp);
        root.addView(roleTv, roleLp);

        // Spacer
        LinearLayout spacer = new LinearLayout(this);
        LinearLayout.LayoutParams spacerLp = new LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.MATCH_PARENT, 0, 1f
        );
        root.addView(spacer, spacerLp);

        // Baris tombol Tolak & Angkat
        LinearLayout btnRow = new LinearLayout(this);
        btnRow.setOrientation(LinearLayout.HORIZONTAL);
        btnRow.setGravity(Gravity.CENTER);

        Button rejectBtn = createCircleActionButton("✕  Tolak", "#DC2626", dp);
        rejectBtn.setOnClickListener(v -> handleReject());
        LinearLayout.LayoutParams rejectLp = new LinearLayout.LayoutParams(0, (int) (58 * dp), 1f);
        rejectLp.rightMargin = (int) (12 * dp);
        btnRow.addView(rejectBtn, rejectLp);

        Button acceptBtn = createCircleActionButton("✓  Angkat", "#16A34A", dp);
        acceptBtn.setOnClickListener(v -> handleAccept());
        LinearLayout.LayoutParams acceptLp = new LinearLayout.LayoutParams(0, (int) (58 * dp), 1f);
        acceptLp.leftMargin = (int) (12 * dp);
        btnRow.addView(acceptBtn, acceptLp);

        LinearLayout.LayoutParams rowLp = new LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT
        );
        root.addView(btnRow, rowLp);

        return root;
    }

    private Button createCircleActionButton(String label, String hexColor, float dp) {
        Button btn = new Button(this);
        btn.setText(label);
        btn.setTextColor(Color.WHITE);
        btn.setTextSize(15);
        btn.setTypeface(null, Typeface.BOLD);
        btn.setAllCaps(false);
        GradientDrawable bg = new GradientDrawable();
        bg.setColor(Color.parseColor(hexColor));
        bg.setCornerRadius(999 * dp);
        btn.setBackground(bg);
        return btn;
    }

    private void handleAccept() {
        stopRingtoneAndVibration();
        cancelNotification();

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            KeyguardManager km = (KeyguardManager) getSystemService(Context.KEYGUARD_SERVICE);
            if (km != null && km.isKeyguardLocked()) {
                km.requestDismissKeyguard(this, null);
            }
        }

        Intent mainIntent = new Intent(this, MainActivity.class);
        mainIntent.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        mainIntent.putExtra("absenta_call_action", "accept");
        mainIntent.putExtra("callId", callId);
        mainIntent.putExtra("callerId", callerId);
        mainIntent.putExtra("callerName", callerName);
        mainIntent.putExtra("callerRole", callerRole);
        mainIntent.putExtra("callType", callType);
        mainIntent.putExtra("threadId", threadId);
        startActivity(mainIntent);
        finish();
    }

    private void handleReject() {
        stopRingtoneAndVibration();
        cancelNotification();

        Intent mainIntent = new Intent(this, MainActivity.class);
        mainIntent.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        mainIntent.putExtra("absenta_call_action", "reject");
        mainIntent.putExtra("callId", callId);
        mainIntent.putExtra("callerId", callerId);
        startActivity(mainIntent);
        finish();
    }

    private void startRingtoneAndVibration() {
        try {
            Uri uri = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_RINGTONE);
            ringtone = RingtoneManager.getRingtone(getApplicationContext(), uri);
            if (ringtone != null) {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                    ringtone.setLooping(true);
                }
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
                    ringtone.setAudioAttributes(
                        new AudioAttributes.Builder()
                            .setUsage(AudioAttributes.USAGE_NOTIFICATION_RINGTONE)
                            .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                            .build()
                    );
                }
                ringtone.play();
            }
        } catch (Exception ignored) {}

        try {
            vibrator = (Vibrator) getSystemService(Context.VIBRATOR_SERVICE);
            if (vibrator != null && vibrator.hasVibrator()) {
                long[] pattern = new long[]{0, 800, 600};
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                    vibrator.vibrate(VibrationEffect.createWaveform(pattern, 0));
                } else {
                    vibrator.vibrate(pattern, 0);
                }
            }
        } catch (Exception ignored) {}
    }

    private void stopRingtoneAndVibration() {
        try {
            if (ringtone != null && ringtone.isPlaying()) ringtone.stop();
        } catch (Exception ignored) {}
        try {
            if (vibrator != null) vibrator.cancel();
        } catch (Exception ignored) {}
    }

    private void cancelNotification() {
        try {
            NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
            if (nm != null) nm.cancel(AbsentaCallMessagingService.INCOMING_CALL_NOTIF_ID);
        } catch (Exception ignored) {}
    }

    private void finishAndCleanup() {
        autoCloseHandler.removeCallbacks(autoCloseRunnable);
        stopRingtoneAndVibration();
        cancelNotification();
        if (!isFinishing()) finish();
    }

    @Override
    protected void onDestroy() {
        autoCloseHandler.removeCallbacks(autoCloseRunnable);
        stopRingtoneAndVibration();
        try {
            unregisterReceiver(cancelReceiver);
        } catch (Exception ignored) {}
        super.onDestroy();
    }

    private String safeExtra(Intent intent, String key, String fallback) {
        if (intent == null) return fallback;
        String v = intent.getStringExtra(key);
        return (v != null && !v.trim().isEmpty()) ? v.trim() : fallback;
    }
}
