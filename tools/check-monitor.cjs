'use strict';
const assert=require('node:assert/strict');
const path=require('node:path');
const {chromium}=require('playwright');

async function check(browser,lang) {
  const page=await browser.newPage({viewport:{width:1024,height:670},reducedMotion:'reduce'});
  page.setDefaultTimeout(5000);
  const errors=[], changes=[];
  let delayPoll=false, releasePoll;
  page.on('pageerror',e=>errors.push(e.message));
  await page.addInitScript(l=>localStorage.setItem('rhine.ui.language',l),lang);
  const data={sample:new Date().toISOString(),rules:[{game:'ZZZ',threshold:120,seconds:130,start:true,matches:[{pid:42,via:'path'}]}],
    history:[{game:'ZZZ',id:'x',start:'invalid',end:'2026-01-01T01:01:00Z',seconds:60,reason:'duration_below_120'}]};
  await page.route('**/*',async route=>{
    const req=route.request(),url=new URL(req.url());
    if(url.hostname!=='app.local') return route.abort();
    if(url.pathname==='/api/monitor') {
      if(req.method()==='GET' && delayPoll) {
        delayPoll=false;
        const body=JSON.stringify({running:true,pending:false,data});
        await new Promise(resolve=>{releasePoll=resolve;});
        return route.fulfill({contentType:'application/json',body});
      }
      if(req.method()==='POST') {
        const change=req.postDataJSON();
        changes.push(change);
        data.result={nonce:change.nonce,status:'ok'};
        data.history[0].edited=change.action!=='undo';
        data.history[0].counted=change.action==='save';
      }
      return route.fulfill({json:{running:true,data}});
    }
    if(url.pathname.startsWith('/api/')) return route.fulfill({json:{options:{},entries:[],prefs:{},service:'',steam:''}});
    if(/^\/[\w.-]+\.(html|css|js)$/.test(url.pathname)) return route.fulfill({path:path.join(__dirname,'../web',url.pathname)});
    return route.abort();
  });
  await page.goto('https://app.local/index.html?noboot');
  await page.click('#settingsButton');
  await page.click('[data-panel=services]');
  await page.waitForSelector('.wm-meter progress');
  assert.match(await page.innerText('.wm-rules'), /PID 42/);
  await page.click('.wm-actions button');
  const start=page.locator('.wm-form input[type=datetime-local]').first();
  assert.equal(await start.inputValue(),'');
  await start.fill('2026-01-01T10:00');
  delayPoll=true;
  const oldPoll=page.waitForRequest(req=>req.url().endsWith('/api/monitor') && req.method()==='GET');
  await page.click('[data-panel=services]');
  const request=await oldPoll;
  await page.click('.wm-form button');
  await page.waitForSelector('.wm-form',{state:'hidden'});
  releasePoll();
  await (await request.response()).finished();
  await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  assert.equal(await page.locator('.wm-actions button').count(),3,'late pre-edit poll cannot undo confirmed history');
  await page.locator('.wm-actions button').nth(1).click();
  await page.waitForFunction(()=>document.querySelectorAll('.wm-actions button').length===2);
  await page.locator('.wm-actions button').last().click();
  await page.waitForFunction(()=>document.querySelectorAll('.wm-actions button').length===1);
  assert.deepEqual(changes.map(c=>c.action),['save','exclude','undo']);
  assert.equal(changes[0].start,'2026-01-01T10:00:00+09:00');
  assert.equal(changes[0].end,'2026-01-01T10:01:00+09:00');
  assert.deepEqual(errors,[]);
  console.log('PASS',lang);
  await page.close();
}
(async()=>{
  const browser=await chromium.launch({channel:'msedge',headless:true});
  try { for(const lang of ['zh-CN','en','ja']) await check(browser,lang); }
  finally { await browser.close(); }
})().catch(e=>{console.error(e);process.exitCode=1;});
