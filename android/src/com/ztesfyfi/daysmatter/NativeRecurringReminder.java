package com.ztesfyfi.daysmatter;

import java.text.SimpleDateFormat;
import java.util.Calendar;
import java.util.GregorianCalendar;
import java.util.Locale;
import java.util.Set;
import java.util.TimeZone;

/** Pure calendar/recurrence calculations used by the background reminder receiver. */
final class NativeRecurringReminder {
    private static final String DATE_FORMAT = "yyyy-MM-dd";
    private NativeRecurringReminder() {}

    static final class WorkdayCalendar {
        final Set<String> forceWorkdays;
        final Set<String> forceHolidays;
        WorkdayCalendar(Set<String> workdays, Set<String> holidays) {
            forceWorkdays = workdays;
            forceHolidays = holidays;
        }
    }

    static String nextDue(String rule, String anchorDate, String currentDueDate,
            WorkdayCalendar calendarData) throws Exception {
        Calendar anchor = parse(anchorDate);
        Calendar current = parse(currentDueDate);
        Calendar candidate;
        if ("daily".equals(rule)) {
            candidate = (Calendar) current.clone();
            candidate.add(Calendar.DAY_OF_MONTH, 1);
            return format(candidate);
        }
        if ("weekly".equals(rule)) {
            candidate = (Calendar) anchor.clone();
            long elapsed = dayDistance(anchor, current);
            long index = Math.max(0L, elapsed / 7L + 1L);
            candidate.add(Calendar.DAY_OF_MONTH, (int) Math.min(Integer.MAX_VALUE, index * 7L));
            Calendar adjusted = lastWorkdayOnOrBefore(candidate, calendarData);
            while (!adjusted.after(current)) {
                index++;
                candidate = (Calendar) anchor.clone();
                candidate.add(Calendar.DAY_OF_MONTH, (int) Math.min(Integer.MAX_VALUE, index * 7L));
                adjusted = lastWorkdayOnOrBefore(candidate, calendarData);
            }
            return format(adjusted);
        }
        if ("monthly".equals(rule)) {
            long anchorMonth = anchor.get(Calendar.YEAR) * 12L + anchor.get(Calendar.MONTH);
            long currentMonth = current.get(Calendar.YEAR) * 12L + current.get(Calendar.MONTH);
            long index = Math.max(1L, currentMonth - anchorMonth + 1L);
            candidate = monthDate(anchor, index);
            while (!lastWorkdayOnOrBefore(candidate, calendarData).after(current)) {
                index++;
                candidate = monthDate(anchor, index);
            }
            return format(lastWorkdayOnOrBefore(candidate, calendarData));
        }
        if ("quarter".equals(rule)) {
            candidate = (Calendar) current.clone();
            int month = candidate.get(Calendar.MONTH);
            int nextQuarterEndMonth = ((month / 3) + 1) * 3 - 1;
            candidate.set(Calendar.DAY_OF_MONTH, 1);
            candidate.set(Calendar.MONTH, nextQuarterEndMonth);
            candidate.set(Calendar.DAY_OF_MONTH, candidate.getActualMaximum(Calendar.DAY_OF_MONTH));
            Calendar adjusted = lastWorkdayOnOrBefore(candidate, calendarData);
            while (!adjusted.after(current)) {
                candidate.add(Calendar.MONTH, 3);
                candidate.set(Calendar.DAY_OF_MONTH, 1);
                candidate.set(Calendar.DAY_OF_MONTH, candidate.getActualMaximum(Calendar.DAY_OF_MONTH));
                adjusted = lastWorkdayOnOrBefore(candidate, calendarData);
            }
            return format(adjusted);
        }
        if ("yearly".equals(rule)) {
            candidate = (Calendar) anchor.clone();
            candidate.add(Calendar.YEAR, Math.max(1, current.get(Calendar.YEAR) - anchor.get(Calendar.YEAR) + 1));
            candidate = clampDay(candidate, anchor.get(Calendar.DAY_OF_MONTH));
            while (!lastWorkdayOnOrBefore(candidate, calendarData).after(current)) {
                candidate.add(Calendar.YEAR, 1);
                candidate = clampDay(candidate, anchor.get(Calendar.DAY_OF_MONTH));
            }
            return format(lastWorkdayOnOrBefore(candidate, calendarData));
        }
        throw new IllegalArgumentException("Unsupported recurrence rule: " + rule);
    }

