const fs = require('fs');
const assert = require('assert');

const manifest = fs.readFileSync('android/AndroidManifest.xml', 'utf8');
const provider = fs.readFileSync('android/src/com/ztesfyfi/daysmatter/CountdownWidgetProvider.java', 'utf8');
const activity = fs.readFileSync('android/src/com/ztesfyfi/daysmatter/MainActivity.java', 'utf8');
const app = fs.readFileSync('app.js', 'utf8');
const colors = fs.readFileSync('android/res/values/colors.xml', 'utf8');
const nightColors = fs.readFileSync('android/res/values-night/colors.xml', 'utf8');
const background = fs.readFileSync('android/res/drawable/widget_background.xml', 'utf8');

assert(provider.includes('AppWidgetManager.getInstance(context)'));
assert(provider.includes('FLAG_IMMUTABLE'));
assert(provider.includes('SharedPreferences'));
assert(provider.includes('new CountdownWidget2x2Provider()'));
assert(provider.includes('new CountdownWidget2x4Provider()'));
assert(provider.includes('new CountdownWidget2x5Provider()'));
assert(provider.includes('targetDate'));
assert(provider.includes('workdaysUntil('), 'Widget must count workdays from the supplied snapshot');
assert(provider.includes('workingDates'), 'Widget must consume canonical working-date snapshot');
assert(!provider.includes('holidayDates') && !provider.includes('extraWorkdays.contains(key)'), 'Widget must not duplicate holiday rule logic');







assert(provider.includes('json.length() > 131072'));
assert(provider.includes('Intent.ACTION_DATE_CHANGED'), 'Widget must refresh at local date changes');
assert(manifest.includes('android.intent.action.DATE_CHANGED'));
assert(manifest.includes('android.intent.action.TIME_SET'));
assert(manifest.includes('android.intent.action.TIMEZONE_CHANGED'));
assert(activity.includes('CountdownWidgetProvider.updateAll(MainActivity.this, json)'));
assert(app.includes('function syncHomeWidget()'));
assert(app.includes('if (isWorkday(d)) workingDates.add(toISO(d))'), 'JS is the single source of workday decisions');
assert(app.includes('workingDates: Array.from(workingDates).sort()'));
assert(app.includes('window.AndroidBridge.updateWidget(JSON.stringify(widgetData))'));






assert(app.includes('.slice(0, 20)'));

const variants = [
  { size: '2x2', height: 110, items: 1 },
  { size: '2x4', height: 250, items: 2 },
  { size: '2x5', height: 320, items: 3 }
];
for (const variant of variants) {
  const className = 'CountdownWidget' + variant.size + 'Provider';
  const java = fs.readFileSync('android/src/com/ztesfyfi/daysmatter/' + className + '.java', 'utf8');
  const metadata = fs.readFileSync('android/res/xml/countdown_widget_' + variant.size + '_info.xml', 'utf8');
  const layout = fs.readFileSync('android/res/layout/widget_countdown_' + variant.size + '.xml', 'utf8');
  assert(manifest.includes(className), 'Missing manifest receiver ' + className);
  assert(manifest.includes('@xml/countdown_widget_' + variant.size + '_info'));
  assert.match(manifest, new RegExp(className + '[\\s\\S]*?android.intent.action.DATE_CHANGED'), 'Every widget size must refresh after date rollover');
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
const labels = fs.readFileSync('android/res/values/strings.xml', 'utf8');
for (const size of ['2x2', '2x4', '2x5']) {
  assert(labels.includes('widget_' + size + '_label'));
  assert(labels.includes('widget_' + size + '_description'));
}
console.log('Android countdown widget size variants and day/night theme checks OK');
