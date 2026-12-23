package com.ztesfyfi.daysmatter;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.os.Build;
import android.util.Log;
import android.provider.Settings;
import android.net.Uri;
import java.util.Calendar;
import android.app.NotificationChannel;
import android.app.NotificationManager;

import org.json.JSONArray;
import org.json.JSONObject;

public final class ReminderScheduler {
    public static final String CHANNEL_ID = "countdown_reminders";
    private static final String PREFS = "countdown_reminder_store";
    private static final String KEY = "alarms";
    private static final String TAG = "ReminderScheduler";
    private ReminderScheduler() {}

    public static void ensureChannel(Context context) {
        if (Build.VERSION.SDK_INT >= 26) {
            NotificationManager nm = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
            if (nm != null && nm.getNotificationChannel(CHANNEL_ID) == null) {
                NotificationChannel channel = new NotificationChannel(CHANNEL_ID, "倒数日提醒", NotificationManager.IMPORTANCE_DEFAULT);
                channel.setDescription("重要日期和纪念日提醒");
                nm.createNotificationChannel(channel);
            }
        }
    }

    public static boolean canScheduleExact(Context context) {
        if (Build.VERSION.SDK_INT < 31) return true;
        AlarmManager am = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
        return am != null && am.canScheduleExactAlarms();
    }

