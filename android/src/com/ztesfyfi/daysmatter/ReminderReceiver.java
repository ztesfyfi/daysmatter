package com.ztesfyfi.daysmatter;

import android.app.Notification;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.os.Build;

public class ReminderReceiver extends BroadcastReceiver {
    private static final String FIRED_PREFS = "countdown_reminder_fired";
    private static final String FIRED_PREFIX = "fired:";
    // Keep one year plus a small margin for delayed delivery and backup restores.
    private static final long FIRED_RETENTION_MS = 400L * 24L * 60L * 60L * 1000L;
    @Override public void onReceive(Context context, Intent intent) {
        String title = intent.getStringExtra("title");
        String body = intent.getStringExtra("body");
        int id = intent.getIntExtra("notificationId", (int) System.currentTimeMillis());
        String firedKey = intent.getStringExtra("firedKey");
        // Serialize exact and backup delivery in this process. Without this lock,
        // both broadcasts could pass wasFired() before either writes the marker.
        synchronized (ReminderReceiver.class) {
            if (wasFired(context, firedKey)) return;
            if (showNotification(context, title, body, id)) {
                // Mark only after NotificationManager accepts the notification. If permission
                // is missing or notify fails, a later app sync can retry the catch-up alarm.
                markFired(context, firedKey);
                // Advance only after successful delivery; duplicate broadcasts exit above.
                ReminderScheduler.advanceRecurring(context, firedKey);
            }
        }
    }

    static boolean wasFired(Context context, String key) {
        if (key == null || key.isEmpty()) return false;
        Object value = context.getSharedPreferences(FIRED_PREFS, Context.MODE_PRIVATE)
                .getAll().get(FIRED_PREFIX + key);
        // Boolean values are markers written by earlier app versions.
        if (Boolean.TRUE.equals(value)) return true;
        if (!(value instanceof Long)) return false;
        long firedAt = (Long) value;
        long age = System.currentTimeMillis() - firedAt;
        // A clock rollback can make a newly stored marker appear to be far in the future.
        // Future timestamps are not valid delivery evidence and must not suppress reminders.
        return firedAt > 0L && age >= 0L && age <= FIRED_RETENTION_MS;
    }

    private static void markFired(Context context, String key) {
        if (key == null || key.isEmpty()) return;
        android.content.SharedPreferences prefs = context.getSharedPreferences(FIRED_PREFS, Context.MODE_PRIVATE);
        long now = System.currentTimeMillis();
        android.content.SharedPreferences.Editor editor = prefs.edit().putLong(FIRED_PREFIX + key, now);
        // Delivery keys include event/date identity. Prune timestamped records older
        // than the retention window so recurring reminders cannot grow storage forever.
        long cutoff = now - FIRED_RETENTION_MS;
        for (java.util.Map.Entry<String, ?> entry : prefs.getAll().entrySet()) {
            if (entry.getKey().startsWith(FIRED_PREFIX) && entry.getValue() instanceof Long
                    && (Long) entry.getValue() < cutoff) {
                editor.remove(entry.getKey());
            }
        }
        editor.commit();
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
        // Notification channels can be disabled independently of the app-wide
        // notification switch. notify() may still return normally in that case.
        if (Build.VERSION.SDK_INT >= 26) {
            android.app.NotificationChannel channel = nm.getNotificationChannel(ReminderScheduler.CHANNEL_ID);
            if (channel == null || channel.getImportance() == NotificationManager.IMPORTANCE_NONE) return false;
        }
        try {
            nm.notify(id, builder.build());
            return true;
        } catch (SecurityException denied) {
            return false;
        }
    }
}
