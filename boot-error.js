/* Report startup/runtime errors in-app instead of failing silently. */
(function () {
  'use strict';
  function report(label, detail) {
    var box = document.getElementById('keduRuntimeError');
    if (!box) return;
    box.style.display = 'block';
    box.textContent = '刻度运行错误：' + label + '\n' + String(detail || '未知错误');
  }
  window.addEventListener('error', function (e) {
    report(e.message || '脚本加载或执行失败',
      (e.filename || '') + ':' + (e.lineno || 0) + '\n' + (e.error && e.error.stack || ''));
  }, true);
  window.addEventListener('unhandledrejection', function (e) {
    report('异步任务失败', e.reason && e.reason.stack || e.reason);
  });
  window.__keduBootStage = 'html-ready';
})();