    public static void openExactAlarmSettings(Context context) {
        if (Build.VERSION.SDK_INT >= 31) {
            Intent intent = new Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM,
                    Uri.parse("package:" + context.getPackageName()));
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            context.startActivity(intent);
        }
    }

    public static synchronized void replace(Context context, String json) throws Exception {
        replaceInternal(context, json, true);
    }

    private static synchronized void replaceInternal(Context context, String json, boolean preservePendingCatchup) throws Exception {
        JSONArray next = new JSONArray(json);
        JSONArray previous = new JSONArray(context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString(KEY, "[]"));
        AlarmManager am = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
        if (am == null) throw new IllegalStateException("AlarmManager 不可用");

        // Validate the incoming plan before touching currently scheduled alarms.
        java.util.HashSet<Integer> nextCodes = new java.util.HashSet<>();
        java.util.HashMap<String, Long> previousTimes = new java.util.HashMap<>();
        for (int i = 0; i < previous.length(); i++) {
            JSONObject old = previous.optJSONObject(i);
            if (old != null) {
                String oldKey = old.optString("key", "");
                if (!oldKey.isEmpty()) previousTimes.put(oldKey, old.optLong("at", 0L));
            }
        }
        for (int i = 0; i < next.length(); i++) {
            JSONObject item = next.getJSONObject(i);
            int code = item.getInt("requestCode");
            if (!nextCodes.add(code)) throw new IllegalArgumentException("提醒 requestCode 重复：" + code);
            item.getLong("at");
            // Keep a previously persisted catch-up time while it is still pending.
            // This prevents frequent app/widget syncs from postponing delivery forever.
            String itemKey = item.optString("key", "");
            Long previousAt = previousTimes.get(itemKey);
            if (preservePendingCatchup && !itemKey.isEmpty() && previousAt != null
                    && previousAt > System.currentTimeMillis()
                    && item.getLong("at") <= System.currentTimeMillis()
                    && !ReminderReceiver.wasFired(context, itemKey)) {
                item.put("at", previousAt);
            }
        }

        JSONArray accepted = new JSONArray();
        try {
            // Schedule the replacement first. Existing alarms remain active if a new plan fails.
            for (int i = 0; i < next.length(); i++) {
                JSONObject item = next.getJSONObject(i);
                if (scheduleItem(context, am, item)) accepted.put(item);
            }
        } catch (Exception failure) {
            // PendingIntent identity is stable by requestCode; restore old extras/times too,
            // because an overlapping requestCode may already have been updated.
            java.util.HashSet<Integer> oldCodes = new java.util.HashSet<>();
            for (int i = 0; i < previous.length(); i++) {
                JSONObject old = previous.optJSONObject(i);
                if (old == null) continue;
                int code = old.optInt("requestCode");
                oldCodes.add(code);
                try { scheduleItem(context, am, old); } catch (Exception ignored) { }
            }
            for (Integer code : nextCodes) if (!oldCodes.contains(code)) cancel(context, am, code);
            throw failure;
        }

        // Only after every replacement has been scheduled do we remove obsolete or expired alarms.
        java.util.HashSet<Integer> acceptedCodes = new java.util.HashSet<>();
        for (int i = 0; i < accepted.length(); i++) acceptedCodes.add(accepted.getJSONObject(i).getInt("requestCode"));
        for (int i = 0; i < previous.length(); i++) {
            JSONObject old = previous.optJSONObject(i);
            if (old != null && !acceptedCodes.contains(old.optInt("requestCode"))) {
                cancel(context, am, old.optInt("requestCode"));
            }
        }
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putString(KEY, accepted.toString()).apply();
    }

    private static boolean scheduleItem(Context context, AlarmManager am, JSONObject item) throws Exception {
        long at = item.getLong("at");
        int code = item.getInt("requestCode");
        String firedKey = item.optString("key", String.valueOf(code));
        if (at <= System.currentTimeMillis()) {
            if (ReminderReceiver.wasFired(context, firedKey)) return false;
            // The OS may have delayed delivery. Do not discard an unconfirmed reminder;
            // move it a short distance into the future so it gets one catch-up attempt.
            at = System.currentTimeMillis() + 60L * 1000L;
            item.put("at", at);
        }
        PendingIntent pi = reminderPendingIntent(context, code, false, item, firedKey);
        if (Build.VERSION.SDK_INT >= 23) {
            boolean exactAllowed = canScheduleExact(context);
            if (exactAllowed) {
                try {
                    am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pi);
                } catch (SecurityException revoked) {
                    // Permission can be revoked between the check and scheduling.
                    am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pi);
                    exactAllowed = false;
                }
            } else {
                am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pi);
            }

            if (exactAllowed) {
                // Android cancels exact alarms when SCHEDULE_EXACT_ALARM is revoked,
                // without broadcasting that revocation. Keep an independent inexact
                // alarm as a delivery backstop. The receiver suppresses whichever path
                // arrives second by checking the shared fired marker.
                PendingIntent backup = reminderPendingIntent(context, code, true, item, firedKey);
                am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, backup);
            }
        } else {
            am.setExact(AlarmManager.RTC_WAKEUP, at, pi);
        }
        return true;
    }

    private static PendingIntent reminderPendingIntent(Context context, int code,
            boolean backup, JSONObject item, String firedKey) {
        Intent intent = new Intent(context, ReminderReceiver.class);
        intent.setAction(context.getPackageName()
                + (backup ? ".REMINDER_BACKUP." : ".REMINDER.") + code);
        intent.putExtra("title", item.optString("title", "重要日期"));
        intent.putExtra("body", item.optString("body", "今天有一件值得记住的事"));
        intent.putExtra("notificationId", code);
        intent.putExtra("firedKey", firedKey);
        return PendingIntent.getBroadcast(context, code, intent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    private static void cancel(Context context, AlarmManager am, int code) {
        for (boolean backup : new boolean[]{false, true}) {
            Intent intent = new Intent(context, ReminderReceiver.class);
            intent.setAction(context.getPackageName()
                    + (backup ? ".REMINDER_BACKUP." : ".REMINDER.") + code);
            PendingIntent pi = PendingIntent.getBroadcast(context, code, intent,
                    PendingIntent.FLAG_NO_CREATE | PendingIntent.FLAG_IMMUTABLE);
            if (pi != null) { am.cancel(pi); pi.cancel(); }
        }
    }

    private static long rebaseLocalTime(JSONObject item) {
        String date = item.optString("localDate", "");
        if (!date.matches("\\d{4}-\\d{2}-\\d{2}")) return item.optLong("at", 0L);
        try {
            String[] parts = date.split("-");
            Calendar calendar = Calendar.getInstance();
            calendar.clear();
            calendar.setLenient(false);
            calendar.set(Integer.parseInt(parts[0]), Integer.parseInt(parts[1]) - 1,
                    Integer.parseInt(parts[2]), item.getInt("localHour"), item.getInt("localMinute"), 0);
            return calendar.getTimeInMillis();
        } catch (Exception invalidLocalTime) {
            Log.w(TAG, "Invalid local reminder date/time; keeping saved timestamp", invalidLocalTime);
            return item.optLong("at", 0L);
        }
    }

    public static void restore(Context context) {
        try {
            String saved = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString(KEY, "[]");
            JSONArray plan = new JSONArray(saved == null ? "[]" : saved);
            for (int i = 0; i < plan.length(); i++) {
                JSONObject item = plan.optJSONObject(i);
                if (item != null && item.has("localDate")
                        && item.has("localHour") && item.has("localMinute")) {
                    item.put("at", rebaseLocalTime(item));
                }
            }
            // A clock/time-zone change intentionally recalculates wall-clock times;
            // do not preserve an obsolete UTC catch-up timestamp from the old zone.
            replaceInternal(context, plan.toString(), false);
        } catch (Exception failure) {
            // Keep the saved plan intact so a later app resume or permission grant can retry.
            Log.e(TAG, "Failed to restore saved reminder alarms", failure);
        }
    }
}
