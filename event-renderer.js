/* Pure HTML rendering helpers for countdown events and books. */
(function (root) {
  'use strict';
  function create(deps) {
    const esc = deps.escapeHtml;
    const fmtCN = deps.formatDate;
    function rowHTML(m, opts = {}) {
      const isTask = m.kind === 'task';
      const isArchived = !!opts.archived || !!m.ev.archived;
      const passed = isTask ? !!m.overdue : m.days < 0;
      const n = isTask ? (passed ? -m.days : Math.max(0, m.workdaysLeft || 0)) : Math.abs(m.days);
      let cls = isArchived ? 'archived' : passed ? 'past' : n === 0 ? 'today' : isTask ? 'task' : 'future';
      const unit = passed && isTask ? '逾期天' : n === 0 ? '' : isTask ? (m.ev.taskRule === 'daily' ? '天' : '工作日') : '天';

      const meta = m.dueDate ? fmtCN(m.dueDate) : m.dateText;
      const anniversaryText = m.kind === 'anniversary' && m.ordinal != null && m.ordinal >= 0
        ? (m.ordinal === 0 ? '起点' : `第 ${m.ordinal} 周年`)
        : '';
      const sfx = isArchived ? '' : (passed || (isTask && m.workdaysLeft === 0) ? '已经' : '还有');
      const numberText = n === 0 && !isArchived ? '今天' : String(n);
      const numberClass = numberText.length >= 5 ? ' num-long' : numberText.length === 4 ? ' num-medium' : '';

      return `<button class="day-row" data-id="${esc(m.id)}">
        <span class="row-drag-handle" aria-label="长按拖动排序" title="长按拖动排序"><span></span><span></span><span></span></span>
        <span class="row-main">
          <span class="row-name">${esc(m.title)}${sfx ? `<span class="sfx"> ${sfx}</span>` : ''}</span>
          <span class="row-meta">${esc(meta)}${anniversaryText ? ` · ${esc(anniversaryText)}` : ''}</span>
        </span>
        <span class="row-block ${cls}">
          <span class="num${numberClass}">${esc(numberText)}</span>${unit ? `<span class="unit">${unit}</span>` : ''}
        </span>
      </button>`;
    }


    function bookRow(id, emoji, name, n, recent, tint) {
      return `<button class="book-row" data-book="${esc(id)}">
        <span class="book-ic" style="background:${tint || '#F0F1F3'}">${esc(emoji)}</span>
        <span class="book-name">${esc(name)}</span>
        <span class="book-count">${n}</span>
        <span class="book-recent">${esc(recent)}</span>
        <span class="book-arrow">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="m9 6 6 6-6 6"/></svg>
        </span>
      </button>`;
    }

    return { rowHTML, bookRow };
  }
  root.KeduEventRenderer = { create };
})(typeof window !== 'undefined' ? window : globalThis);
