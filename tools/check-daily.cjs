'use strict';
// Node + Playwright + Edge. All requests are intercepted, the save lives in memory.
const assert = require('node:assert/strict');
const path = require('node:path');
const {chromium} = require('playwright');

async function check(browser) {
  const page=await browser.newPage({viewport:{width:1024,height:670},reducedMotion:'reduce'});
  page.setDefaultTimeout(10000);
  const errors=[];
  page.on('pageerror',e=>{errors.push(e.message);console.error(e.stack)});
  // Business day starts at 05:00 JST.
  const daysLeft=[35,28,27,14,1,0];
  const deadline=days=>new Date(Date.now()+4*3600000+days*86400000).toISOString().slice(0,10);
  const sample=['二重螺旋','鸣潮','绝区零','星之拯救者','忘却前夜','卡厄斯'].map((name,i)=>({
    id:'g'+i,name,weekly:i===1,daily:false,cardLeft:i===2?19:0,
    characterPulls:10+i,characterFixed:80,characterFixedLocked:true,bannerPulls:i*2,bannerFixed:70,
    versionEndDate:deadline(daysLeft[i])
  }));
  sample[4].name='这是一份非常非常长的游戏名称 Archive Collection';
  sample[3].characterPulls=100;
  const games=structuredClone(sample);
  games.splice(1,0,{name:'***',id:'skip'});
  const tracking=['3A:100','LIVE:鸣潮'];
  let disk={games,trackedIds:tracking};
  const terminal={options:{animation:true},startup:false,canRegister:true,legacy:false,service:'托管已关闭',directory:'D:\\RhineData'};
  await page.route('**/*',async route=>{
    const req=route.request(),url=new URL(req.url());
    if(url.hostname!=='app.local') return route.abort();
    if(url.pathname==='/api/state') return route.fulfill({json:{state:disk}});
    if(url.pathname==='/api/terminal') {
      if(req.method()==='POST'){
        const {key,value}=req.postDataJSON();
        if(key==='startup') terminal.startup=value;
        else terminal.options[key]=value;
      }
      return route.fulfill({json:terminal});
    }
    if(url.pathname==='/api/save') disk=req.postDataJSON();
    if(url.pathname==='/api/assistant/poll') return route.abort();
    if(url.pathname==='/api/assistant/settings') return route.fulfill({json:{enabled:req.method()==='POST' && req.postDataJSON().enabled}});
    if(url.pathname.startsWith('/api/')) return route.fulfill({json:{ok:true,entries:[],prefs:{}}});
    if(/^\/[\w.-]+\.(html|css|js)$/.test(url.pathname)) return route.fulfill({path:path.join(__dirname,'../web',url.pathname)});
    return route.abort();
  });
  const shot=async name=>{
    if(process.env.DAILY_SHOTS) await page.screenshot({path:path.join(process.env.DAILY_SHOTS,'daily-'+name+'.png')});
  };
  const visit=async()=>{
    await page.goto('https://app.local/index.html?noboot');
    await page.waitForSelector('#orbitCalloutLines text');
    await page.waitForTimeout(450);
  };
  const click=selector=>page.click(selector);
  const txt=selector=>page.locator(selector).textContent();
  const task='#orbitNodes [data-id=g2]';
  const file='#specimenPanel';
  const pool='#poolList [data-id=g2]';
  const header='#history .m-head[data-id=g2]';
  const expectFile=async()=>{
    await page.waitForSelector('#specimenPanel[data-game-id=g2]:visible');
    assert.equal(await txt('#specimenTitle'),'绝区零');
    assert.equal(await txt('#specimenIndex'),'SECTOR // 03');
    assert.equal(await page.locator('#specimenBody input:visible').count(),0);
    assert.ok(await page.isVisible(task+'.is-selected'));
  };
  await visit();
  assert.deepEqual(await page.locator('.hud-bl .global-actions button').allTextContents(),['设置','退出']);
  assert.ok(await page.locator('.global-actions').evaluate(el=>{
    const [left,right]=Array.from(el.children,b=>b.getBoundingClientRect());
    return left.y===right.y && Math.abs(left.width-right.width)<1 && Math.abs(right.right-el.getBoundingClientRect().right)<1;
  }));
  await shot('footer');
  await click('#settingsButton');
  await page.waitForSelector('#animation:checked');
  await shot('general');
  assert.ok(await page.isDisabled('#trayLogin'));
  await page.selectOption('#exitOnClose','exit');
  await page.waitForFunction(()=>document.querySelector('#exitOnClose').value==='exit');
  await click('#startup');
  await click('#trayLogin');
  await page.waitForSelector('#trayLogin:checked');
  assert.equal(terminal.options.trayLogin,true);
  await click('[data-panel=games]');
  assert.match(await txt('#gamesConfig > .sub:first-child'),/默认最多接入 6 款游戏，超过 6 款未作任何适配/);
  await shot('games');
  await click('[data-panel=storage]');
  assert.equal(await txt('#dataDirectory'),terminal.directory);
  assert.equal(await page.locator('#storage #importButton:visible,#storage #exportButton:visible').count(),2);
  const [download]=await Promise.all([page.waitForEvent('download'),click('#exportButton')]);
  const legacy=JSON.parse(require('node:fs').readFileSync(await download.path(),'utf8'));
  assert.equal(legacy.format,'daily-helper');
  assert.equal(legacy.state.games.length,games.length);
  assert.ok(!Object.hasOwn(legacy.state,'trackedIds'));
  legacy.state.trackedIds=['3A:999'];
  const [picker]=await Promise.all([page.waitForEvent('filechooser'),click('#importButton')]);
  page.once('dialog',d=>d.accept());
  await picker.setFiles({name:'daily.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(legacy))});
  await page.waitForSelector('#settingsStatus:text-is("日常记录已导入")');
  assert.deepEqual(disk.trackedIds,tracking,'Daily JSON must preserve the current time archive tracking list');
  await shot('storage');
  await click('[data-panel=services]');
  assert.equal(await txt('#assistantStatus'),'已关闭');
  await click('#assistantEnabled');
  await page.waitForSelector('#assistantStatus:text-is("已开启")');
  await shot('settings');
  await click('#assistantEnabled');
  await page.waitForSelector('#assistantStatus:text-is("已关闭")');
  await page.keyboard.press('Escape');
  await page.waitForSelector('#settingsDialog',{state:'hidden'});
  console.log('PASS settings reminder and assistant switch');
  assert.equal(await txt('#versionCycleDays'),'28');
  const arcs=await page.locator('#poolList .version-arc').evaluateAll(arcs=>
    arcs.map(el=>parseFloat(el.getAttribute('stroke-dasharray'))));
  assert.equal(arcs.length,daysLeft.length);
  for (const [i,days] of daysLeft.entries()) {
    assert.ok(Math.abs(arcs[i]-Math.min(100,days*100/28))<1e-5);
    assert.equal(await txt('#poolList [data-id=g'+i+'] .pdays'),days+'天');
  }
  console.log('PASS 28-day scale, exact partial arcs, real day counts');
  assert.deepEqual(await page.locator('.file-number:visible').allTextContents(),['01','02','03','04','05','06']);
  assert.equal(await txt(pool+' .pool-code'),'03');
  assert.equal(await txt(header),'03');
  assert.equal(await txt('#poolList [data-id=g3] .c-txt'),'100/80');
  await shot('overview');
  await page.hover(task+' .node-main-click');
  await page.waitForSelector('#orbitCalloutLines text.linked[data-idx="2"]');
  await page.waitForTimeout(300);
  assert.ok(await page.evaluate(()=>Array.from({length:RhineMotif.finCount},(_,i)=>
    RhineMotif.paramScreen(i/RhineMotif.finCount)?.extension).every(v=>v===0)));
  await click(task+' .q-daily');
  await page.waitForSelector(task+'.is-done');
  assert.match(await txt('#orbitCalloutLines text[data-idx="2"]'),/03 ✓/);
  await click('[data-filter=todo]');
  await page.waitForSelector(task,{state:'hidden'});
  assert.deepEqual(await page.locator('.file-number:visible').allTextContents(),['01','02','04','05','06']);
  await page.locator(header).focus();
  await page.waitForSelector('#orbitCalloutLines text.linked[data-idx="2"]');
  await page.keyboard.press('Enter');
  await expectFile();
  await shot('file');
  await page.keyboard.press('Escape');
  await page.waitForSelector(file,{state:'hidden'});
  assert.equal(await page.evaluate(()=>document.activeElement.dataset.id),'g2');
  await click(pool);
  await expectFile();
  await click('#specWeeklyBtn');
  await page.waitForSelector('#specWeeklyBtn[aria-pressed=true]');
  assert.equal(await page.getAttribute('#specDailyBtn','aria-pressed'),'true');
  await click('#specEditDaysBtn');
  await click('#specTopupBtn');
  await page.waitForFunction(()=>document.querySelector('#specCardDays').value==='48');
  await click('#specEditDateBtn');
  await page.fill('#specEndDate','2027-03-11');
  await click('#specSaveDateBtn');
  await page.waitForFunction(()=>document.querySelector('#specEditDateBtn strong').textContent==='2027.03.11');
  const row='#specPools [data-pool=character] ';
  const headerTop=(await page.locator('#specimenIndex').boundingBox()).y;
  await click(row+'.spec-reading');
  assert.ok(Math.abs((await page.locator('#specimenIndex').boundingBox()).y-headerTop)<2);
  await click(row+'.w-p10');
  await click(row+'[data-step="-1"]');
  await page.fill(row+'.w-fix','20');
  await page.keyboard.press('Enter');
  await page.waitForFunction(()=>document.querySelector('#specPools .spec-reading b').textContent==='21 / 20');
  await shot('editor');
  assert.equal(await page.locator('#specimenBody input:visible').count(),2);
  await click(row+'.spec-pity-toggle');
  await page.waitForSelector(row+'.spec-pity-toggle.active');
  assert.equal(await txt(row+'.spec-reading b'),'0 / 20');
  await click('#specDailyBtn');
  await page.waitForSelector('#specDailyBtn[aria-pressed=false]');
  await click('#specimenCloseBtn');
  await page.waitForSelector(file,{state:'hidden'});
  await page.evaluate(()=>awaitPendingStateSaves());
  const saved=disk.games.find(g=>g.id==='g2');
  assert.equal(saved.cardLeft,48);
  assert.equal(saved.characterFixed,20);
  assert.equal(saved.versionEndDate,'2027-03-11');
  assert.ok(saved.characterGuaranteed && saved.weekly && !saved.daily);
  assert.equal(saved.bannerPulls,4);
  assert.deepEqual(errors,[]);
  console.log('PASS numbered roster, filtering and recall, keyboard, task and pool controls, persistence');

  await page.setViewportSize({width:1280,height:720});
  await page.emulateMedia({reducedMotion:'no-preference'});
  await visit();
  await page.waitForFunction(()=>RhineMotif.paramScreen(0,true)!==null);
  for (let i=0;i<6;i++) {
    await page.hover('#orbitNodes [data-id=g'+i+'] .node-main-click');
    await page.waitForTimeout(520);
    await shot('hover'+i);
    const result=await page.evaluate(index=>{
      const motif=RhineMotif;
      const dot=document.querySelector('#orbitCalloutLines circle[data-idx="'+index+'"]');
      const pin=new DOMPoint(dot.cx.baseVal.value,dot.cy.baseVal.value).matrixTransform(dot.getScreenCTM());
      const points=Array.from({length:motif.finCount},(_,id)=>{
        const p=motif.paramScreen(id/motif.finCount);
        const base=motif.paramScreen(id/motif.finCount,true);
        return {id,x:base.x,y:base.y,dx:p.x-base.x,dy:p.y-base.y,error:Math.hypot(pin.x-p.x,pin.y-p.y)};
      });
      const best=points.sort((a,b)=>a.error-b.error)[0];
      const xs=points.map(p=>p.x),ys=points.map(p=>p.y);
      const midX=(Math.min(...xs)+Math.max(...xs))/2;
      const lobeX=(midX+(index<3?Math.min(...xs):Math.max(...xs)))/2;
      const rx=best.x-lobeX,ry=best.y-(Math.min(...ys)+Math.max(...ys))/2;
      const outward=(rx*best.dx+ry*best.dy)/Math.hypot(rx,ry);
      const d=motif.diagnostics();
      try {
        const {records}=d.freeze();
        const near=d.collisionDetails(records).hits.filter(hit=>[hit.a,hit.b].includes(best.id));
        const gpu=motif.paramScreen(best.id/motif.finCount);
        return {id:best.id,outward,near,error:best.error,pinError:Math.hypot(pin.x-gpu.x,pin.y-gpu.y)};
      } finally { d.resume(); }
    },i);
    console.log('Hover',i,result);
    assert.ok(result.error<1 && result.pinError<1);
    assert.deepEqual(result.near,[]);
    assert.ok(result.outward>8);
  }
  await page.mouse.move(15,15);
  await page.waitForTimeout(500);
  const label=page.locator('#orbitCalloutLines text[data-idx="1"]');
  const home=await label.boundingBox();
  await page.mouse.move(home.x+home.width/2,home.y+home.height/2);
  await page.waitForTimeout(540);
  assert.ok(await label.evaluate(el=>el.classList.contains('linked')));
  assert.ok(Math.abs((await label.boundingBox()).y-home.y)>15);
  await page.mouse.move(15,15);
  await page.waitForTimeout(550);
  assert.ok(Math.abs((await label.boundingBox()).y-home.y)<1);
  console.log('PASS six outward previews, fin clearance, label tracking and return, reduced motion');
  assert.equal(await txt(pool+' .c-txt'),'0/20');
  await page.evaluate(()=>{
    const pulse=RhineMotif.pulseFin;
    window.pulses=[];
    RhineMotif.pulseFin=(...args)=>{ pulses.push(args); pulse(...args); };
  });
  await click(task+' .q-daily');
  await page.waitForSelector(task+'.is-done');
  await page.mouse.move(15,15);
  await page.waitForTimeout(600);
  await shot('done');
  await click('#orbitNodes [data-id=g5] .node-main-click');
  await page.waitForTimeout(1350);
  await shot('wide');
  await click('#specimenCloseBtn');
  await page.waitForSelector(file,{state:'hidden'});
  for(const id of ['g0','g1','g3','g4','g5']) {
    await click('#orbitNodes [data-id='+id+'] .q-daily');
    await page.waitForSelector('#orbitNodes [data-id='+id+'].is-done');
  }
  await page.waitForFunction(()=>pulses.length===6);
  assert.equal(await page.evaluate(()=>pulses.filter(p=>p[2]).length),1);
  assert.equal(disk.lastDailyCompleteKey,disk.lastDailyKey);
  await shot('all');
  await click('[data-filter=todo]');
  await page.waitForSelector('#rosterEmpty:visible');
  await visit();
  assert.equal(await page.locator('#orbitCalloutLines text.completed').count(),6);
  assert.equal(await page.locator('.just-completed').count(),0);
  await page.evaluate(()=>{
    window.replayed=false;
    addEventListener('rhine:daily-change',event=>{if(event.detail.firstComplete) window.replayed=true;});
  });
  await click(task+' .q-daily');
  await page.waitForSelector(task+':not(.is-done)');
  await click(task+' .q-daily');
  await page.waitForSelector(task+'.is-done');
  assert.equal(await page.evaluate(()=>window.replayed),false);
  console.log('PASS animated extraction, six completed, once per business day, undo and reload');

  disk={games:Array.from({length:10},(_,i)=>({id:'g'+i,name:'测试游戏'+(i+1)}))};
  await page.setViewportSize({width:1024,height:670});
  await visit();
  assert.equal(await page.locator('#poolList .unconfigured').count(),10);
  assert.equal(await page.locator('#poolList .gauge:visible').count(),0);
  assert.ok(await page.locator('#orbitNodes').evaluate(el=>el.scrollHeight>el.clientHeight));
  await shot('empty');
  await click('#poolList [data-id=g9]');
  await page.waitForTimeout(1200);
  assert.equal(await txt('#specimenIndex'),'SECTOR // 10');
  assert.ok(await page.locator('#orbitNodes').evaluate(el=>el.scrollTop>0));
  await click('#specEditDateBtn');
  await page.fill('#specEndDate','2027-11-20');
  await click('#specSaveDateBtn');
  await click('#specimenCloseBtn');
  await page.waitForSelector('#poolList [data-id=g9] .gauge:visible');
  assert.deepEqual(errors,[]);
  console.log('PASS ten games, blank tracking slots, scroll, first date');
  await page.setViewportSize({width:2752,height:1152});
  await page.emulateMedia({reducedMotion:'reduce'});
  disk={games:structuredClone(sample)};
  await visit();
  await click('#history .cell[data-id=g4]');
  assert.equal(await txt('#specimenIndex'),'SECTOR // 05');
  await click('#specPools [data-pool=banner] .spec-reading');
  await click('#specPools [data-pool=banner] .w-p10');
  await page.evaluate(()=>awaitPendingStateSaves());
  assert.equal(disk.games[4].bannerPulls,18);
  assert.equal(disk.games[4].characterPulls,14);
  const bounds=await page.locator(file).boundingBox();
  assert.ok(bounds.x>(await page.locator('.left-rail').boundingBox()).width);
  assert.ok(bounds.y>=0 && bounds.y+bounds.height<1152);
  assert.ok(await page.locator(file).evaluate(el=>el.scrollWidth<=el.clientWidth));
  await shot('ultra');
  await page.keyboard.press('Escape');
  await page.waitForSelector(file,{state:'hidden'});
  assert.deepEqual(errors,[]);
  console.log('PASS ultrawide, calendar cell, long title and independent weapon pool');
}
(async()=>{
  const browser=await chromium.launch({channel:'msedge',headless:true});
  try { await check(browser); } finally { await browser.close(); }
})().catch(e=>{console.error(e);process.exitCode=1;});
