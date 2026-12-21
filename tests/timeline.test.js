const fs = require('fs');
const assert = require('assert');

const html = fs.readFileSync('index.html', 'utf8');
const app = fs.readFileSync('app.js', 'utf8');
const css = fs.readFileSync('styles.css', 'utf8');

assert(html.includes('id="viewTimeline"'), 'Timeline screen must exist');
assert(html.includes('id="timelineList"'), 'Timeline list container must exist');
assert(html.includes('data-view="timeline"'), 'Timeline must be reachable from bottom navigation');
assert(app.includes("timeline: '时间轴'"), 'Timeline title must be registered');
assert(app.includes('renderTimelineView();'), 'Timeline must refresh with the main render cycle');
assert(app.includes('activeEvents()') && app.includes('model.dueDate instanceof Date'), 'Timeline must use active events with valid dates');
assert(app.includes("sort((a, b) => a.dueDate - b.dueDate"), 'Timeline must be chronologically sorted');
assert(app.includes("model.dueDate.getFullYear() + '-' + pad(model.dueDate.getMonth() + 1)"), 'Timeline must group events by month');
assert(app.includes("const statusText = delta < 0"), 'Timeline must distinguish past, today and future');
assert(app.includes("$('#timelineList').addEventListener('click'"), 'Timeline entries must open the editor');
assert(app.includes('esc(model.title)'), 'Timeline titles must be HTML escaped');
assert(css.includes('grid-template-columns: repeat(5, minmax(0, 1fr));'), 'Five bottom navigation slots must fit without a duplicate add button');
assert(!html.includes('class="tab-fab"'), 'Bottom navigation must not duplicate the top-right add action');
assert(html.includes('id="btnAddTop"'), 'The top-right add action must remain available');
assert(css.includes('.timeline-entry'), 'Timeline styles must exist');
assert(css.includes(':root[data-theme="dark"] .timeline-entry.past'), 'Timeline must support dark mode');
console.log('Chronological timeline view checks OK');

assert(html.includes('id="timelineCategory"'), 'Timeline must support category filtering');
assert(html.includes('id="timelineSearch"'), 'Timeline must support searching');
assert(app.includes("ui.timelineRange === 'past'") && app.includes("ui.timelineRange === 'upcoming'"), 'Timeline must filter past and upcoming entries');
assert(app.includes("ui.timelineCategory !== 'all'"), 'Timeline must filter by category');
assert(app.includes("model.lunarText") && app.includes('timeline-event-lunar'), 'Lunar date must be shown on its own line');
assert(app.includes("$('#timelineSearch').addEventListener('input'"), 'Timeline search must update as the user types');
console.log('Timeline filters and lunar display checks OK');

assert(app.includes("$$('[data-timeline-range]').forEach"), 'All timeline range controls must update their selected state');
