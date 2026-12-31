const assert = require('node:assert/strict');
const fs = require('node:fs');
const source = fs.readFileSync('android/src/com/ztesfyfi/daysmatter/ReminderScheduler.java', 'utf8');
const replaceStart = source.indexOf('public static synchronized void replace');
const replaceEnd = source.indexOf('private static boolean scheduleItem', replaceStart);
const replaceBody = source.slice(replaceStart, replaceEnd);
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
console.log('Reminder scheduling lifecycle checks passed.');

const app = fs.readFileSync('app.js', 'utf8');
const reminderPlanner = fs.readFileSync('reminder-planner.js', 'utf8');
assert.match(app, /sameDayReminderTimes = new Map\(\)/, 'same-day catch-up time must be cached in memory');
assert.match(app, /localStorage\.getItem\(storageKey\)/, 'same-day catch-up time must survive WebView restarts');
assert.match(app, /localStorage\.setItem\(storageKey, String\(scheduled\)\)/, 'same-day catch-up time must be persisted');
assert.match(reminderPlanner, /reminderTimestamp\(fire, key\)/, 'each reminder identity must use its own stable catch-up timestamp');

const fallbackStart = app.indexOf('function reminderTimestamp(date, reminderKey)');
const fallbackEnd = app.indexOf('function reminderRequestCode', fallbackStart);
const fallbackBody = app.slice(fallbackStart, fallbackEnd);
assert.ok(fallbackBody.indexOf('catch (e)') < fallbackBody.indexOf('sameDayReminderTimes.has(storageKey)'), 'memory cache must be checked after storage read failures');
assert.match(fallbackBody, /if \(sameDayReminderTimes\.has\(storageKey\)\) return sameDayReminderTimes\.get\(storageKey\)/, 'memory cache must also be reused when reads work but writes fail');

{
  const timestampMatch = app.match(/function reminderTimestamp\(date, reminderKey\) \{[\s\S]*?\n  \}/);
  assert.ok(timestampMatch, 'reminderTimestamp implementation must be extractable for behavior testing');
  const originalNow = Date.now;
  const fixedNow = new Date(2026, 11, 21, 10, 0, 0).getTime();
  Date.now = () => fixedNow;
  try {
    const day = new Date(2026, 11, 21, 0, 0, 0);
    const toISO = value => value.getFullYear() + '-' + String(value.getMonth() + 1).padStart(2, '0') + '-' + String(value.getDate()).padStart(2, '0');
    const cache = new Map();
    const state = { settings: { reminderHour: 9, reminderMinute: 0 } };
    const blockedWriteWindow = { localStorage: { getItem: () => null, setItem: () => { throw new Error('storage quota'); } } };
    const createTimestamp = new Function('state', 'TODAY', 'toISO', 'window', 'sameDayReminderTimes', 'return (' + timestampMatch[0] + ');');
    const getTimestamp = createTimestamp(state, day, toISO, blockedWriteWindow, cache);
    const timestamp = getTimestamp(day, 'event|due');
    assert.equal(getTimestamp(day, 'event|due'), timestamp, 'repeated syncs must reuse the same timestamp when localStorage writes fail');

    const blockedReadWindow = { localStorage: { getItem: () => { throw new Error('storage unavailable'); }, setItem: () => { throw new Error('storage unavailable'); } } };
    const secondCache = new Map();
    const getTimestampWithBlockedRead = createTimestamp(state, day, toISO, blockedReadWindow, secondCache);
    const secondTimestamp = getTimestampWithBlockedRead(day, 'event|due');
    assert.equal(getTimestampWithBlockedRead(day, 'event|due'), secondTimestamp, 'repeated syncs must reuse the same timestamp when localStorage reads fail');
  } finally {
    Date.now = originalNow;
  }
}

assert.match(source, /ReminderReceiver\.wasFired\(context, firedKey\)/, "expired reminders must be checked against persisted delivery state");
assert.match(source, /at = System\.currentTimeMillis\(\) \+ 60L \* 1000L/, "expired but unfired reminders must receive a catch-up alarm instead of being discarded");
assert.match(source, /intent\.putExtra\("firedKey", firedKey\)/, "the stable reminder key must reach the receiver");
const receiver = fs.readFileSync("android/src/com/ztesfyfi/daysmatter/ReminderReceiver.java", "utf8");
assert.match(receiver, /static boolean wasFired/);
assert.match(receiver, /markFired\(context, firedKey\)/, "a reminder is marked fired only after notification succeeds");
assert.match(receiver, /nm\.areNotificationsEnabled\(\)/, "blocked notifications must not be marked as delivered");
assert.match(receiver, /getNotificationChannel\(ReminderScheduler\.CHANNEL_ID\)/, "disabled notification channels must not be marked as delivered");
assert.match(receiver, /channel\.getImportance\(\) == NotificationManager\.IMPORTANCE_NONE/, "a user-disabled reminder channel must remain retryable");
assert.match(receiver, /POST_NOTIFICATIONS/, "Android 13 notification permission must be checked before marking delivery");

assert.match(reminderPlanner, /localDate: toISO\(fire\)/, "native reminder payloads must retain the intended local calendar date");
assert.match(reminderPlanner, /localHour: Number\(settings\.reminderHour\) \|\| 0/);
assert.match(reminderPlanner, /localMinute: Number\(settings\.reminderMinute\) \|\| 0/);
assert.match(source, /rebaseLocalTime\(JSONObject item\)/, "restoration must rebuild wall-clock timestamps in the current time zone");
assert.match(source, /Calendar\.getInstance\(\)/);
assert.match(source, /replaceInternal\(context, plan\.toString\(\), false\)/, "clock changes must not preserve stale UTC catch-up timestamps");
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
