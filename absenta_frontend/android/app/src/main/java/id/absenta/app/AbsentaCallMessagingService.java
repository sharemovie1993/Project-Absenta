package id.absenta.app;

import android.app.ActivityManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.graphics.BitmapFactory;
import android.media.AudioAttributes;
import android.media.RingtoneManager;
import android.net.Uri;
import android.os.Build;
import android.os.PowerManager;
import androidx.annotation.NonNull;
import androidx.core.app.NotificationCompat;
import com.capacitorjs.plugins.pushnotifications.MessagingService;
import com.google.firebase.messaging.RemoteMessage;
import java.util.Map;

/**
 * Custom FirebaseMessagingService yang mewarisi Capacitor MessagingService:
 * - Pesan normal diteruskan ke super.onMessageReceived() agar @capacitor/push-notifications tetap bekerja 100%.
 * - Pesan Data-Only type="INCOMING_CALL" langsung membangunkan layar & menampilkan Full-Screen Incoming Call.
 * - Pesan Data-Only type="CALL_CANCELLED" langsung mematikan dering & menutup layar panggilan masuk.
 */
public class AbsentaCallMessagingService extends MessagingService {
    public static final String CALL_CHANNEL_ID = "absenta_incoming_call_v1";
    public static final int INCOMING_CALL_NOTIF_ID = 9901;
    public static final String ACTION_CALL_CANCELLED = "id.absenta.app.ACTION_CALL_CANCELLED";

    @Override
    public void onMessageReceived(@NonNull RemoteMessage remoteMessage) {
        Map<String, String> data = remoteMessage.getData();
        String type = data != null ? data.get("type") : null;

        if ("INCOMING_CALL".equals(type)) {
            handleIncomingCall(data);
            return;
        }

        if ("CALL_CANCELLED".equals(type)) {
            handleCallCancelled(data.get("callId"));
            return;
        }

        // Teruskan notifikasi biasa ke Capacitor PushNotifications
        super.onMessageReceived(remoteMessage);
    }

    private void handleIncomingCall(Map<String, String> data) {
        // Jika aplikasi sudah aktif terbuka di layar depan (foreground) & layar menyala,
        // cukup tampilkan modal panggilan masuk di dalam aplikasi (hindari 2 jalur notifikasi dobel)
        if (isAppInForeground()) {
            return;
        }

        String callId = safeStr(data.get("callId"), "");
        String callerId = safeStr(data.get("callerId"), "");
        String callerName = safeStr(data.get("callerName"), "Penelepon Absenta");
        String callerRole = safeStr(data.get("callerRole"), "GTK / Sekolah");
        String callType = safeStr(data.get("callType"), "AUDIO");
        String threadId = safeStr(data.get("threadId"), "");

        wakeDeviceScreen();
        ensureCallNotificationChannel();

        Intent fullScreenIntent = new Intent(this, IncomingCallActivity.class);
        fullScreenIntent.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        fullScreenIntent.putExtra("callId", callId);
        fullScreenIntent.putExtra("callerId", callerId);
        fullScreenIntent.putExtra("callerName", callerName);
        fullScreenIntent.putExtra("callerRole", callerRole);
        fullScreenIntent.putExtra("callType", callType);
        fullScreenIntent.putExtra("threadId", threadId);

        int piFlags = PendingIntent.FLAG_UPDATE_CURRENT | (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M ? PendingIntent.FLAG_IMMUTABLE : 0);
        PendingIntent fullScreenPendingIntent = PendingIntent.getActivity(this, 1001, fullScreenIntent, piFlags);

        // Tombol Angkat di notifikasi heads-up
        Intent acceptIntent = new Intent(this, IncomingCallActionReceiver.class);
        acceptIntent.setAction(IncomingCallActionReceiver.ACTION_ACCEPT);
        acceptIntent.putExtra("callId", callId);
        acceptIntent.putExtra("callerId", callerId);
        acceptIntent.putExtra("callerName", callerName);
        acceptIntent.putExtra("callerRole", callerRole);
        acceptIntent.putExtra("callType", callType);
        acceptIntent.putExtra("threadId", threadId);
        PendingIntent acceptPi = PendingIntent.getBroadcast(this, 1002, acceptIntent, piFlags);

        // Tombol Tolak di notifikasi heads-up
        Intent rejectIntent = new Intent(this, IncomingCallActionReceiver.class);
        rejectIntent.setAction(IncomingCallActionReceiver.ACTION_REJECT);
        rejectIntent.putExtra("callId", callId);
        rejectIntent.putExtra("callerId", callerId);
        PendingIntent rejectPi = PendingIntent.getBroadcast(this, 1003, rejectIntent, piFlags);

        String subtitle = "VIDEO".equalsIgnoreCase(callType) ? "Panggilan Video Masuk • Absenta" : "Panggilan Suara Masuk • Absenta";
        Uri ringtoneUri = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_RINGTONE);

