'use strict';
// Isolated requests and memory-only state. Never use the desktop archive.
const assert = require('node:assert/strict');
const {chromium} = require('playwright');
const path = require('node:path');
const fixture = require('./check-access.cjs');

async function check(browser, loss) {
  const page = await browser.newPage({viewport:{width:1360,height:820},reducedMotion:'reduce'});
  page.setDefaultTimeout(6500);
  const errors = [];
  page.on('pageerror',e=>{ errors.push(e.stack); console.error(e.stack); });
  if (!loss) await page.addInitScript(()=>{
    const get = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function(type,...args) {
      return type==='webgl2' ? null : get.call(this,type,...args);
    };
  });
  await fixture(page);
  let disk = {games:['鸣潮','绝区零','二重螺旋','星之拯救者','忘却前夜','卡厄斯'].map((name,i)=>({name,id:'g'+i})),
    trackedIds:['3A:111','LIVE:鸣潮']};
  let reject = false, steam = [];
  await page.route('**/api/state',r=>r.fulfill({json:{state:disk}}));
  await page.route('**/api/save',r=>{
    if(reject) return r.fulfill({status:500,json:{error:'模拟写入失败'}});
    disk = r.request().postDataJSON();
    return r.fulfill({json:{ok:true}});
  });
  await page.route('**/api/terminal',r=>r.fulfill({json:{options:{animation:true,watcher:true},startup:true,canRegister:true,service:'运行中',steam:'2026-12-13 16:30:00'}}));
  await page.route('**/data/playtime.json*',r=>r.fulfill({json:{ok:true,generatedAt:new Date().toISOString(),
    tracked:[{game:'鸣潮',hours:30}],steam:{solo:steam}}}));
  await page.route('**/api/ledger',r=>r.fulfill({json:{status:'loaded',ledger:{transactions:[
    {id:'test',date:'2026-12-02',category:'buyout',game:'鸣潮',tag:'测试',subType:'本体买断',amount:110}
  ]}}}));
  const shot=async name=>{
    if(process.env.ACCESS_SHOTS) await page.screenshot({path:path.join(process.env.ACCESS_SHOTS,'check-'+name+'.png')});
  };
  const el=s=>page.locator(s).first();
  const click=s=>el(s).click();
  const visible=s=>el(s).waitFor({state:'visible'});
  await page.goto('https://app.local/index.html');
  await visible('.orbit-node');
  await page.waitForSelector('html:not([data-startup])');
  if(loss) {
    await page.waitForSelector('#rhine-motif-slot[data-rhine3d=ready]');
    await page.waitForTimeout(600);
    assert.equal(await page.evaluate(()=>RhineMotif.rotate('turbine')),'turbine');
    await page.waitForTimeout(2100);
    await click('.time-entry');
    await page.evaluate(()=>RhineMotif.canvas.getContext('webgl2').getExtension('WEBGL_lose_context').loseContext());
    await visible('[data-renderer=flat] #tel-analysisSummary');
    await click('#tel-showDetail');
    await click('#tel-closeDetailBtn');
    await click('#tel-rhine-return');
    await visible('[data-jump=dna]');
    assert.deepEqual(errors,[]);
    console.log('PASS WebGL context loss while reading a locked file');
    return page.close();
  }
  await visible('[data-renderer=flat]');
  await click('#settingsButton');
  await click('[data-panel=games]');
  await shot('games');
  page.on('dialog',d=>d.accept());
  reject=true;
  await click('.delete');
  assert.equal(disk.games.length,6);
  await click('#saveGames');
  await visible('#settingsStatus:has-text("保存失败")');
  await click('#closeSettings');
  await page.waitForTimeout(300);
  assert.equal(disk.games.length,6);
  assert.equal(await page.locator('.orbit-node').count(),6);
  await click('#settingsButton');
  await click('[data-panel=games]');
  await click('#addGame');
  await el('.setting-name').fill('新档案');
  await click('#saveGames');
  await visible('#settingsStatus:has-text("保存失败")');
  await shot('draft');
  assert.equal(disk.games.length,6);
  await click('#discardGames');
  assert.equal(await page.locator('#gameIndex button').count(),6);
  reject=false;
  await click('.delete');
  await page.evaluate(()=>{state.games[1].cardLeft=17;});
  await click('#saveGames');
  await page.waitForSelector('#saveGames',{state:'hidden'});
  assert.equal(disk.games.length,5);
  assert.equal(disk.games[0].cardLeft,17);
  await click('#addGame');
  await el('.setting-name').fill('新档案');
  await el('.process-name').fill('Test.exe');
  await el('.daily-seconds').fill('0');
  await click('#saveGames');
  assert.equal(disk.games.length,5);
  await el('.daily-seconds').fill('300');
  await page.setViewportSize({width:390,height:844});
  await shot('games-narrow');
  assert.equal(await el('#settingsDialog').evaluate(d=>d.scrollWidth<=d.clientWidth),true);
  await click('#saveGames');
  await page.waitForSelector('#saveGames',{state:'hidden'});
  assert.equal(disk.games.at(-1).dailySeconds,300);
  await page.setViewportSize({width:1360,height:820});
  await click('[data-panel=services]');
  await shot('services');
  await click('#closeSettings');
  console.log('PASS staged edits, failure and discard, latest daily counters, validation and explicit commit');
  await click('.node-main-click');
  await visible('#specimenPanel');
  await page.keyboard.press('Escape');
  await click('.q-daily');
  await page.waitForTimeout(350);
  assert.equal(disk.games[0].daily,true);
  await shot('flat-daily');
  await click('[data-jump=dna]');
  await click('#ui-ledger [data-period=all]');
  await visible('#led-games .game-item');
  await click('#led-openDrawerBtn');
  await click('#led-cancelDrawerBtn');
  await shot('flat-ledger');
  await click('#ui-ledger [data-jump=turbine]');
  await visible('.time-entry');
  await click('#tel-track3ABtn');
  assert.equal(await el('[data-unavailable] input').isChecked(),true);
  await click('#tel-doneTrackingBtn');
  assert.deepEqual(disk.trackedIds,['3A:111','LIVE:鸣潮']);
  steam=[{appid:111,name:'示例游戏',hours:12}];
  await click('#tel-syncDataBtn');
  await visible('[data-game-id="3A:111"].time-entry');
  await click('[data-game-id="3A:111"].time-entry');
  await visible('#tel-analysisSummary');
  await shot('flat-timed');
  await click('#tel-showDetail');
  await click('#tel-closeDetailBtn');
  await click('#tel-rhine-return');
  await click('#led-rhine-return');
  await visible('[data-jump=dna]');
  assert.deepEqual(errors,[]);
  console.log('PASS startup without WebGL, daily, ledger, time analysis and tracking recovery');
  await page.close();
}

