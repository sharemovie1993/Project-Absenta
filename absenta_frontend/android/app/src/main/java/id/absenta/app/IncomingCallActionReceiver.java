package id.absenta.app;

import android.app.NotificationManager;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/**
 * Menangani klik tombol Angkat / Tolak langsung dari notifikasi panggilan masuk.
 */
public class IncomingCallActionReceiver extends BroadcastReceiver {
    public static final String ACTION_ACCEPT = "id.absenta.app.ACTION_CALL_ACCEPT";
    public static final String ACTION_REJECT = "id.absenta.app.ACTION_CALL_REJECT";

    @Override
    public void onReceive(Context context, Intent intent) {
        if (intent == null || intent.getAction() == null) return;

        NotificationManager nm = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm != null) {
            nm.cancel(AbsentaCallMessagingService.INCOMING_CALL_NOTIF_ID);
        }

        // Tutup IncomingCallActivity jika sedang terbuka
        Intent closeScreen = new Intent(AbsentaCallMessagingService.ACTION_CALL_CANCELLED);
        closeScreen.setPackage(context.getPackageName());
        context.sendBroadcast(closeScreen);

        String actionType = ACTION_ACCEPT.equals(intent.getAction()) ? "accept" : "reject";
        Intent mainIntent = new Intent(context, MainActivity.class);
        mainIntent.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        mainIntent.putExtra("absenta_call_action", actionType);
        mainIntent.putExtra("callId", intent.getStringExtra("callId"));
        mainIntent.putExtra("callerId", intent.getStringExtra("callerId"));
        mainIntent.putExtra("callerName", intent.getStringExtra("callerName"));
        mainIntent.putExtra("callerRole", intent.getStringExtra("callerRole"));
        mainIntent.putExtra("callType", intent.getStringExtra("callType"));
        mainIntent.putExtra("threadId", intent.getStringExtra("threadId"));
        context.startActivity(mainIntent);
    }
}
