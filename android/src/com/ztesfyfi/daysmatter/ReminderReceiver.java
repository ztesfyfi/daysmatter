package com.ztesfyfi.daysmatter;

import android.app.Notification;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.os.Build;

public class ReminderReceiver extends BroadcastReceiver {
    @Override public void onReceive(Context context, Intent intent) {
        String title = intent.getStringExtra("title");
        String body = intent.getStringExtra("body");
        int id = intent.getIntExtra("notificationId", (int) System.currentTimeMillis());
        if (showNotification(context, title, body, id)) {
            // Mark only after NotificationManager accepts the notification. If permission
            // is missing or notify fails, a later app sync can retry the catch-up alarm.
            markFired(context, intent.getStringExtra("firedKey"));
        }
    }

    static boolean wasFired(Context context, String key) {
        if (key == null || key.isEmpty()) return false;
        return context.getSharedPreferences("countdown_reminder_fired", Context.MODE_PRIVATE)
                .getBoolean("fired:" + key, false);
    }

    private static void markFired(Context context, String key) {
        if (key == null || key.isEmpty()) return;
        context.getSharedPreferences("countdown_reminder_fired", Context.MODE_PRIVATE)
                .edit().putBoolean("fired:" + key, true).apply();
    }

    public static boolean showNotification(Context context, String title, String body, int id) {
        ReminderScheduler.ensureChannel(context);
        Intent open = new Intent(context, MainActivity.class);
        open.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent content = PendingIntent.getActivity(context, id, open,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        Notification.Builder builder = Build.VERSION.SDK_INT >= 26
                ? new Notification.Builder(context, ReminderScheduler.CHANNEL_ID)
                : new Notification.Builder(context);
        if (Build.VERSION.SDK_INT < 26) {
            // Notification channels own sound/vibration on Android 8+.
            // Older supported devices need explicit defaults on each notification.
            builder.setDefaults(Notification.DEFAULT_ALL);
        }
        builder.setSmallIcon(context.getApplicationInfo().icon)
                .setContentTitle(title == null ? "刻度 · 提醒" : title)
                .setContentText(body == null ? "今天有一件值得记住的事" : body)
                .setStyle(new Notification.BigTextStyle().bigText(body))
                .setAutoCancel(true).setContentIntent(content);
        NotificationManager nm = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null || !nm.areNotificationsEnabled()) return false;
        if (Build.VERSION.SDK_INT >= 33
                && context.checkSelfPermission("android.permission.POST_NOTIFICATIONS")
                != android.content.pm.PackageManager.PERMISSION_GRANTED) return false;
        try {
            nm.notify(id, builder.build());
            return true;
        } catch (SecurityException denied) {
            return false;
        }
    }
}