async function checkBoundaries(browser) {
  const page=await browser.newPage({reducedMotion:'reduce'});
  page.setDefaultTimeout(8000);
  await fixture(page);
  const text='<strong>literal</strong>';
  await page.route('**/api/log',r=>r.fulfill({json:{entries:[{time:text,code:text,name:text,date:text}]}}));
  await page.route('**/api/ledger',r=>r.fulfill({json:{ledger:{transactions:[
    {id:'bad',game:'test',tag:'test',amount:1,date:'2026-02-30'}
  ]}}}));
  let polls=0, receipts=0;
  await page.route('**/api/assistant/poll',r=>++polls===1
    ? r.fulfill({json:{command:{requestId:'test',lease:'expired',request:{action:'list'}}}})
    : r.abort());
  await page.route('**/api/assistant/complete',r=>{
    receipts++;
    return r.fulfill({status:400,json:{error:'invalid lease'}});
  });
  await page.goto('https://app.local/index.html?noboot');
  await page.waitForFunction(()=>document.querySelector('#fakeTerminalFeed').textContent.includes('<strong>'));
  assert.equal(await page.locator('#fakeTerminalFeed strong').count(),0);
  assert.equal(await page.evaluate(async()=> (await RhineLedger.list()).code),'ledger_read_failed');
  assert.match(await page.evaluate(()=>{
    document.documentElement.lang='ja';
    return getComputedStyle(document.body).getPropertyValue('--cjk');
  }),/Yu Gothic/);
  await page.waitForTimeout(2300);
  assert.equal(receipts,1);
  assert.ok(polls>=2);
  console.log('PASS log text, invalid ledger date, Japanese font, expired receipt');
  await page.close();

  const boot=await browser.newPage({reducedMotion:'reduce'});
  await fixture(boot);
  await boot.route('**/app.js',r=>r.abort());
  await boot.clock.install();
  await boot.goto('https://app.local/index.html');
  await boot.clock.fastForward(21000);
  assert.equal(await boot.locator('#boot-desc button').isVisible(),true);
  assert.equal(await boot.locator('#rhine-shell').evaluate(e=>e.inert),true);
  console.log('PASS boot timeout offers retry without enabling blank edits');
  await boot.close();
}

