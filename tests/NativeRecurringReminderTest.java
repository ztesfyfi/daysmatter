package com.ztesfyfi.daysmatter;

import java.util.Arrays;
import java.util.HashSet;
import java.util.TimeZone;

public final class NativeRecurringReminderTest {
    private static void expect(String expected, String actual, String label) {
        if (!expected.equals(actual)) {
            throw new AssertionError(label + ": expected " + expected + ", got " + actual);
        }
    }

    private static void assertLongChain(String rule, String anchor, String firstDue,
            NativeRecurringReminder.WorkdayCalendar calendar, int count) throws Exception {
        String current = firstDue;
        for (int i = 0; i < count; i++) {
            String next = NativeRecurringReminder.nextDue(rule, anchor, current, calendar);
            if (next.compareTo(current) <= 0) {
                throw new AssertionError(rule + " chain stopped advancing at " + current + " -> " + next);
            }
            current = next;
        }
    }

    public static void main(String[] args) throws Exception {
        TimeZone.setDefault(TimeZone.getTimeZone("UTC"));
        NativeRecurringReminder.WorkdayCalendar ordinary =
                new NativeRecurringReminder.WorkdayCalendar(new HashSet<String>(), new HashSet<String>());

        expect("2030-01-11", NativeRecurringReminder.nextDue(
                "daily", "2030-01-01", "2030-01-10", ordinary), "daily recurrence");
        expect("2030-01-17", NativeRecurringReminder.nextDue(
                "weekly", "2030-01-03", "2030-01-10", ordinary), "weekly anchor");
        NativeRecurringReminder.WorkdayCalendar mondayHoliday =
                new NativeRecurringReminder.WorkdayCalendar(new HashSet<String>(),
                        new HashSet<String>(Arrays.asList("2030-01-14")));
        expect("2030-01-21", NativeRecurringReminder.nextDue(
                "weekly", "2030-01-07", "2030-01-11", mondayHoliday),
                "weekly recurrence must skip the already-adjusted holiday occurrence");
        expect("2030-02-28", NativeRecurringReminder.nextDue(
                "monthly", "2030-01-31", "2030-01-31", ordinary), "monthly month-end clamp");
        expect("2030-03-29", NativeRecurringReminder.nextDue(
                "monthly", "2030-01-31", "2030-02-28", ordinary), "monthly weekend adjustment");
        expect("2030-06-28", NativeRecurringReminder.nextDue(
                "quarter", "2030-01-01", "2030-03-29", ordinary), "quarter-end recurrence");
        expect("2031-02-28", NativeRecurringReminder.nextDue(
                "yearly", "2028-02-29", "2030-02-28", ordinary), "leap-day yearly clamp");

        NativeRecurringReminder.WorkdayCalendar overrides =
                new NativeRecurringReminder.WorkdayCalendar(
                        new HashSet<String>(Arrays.asList("2030-01-05")),
                        new HashSet<String>(Arrays.asList("2030-01-04")));
        expect("2030-01-11", NativeRecurringReminder.nextDue(
                "weekly", "2030-01-05", "2030-01-05", overrides),
                "makeup workday and explicit holiday overrides");
        expect("2030-01-03", NativeRecurringReminder.fireDate(
                "2030-01-07", "lead", 2, overrides), "lead workdays include makeup Saturday");
        expect("2030-01-07", NativeRecurringReminder.fireDate(
                "2030-01-07", "due", 2, overrides), "due phase remains on due date");

        expect("2101-01-01", NativeRecurringReminder.nextDue(
                "daily", "2100-12-31", "2100-12-31", ordinary),
                "recurrence continues beyond the lunar data range");
        assertLongChain("daily", "2030-01-01", "2030-01-01", ordinary, 2000);
        assertLongChain("weekly", "2030-01-03", "2030-01-03", ordinary, 300);
        assertLongChain("monthly", "2030-01-31", "2030-01-31", ordinary, 600);
        assertLongChain("quarter", "2030-01-01", "2030-03-29", ordinary, 200);
        assertLongChain("yearly", "2028-02-29", "2028-02-29", ordinary, 70);

        System.out.println("Native recurring reminder calculation tests passed.");
    }
}
