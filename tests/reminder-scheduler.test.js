const assert = require('node:assert/strict');
const fs = require('node:fs');
const source = fs.readFileSync('android/src/com/ztesfyfi/daysmatter/ReminderScheduler.java', 'utf8');
const replaceStart = source.indexOf('public static synchronized void replace');
const replaceEnd = source.indexOf('private static boolean scheduleItem', replaceStart);
const replaceBody = source.slice(replaceStart, replaceEnd);
assert.match(source, /CALENDAR_KEY/, 'recurrence workday snapshot must be persisted separately');
assert.match(source, /advanceRecurring\(Context context, String firedKey\)/,
assert.match(source, /counterpartPending/,
assert.match(source, /wasFired\(context, otherKey\)/,
  'a fired counterpart left behind by process death must be consumed during advancement');
assert.match(source, /removeIndices\.contains\(i\)/,
  'recovery must remove stale fired counterpart entries before persisting the next plan');
  'a phase must detect whether the other phase for the same occurrence is still pending');
assert.match(source, /nextLeadDueDate/,
  'the lead chain must be allowed to skip overlapping lead windows independently');
assert.match(source, /nextDueDate/,
  'the due chain must continue on the next due date even when the lead window overlaps');
assert.match(source, /if \\(leadWorkdays > 0 && !counterpartPending\\)/,
assert.match(source, /if \(leadWorkdays > 0 && !counterpartPending\)/,
  'a missing counterpart phase must be replenished without duplicating a pending phase');
  'native scheduler must expose rolling recurrence advancement');
assert.match(source, /putString\(KEY, replacement\.toString\(\)\)\.commit\(\)/,
  'next occurrence must be persisted before scheduling');
assert.ok(replaceBody.indexOf('scheduleItem(context, am, item)') < replaceBody.indexOf('cancel(context, am, old.optInt("requestCode"))'), 'new alarms must be scheduled before obsolete alarms are cancelled');
assert.match(replaceBody, /nextCodes\.add\(code\).*?throw new IllegalArgumentException/s, 'duplicate request codes must be rejected before scheduling');
assert.match(replaceBody, /catch \(Exception failure\).*?scheduleItem\(context, am, old\).*?throw failure/s, 'failed replacement must restore the previous plan');
assert.match(source, /FLAG_UPDATE_CURRENT \| PendingIntent\.FLAG_IMMUTABLE/, 'stable PendingIntent identity must update reminder payload');
assert.match(source, /Log\.e\(TAG, "Failed to restore saved reminder alarms", failure\)/, 'restore failures must be diagnosable rather than silently swallowed');
const boot = fs.readFileSync('android/src/com/ztesfyfi/daysmatter/ReminderBootReceiver.java', 'utf8');
const manifest = fs.readFileSync('android/AndroidManifest.xml', 'utf8');
assert.match(boot, /ACTION_BOOT_COMPLETED/);
assert.match(boot, /ACTION_MY_PACKAGE_REPLACED/);
assert.match(boot, /ACTION_TIME_CHANGED/, 'wall-clock changes must restore reminders');
assert.match(boot, /ACTION_TIMEZONE_CHANGED/, 'time-zone changes must restore reminders');
assert.match(boot, /ACTION_DATE_CHANGED/, 'manual date changes must restore reminders');
assert.match(boot, /ACTION_NOTIFICATION_CHANNEL_BLOCK_STATE_CHANGED/, 'channel re-enabling must retry pending reminders');
assert.match(manifest, /android.app.action.NOTIFICATION_CHANNEL_BLOCK_STATE_CHANGED/);
assert.match(boot, /ACTION_SCHEDULE_EXACT_ALARM_PERMISSION_STATE_CHANGED/, 'exact alarm access grant must restore saved reminders');
assert.match(manifest, /android.intent.action.TIME_SET/);
assert.match(manifest, /android.intent.action.TIMEZONE_CHANGED/);
assert.match(manifest, /android.intent.action.DATE_CHANGED/);
assert.match(boot, /intent == null/);
assert.match(boot, /Log\.i/);
assert.match(boot, /ReminderScheduler\.restore/);
assert.match(manifest, /android\.intent\.action\.BOOT_COMPLETED/);
assert.match(manifest, /android\.intent\.action\.MY_PACKAGE_REPLACED/);
const activity = fs.readFileSync('android/src/com/ztesfyfi/daysmatter/MainActivity.java', 'utf8');
assert.match(activity, /protected void onResume\(\).*?syncNativeReminders/s, 'returning from exact-alarm settings must resync reminders');
assert.match(activity, /wasReminderFired\(String key\)/,
  'WebView planner must query native fired markers before reseeding a phase');
console.log('Reminder scheduling lifecycle checks passed.');

const reminder = fs.readFileSync('reminder-utils.js', 'utf8');
assert.match(reminder, /nextTaskOccurrences\(ev, today, 32\)/,
  'only one seed occurrence per phase should be scheduled; native code replenishes it');
assert.match(reminder, /buildWorkdaySnapshot/, 'native recurrence must receive the JS workday policy snapshot');
assert.match(reminder, /sameDayReminderTimes = new Map\(\)/, 'same-day catch-up time must be cached in memory');
assert.match(reminder, /storage\.getItem\(storageKey\)/, 'same-day catch-up time must survive WebView restarts');
assert.match(reminder, /getStorage\(\)\.setItem\(storageKey, String\(scheduled\)\)/, 'same-day catch-up time must be persisted');
assert.match(reminder, /reminderTimestamp\(fire, key\)/, 'each reminder identity must use its own stable catch-up timestamp');
const fallbackStart = reminder.indexOf('function reminderTimestamp(date, reminderKey)');
const fallbackEnd = reminder.indexOf('function reminderRequestCode', fallbackStart);
const fallbackBody = reminder.slice(fallbackStart, fallbackEnd);
assert.ok(fallbackBody.indexOf('catch (e)') < fallbackBody.indexOf('sameDayReminderTimes.has(storageKey)'), 'memory cache must be checked after storage read failures');
assert.match(fallbackBody, /if \(sameDayReminderTimes\.has\(storageKey\)\) return sameDayReminderTimes\.get\(storageKey\)/, 'memory cache must also be reused when reads work but writes fail');

assert.match(source, /ReminderReceiver\.wasFired\(context, firedKey\)/, "expired reminders must be checked against persisted delivery state");
assert.match(source, /at = System\.currentTimeMillis\(\) \+ 60L \* 1000L/, "expired but unfired reminders must receive a catch-up alarm instead of being discarded");
assert.match(source, /intent\.putExtra\("firedKey", firedKey\)/, "the stable reminder key must reach the receiver");
const receiver = fs.readFileSync("android/src/com/ztesfyfi/daysmatter/ReminderReceiver.java", "utf8");
assert.match(receiver, /static boolean wasFired/);
assert.match(receiver, /synchronized \(ReminderReceiver\.class\)/,
  'exact and backup broadcasts must serialize their fired check and notification');
assert.match(receiver, /ReminderScheduler\.advanceRecurring\(context, firedKey\)/,
  'successful recurring deliveries must replenish their native chain');
assert.match(receiver, /markFired\(context, firedKey\)/, "a reminder is marked fired only after notification succeeds");
assert.match(receiver, /editor\.commit\(\)/,
  'fired markers must be durable before the receiver advances a chain');
assert.match(source, /advanceRecurring\(context, key\)/,
  'restore must recover a fired occurrence if the receiver process died before advancing');
assert.match(receiver, /nm\.areNotificationsEnabled\(\)/, "blocked notifications must not be marked as delivered");
assert.match(receiver, /getNotificationChannel\(ReminderScheduler\.CHANNEL_ID\)/, "disabled notification channels must not be marked as delivered");
assert.match(receiver, /channel\.getImportance\(\) == NotificationManager\.IMPORTANCE_NONE/, "a user-disabled reminder channel must remain retryable");
assert.match(receiver, /POST_NOTIFICATIONS/, "Android 13 notification permission must be checked before marking delivery");

assert.match(reminder, /localDate: toISO\(fire\)/, "native reminder payloads must retain the intended local calendar date");
assert.match(reminder, /localHour: Number\(state\.settings\.reminderHour\) \|\| 0/);
assert.match(reminder, /localMinute: Number\(state\.settings\.reminderMinute\) \|\| 0/);
assert.match(source, /rebaseLocalTime\(JSONObject item\)/, "restoration must rebuild wall-clock timestamps in the current time zone");
assert.match(source, /Calendar\.getInstance\(\)/);
assert.match(source, /replaceInternal\(context, payload\.toString\(\), false\)/, "clock changes must rebase alarms while preserving recurrence calendar data");
assert.match(source, /previousTimes\.put\(oldKey, old\.optLong\("at", 0L\)\)/, "the last accepted catch-up alarm time must be persisted by stable reminder key");
assert.match(source, /previousAt > System\.currentTimeMillis\(\)[\s\S]*?item\.put\("at", previousAt\)/, "frequent syncs must preserve a still-pending catch-up time instead of postponing it");

assert.match(receiver, /FIRED_RETENTION_MS = 400L \* 24L \* 60L \* 60L \* 1000L/, 'fired reminder markers must have a bounded retention window');
assert.match(receiver, /putLong\(FIRED_PREFIX \+ key, now\)/, 'new fired markers must retain their delivery timestamp');
assert.match(receiver, /prefs\.getAll\(\)\.entrySet\(\)/, 'old timestamped delivery markers must be enumerated for pruning');
assert.match(receiver, /editor\.remove\(entry\.getKey\(\)\)/, 'expired delivery markers must be deleted');
assert.match(receiver, /Boolean\.TRUE\.equals\(value\)/, 'legacy boolean markers must remain compatible after upgrade');
assert.match(receiver, /age >= 0L && age <= FIRED_RETENTION_MS/, 'future fired timestamps after a clock rollback must not suppress reminders');

assert.ok(source.includes('REMINDER_BACKUP.'), "an independent backup PendingIntent must survive exact-alarm permission revocation");
assert.ok(source.includes('am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, backup)'), "an inexact backup must be scheduled alongside exact alarms");
assert.ok(source.includes('for (boolean backup : new boolean[]{false, true})'), "replacing or removing a reminder must cancel both alarm paths");
assert.ok(receiver.includes('if (wasFired(context, firedKey)) return;'), "the exact and backup paths must not display duplicate notifications");