async function beforeResetTimer(browser) {
  // Input may arrive after wake but before the timer for 05:00 is serviced.
  const page=await browser.newPage({reducedMotion:'reduce'});
  await fixture(page);
  const before=Date.parse('2026-12-14T04:58:00+09:00');
  await page.clock.setFixedTime(new Date(before));
  let disk={games:[{id:'a',name:'A',cardLeft:10},{id:'b',name:'B',weekly:true}]};
  await page.route('**/api/state',r=>r.fulfill({json:{state:disk}}));
  await page.route('**/api/save',r=>{
    disk=r.request().postDataJSON();
    return r.fulfill({json:{ok:true}});
  });
  await page.goto('https://app.local/index.html?noboot');
  await page.waitForSelector('#orbitNodes .orbit-node',{state:'attached'});
  await page.evaluate(()=>saveQueue);
  const previous=disk.lastWeeklyKey;
  await page.clock.setFixedTime(new Date(before+121000));
  await page.evaluate(async()=>{
    applyTopup('a');
    applyWeekly('a',true);
    autoResetIfNeeded();
    await awaitPendingStateSaves();
  });
  assert.deepEqual([disk.games[0].cardLeft,disk.games[0].weekly,disk.weeklyHistory[previous]],
    [38,true,[false,true]]);
  assert.deepEqual(disk.weeklyHistory[disk.lastWeeklyKey],[true,false]);
  // The weekly action itself can be the first event after a wake.
  await page.clock.setFixedTime(new Date(before+121000+7*86400000));
  await page.evaluate(async()=>{
    applyWeekly('b',true);
    autoResetIfNeeded();
    await awaitPendingStateSaves();
  });
  assert.deepEqual(disk.games.map(g=>g.weekly),[false,true]);
  assert.deepEqual(disk.weeklyHistory[disk.lastWeeklyKey],[false,true]);
  console.log('PASS manual topup and weekly change before the Monday reset timer');
  await page.close();
}

async function rollover(browser) {
  // Simulated sleep/wake across the 05:00 boundary, including Mondays.
  const page=await browser.newPage({reducedMotion:'reduce'});
  await fixture(page);
  const now=Date.parse('2026-12-14T04:59:30+09:00');
  await page.clock.install({time:new Date(now)});
  await page.clock.pauseAt(new Date(now+1000));
  const errors=[];
  page.on('pageerror',e=>errors.push(e.stack));
  let disk={games:[{id:'a',name:'测试一',daily:true,weekly:true,cardLeft:50},{id:'b',name:'测试二'}]};
  await page.route('**/api/state',r=>r.fulfill({json:{state:disk}}));
  await page.route('**/api/save',r=>{
    disk=r.request().postDataJSON();
    return r.fulfill({json:{ok:true}});
  });
  await page.goto('https://app.local/index.html?noboot');
  await page.waitForSelector('#orbitNodes .orbit-node',{state:'attached'});
  await page.clock.fastForward(500);
  await page.evaluate(()=>{
    document.querySelector('#settingsButton').click();
    document.querySelector('[data-panel=games]').click();
    const name=document.querySelector('.setting-name');
    name.value='新档案名';
    name.dispatchEvent(new Event('input',{bubbles:true}));
  });
  await page.clock.fastForward(35000);
  await page.evaluate(()=>saveQueue);
  assert.equal(disk.games[0].daily,false);
  assert.equal(disk.games[0].weekly,false);
  assert.equal(disk.games[0].cardLeft,49);
  assert.equal(disk.history['2026-12-13'][0],true);
  assert.equal(disk.games[0].name,'测试一');
  await page.evaluate(()=>{document.querySelector('#saveGames').click();return saveQueue;});
  assert.equal(disk.games[0].name,'新档案名');
  assert.equal(disk.games[0].cardLeft,49);
  for(let day=1;day<42;day++) await page.clock.fastForward(86400000);
  await page.evaluate(()=>saveQueue);
  assert.equal(disk.games[0].cardLeft,8);
  assert.equal(disk.lastDailyKey,'2027-01-24');
  assert.ok(Object.keys(disk.history).length<=35);
  assert.deepEqual(errors,[]);
  await page.evaluate(()=>{
    state.lastDailyKey='2099-01-01'; state.lastWeeklyKey='2099-W01';
    state.games[0].daily=state.games[0].weekly=true;
    autoResetIfNeeded();
    if (!state.games[0].daily || !state.games[0].weekly) throw Error('Clock rollback reset');
    state.lastDailyKey='0001-01-01';
    autoResetIfNeeded();
    if (Object.keys(state.history).length>35) throw Error('Unbounded history');
  });
  console.log('PASS clock rollback and ancient imported dates');
  console.log('PASS 42 simulated 05:00 resets, weekly and yearly rollover, open draft and history alignment');
  await page.close();
}

(async()=>{
  const browser=await chromium.launch({channel:'msedge',headless:true,args:['--enable-unsafe-swiftshader']});
  try { await checkBoundaries(browser); await beforeResetTimer(browser); for(const loss of [false,true]) await check(browser,loss); await rollover(browser); }
  finally { await browser.close(); }
})().catch(e=>{console.error(e);process.exitCode=1});