    static String fireDate(String dueDate, String phase, int leadWorkdays,
            WorkdayCalendar calendarData) throws Exception {
        Calendar due = parse(dueDate);
        if (!"lead".equals(phase) || leadWorkdays <= 0) return format(due);
        Calendar cursor = (Calendar) due.clone();
        int remaining = Math.min(3660, Math.max(0, leadWorkdays));
        while (remaining > 0) {
            cursor.add(Calendar.DAY_OF_MONTH, -1);
            if (isWorkday(cursor, calendarData)) remaining--;
        }
        return format(cursor);
    }

    private static Calendar monthDate(Calendar anchor, long monthOffset) {
        Calendar value = (Calendar) anchor.clone();
        long total = anchor.get(Calendar.YEAR) * 12L + anchor.get(Calendar.MONTH) + monthOffset;
        value.clear();
        value.set(Calendar.YEAR, (int) (total / 12L));
        value.set(Calendar.MONTH, (int) (total % 12L));
        value.set(Calendar.DAY_OF_MONTH, 1);
        value.set(Calendar.DAY_OF_MONTH,
                Math.min(anchor.get(Calendar.DAY_OF_MONTH), value.getActualMaximum(Calendar.DAY_OF_MONTH)));
        return value;
    }

    private static Calendar clampDay(Calendar value, int day) {
        Calendar copy = (Calendar) value.clone();
        copy.set(Calendar.DAY_OF_MONTH, 1);
        copy.set(Calendar.DAY_OF_MONTH, Math.min(day, copy.getActualMaximum(Calendar.DAY_OF_MONTH)));
        return copy;
    }

    private static Calendar lastWorkdayOnOrBefore(Calendar date, WorkdayCalendar calendarData) {
        Calendar cursor = (Calendar) date.clone();
        int guard = 0;
        while (!isWorkday(cursor, calendarData) && guard++ < 370) {
            cursor.add(Calendar.DAY_OF_MONTH, -1);
        }
        if (guard >= 370) throw new IllegalStateException("No workday found within 370 days");
        return cursor;
    }

    private static boolean isWorkday(Calendar date, WorkdayCalendar calendarData) {
        String key = format(date);
        if (calendarData != null) {
            if (calendarData.forceWorkdays != null && calendarData.forceWorkdays.contains(key)) return true;
            if (calendarData.forceHolidays != null && calendarData.forceHolidays.contains(key)) return false;
        }
        return date.get(Calendar.DAY_OF_WEEK) != Calendar.SATURDAY
                && date.get(Calendar.DAY_OF_WEEK) != Calendar.SUNDAY;
    }

    private static Calendar parse(String value) throws Exception {
        if (value == null || !value.matches("\\d{4}-\\d{2}-\\d{2}"))
            throw new IllegalArgumentException("Invalid date: " + value);
        SimpleDateFormat format = new SimpleDateFormat(DATE_FORMAT, Locale.US);
        format.setLenient(false);
        format.setTimeZone(TimeZone.getDefault());
        Calendar result = Calendar.getInstance();
        result.setTime(format.parse(value));
        result.set(Calendar.HOUR_OF_DAY, 0);
        result.set(Calendar.MINUTE, 0);
        result.set(Calendar.SECOND, 0);
        result.set(Calendar.MILLISECOND, 0);
        return result;
    }

    private static String format(Calendar value) {
        SimpleDateFormat format = new SimpleDateFormat(DATE_FORMAT, Locale.US);
        format.setTimeZone(TimeZone.getDefault());
        return format.format(value.getTime());
    }

    private static long dayDistance(Calendar from, Calendar to) {
        return (utcDay(to) - utcDay(from)) / 86400000L;
    }

    private static long utcDay(Calendar value) {
        Calendar utc = new GregorianCalendar(TimeZone.getTimeZone("UTC"), Locale.US);
        utc.clear();
        utc.set(value.get(Calendar.YEAR), value.get(Calendar.MONTH),
                value.get(Calendar.DAY_OF_MONTH), 0, 0, 0);
        return utc.getTimeInMillis();
    }
}
