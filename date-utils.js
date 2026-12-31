/* 刻度日期基础工具：纯函数，不依赖 DOM、状态或 Android Bridge。 */
(function (root) {
  'use strict';
  const WEEK = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
  const pad = (n) => String(n).padStart(2, '0');
  const startOfDay = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const toISO = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  function fromISO(s) {
    const [y, m, d] = String(s).split('-').map(Number);
    return new Date(y, m - 1, d);
  }
  function addDays(d, n) {
    const x = new Date(d.getFullYear(), d.getMonth(), d.getDate());
    x.setDate(x.getDate() + n);
    return x;
  }
  function dayDiff(a, b) {
    return Math.round((Date.UTC(b.getFullYear(), b.getMonth(), b.getDate())
      - Date.UTC(a.getFullYear(), a.getMonth(), a.getDate())) / 86400000);
  }
  function daysInSolarMonth(y, m) { return new Date(y, m, 0).getDate(); }
  const fmtCN = (d) => `${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日`;
  const fmtShort = (d) => `${d.getMonth() + 1}月${d.getDate()}日`;
  const weekday = (d) => WEEK[d.getDay()];
  const api = Object.freeze({ pad, startOfDay, toISO, fromISO, addDays, dayDiff,
    daysInSolarMonth, fmtCN, fmtShort, weekday });
  root.KeduDateUtils = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
