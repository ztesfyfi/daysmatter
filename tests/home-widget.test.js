const fs = require('fs');
const assert = require('assert');

const manifest = fs.readFileSync('android/AndroidManifest.xml', 'utf8');
const provider = fs.readFileSync('android/src/com/ztesfyfi/daysmatter/CountdownWidgetProvider.java', 'utf8');
const activity = fs.readFileSync('android/src/com/ztesfyfi/daysmatter/MainActivity.java', 'utf8');
const app = fs.readFileSync('app.js', 'utf8');
const metadata = fs.readFileSync('android/res/xml/countdown_widget_info.xml', 'utf8');
const layout = fs.readFileSync('android/res/layout/widget_countdown.xml', 'utf8');

assert(manifest.includes('com.ztesfyfi.daysmatter.CountdownWidgetProvider'));
assert(manifest.includes('android.appwidget.action.APPWIDGET_UPDATE'));
assert(manifest.includes('@xml/countdown_widget_info'));
assert(provider.includes('AppWidgetManager.getInstance(context)'));
assert(provider.includes('FLAG_IMMUTABLE'));
assert(provider.includes('SharedPreferences'));
assert(activity.includes('CountdownWidgetProvider.updateAll(MainActivity.this, json)'));
assert(app.includes('function syncHomeWidget()'));
assert(app.includes('window.AndroidBridge.updateWidget(JSON.stringify({ items: models }))'));
assert(metadata.includes('android:widgetCategory="home_screen"'));
assert(layout.includes('@+id/widget_count'));
console.log('Android home-screen widget static checks OK');
