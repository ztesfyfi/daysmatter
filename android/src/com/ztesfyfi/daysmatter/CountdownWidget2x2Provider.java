package com.ztesfyfi.daysmatter;

/** Fixed 2x2 launcher widget size. */
public class CountdownWidget2x2Provider extends CountdownWidgetProvider {
    @Override protected int layoutResource() { return R.layout.widget_countdown_2x2; }
    @Override protected int visibleItems() { return 1; }
}
