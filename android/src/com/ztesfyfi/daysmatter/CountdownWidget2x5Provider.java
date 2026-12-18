package com.ztesfyfi.daysmatter;

/** Fixed 2x5 launcher widget size. */
public class CountdownWidget2x5Provider extends CountdownWidgetProvider {
    @Override protected int layoutResource() { return R.layout.widget_countdown_2x5; }
    @Override protected int visibleItems() { return 3; }
}
