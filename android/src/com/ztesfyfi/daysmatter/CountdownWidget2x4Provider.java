package com.ztesfyfi.daysmatter;

/** Fixed 2x4 launcher widget size. */
public class CountdownWidget2x4Provider extends CountdownWidgetProvider {
    @Override protected int layoutResource() { return R.layout.widget_countdown_2x4; }
    @Override protected int visibleItems() { return 2; }
}
