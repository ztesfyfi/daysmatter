const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const http = require('node:http');
const { chromium } = require('playwright');

(async () => {
  const server = spawn('python3', ['-m', 'http.server', '4173', '--bind', '127.0.0.1'], {
    stdio: 'ignore'
  });
  let browser;
  try {
    // Probe with node:http instead of fetch: on Node 22 a failed fetch attempt
    // (server not yet listening) can crash undici's parser on the successful retry.
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('local web server did not start')), 5000);
      const probe = () => {
        const req = http.get('http://127.0.0.1:4173/', (res) => {
          res.resume();
          if (res.statusCode && res.statusCode < 500) { clearTimeout(timer); resolve(); }
          else setTimeout(probe, 100);
        });
        req.on('error', () => setTimeout(probe, 100));
        req.setTimeout(1000, () => req.destroy(new Error('probe timeout')));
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

    // The colored day-count block must center its number/unit vertically.
    const initialRows = page.locator('#dayList .day-row');
    assert.ok(await initialRows.count() >= 2, 'seed data should provide rows for reorder testing');
    assert.equal(await initialRows.first().locator('.row-block').evaluate(el => getComputedStyle(el).alignItems),
      'center', 'day count text should be vertically centered inside its colored block');

    // The second line is deliberately minimal: date, plus anniversary count only.
    const rowMeta = await page.locator('#dayList .row-meta').allTextContents();
    assert.ok(rowMeta.some(text => /周年/.test(text)), 'anniversary rows should show their anniversary count');
    assert.ok(rowMeta.every(text => !/周[一二三四五六日]|农历|提前|工作日|截止前/.test(text)),
      'event second line should not contain weekday, lunar or reminder details');

    // Long-press the dedicated handle and drop the first row after the second row.
    const beforeDrag = await page.locator('#dayList .day-row').evaluateAll(rows => rows.map(row => row.dataset.id));
    const firstBox = await page.locator('#dayList .day-row').nth(0).locator('.row-drag-handle').boundingBox();
    const secondBox = await page.locator('#dayList .day-row').nth(1).boundingBox();
    await page.mouse.move(firstBox.x + firstBox.width / 2, firstBox.y + firstBox.height / 2);
    await page.mouse.down();
    await page.waitForTimeout(450);
    await page.mouse.move(secondBox.x + secondBox.width / 2,
      secondBox.y + secondBox.height * 0.8, { steps: 8 });
    await page.waitForFunction(() => !!document.querySelector('#dayList .drop-after')
      || !!document.querySelector('#dayList .drop-before'), null, { timeout: 2000 });
    await page.mouse.up();
    await page.waitForTimeout(150);
    const afterDrag = await page.locator('#dayList .day-row').evaluateAll(rows => rows.map(row => row.dataset.id));
    assert.notDeepEqual(afterDrag, beforeDrag, 'long-press drag should change the visible row order');
    assert.equal(afterDrag[1], beforeDrag[0], 'dropping on the lower half of a row should move the dragged item after it');

    const normalizedAfterDrag = await page.evaluate(() => JSON.parse(localStorage.getItem('kedu-countdown-v1')).events
      .map(event => event.order).sort((a, b) => a - b));
    assert.deepEqual(normalizedAfterDrag, normalizedAfterDrag.map((_, index) => index),
      'saved event order must be unique and contiguous after drag');

    // Create a real countdown, then verify it survives a full page reload.
    await page.locator('#btnAddTop').click();
    assert.equal(await page.locator('#editModal').isVisible(), true, 'top add button should open editor');
    await page.locator('#kindSeg [data-kind="countdown"]').click();
    await page.locator('#fTitle').fill('自动化交互验证');
    const target = new Date(Date.now() + 10 * 86400000);
    const date = target.getFullYear() + '-' + String(target.getMonth() + 1).padStart(2, '0')
      + '-' + String(target.getDate()).padStart(2, '0');
    await page.locator('#fDate').fill(date);
    await page.locator('#fPinned').check();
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
    await page.locator('#dayList .day-row').filter({ hasText: '自动化交互验证' }).click();
    assert.equal(await page.locator('#fPinned').isChecked(), true,
      'the selected event should retain its pinned state after reload');
    await page.keyboard.press('Escape');

    // Pin a second event: the previous event must be automatically unpinned.
    await page.locator('#btnAddTop').click();
    await page.locator('#kindSeg [data-kind="countdown"]').click();
    await page.locator('#fTitle').fill('自动化置顶互斥验证');
    const secondTarget = new Date(Date.now() + 12 * 86400000);
    const secondDate = secondTarget.getFullYear() + '-' + String(secondTarget.getMonth() + 1).padStart(2, '0')
      + '-' + String(secondTarget.getDate()).padStart(2, '0');
    await page.locator('#fDate').fill(secondDate);
    await page.locator('#fPinned').check();
    await page.locator('#editForm button[type="submit"]').click();
    await page.waitForFunction(() => document.querySelector('#editModal').hidden === true);
    await page.locator('#dayList .day-row').filter({ hasText: '自动化交互验证' }).click();
    assert.equal(await page.locator('#fPinned').isChecked(), false,
      'pinning a later event must automatically unpin the earlier event');
    await page.keyboard.press('Escape');

    // Edit the persisted countdown and verify the updated title is rendered.
    await page.locator('#dayList .day-row').filter({ hasText: '自动化交互验证' }).click();
    assert.equal(await page.locator('#editModal').isVisible(), true, 'clicking a row should open its editor');
    await page.locator('#fTitle').fill('自动化编辑验证');
    await page.locator('#editForm button[type="submit"]').click();
    await page.waitForFunction(() => document.querySelector('#editModal').hidden === true);
    assert.match(await page.locator('#dayList').innerText(), /自动化编辑验证/,
      'edited title should appear in the list');
    assert.doesNotMatch(await page.locator('#dayList').innerText(), /自动化交互验证/,
      'old title should no longer appear after edit');

    // Archive, locate it in the archive view, and restore it.
    await page.locator('#dayList .day-row').filter({ hasText: '自动化编辑验证' }).click();
    await page.locator('#btnArchive').click();
    await page.waitForFunction(() => document.querySelector('#editModal').hidden === true);
    await page.locator('#btnArchiveTop').click();
    assert.match(await page.locator('#archiveList').innerText(), /自动化编辑验证/,
      'archived countdown should appear in archive view');
    await page.locator('#archiveList .day-row').filter({ hasText: '自动化编辑验证' }).click();
    await page.locator('#btnArchive').click();
    await page.waitForFunction(() => document.querySelector('#editModal').hidden === true);
    assert.match(await page.locator('#dayList').innerText(), /自动化编辑验证/,
      'restored countdown should return to the main list');

    // Delete the restored item and ensure it is actually removed.
    page.once('dialog', dialog => dialog.accept());
    await page.locator('#dayList .day-row').filter({ hasText: '自动化编辑验证' }).click();
    await page.locator('#btnDelete').click();
    await page.waitForFunction(() => document.querySelector('#editModal').hidden === true);
    assert.doesNotMatch(await page.locator('#dayList').innerText(), /自动化编辑验证/,
      'deleted countdown should disappear from the list');

    // Exercise all recurring work-task choices, including the one-time compatibility option.
    await page.locator('#btnAddTop').click();
    await page.locator('#kindSeg [data-kind="task"]').click();
    await page.locator('#fTitle').fill('自动化周期事务验证');
    const taskDate = new Date(Date.now() + 15 * 86400000);
    const taskDateValue = taskDate.getFullYear() + '-' + String(taskDate.getMonth() + 1).padStart(2, '0')
      + '-' + String(taskDate.getDate()).padStart(2, '0');
    for (const rule of ['daily', 'weekly', 'monthly', 'quarter', 'yearly', 'custom']) {
      await page.locator('#taskSeg').selectOption(rule);
      assert.equal(await page.locator('#taskDateField').isVisible(), rule !== 'quarter',
        rule + ' should ' + (rule === 'quarter' ? 'hide' : 'show') + ' its first due date field');
    }
    assert.equal(await page.locator('#fTaskDateLabel').innerText(), '截止日期',
      'one-time custom tasks should use the explicit deadline label');
    await page.locator('#taskSeg').selectOption('monthly');
    assert.equal(await page.locator('#fTaskDateLabel').innerText(), '首次截止日期',
      'recurring tasks should identify the date as their first due date');
    await page.locator('#fTaskDate').fill(taskDateValue);
    await page.locator('#editForm button[type="submit"]').click();
    await page.waitForFunction(() => document.querySelector('#editModal').hidden === true);
    const savedTask = await page.evaluate(() => JSON.parse(localStorage.getItem('kedu-countdown-v1')).events
      .find(event => event.title === '自动化周期事务验证'));
    assert.equal(savedTask.taskRule, 'monthly', 'selected recurrence must be persisted');
    assert.equal(savedTask.date, taskDateValue, 'first due date must be persisted with the recurrence');
    await page.locator('#dayList .day-row').filter({ hasText: '自动化周期事务验证' }).click();
    assert.equal(await page.locator('#taskSeg').inputValue(), 'monthly',
      'editing a recurring task must restore its selected recurrence');
    assert.equal(await page.locator('#fTaskDate').inputValue(), taskDateValue,
      'editing a recurring task must restore its first due date');
    await page.keyboard.press('Escape');

    // Settings is a page: the entry opens the settings list, not a dialog.
    await page.locator('#btnSettings').click();
    assert.equal(await page.locator('#viewSettings').isVisible(), true,
      'settings entry should open the settings page');
    assert.equal(await page.locator('#themeModal').isVisible(), false,
      'opening the settings page must not open a dialog');
    assert.equal(await page.locator('#viewSettings [data-setting="theme"] .si-value').innerText(), '跟随系统');

    // A row in the settings page opens only that category's dialog.
    await page.locator('#viewSettings [data-setting="theme"]').click();
    await page.locator('#themeModal').waitFor({ state: 'visible' });
    assert.equal(await page.locator('#notifyModal').isVisible(), false,
      'opening theme settings must not open other category dialogs');
    await page.locator('#setThemeMode').selectOption('dark');
    await page.waitForFunction(() => document.documentElement.dataset.theme === 'dark');
    await page.locator('#themeModal .modal-foot button[data-close="themeModal"]').click();
    assert.equal(await page.locator('#themeModal').isVisible(), false);
    assert.equal(await page.locator('#viewSettings').isVisible(), true,
      'closing a category dialog should return to the settings page');
    assert.equal(await page.locator('#viewSettings [data-setting="theme"] .si-value').innerText(), '深色模式',
      'settings page summary should reflect the saved theme');

    // The theme must survive a reload.
    await page.reload({ waitUntil: 'load' });
    await page.waitForFunction(() => window.__keduReady === true, null, { timeout: 10000 });
    assert.equal(await page.locator('#btnSettings').isVisible(), true, 'settings entry should remain available');
    await page.locator('#btnSettings').click();
    await page.locator('#viewSettings [data-setting="theme"]').click();
    await page.locator('#themeModal').waitFor({ state: 'visible' });
    assert.equal(await page.locator('#setThemeMode').inputValue(), 'dark',
      'theme setting should persist after reload');
    await page.locator('#setThemeMode').selectOption('light');
    await page.waitForFunction(() => document.documentElement.dataset.theme === 'light');
    await page.locator('#themeModal .modal-foot button[data-close="themeModal"]').click();

    // Display style shares the appearance dialog, defaults to list, and survives reload.
    assert.equal(await page.locator('#viewSettings [data-setting="display"] .si-value').innerText(), '列表式');
    await page.locator('#viewSettings [data-setting="display"]').click();
    await page.locator('#themeModal').waitFor({ state: 'visible' });
    await page.locator('#setListLayout').selectOption('card');
    assert.equal(await page.evaluate(() => document.documentElement.dataset.layout), 'card');
    await page.locator('#themeModal .modal-foot button[data-close="themeModal"]').click();
    assert.equal(await page.locator('#viewSettings [data-setting="display"] .si-value').innerText(), '卡片式');
    const cardGrid = await page.locator('#dayList').evaluate(el => {
      const cs = getComputedStyle(el);
      return { display: cs.display, columns: cs.gridTemplateColumns };
    });
    assert.equal(cardGrid.display, 'grid', 'card layout should use a grid');
    assert.match(cardGrid.columns, /repeat\(2,\s*minmax\(0(?:px)?,\s*1fr\)\)/, 'card layout should show two columns');
    await page.locator('.tab-item[data-view="list"]').click();
    const cardOrder = await page.locator('#dayList .day-row').first().evaluate(row => {
      const main = row.querySelector('.row-main').getBoundingClientRect();
      const block = row.querySelector('.row-block').getBoundingClientRect();
      return { mainTop: main.top, blockTop: block.top, mainLeft: main.left, blockLeft: block.left };
    });
    assert.ok(cardOrder.mainTop < cardOrder.blockTop, 'card layout should show the event above the day count');
    assert.ok(Math.abs(cardOrder.mainLeft - cardOrder.blockLeft) < 2, 'card sections should share the same left edge');
    await page.locator('#btnTabSettings').click();
    await page.reload({ waitUntil: 'load' });
    await page.waitForFunction(() => window.__keduReady === true, null, { timeout: 10000 });
    await page.locator('#btnSettings').click();
    await page.locator('#viewSettings [data-setting="display"]').click();
    await page.locator('#themeModal').waitFor({ state: 'visible' });
    assert.equal(await page.locator('#setListLayout').inputValue(), 'card',
      'display style should persist after reload');
    await page.locator('#setListLayout').selectOption('list');
    await page.locator('#themeModal .modal-foot button[data-close="themeModal"]').click();
    assert.equal(await page.locator('#viewSettings [data-setting="display"] .si-value').innerText(), '列表式');
    await page.locator('.tab-item[data-view="list"]').click();
    const listOrder = await page.locator('#dayList .day-row').first().evaluate(row => {
      const main = row.querySelector('.row-main').getBoundingClientRect();
      const block = row.querySelector('.row-block').getBoundingClientRect();
      return { mainTop: main.top, blockTop: block.top, mainLeft: main.left, blockLeft: block.left };
    });
    assert.ok(listOrder.mainLeft < listOrder.blockLeft, 'list layout should keep the event left of the day count');
    assert.ok(Math.abs(listOrder.mainTop - listOrder.blockTop) < 2, 'list sections should share the same top edge');
    await page.locator('#btnTabSettings').click();

    // Other categories keep their own dialogs and update the page summary immediately.
    await page.locator('#viewSettings [data-setting="quarter"]').click();
    await page.locator('#quarterModal').waitFor({ state: 'visible' });
    await page.locator('#setQuarterLead').selectOption('5');
    await page.locator('#quarterModal .modal-foot button[data-close="quarterModal"]').click();
    assert.equal(await page.locator('#viewSettings [data-setting="quarter"] .si-value').innerText(), '提前 5 个工作日');
    await page.locator('#viewSettings [data-setting="workday"]').click();
    await page.locator('#workdayModal').waitFor({ state: 'visible' });
    await page.locator('#setWorkdayMode').selectOption('weekends');
    await page.locator('#workdayModal .modal-foot button[data-close="workdayModal"]').click();
    assert.equal(await page.locator('#viewSettings [data-setting="workday"] .si-value').innerText(), '仅周末双休');
    // Restore the defaults used by the rest of the flow.
    await page.locator('#viewSettings [data-setting="workday"]').click();
    await page.locator('#workdayModal').waitFor({ state: 'visible' });
    await page.locator('#setWorkdayMode').selectOption('china');
    await page.locator('#workdayModal .modal-foot button[data-close="workdayModal"]').click();
    await page.locator('#viewSettings [data-setting="quarter"]').click();
    await page.locator('#quarterModal').waitFor({ state: 'visible' });
    await page.locator('#setQuarterLead').selectOption('3');
    await page.locator('#quarterModal .modal-foot button[data-close="quarterModal"]').click();
    assert.equal(await page.locator('#viewSettings [data-setting="quarter"] .si-value').innerText(), '提前 3 个工作日');

    // Android back closes the top-most dialog (sync code), then the data dialog,
    // leaving the settings page underneath.
    await page.locator('#viewSettings [data-setting="data"]').click();
    await page.locator('#dataModal').waitFor({ state: 'visible' });
    await page.locator('#btnCreateSyncCode').click();
    await page.locator('#syncModal').waitFor({ state: 'visible' });
    assert.equal(await page.evaluate(() => window.__androidBack()), true,
      'Android back should consume the open sync-code modal');
    assert.equal(await page.locator('#syncModal').isVisible(), false,
      'sync-code modal should close on Android back');
    assert.equal(await page.locator('#dataModal').isVisible(), true,
      'closing the top dialog should leave the underlying data dialog open');
    assert.equal(await page.evaluate(() => window.__androidBack()), true,
      'Android back should consume the open data dialog next');
    assert.equal(await page.locator('#dataModal').isVisible(), false,
      'data dialog should close on Android back');
    assert.equal(await page.locator('#viewSettings').isVisible(), true,
      'settings page should stay open underneath the dialogs');

    // Automatic local snapshot recovery after a destructive reset.
    await page.locator('#viewSettings [data-setting="data"]').click();
    await page.locator('#dataModal').waitFor({ state: 'visible' });
    page.once('dialog', dialog => dialog.accept());
    await page.locator('#btnReset').click();
    assert.equal(await page.locator('#dayList .day-row').count(), 0, 'reset should clear events');
    assert.equal(await page.locator('#dataModal').isVisible(), false, 'reset should close the data dialog');
    await page.locator('#viewSettings [data-setting="data"]').click();
    await page.locator('#dataModal').waitFor({ state: 'visible' });
    assert.equal(await page.locator('#btnRestoreBackup').isVisible(), true,
      'automatic backup recovery should be offered after a reset');
    page.once('dialog', dialog => dialog.accept());
    await page.locator('#btnRestoreBackup').click();
    await page.waitForFunction(() => document.querySelector('#dataModal').hidden === true);
    assert.ok(await page.locator('#dayList .day-row').count() > 0,
      'restoring the automatic backup should recover events');

    // Another Android back from the settings page returns to the day list.
    assert.equal(await page.evaluate(() => window.__androidBack()), true,
      'Android back on the settings page should navigate away');
    assert.equal(await page.locator('#viewList').isVisible(), true,
      'Android back from settings should return to the day list');

    assert.deepEqual(pageErrors, [], 'page should not emit uncaught JavaScript errors');
    console.log('WebView interaction smoke test passed: boot, navigation, create, edit, archive, restore, delete, settings page and dialogs, Android back, automatic backup recovery.');

  } finally {
    if (browser) await browser.close();
    server.kill();
  }
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
