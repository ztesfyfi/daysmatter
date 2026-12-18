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

/** Compact launcher widget showing the next three upcoming items. */
public class CountdownWidgetProvider extends AppWidgetProvider {
    private static final String PREFS = "countdown_widget";
    private static final String DATA = "upcoming_json";

    public static void updateAll(Context context, String json) {
        if (json == null || json.length() > 20000) return;
        try {
            // Validate before replacing the last known good widget snapshot.
            JSONObject parsed = new JSONObject(json);
            JSONArray items = parsed.optJSONArray("items");
            if (items == null) return;
            context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
                    .edit().putString(DATA, parsed.toString()).apply();
            AppWidgetManager manager = AppWidgetManager.getInstance(context);
            int[] ids = manager.getAppWidgetIds(new ComponentName(context, CountdownWidgetProvider.class));
            for (int id : ids) updateOne(context, manager, id, parsed);
        } catch (Exception ignored) {
            // Invalid widget data must not affect app data or existing widget content.
        }
    }

    @Override
    public void onUpdate(Context context, AppWidgetManager manager, int[] appWidgetIds) {
        String json = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString(DATA, null);
        JSONObject data;
        try {
            data = json == null ? new JSONObject() : new JSONObject(json);
        } catch (Exception e) {
            data = new JSONObject();
        }
        for (int id : appWidgetIds) updateOne(context, manager, id, data);
    }

    private static void updateOne(Context context, AppWidgetManager manager, int id, JSONObject data) {
        RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.widget_countdown);
        JSONArray items = data.optJSONArray("items");
        JSONObject first = items != null && items.length() > 0 ? items.optJSONObject(0) : null;
        if (first == null) {
            views.setTextViewText(R.id.widget_title, "刻度 · 倒数日");
            views.setTextViewText(R.id.widget_count, "添加一个重要日子");
            views.setTextViewText(R.id.widget_date, "打开应用，记录值得期待的日子");
            views.setTextViewText(R.id.widget_second, "");
            views.setTextViewText(R.id.widget_third, "");
        } else {
            views.setTextViewText(R.id.widget_title, safe(first.optString("title", "重要日子"), 40));
            views.setTextViewText(R.id.widget_count,
                    first.optInt("count", 0) + " " + safe(first.optString("unit", "天"), 4));
            views.setTextViewText(R.id.widget_date, safe(first.optString("date", ""), 48));
            views.setTextViewText(R.id.widget_second, formatItem(items, 1));
            views.setTextViewText(R.id.widget_third, formatItem(items, 2));
        }

        Intent launch = new Intent(context, MainActivity.class);
        launch.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent pending = PendingIntent.getActivity(context, 7101, launch,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        views.setOnClickPendingIntent(R.id.widget_root, pending);
        manager.updateAppWidget(id, views);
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
