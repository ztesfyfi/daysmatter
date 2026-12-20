package com.ztesfyfi.daysmatter;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.widget.RemoteViews;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.Calendar;
import java.util.HashSet;
import java.util.Set;
import java.util.TimeZone;

/** Shared implementation for the legacy widget and the three fixed-size variants. */
public class CountdownWidgetProvider extends AppWidgetProvider {
    private static final String PREFS = "countdown_widget";
    private static final String DATA = "upcoming_json";
    private static final int MAX_ITEMS = 20;

    protected int layoutResource() { return R.layout.widget_countdown; }
    protected int visibleItems() { return 3; }

    public static void updateAll(Context context, String json) {
        if (json == null || json.length() > 20000) return;
        try {
            JSONObject parsed = new JSONObject(json);
            JSONArray items = parsed.optJSONArray("items");
            if (items == null || items.length() > MAX_ITEMS) return;
            context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
                    .edit().putString(DATA, parsed.toString()).apply();
            AppWidgetManager manager = AppWidgetManager.getInstance(context);
            refreshProvider(context, manager, new CountdownWidgetProvider());
            refreshProvider(context, manager, new CountdownWidget2x2Provider());
            refreshProvider(context, manager, new CountdownWidget2x4Provider());
            refreshProvider(context, manager, new CountdownWidget2x5Provider());
        } catch (Exception ignored) {
            // Invalid widget data must not affect app data or existing widget content.
        }
    }

    private static void refreshProvider(Context context, AppWidgetManager manager,
                                        CountdownWidgetProvider provider) {
        int[] ids = manager.getAppWidgetIds(new ComponentName(context, provider.getClass()));
        for (int id : ids) updateOne(context, manager, id, readData(context),
                provider.layoutResource(), provider.visibleItems());
    }

    private static JSONObject readData(Context context) {
        String json = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
                .getString(DATA, null);
        try {
            return json == null ? new JSONObject() : new JSONObject(json);
        } catch (Exception e) {
            return new JSONObject();
        }
    }

    @Override
    public void onReceive(Context context, Intent intent) {
        super.onReceive(context, intent);
        String action = intent == null ? null : intent.getAction();
        if (Intent.ACTION_DATE_CHANGED.equals(action)
                || Intent.ACTION_TIME_CHANGED.equals(action)
                || Intent.ACTION_TIMEZONE_CHANGED.equals(action)) {
            String json = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
                    .getString(DATA, null);
            if (json != null) updateAll(context, json);
        }
    }

    @Override
    public void onUpdate(Context context, AppWidgetManager manager, int[] appWidgetIds) {
        JSONObject data = readData(context);
        for (int id : appWidgetIds) {
            updateOne(context, manager, id, data, layoutResource(), visibleItems());
        }
    }