        NotificationCompat.Builder builder = new NotificationCompat.Builder(this, CALL_CHANNEL_ID)
            .setSmallIcon(R.drawable.ic_stat_absenta)
            .setLargeIcon(BitmapFactory.decodeResource(getResources(), R.mipmap.ic_launcher))
            .setColor(0xFF2563EB)
            .setContentTitle(callerName)
            .setContentText(subtitle)
            .setPriority(NotificationCompat.PRIORITY_MAX)
            .setCategory(NotificationCompat.CATEGORY_CALL)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .setOngoing(true)
            .setAutoCancel(false)
            .setTimeoutAfter(45000)
            .setSound(ringtoneUri)
            .setVibrate(new long[]{0, 800, 600, 800, 600})
            .setFullScreenIntent(fullScreenPendingIntent, true)
            .addAction(android.R.drawable.ic_menu_close_clear_cancel, "Tolak", rejectPi)
            .addAction(android.R.drawable.ic_menu_call, "Angkat", acceptPi);

        Notification notification = builder.build();
        notification.flags |= Notification.FLAG_INSISTENT;

        NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm != null) {
            nm.notify(INCOMING_CALL_NOTIF_ID, notification);
        }
    }

    private void handleCallCancelled(String callId) {
        NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm != null) {
            nm.cancel(INCOMING_CALL_NOTIF_ID);
        }
        Intent cancelBroadcast = new Intent(ACTION_CALL_CANCELLED);
        cancelBroadcast.setPackage(getPackageName());
        cancelBroadcast.putExtra("callId", callId != null ? callId : "");
        sendBroadcast(cancelBroadcast);
    }

    private void ensureCallNotificationChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
            if (nm == null || nm.getNotificationChannel(CALL_CHANNEL_ID) != null) return;

            NotificationChannel channel = new NotificationChannel(
                CALL_CHANNEL_ID,
                "Panggilan Masuk Absenta",
                NotificationManager.IMPORTANCE_HIGH
            );
            channel.setDescription("Dering panggilan suara & video masuk Absenta Messenger");
            channel.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
            channel.enableVibration(true);
            channel.setVibrationPattern(new long[]{0, 800, 600, 800, 600});

            AudioAttributes audioAttrs = new AudioAttributes.Builder()
                .setUsage(AudioAttributes.USAGE_NOTIFICATION_RINGTONE)
                .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                .build();
            channel.setSound(RingtoneManager.getDefaultUri(RingtoneManager.TYPE_RINGTONE), audioAttrs);
            nm.createNotificationChannel(channel);
        }
    }

    @SuppressWarnings("deprecation")
    private void wakeDeviceScreen() {
        try {
            PowerManager pm = (PowerManager) getSystemService(Context.POWER_SERVICE);
            if (pm != null && !pm.isInteractive()) {
                PowerManager.WakeLock wl = pm.newWakeLock(
                    PowerManager.FULL_WAKE_LOCK | PowerManager.ACQUIRE_CAUSES_WAKEUP | PowerManager.ON_AFTER_RELEASE,
                    "absenta:IncomingCallWakeLock"
                );
                wl.acquire(10000);
            }
        } catch (Exception ignored) {}
    }

    private boolean isAppInForeground() {
        try {
            PowerManager pm = (PowerManager) getSystemService(Context.POWER_SERVICE);
            if (pm != null && !pm.isInteractive()) {
                return false;
            }
            ActivityManager am = (ActivityManager) getSystemService(Context.ACTIVITY_SERVICE);
            if (am == null) return false;
            java.util.List<ActivityManager.RunningAppProcessInfo> procs = am.getRunningAppProcesses();
            if (procs == null) return false;
            String pkg = getPackageName();
            for (ActivityManager.RunningAppProcessInfo p : procs) {
                if (p.importance == ActivityManager.RunningAppProcessInfo.IMPORTANCE_FOREGROUND
                        && pkg.equals(p.processName)) {
                    return true;
                }
            }
        } catch (Exception ignored) {}
        return false;
    }

    private String safeStr(String val, String fallback) {
        return (val != null && !val.trim().isEmpty()) ? val.trim() : fallback;
    }
}
