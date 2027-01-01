const fs = require('fs');
const assert = require('assert');

// Normalize CRLF so source-text assertions behave identically on Windows checkouts.
const read = (path) => fs.readFileSync(path, 'utf8').replace(/\r\n/g, '\n');

const manifest = read('android/AndroidManifest.xml');
const provider = read('android/src/com/ztesfyfi/daysmatter/CountdownWidgetProvider.java');
const activity = read('android/src/com/ztesfyfi/daysmatter/MainActivity.java');
const app = read('app.js');
const colors = read('android/res/values/colors.xml');
const nightColors = read('android/res/values-night/colors.xml');
const background = read('android/res/drawable/widget_background.xml');

assert(provider.includes('AppWidgetManager.getInstance(context)'));
assert(provider.includes('FLAG_IMMUTABLE'));
assert(provider.includes('SharedPreferences'));
assert(provider.includes('new CountdownWidget2x2Provider()'));
assert(provider.includes('new CountdownWidget2x4Provider()'));
assert(provider.includes('new CountdownWidget2x5Provider()'));
assert(provider.includes('targetDate'));
assert(provider.includes('workdaysUntil('), 'Widget must count the supplied resolved workday calendar');
assert(provider.includes('workdayDates'));
assert(provider.includes('workdays.contains(key)'));
assert(!provider.includes('holidayDates'), 'Java must not duplicate holiday-rule decisions');
assert(!provider.includes('extraWorkdays.contains(key)'), 'Personal override precedence belongs to JS');
assert(provider.includes('json.length() > 524288'), 'widget payload must allow the bounded 100-year workday calendar');
assert(provider.includes('Intent.ACTION_DATE_CHANGED'), 'Widget must refresh at local date changes');
assert(manifest.includes('android.intent.action.DATE_CHANGED'));
assert(activity.includes('CountdownWidgetProvider.updateAll(MainActivity.this, json)'));
assert(app.includes('function syncHomeWidget()'));
assert(app.includes('window.AndroidBridge.updateWidget(JSON.stringify(widgetData))'));
assert(app.includes('const workdayDates = []'));
assert(app.includes('generatedDays < 36600'), 'JS workday generation must share the native 100-year horizon');
assert(app.includes('dayDiff(TODAY, fromISO(item.targetDate)) < 36600'), 'far-future tasks must not trigger unbounded calendar generation');
assert(app.includes('if (isWorkday(cursor)) workdayDates.push(toISO(cursor))'), 'JS must resolve every widget workday date');
assert(app.includes('items: models,\n        workdayDates'));
assert(!app.includes('holidayDates: Array.from(holidayDates)'), 'Widget payload must not ask Java to reimplement holiday rules');
assert(app.includes('.slice(0, 20)'));
assert(app.includes('let widgetWorkdayCache'), 'workday calendar generation should be cached');
assert(activity.includes('Content-Security-Policy'), 'WebView must enforce a strict CSP');
assert(manifest.includes('android:allowBackup="false"'), 'private app data must not be backed up');
assert(activity.includes('APP_DATA_BACKUP_KEY'), 'native saves must keep a rollback snapshot');
assert(read('android/build.sh').includes('$WEB/index.html'), 'APK asset list should be derived from index.html');
assert(read('boot-error.js').includes('__keduBootStage = \'html-ready\''), 'error bootstrap must be external for CSP');

const variants = [
  { size: '2x2', height: 110, items: 1 },
  { size: '2x4', height: 250, items: 2 },
  { size: '2x5', height: 320, items: 3 }
];
for (const variant of variants) {
  const className = 'CountdownWidget' + variant.size + 'Provider';
  const java = read('android/src/com/ztesfyfi/daysmatter/' + className + '.java');
  const metadata = read('android/res/xml/countdown_widget_' + variant.size + '_info.xml');
  const layout = read('android/res/layout/widget_countdown_' + variant.size + '.xml');
  assert(manifest.includes(className), 'Missing manifest receiver ' + className);
  const receiverStart = manifest.indexOf('android:name="com.ztesfyfi.daysmatter.' + className + '"');
  const receiverEnd = manifest.indexOf('</receiver>', receiverStart);
  const receiverBlock = manifest.slice(receiverStart, receiverEnd);
  for (const action of ['android.intent.action.DATE_CHANGED', 'android.intent.action.TIME_SET', 'android.intent.action.TIMEZONE_CHANGED']) {
    assert(receiverBlock.includes(action), className + ' must receive ' + action);
  }
  assert(manifest.includes('@xml/countdown_widget_' + variant.size + '_info'));
  assert(java.includes('visibleItems() { return ' + variant.items + '; }'));
  assert(metadata.includes('android:minWidth="110dp"'));
  assert(metadata.includes('android:minHeight="' + variant.height + 'dp"'));
  assert(metadata.includes('android:resizeMode="none"'));
  assert(metadata.includes('android:initialLayout="@layout/widget_countdown_' + variant.size + '"'));
  assert(layout.includes('@+id/widget_root'));
  assert(layout.includes('@+id/widget_count'));
  assert(layout.includes('@color/widget_count'));
}
assert(background.includes('@color/widget_surface'));
for (const name of ['widget_surface', 'widget_border', 'widget_title', 'widget_count', 'widget_date', 'widget_secondary']) {
  assert(colors.includes('name="' + name + '"'), 'Missing light color ' + name);
  assert(nightColors.includes('name="' + name + '"'), 'Missing night color ' + name);
}
const labels = read('android/res/values/strings.xml');
for (const size of ['2x2', '2x4', '2x5']) {
  assert(labels.includes('widget_' + size + '_label'));
  assert(labels.includes('widget_' + size + '_description'));
}
console.log('Android countdown widget size variants and day/night theme checks OK');