    private static void updateOne(Context context, AppWidgetManager manager, int id,
                                  JSONObject data, int layout, int visibleItems) {
        RemoteViews views = new RemoteViews(context.getPackageName(), layout);
        JSONArray upcoming = getUpcomingItems(data, visibleItems);
        JSONObject first = upcoming.length() > 0 ? upcoming.optJSONObject(0) : null;
        if (first == null) {
            views.setTextViewText(R.id.widget_title, "刻度 · 倒数日");
            views.setTextViewText(R.id.widget_count, "添加一个重要日子");
            views.setTextViewText(R.id.widget_date, "打开应用，记录值得期待的日子");
            if (visibleItems >= 2) views.setTextViewText(R.id.widget_second, "");
            if (visibleItems >= 3) views.setTextViewText(R.id.widget_third, "");
        } else {
            views.setTextViewText(R.id.widget_title, safe(first.optString("title", "重要日子"), 40));
            views.setTextViewText(R.id.widget_count, countText(first));
            views.setTextViewText(R.id.widget_date, safe(first.optString("date", ""), 48));
            if (visibleItems >= 2) views.setTextViewText(R.id.widget_second, formatItem(upcoming, 1));
            if (visibleItems >= 3) views.setTextViewText(R.id.widget_third, formatItem(upcoming, 2));
        }

        Intent launch = new Intent(context, MainActivity.class);
        launch.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent pending = PendingIntent.getActivity(context, 7101, launch,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        views.setOnClickPendingIntent(R.id.widget_root, pending);
        manager.updateAppWidget(id, views);
    }

    /** Recalculate calendar-day countdowns on launcher refresh without opening the app. */
    private static JSONArray getUpcomingItems(JSONObject data, int limit) {
        JSONArray result = new JSONArray();
        JSONArray source = data.optJSONArray("items");
        if (source == null) return result;
        Set<String> holidays = toDateSet(data.optJSONArray("holidayDates"));
        Set<String> workdays = toDateSet(data.optJSONArray("workdayDates"));
        for (int i = 0; i < source.length() && result.length() < limit; i++) {
            JSONObject original = source.optJSONObject(i);
            if (original == null) continue;
            JSONObject item;
            try {
                item = new JSONObject(original.toString());
            } catch (Exception ignored) {
                continue;
            }
            String unit = item.optString("unit", "天");
            if ("工作日".equals(unit)) {
                int workdayCount = workdaysUntil(item.optString("targetDate", ""), holidays, workdays);
                if (workdayCount == Integer.MIN_VALUE || workdayCount < 0) continue;
                try { item.put("count", workdayCount); }
                catch (org.json.JSONException ignored) { continue; }
            } else {
                int days = daysUntil(item.optString("targetDate", ""));
                if (days == Integer.MIN_VALUE || days < 0) continue;
                try {
                    item.put("count", days);
                } catch (org.json.JSONException ignored) {
                    continue;
                }
            }
            result.put(item);
        }
        return result;
    }

    private static Set<String> toDateSet(JSONArray values) {
        Set<String> result = new HashSet<>();
        if (values == null) return result;
        for (int i = 0; i < values.length(); i++) {
            String value = values.optString(i, "");
            if (value.matches("\\d{4}-\\d{2}-\\d{2}")) result.add(value);
        }
        return result;
    }

    /** Recalculate (today, deadline] using the exact rules snapshot sent by the app. */
    private static int workdaysUntil(String isoDate, Set<String> holidays, Set<String> workdays) {
        if (isoDate == null || !isoDate.matches("\\d{4}-\\d{2}-\\d{2}")) return Integer.MIN_VALUE;
        try {
            String[] parts = isoDate.split("-");
            Calendar target = Calendar.getInstance(TimeZone.getTimeZone("UTC"));
            target.clear();
            target.setLenient(false);
            target.set(Integer.parseInt(parts[0]), Integer.parseInt(parts[1]) - 1,
                    Integer.parseInt(parts[2]));
            long targetMillis = target.getTimeInMillis();

            Calendar local = Calendar.getInstance();
            Calendar cursor = Calendar.getInstance(TimeZone.getTimeZone("UTC"));
            cursor.clear();
            cursor.set(local.get(Calendar.YEAR), local.get(Calendar.MONTH),
                    local.get(Calendar.DAY_OF_MONTH));
            if (targetMillis < cursor.getTimeInMillis()) return -1;

            int count = 0;
            cursor.add(Calendar.DAY_OF_MONTH, 1);
            int guard = 0;
            while (cursor.getTimeInMillis() <= targetMillis && guard++ < 36600) {
                String key = String.format(java.util.Locale.US, "%04d-%02d-%02d",
                        cursor.get(Calendar.YEAR), cursor.get(Calendar.MONTH) + 1,
                        cursor.get(Calendar.DAY_OF_MONTH));
                boolean working;
                if (workdays.contains(key)) working = true;
                else if (holidays.contains(key)) working = false;
                else {
                    int weekday = cursor.get(Calendar.DAY_OF_WEEK);
                    working = weekday != Calendar.SATURDAY && weekday != Calendar.SUNDAY;
                }
                if (working) count++;
                cursor.add(Calendar.DAY_OF_MONTH, 1);
            }
            return guard >= 36600 ? Integer.MIN_VALUE : count;
        } catch (Exception e) {
            return Integer.MIN_VALUE;
        }
    }

    private static int daysUntil(String isoDate) {
        if (isoDate == null || !isoDate.matches("\\d{4}-\\d{2}-\\d{2}")) {
            return Integer.MIN_VALUE;
        }
        try {
            String[] parts = isoDate.split("-");
            int year = Integer.parseInt(parts[0]);
            int month = Integer.parseInt(parts[1]);
            int day = Integer.parseInt(parts[2]);
            Calendar target = Calendar.getInstance(TimeZone.getTimeZone("UTC"));
            target.clear();
            target.setLenient(false);
            target.set(year, month - 1, day);
            long targetDay = target.getTimeInMillis() / 86400000L;

            Calendar today = Calendar.getInstance();
            Calendar utcToday = Calendar.getInstance(TimeZone.getTimeZone("UTC"));
            utcToday.clear();
            utcToday.set(today.get(Calendar.YEAR), today.get(Calendar.MONTH),
                    today.get(Calendar.DAY_OF_MONTH));
            long currentDay = utcToday.getTimeInMillis() / 86400000L;
            return (int) (targetDay - currentDay);
        } catch (Exception e) {
            return Integer.MIN_VALUE;
        }
    }

    private static String countText(JSONObject item) {
        int count = item.optInt("count", 0);
        String unit = safe(item.optString("unit", "天"), 4);
        if (count == 0) return "就是今天";
        return "还有 " + count + " " + unit;
    }

    private static String formatItem(JSONArray items, int index) {
        if (items == null || index >= items.length()) return "";
        JSONObject item = items.optJSONObject(index);
        if (item == null) return "";
        return safe(item.optString("title", "重要日子"), 24) + " · "
                + item.optInt("count", 0) + safe(item.optString("unit", "天"), 4);
    }

    private static String safe(String value, int max) {
        if (value == null) return "";
        value = value.replace('\n', ' ').replace('\r', ' ').trim();
        return value.length() > max ? value.substring(0, max) : value;
    }
}
