const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { chromium } = require('playwright');

(async () => {
  const server = spawn('python3', ['-m', 'http.server', '4173', '--bind', '127.0.0.1'], {
    stdio: 'ignore'
  });
  let browser;
  try {
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('local web server did not start')), 5000);
      const probe = async () => {
        try {
          const response = await fetch('http://127.0.0.1:4173/');
          if (response.ok) { clearTimeout(timer); resolve(); }
          else setTimeout(probe, 100);
        } catch (_) { setTimeout(probe, 100); }
      };
      probe();
    });

    browser = await chromium.launch({ headless: true });
    const page = await browser.newPage();
    const pageErrors = [];
    const consoleErrors = [];
    const failedRequests = [];
    page.on('pageerror', error => pageErrors.push(error.stack || error.message));
    page.on('console', message => { if (message.type() === 'error') consoleErrors.push(message.text()); });
    page.on('requestfailed', request => failedRequests.push(request.url() + ': ' + request.failure()?.errorText));
    await page.goto('http://127.0.0.1:4173/', { waitUntil: 'load' });
    await page.waitForFunction(() => window.__keduReady === true
      || (document.querySelector('#keduRuntimeError')
        && getComputedStyle(document.querySelector('#keduRuntimeError')).display !== 'none'),
      null, { timeout: 10000 }).catch(() => {});
    const startup = await page.evaluate(() => ({
      ready: window.__keduReady === true,
      bootStage: window.__keduBootStage || null,
      title: document.title,
      url: location.href,
      runtimeError: document.querySelector('#keduRuntimeError')?.innerText || null,
      scripts: Array.from(document.scripts).map(script => ({ src: script.src, loaded: !!script.src }))
    }));
    assert.equal(startup.ready, true,
      'app did not finish startup: ' + JSON.stringify({ startup, pageErrors, consoleErrors, failedRequests }));
    assert.equal(await page.locator('#keduRuntimeError').isVisible(), false, 'runtime error panel should stay hidden');

    // Exercise all primary navigation destinations.
    for (const view of ['timeline', 'books', 'reminders', 'list']) {
      await page.locator('.tab-item[data-view="' + view + '"]').click();
      await page.waitForTimeout(50);
      assert.equal(await page.locator('#view' + view[0].toUpperCase() + view.slice(1)).isVisible(), true,
        'navigation should show ' + view);
    }

    // Create a real countdown, then verify it survives a full page reload.
    await page.locator('#btnAddTop').click();
    assert.equal(await page.locator('#editModal').isVisible(), true, 'top add button should open editor');
    await page.locator('#kindSeg [data-kind="countdown"]').click();
    await page.locator('#fTitle').fill('自动化交互验证');
    const target = new Date(Date.now() + 10 * 86400000);
    const date = target.getFullYear() + '-' + String(target.getMonth() + 1).padStart(2, '0')
      + '-' + String(target.getDate()).padStart(2, '0');
    await page.locator('#fDate').fill(date);
    await page.locator('#editForm button[type="submit"]').click();
    await page.waitForFunction(() => document.querySelector('#editModal').hidden === true);
    assert.match(await page.locator('#dayList').innerText(), /自动化交互验证/,
      'saved countdown should appear in the list');

    await page.reload({ waitUntil: 'load' });
    await page.waitForFunction(() => window.__keduReady === true
      || (document.querySelector('#keduRuntimeError')
        && getComputedStyle(document.querySelector('#keduRuntimeError')).display !== 'none'),
      null, { timeout: 10000 }).catch(() => {});
    assert.equal(await page.evaluate(() => window.__keduReady === true), true,
      'app did not finish startup after reload: ' + JSON.stringify({ pageErrors, consoleErrors, failedRequests }));
    assert.match(await page.locator('#dayList').innerText(), /自动化交互验证/,
      'saved countdown should persist after reload');
    assert.deepEqual(pageErrors, [], 'page should not emit uncaught JavaScript errors');
    console.log('WebView interaction smoke test passed: boot, navigation, create, persist, reload.');
  } finally {
    if (browser) await browser.close();
    server.kill();
  }
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
