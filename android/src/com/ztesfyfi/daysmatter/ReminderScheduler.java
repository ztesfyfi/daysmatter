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
    private static final String CALENDAR_KEY = "recurrence_calendar_v1";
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
        JSONArray next;
        JSONObject nextCalendar = null;
        try {
            JSONObject payload = new JSONObject(json);
            if (payload.optInt("version", -1) != 2) {
                throw new IllegalArgumentException("不支持的原生提醒计划版本");
            }
            next = payload.optJSONArray("items");
            if (next == null) throw new IllegalArgumentException("原生提醒计划缺少 items");
            nextCalendar = payload.optJSONObject("calendar");
        } catch (org.json.JSONException legacyArray) {
            next = new JSONArray(json);
        }
        android.content.SharedPreferences store = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        JSONArray previous = new JSONArray(store.getString(KEY, "[]"));
        String previousCalendar = store.getString(CALENDAR_KEY, "{}");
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
            if (item.optJSONObject("recurrence") != null && nextCalendar == null) {
                throw new IllegalArgumentException("周期提醒缺少工作日规则快照");
            }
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
        java.util.HashSet<Integer> oldCodes = new java.util.HashSet<>();
        for (int i = 0; i < previous.length(); i++) {
            JSONObject old = previous.optJSONObject(i);
            if (old != null) oldCodes.add(old.optInt("requestCode"));
        }
        try {
            // Schedule replacements first; old alarms remain active until the new plan is ready.
            for (int i = 0; i < next.length(); i++) {
                JSONObject item = next.getJSONObject(i);
                if (scheduleItem(context, am, item)) accepted.put(item);
            }

            // Remove obsolete alarms only after all replacements have been scheduled.
            java.util.HashSet<Integer> acceptedCodes = new java.util.HashSet<>();
            for (int i = 0; i < accepted.length(); i++) {
                acceptedCodes.add(accepted.getJSONObject(i).getInt("requestCode"));
            }
            for (int i = 0; i < previous.length(); i++) {
                JSONObject old = previous.optJSONObject(i);
                if (old != null && !acceptedCodes.contains(old.optInt("requestCode"))) {
                    cancel(context, am, old.optInt("requestCode"));
                }
            }

            android.content.SharedPreferences.Editor saved = store.edit()
                    .putString(KEY, accepted.toString())
                    .putString(CALENDAR_KEY, nextCalendar == null ? "{}" : nextCalendar.toString());
            if (!saved.commit()) throw new IllegalStateException("无法持久化原生提醒计划");
        } catch (Exception failure) {
            // Restore old PendingIntent payloads and persisted plan if scheduling or commit failed.
            for (int i = 0; i < previous.length(); i++) {
                JSONObject old = previous.optJSONObject(i);
                if (old != null) {
                    try { scheduleItem(context, am, old); } catch (Exception ignored) { }
                }
            }
            for (Integer code : nextCodes) if (!oldCodes.contains(code)) cancel(context, am, code);
            store.edit().putString(KEY, previous.toString())
                    .putString(CALENDAR_KEY, previousCalendar == null ? "{}" : previousCalendar).commit();
            throw failure;
        }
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
        JSONObject recurrence = item.optJSONObject("recurrence");
        if (recurrence != null) intent.putExtra("recurrence", recurrence.toString());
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


    /**
     * Consumes the delivered occurrence and persists/schedules the next one.
     * The updated plan is committed before AlarmManager is touched, so a failed
     * scheduling attempt remains recoverable by restore() after a system event.
     */
    static synchronized void advanceRecurring(Context context, String firedKey) {
        if (firedKey == null || firedKey.isEmpty()) return;
        android.content.SharedPreferences prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        try {
            JSONArray saved = new JSONArray(prefs.getString(KEY, "[]"));
            JSONObject current = null;
            int currentIndex = -1;
            for (int i = 0; i < saved.length(); i++) {
                JSONObject item = saved.optJSONObject(i);
                if (item != null && firedKey.equals(item.optString("key", ""))) {
                    current = item;
                    currentIndex = i;
                    break;
                }
            }
            if (current == null) return;
            JSONObject recurrence = current.optJSONObject("recurrence");
            if (recurrence == null || recurrence.optInt("version", 0) != 1) return;

            JSONObject calendar = new JSONObject(prefs.getString(CALENDAR_KEY, "{}"));
            NativeRecurringReminder.WorkdayCalendar calendarRules = readWorkdayCalendar(calendar);
            String rule = recurrence.optString("rule", "");
            String anchorDate = recurrence.optString("anchorDate", "");
            String eventId = recurrence.optString("eventId", "");
            String currentDueDate = recurrence.optString("currentDueDate", "");
            String phase = recurrence.optString("phase", "lead");
            int leadWorkdays = recurrence.optInt("leadWorkdays", 0);
            String today = localToday();

            // The due chain always advances to the next due date, even if the
            // corresponding lead window is already past.
            String nextDueDate = NativeRecurringReminder.nextDue(rule, anchorDate,
                    currentDueDate, calendarRules);
            int skipped = 0;
            while (nextDueDate.compareTo(today) < 0 && skipped++ < 10000) {
                nextDueDate = NativeRecurringReminder.nextDue(rule, anchorDate,
                        nextDueDate, calendarRules);
            }
            if (skipped >= 10000) throw new IllegalStateException("周期提醒跳过次数超出安全上限");

            // The lead chain may need to skip several overlapping occurrences.
            String nextLeadDueDate = nextDueDate;
            String nextLeadFireDate = NativeRecurringReminder.fireDate(
                    nextLeadDueDate, "lead", leadWorkdays, calendarRules);
            while (leadWorkdays > 0 && nextLeadFireDate.compareTo(today) < 0 && skipped++ < 10000) {
                nextLeadDueDate = NativeRecurringReminder.nextDue(rule, anchorDate,
                        nextLeadDueDate, calendarRules);
                while (nextLeadDueDate.compareTo(today) < 0 && skipped++ < 10000) {
                    nextLeadDueDate = NativeRecurringReminder.nextDue(rule, anchorDate,
                            nextLeadDueDate, calendarRules);
                }
                nextLeadFireDate = NativeRecurringReminder.fireDate(
                        nextLeadDueDate, "lead", leadWorkdays, calendarRules);
            }
            if (skipped >= 10000) throw new IllegalStateException("周期提前提醒跳过次数超出安全上限");

            String counterpartPhase = "lead".equals(phase) ? "due" : "lead";
            boolean counterpartPending = false;
            java.util.HashSet<Integer> removeIndices = new java.util.HashSet<>();
            for (int i = 0; i < saved.length(); i++) {
                if (i == currentIndex) continue;
                JSONObject item = saved.optJSONObject(i);
                if (item == null) continue;
                JSONObject other = item.optJSONObject("recurrence");
                if (other != null && eventId.equals(other.optString("eventId", ""))
                        && rule.equals(other.optString("rule", ""))
                        && currentDueDate.equals(other.optString("currentDueDate", ""))
                        && counterpartPhase.equals(other.optString("phase", ""))) {
                    String otherKey = item.optString("key", "");
                    if (!otherKey.isEmpty() && ReminderReceiver.wasFired(context, otherKey)) {
                        // A counterpart may have delivered just before process death.
                        // Consume it here so the missing phase is replenished exactly once.
                        removeIndices.add(i);
                    } else {
                        counterpartPending = true;
                    }
                }
            }

            java.util.HashSet<Integer> usedCodes = new java.util.HashSet<>();
            java.util.HashSet<String> existingKeys = new java.util.HashSet<>();
            for (int i = 0; i < saved.length(); i++) {
                if (i == currentIndex || removeIndices.contains(i)) continue;
                JSONObject item = saved.optJSONObject(i);
                if (item != null) {
                    usedCodes.add(item.optInt("requestCode"));
                    String key = item.optString("key", "");
                    if (!key.isEmpty()) existingKeys.add(key);
                }
            }

            JSONArray replacement = new JSONArray();
            for (int i = 0; i < saved.length(); i++) {
                if (i != currentIndex && !removeIndices.contains(i)) {
                    replacement.put(saved.getJSONObject(i));
                }
            }
            java.util.ArrayList<JSONObject> additions = new java.util.ArrayList<>();

            if ("lead".equals(phase)) {
                addRecurringIfMissing(replacement, additions, existingKeys,
                        createRecurringItem(current, recurrence, nextLeadDueDate,
                                "lead", nextLeadFireDate, usedCodes));
                if (leadWorkdays > 0 && !counterpartPending) {
                    addRecurringIfMissing(replacement, additions, existingKeys, usedCodes,
                            createRecurringItem(current, recurrence, nextDueDate,
                                    "due", nextDueDate, usedCodes));
                }
            } else if ("due".equals(phase)) {
                addRecurringIfMissing(replacement, additions, existingKeys, usedCodes,
                        createRecurringItem(current, recurrence, nextDueDate,
                                "due", nextDueDate, usedCodes));
                if (leadWorkdays > 0 && !counterpartPending) {
                    addRecurringIfMissing(replacement, additions, existingKeys, usedCodes,
                            createRecurringItem(current, recurrence, nextLeadDueDate,
                                    "lead", nextLeadFireDate, usedCodes));
                }
            } else {
                throw new IllegalArgumentException("Unsupported reminder phase: " + phase);
            }

            if (!prefs.edit().putString(KEY, replacement.toString()).commit()) {
                throw new IllegalStateException("无法保存下一次周期提醒");
            }
            AlarmManager am = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
            if (am == null) throw new IllegalStateException("AlarmManager 不可用");
            cancel(context, am, current.optInt("requestCode"));
            // If scheduling fails, the new plan is already durable and restore() can retry it.
            for (JSONObject addition : additions) scheduleItem(context, am, addition);
        } catch (Exception failure) {
            Log.e(TAG, "Failed to advance recurring reminder", failure);
        }
    }

    private static void addRecurringIfMissing(JSONArray plan, java.util.List<JSONObject> additions,
            java.util.Set<String> existingKeys, JSONObject item) {
        String key = item.optString("key", "");
        if (key.isEmpty() || existingKeys.contains(key)) return;
        plan.put(item);
        additions.add(item);
        existingKeys.add(key);
    }

    private static JSONObject createRecurringItem(JSONObject source, JSONObject recurrence,
            String due, String phase, String fireDate, java.util.Set<Integer> usedCodes) throws Exception {
        JSONObject next = new JSONObject(source.toString());
        JSONObject nextRecurrence = new JSONObject(recurrence.toString());
        nextRecurrence.put("currentDueDate", due);
        nextRecurrence.put("phase", phase);
        next.put("recurrence", nextRecurrence);
        String key = recurrence.optString("eventId", "") + "|" + recurrence.optString("rule", "")
                + "|" + phase + "|" + due + "|" + fireDate;
        next.put("key", key);
        int code = requestCode(key);
        while (usedCodes.contains(code)) code = code >= 0x7fffffff ? 1 : code + 1;
        usedCodes.add(code);
        next.put("requestCode", code);
        next.put("localDate", fireDate);
        next.put("at", localTimestamp(fireDate,
                source.optInt("localHour", 9), source.optInt("localMinute", 0)));
        if (next.optLong("at", 0L) <= System.currentTimeMillis()) {
            next.put("at", System.currentTimeMillis() + 60L * 1000L);
        }
        String dateText = due.substring(0, 4) + "年" + Integer.parseInt(due.substring(5, 7))
                + "月" + Integer.parseInt(due.substring(8, 10)) + "日";
        next.put("body", "due".equals(phase)
                ? "工作事务今天截止：" + dateText : "工作事务截止日：" + dateText);
        return next;
    }

    private static NativeRecurringReminder.WorkdayCalendar readWorkdayCalendar(JSONObject data) {
        java.util.HashSet<String> workdays = new java.util.HashSet<>();
        java.util.HashSet<String> holidays = new java.util.HashSet<>();
        JSONArray workdayValues = data.optJSONArray("forceWorkdays");
        JSONArray holidayValues = data.optJSONArray("forceHolidays");
        if (workdayValues != null) {
            for (int i = 0; i < workdayValues.length(); i++) workdays.add(workdayValues.optString(i));
        }
        if (holidayValues != null) {
            for (int i = 0; i < holidayValues.length(); i++) holidays.add(holidayValues.optString(i));
        }
        return new NativeRecurringReminder.WorkdayCalendar(workdays, holidays);
    }

    private static String localToday() {
        Calendar today = Calendar.getInstance();
        return String.format(java.util.Locale.US, "%04d-%02d-%02d",
                today.get(Calendar.YEAR), today.get(Calendar.MONTH) + 1,
                today.get(Calendar.DAY_OF_MONTH));
    }

    private static long localTimestamp(String date, int hour, int minute) throws Exception {
        JSONObject value = new JSONObject();
        value.put("localDate", date);
        value.put("localHour", hour);
        value.put("localMinute", minute);
        return rebaseLocalTime(value);
    }

    private static int requestCode(String value) {
        int hash = 0x811c9dc5;
        for (int i = 0; i < value.length(); i++) {
            hash ^= value.charAt(i);
            hash *= 0x01000193;
        }
        int code = hash & 0x7fffffff;
        return code == 0 ? 1 : code;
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
            // Recover the narrow crash window where the notification marker was
            // committed but the receiver died before persisting the next occurrence.
            for (int i = 0; i < plan.length(); i++) {
                JSONObject item = plan.optJSONObject(i);
                if (item == null || item.optJSONObject("recurrence") == null) continue;
                String key = item.optString("key", "");
                if (!key.isEmpty() && ReminderReceiver.wasFired(context, key)) {
                    advanceRecurring(context, key);
                }
            }
            // advanceRecurring may have replaced several fired entries; always restore
            // the latest persisted plan rather than the stale array read above.
            saved = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString(KEY, "[]");
            plan = new JSONArray(saved == null ? "[]" : saved);
            for (int i = 0; i < plan.length(); i++) {
                JSONObject item = plan.optJSONObject(i);
                if (item != null && item.optJSONObject("recurrence") != null
                        && ReminderReceiver.wasFired(context, item.optString("key", ""))) {
                    // Keep the persisted plan for a later retry instead of silently
                    // dropping a chain whose advancement could not be committed.
                    Log.w(TAG, "Recurring reminder advancement still pending during restore");
                    return;
                }
            }
            for (int i = 0; i < plan.length(); i++) {
                JSONObject item = plan.optJSONObject(i);
                if (item != null && item.has("localDate")
                        && item.has("localHour") && item.has("localMinute")) {
                    item.put("at", rebaseLocalTime(item));
                }
            }
            // A clock/time-zone change intentionally recalculates wall-clock times;
            // preserve the persisted recurrence calendar while rebasing local times.
            JSONObject payload = new JSONObject();
            payload.put("version", 2);
            payload.put("items", plan);
            payload.put("calendar", new JSONObject(context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
                    .getString(CALENDAR_KEY, "{}")));
            replaceInternal(context, payload.toString(), false);
        } catch (Exception failure) {
            // Keep the saved plan intact so a later app resume or permission grant can retry.
            Log.e(TAG, "Failed to restore saved reminder alarms", failure);
        }
    }
}
