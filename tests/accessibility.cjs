// Browser regression checks for the local frontend. No production dependencies.
const assert = require('node:assert/strict');
const path = require('node:path');
const {chromium} = require('playwright-core');

const screens = [[320,256], [320,568], [390,844], [568,320], [844,390],
  [768,1024], [1024,768], [1366,768], [1920,1080], [3840,2160]];

async function checkPage(page, name) {
  for (const [width, height] of screens) {
    await page.setViewportSize({width, height});
    const issues = await page.evaluate(async () => {
      await document.fonts.ready;
      const root = document.querySelector('dialog[open]') || document.querySelector('main > section:not([hidden])');
      const failures = [];
      if (document.documentElement.scrollWidth > innerWidth || root.scrollWidth > root.clientWidth + 1) {
        failures.push('Horizontal scrolling');
      }
      const boxes = [];
      for (const control of root.querySelectorAll('button, .city-name, .era-name, .sound-captions')) {
        if (!control.getClientRects().length) continue;
        const box = control.getBoundingClientRect();
        const id = control.id || control.textContent;
        if (control.matches('button') && Math.min(box.width, box.height) < 44) failures.push(id + ' under 44px');
        // Library buttons scroll inside their own viewport.
        const group = control.closest('#sound-grid');
        for (const other of boxes) {
          if (group !== other.group) continue;
          const x = Math.min(box.right, other.box.right) - Math.max(box.left, other.box.left);
          const y = Math.min(box.bottom, other.box.bottom) - Math.max(box.top, other.box.top);
          if (x > 1 && y > 1) failures.push(id + ' overlaps ' + other.id);
        }
        boxes.push({box, id, group});
      }
      return failures;
    });
    assert.deepEqual(issues, [], name + ' at ' + width + 'x' + height + ': ' + issues.join(', '));
    if (width === 390 || width === 1366) {
      const violations = await page.evaluate(async () => {
        const report = await window.axe.run({runOnly:{type:'tag',
          values:['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa']}});
        return report.violations.map(v => [v.id, v.nodes.map(n => n.target)]);
      });
      assert.deepEqual(violations, [], name + ' at ' + width + ': ' + JSON.stringify(violations));
    }
  }
  console.log('Checked', name);
}

async function run(browser) {
  const page = await browser.newPage({reducedMotion:'reduce'});
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.setDefaultTimeout(15000);
  const frontend = path.resolve(__dirname, '../frontend');
  const submissions = [];
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.pathname === '/reflections') {
      submissions.push(route.request().postDataJSON());
      return route.fulfill({status:submissions.length === 1 ? 503 : 204,
        headers:{'Access-Control-Allow-Origin':'https://anidmehmeti.github.io'}});
    }
    const file = path.resolve(frontend, '.' + url.pathname);
    if (url.hostname !== 'anidmehmeti.github.io' || !file.startsWith(frontend + path.sep)) return route.abort();
    return route.fulfill({path:file});
  });
  // Simulate the Pages origin. All URLs are intercepted above.
  await page.goto('https://anidmehmeti.github.io/index.html');
  await page.evaluate(() => {
    window.lines = [];
    speechSynthesis.speak = line => { window.lines.push(line); line.onstart(); };
    speechSynthesis.cancel = () => { window.cancellations = (window.cancellations || 0) + 1; };
  });
  await page.addScriptTag({path:require.resolve('axe-core/axe.min.js')});
  const press = key => page.keyboard.press(key);
  const click = selector => page.locator(selector).click();
  const check = name => checkPage(page, name);
  const focused = async selector => assert.equal(await page.locator(selector).evaluate(n => n === document.activeElement), true, selector);
  await check('Home');
  await press('Tab');
  await focused('#begin');
  await press('Tab');
  await focused('#team-dashboard');
  assert.equal(await page.getAttribute('#team-dashboard', 'href'), 'https://slh-reflections-ritk.gracefulmodel1024.chatgpt.site/dashboard');
  await press('Shift+Tab');
  await focused('#begin');
  await press('Enter');
  await check('Sounds');
  await press('Tab');
  await press('Tab');
  await focused('#audio-settings');
  await press('Enter');
  await check('Audio settings');
  await click('#voice-option');
  await click('#mute');
  await click('#captions');
  await press('Escape');
  await focused('#audio-settings');
  await press('Tab');
  await focused('#sound-grid button:first-child');
  for (let i = 0; i < 3; i++) {
    if (i) await press('ArrowRight');
    await press('Shift+Enter');
  }
  await page.waitForSelector('#sound-play:visible');
  await focused('#continue-city');
  await check('Postcard');
  await click('#mix-details');
  await check('Mix details');
  await press('Escape');
  await click('#continue-city');
  await check('Places with captions');
  await click('#places-play');
  await check('Places paused');
  await click('#browse-campus-cities');
  await check('Campus cities');
  await press('Escape');
  await click('#preview-tour');
  await check('Preview');
  await click('#preview-start');
  await page.waitForSelector('#look-right:visible');
  await focused('#viewer');
  assert.equal(await page.getAttribute('#voiceover','aria-pressed'), 'true');
  assert(await page.evaluate(() => lines[0].text.endsWith(document.querySelector('#scene-description').textContent)));
  await press('ArrowLeft');
  await check('Gallery');
  await click('#gallery-info');
  await check('Scene details');
  await press('Escape');
  await focused('#gallery-info');
  await click('#gallery-info');
  await click('#replay-description');
  assert(await page.evaluate(() => lines.length === 2 && lines[0].text === lines[1].text && cancellations === 1));
  await click('#voiceover');
  assert.equal(await page.getAttribute('#voiceover','aria-pressed'), 'false');
  await click('#next-scene');
  for (let i = 0; i < 10 && await page.isVisible('#gallery'); i++) {
    await focused('#viewer');
    await press('Enter');
  }
  assert(await page.isVisible('#reflection'));
  await check('Reflection');
  await page.fill('#reflection','A test note.');
  assert(await page.isDisabled('#save-reflection'));
  assert.equal(submissions.length,0);
  await click('#reflection-consent');
  await click('#save-reflection');
  await page.waitForSelector('#reflection-status:has-text("confirm delivery")');
  assert.equal(await page.inputValue('#reflection'),'A test note.');
  await click('#save-reflection');
  await page.waitForSelector('#home:visible');
  assert.equal(submissions.length,2);
  assert.deepEqual(submissions[0],submissions[1]);
  assert.equal(submissions[0].consent,true);
  assert.equal(submissions[0].reflection,'A test note.');
  assert.equal(await page.isChecked('#reflection-consent'), false);
  await focused('#home-title');
  assert.deepEqual(errors, []);
}

(async () => {
  const browser = await chromium.launch({channel:process.env.BROWSER_CHANNEL || 'chrome'});
  try { await run(browser); } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
