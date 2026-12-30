'use strict';
const assert = require('node:assert/strict');
const path = require('node:path');
const {chromium} = require('playwright');

async function check(browser, lang) {
  const page = await browser.newPage({viewport:{width:1024,height:670}, reducedMotion:'reduce'});
  page.setDefaultTimeout(8000);
  const actions = [], errors = [];
  let initialReads = 0;
  page.on('pageerror', e => errors.push(e.message));
  await page.addInitScript(language => {
    localStorage.setItem('rhine.ui.language', language);
    const listeners = [];
    window.chrome.webview = {
      addEventListener: (name, cb) => { if (name === 'message') listeners.push(cb); },
      postMessage() {}
    };
    window.hostMessage = data => listeners.forEach(cb => cb({data}));
  }, lang);
  const state = {current:'2.3.0', enabled:true, next:0, checkedAt:0};
  await page.route('**/*', async route => {
    const req = route.request(), url = new URL(req.url());
    if (url.hostname !== 'app.local') return route.abort();
    if (url.pathname === '/api/updates') {
      const action = req.postDataJSON()?.action;
      if (!action && lang === 'en' && ++initialReads <= 2)
        return route.fulfill({status:500,json:{error:'cache locked'}});
      if (action) actions.push(action);
      if (action === 'auto') Object.assign(state, {delivery:'idle',latest:'2.4.0',notes:'计时诊断 <b>test</b>',available:true,unseen:true,checkedAt:Date.now(),next:86400000});
      if (action === 'download') Object.assign(state,{delivery:'downloading',progress:42});
      if (!action && state.delivery === 'downloading') state.delivery = 'waiting';
      else if (!action && state.delivery === 'waiting') state.delivery = 'ready';
      if (action === 'install') state.delivery = 'source';
      if (action === 'seen') state.unseen = false;
      if (action === 'disable') state.enabled = false;
      if (action === 'check') state.error = 'limited';
      return route.fulfill({json:state});
    }
    if (url.pathname === '/api/terminal') return route.fulfill({json:{options:{},canRegister:true,service:'',steam:''}});
    if (url.pathname.startsWith('/api/')) return route.fulfill({json:{ok:true,entries:[],prefs:{}}});
    if (/^\/[\w.-]+\.(html|css|js)$/.test(url.pathname))
      return route.fulfill({path:path.join(__dirname,'../web',url.pathname)});
    return route.abort();
  });
  await page.clock.install();
  await page.goto('https://app.local/index.html?noboot');
  await page.waitForSelector('#updateSection:not([hidden])',{state:'attached'});
  if (lang === 'en') {
    assert.equal(initialReads,3);
    assert.deepEqual(actions,[], 'retry only the status GET until preferences load');
  }
  await page.evaluate(() => hostMessage('rhine:hidden'));
  await page.clock.fastForward(15100);
  await page.waitForSelector('#settingsButton.has-update',{state:'attached'});
  assert.deepEqual(actions,['auto']);
  await page.evaluate(() => hostMessage('rhine:shown'));
  await page.waitForSelector('#notice:not([hidden])');
  assert.match(await page.textContent('#notice'), /2\.4\.0/);
  await page.click('#settingsButton');
  assert.ok(await page.locator('#updateCheck').evaluate(el =>
    el.getBoundingClientRect().bottom <= document.querySelector('#general').getBoundingClientRect().bottom + 1));
  assert.equal(await page.innerText('#releaseSummary'),'计时诊断 <b>test</b>');
  await page.click('#updateAuto');
  await page.click('#updateCheck');
  await page.waitForFunction(() => document.querySelector('#updateResult').textContent.includes('GitHub'));
  assert.equal(await page.isChecked('#updateAuto'),false);
  assert.equal(await page.locator('#general').evaluate(el => el.scrollWidth <= el.clientWidth),true);
  if (lang !== 'zh-CN') assert.doesNotMatch(await page.textContent('#updateSection'), /检查更新|当前版本|更新日志/);
  await page.click('#updateNotes');
  await page.click('#updateInstall');
  await page.waitForFunction(() => document.querySelector('#updateResult').textContent.includes('42%'));
  await page.clock.fastForward(1000);
  await page.waitForFunction(() => !document.querySelector('#updateResult').textContent.includes('42%'));
  assert.ok(await page.isDisabled('#updateInstall'));
  await page.clock.fastForward(3100);
  await page.click('#updateInstall');
  await page.waitForSelector('#updateInstall',{state:'hidden'});
  await page.click('#closeSettings');
  await page.reload();
  await page.waitForSelector('#settingsButton.has-update',{state:'attached'});
  await page.clock.fastForward(20000);
  assert.deepEqual(actions,['auto','seen','disable','check','open','download','install']);
  assert.deepEqual(errors,[]);
  await page.close();
  console.log('PASS',lang,'tray, reminder, settings, manual retry, release notes, opt-out');
}
(async () => {
  const browser = await chromium.launch({channel:'msedge',headless:true});
  try { for (const lang of ['zh-CN','en','ja']) await check(browser,lang); }
  finally { await browser.close(); }
})().catch(e => {console.error(e); process.exitCode = 1;});
