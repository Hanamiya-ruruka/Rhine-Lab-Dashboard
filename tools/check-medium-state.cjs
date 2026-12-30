'use strict';
// Edge only receives in-memory data. No installed client or personal archive is used.
const assert = require('node:assert/strict');
const {chromium} = require('playwright');
const fixture = require('./check-access.cjs');

async function check(browser) {
  const page = await browser.newPage({reducedMotion:'reduce', viewport:{width:1280,height:720}});
  page.setDefaultTimeout(10000);
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('dialog',d=>d.accept());
  await fixture(page);
  await page.addInitScript(()=>{
    window.sent=[];
    const host=window.chrome.webview=new EventTarget();
    host.postMessage = value=>sent.push(value);
    window.confirm=()=>true;
    const schedule=window.setTimeout;
    window.delays=[];
    window.setTimeout=(fn,delay,...args)=>{
      if(String(fn).includes("run('auto')")) delays.push(delay);
      return schedule(fn,delay,...args);
    };
  });
  await page.route('**/api/updates',r=>r.fulfill({json:{current:'2.3.2',enabled:true,next:1e20}}));
  let release, failNext=false;
  const saves=[];
  await page.route('**/api/save',async r=>{
    const value=r.request().postDataJSON();
    if(value.games[0].name==='pending') await new Promise(done=>{release=done;});
    if(value.games[0].name==='rejected' || failNext){
      failNext=false;
      return r.fulfill({status:500,json:{error:'test failure'}});
    }
    saves.push(value);
    return r.fulfill({json:{ok:true}});
  });
  await page.goto('https://app.local/index.html?noboot');
  await page.waitForFunction(()=>state && document.querySelector('.orbit-node') && delays.length);
  assert.equal(await page.locator('main').count(),1);
  assert.equal(await page.locator('[onclick]').count(),0);
  assert.equal(await page.evaluate(()=>{
    const confirmDialog = window.confirm;
    let prompts = 0;
    window.confirm = ()=>{prompts++;return false;};
    for(const button of document.querySelectorAll('.daily-tools .batch button')) button.click();
    window.confirm = confirmDialog;
    return prompts;
  }),5);
  assert.equal(await page.evaluate(()=>applyName(state.games[0].id,' *** ')),false);
  assert.equal(await page.evaluate(()=>activeGames().length),6);
  assert.deepEqual(await page.evaluate(()=>{
    const receipts = Object.fromEntries(Array.from({length:512},(_,i)=>['id-'+i,i]));
    const next = assistantReceiptState({assistantReceipts:receipts}, {'12345678':{result:true}});
    const restored = normalizeState(JSON.parse(JSON.stringify({...state,...next})));
    const saved = restored.assistantReceipts;
    return [Object.keys(saved).length, 'id-0' in saved, saved['12345678'].result, restored.retiredAssistantIds];
  }),[512,false,true,['id-0']]);
  await page.click('#settingsButton');
  await page.click('[data-panel=games]');
  await page.fill('.setting-name',' *** ');
  await page.click('#saveGames');
  assert.match(await page.locator('#settingsStatus').textContent(),/占位名/);
  await page.click('#discardGames');
  await page.click('#closeSettings');
  assert.ok(await page.evaluate(()=>delays.every(t=>t>=15000 && t<=86400000)));
  await page.evaluate(async()=>{
    await awaitPendingStateSaves();
    chrome.webview.dispatchEvent(new MessageEvent('message',{data:'rhine:fullscreen'}));
  });
  await page.locator('.node-main-click').first().click();
  await page.waitForSelector('#specimenPanel');
  await page.evaluate(()=>document.querySelector('#specimenTitle').dispatchEvent(
    new KeyboardEvent('keydown',{key:'Escape',isComposing:true,bubbles:true})));
  assert.equal(await page.isVisible('#specimenPanel'),true);
  await page.keyboard.press('Escape');
  await page.waitForSelector('#specimenPanel',{state:'hidden'});
  assert.equal(await page.evaluate(()=>sent.includes('rhine:exit-fullscreen')),false);
  await page.keyboard.press('Escape');
  assert.equal(await page.evaluate(()=>sent.includes('rhine:exit-fullscreen')),true);
  console.log('PASS fullscreen and IME Escape priority, bounded update timer');

  await page.evaluate(()=>{
    window.cancelled=0;
    window.originalRotation=RhineMotif.rotate;
    RhineMotif.rotate=()=>null;
    RhineAudio.cancelHold=()=>{cancelled++};
  });
  const hit=page.locator('#rhine-rotate-hit');
  await hit.hover();
  await page.mouse.down();
  await page.waitForFunction(()=>cancelled===1 && !document.documentElement.hasAttribute('data-rotation-hold'));
  await page.mouse.up();
  await page.mouse.down();
  await page.keyboard.press('Escape');
  await page.mouse.up();
  assert.deepEqual(await page.evaluate(()=>{
    RhineMotif.rotate=originalRotation;
    return [cancelled,sent.filter(s=>s==='rhine:exit-fullscreen').length];
  }),[2,1]);
  console.log('PASS rejected rotation and reduced motion hold cancellation before fullscreen exit');

  await page.evaluate(async()=>{
    state.games[0].cardLeft=13;
    const write=save();
    const projection=enqueueSave(live=>({...live,games:[{...live.games[0],name:'rejected'}]}));
    await write;
    if(await projection.then(()=>true,()=>false)) throw Error('Unexpected save success');
  });
  assert.equal(saves.at(-1).games[0].cardLeft,13);
  await page.evaluate(()=>{
    state.trackedIds=['LIVE:keep'];
    state.games[0].name='pending';
    save();
  });
  const importArchive=name=>page.setInputFiles('#importFile',{
    name:'test.json',mimeType:'application/json',
    buffer:Buffer.from(JSON.stringify({games:[{id:'import',name}],lastDailyKey:'2000-01-02'}))
  });
  await importArchive('replacement');
  await page.waitForFunction(()=>importingArchive);
  assert.equal(await page.evaluate(()=>state.games[0].name),'pending');
  assert.ok(release);
  release();
  await page.waitForFunction(()=>!importingArchive);
  assert.deepEqual(saves.slice(-2).map(s=>s.games[0].name),['pending','replacement']);
  assert.deepEqual(saves.at(-1).trackedIds,['LIVE:keep']);
  const count=saves.length;
  failNext=true;
  await importArchive('failed import');
  await page.waitForFunction(()=>!importingArchive && !document.querySelector('#importFile').value);
  assert.equal(await page.evaluate(()=>state.games[0].name),'replacement');
  assert.equal(saves.length,count);
  assert.equal(await page.evaluate(()=>document.querySelector('#rhine-shell').inert),false);
  assert.equal(await page.evaluate(()=>awaitPendingStateSaves().then(()=>true,()=>false)),false);
  await importArchive('recovered after failure');
  await page.waitForFunction(()=>state.games[0].name==='recovered after failure' && !importingArchive);
  assert.equal(saves.at(-1).games[0].name,'recovered after failure');
  assert.deepEqual(saves.at(-1).trackedIds,['LIVE:keep']);
  // Unlike the preceding mismatch, the host can now confirm the prior state.
  await page.route('**/api/state',r=>r.fulfill({json:{state:saves.at(-1)}}));
  failNext=true;
  await importArchive('failed with verified rollback');
  await page.waitForFunction(()=>!importingArchive && !document.querySelector('#importFile').value);
  assert.equal(await page.evaluate(()=>state.games[0].name),'recovered after failure');
  await page.evaluate(()=>awaitPendingStateSaves());
  await page.evaluate(()=>{
    const language=document.getElementById('uiLanguage');
    language.value='ja';
    language.dispatchEvent(new Event('change'));
  });
  await page.waitForFunction(()=>document.documentElement.lang==='ja' && window.RhineMotif && state?.games[0].name==='recovered after failure');
  console.log('PASS verified rollback allows immediate language change with prior data intact');
  assert.deepEqual(errors,[]);
  console.log('PASS import waits for saves, restores prior state on failure and retries after the old rejection');
  await page.close();

  const flat=await browser.newPage({reducedMotion:'reduce'});
  flat.setDefaultTimeout(10000);
  flat.on('pageerror',e=>errors.push(e.message));
  await fixture(flat);
  await flat.route('**/rhine-motif.js',r=>r.abort());
  await flat.route('**/api/state',async r=>{
    await new Promise(resolve=>setTimeout(resolve,550));
    await r.fulfill({json:{state:{games:[{name:'one',id:'g1'}],trackedIds:['LIVE:鸣潮']}}});
  });
  await flat.goto('https://app.local/index.html?noboot');
  await flat.waitForSelector('[data-renderer=flat]');
  await flat.waitForFunction(()=>state?.trackedIds?.length===1);
  await flat.evaluate(()=>{window.confirm=()=>true; resetEverything(); RhineMotif.rotate('turbine');});
  await flat.waitForSelector('.time-entry');
  assert.deepEqual(await flat.evaluate(()=>state.trackedIds),['LIVE:鸣潮']);
  await flat.evaluate(()=>document.getElementById('tel-rhine-return').dataset.origin='turbine');
  await flat.click('#tel-rhine-return');
  await flat.waitForSelector('#ui-daily[data-visible]');
  assert.deepEqual(errors,[]);
  console.log('PASS missing motif script, late tracking data, daily reset and invalid return origin');
  await flat.close();
}

(async()=>{
  const browser=await chromium.launch({channel:'msedge',headless:true,args:['--enable-unsafe-swiftshader']});
  try { await check(browser); } finally { await browser.close(); }
})().catch(e=>{console.error(e);process.exitCode=1;});
