'use strict';
// All requests go through the local fixture. No host or Watcher needed.
const assert = require('node:assert/strict');
const path = require('node:path');
const {chromium} = require('playwright');
const fixture = require('./check-access.cjs');

async function check(browser) {
  const page = await browser.newPage({viewport:{width:1600,height:900}});
  const errors = [];
  page.on('pageerror', e=>errors.push(e.message));
  page.setDefaultTimeout(12000);
  await fixture(page);
  const solo = ['艾尔登法环','博德之门 3','空洞骑士','死亡搁浅','无人深空','风之旅人','长标题 / Super Long Title'].map((name,i)=>({
    name, hours:[526.28,307.35,172.06,121.44,89.02,18.75,0][i]
  }));
  const titles = ['ELDEN RING',"Baldur's Gate 3",'Hollow Knight','Death Stranding',"No Man’s Sky",'Journey',''];
  solo.forEach((game,i)=>game.nameEn=titles[i]);
  solo[5].appid = 638230;
  const tracked = ['明日方舟','鸣潮','崩坏：星穹铁道','绝区零','二重螺旋','忘却前夜'].map((game,i)=>({
    game, sessions:200-i*35, hours:[1124.18,643.59,398.32,227.61,126.2,38.7][i]
  }));
  const dailyMs = [14,65,0,0,100,163,28,57,0,89,32,0,41,27,156,74,0,81,64,28,0,0,15,44,21,0,60,120,0,33].map(m=>m*60000);
  const profile = {dailyMs, knownMs:819396000, knownSessions:95, lastMs:1980000, longestMs:11040000, lastEnd:'2026-12-13T01:12:00Z',partial:false};
  let data = {ok:true,generatedAt:new Date().toISOString(),tracked,steam:{solo},
    activity:{dayKey:'2026-12-13',byGame:{'绝区零':profile}}};
  await page.route('**/data/playtime.json*',r=>r.fulfill({json:data}));
  const shot = name=>process.env.ACCESS_SHOTS && page.screenshot({path:path.join(process.env.ACCESS_SHOTS,'timed-'+name+'.png')});
  const loc = selector=>page.locator(selector);
  await page.goto('https://app.local/index.html?noboot');
  await page.waitForSelector('#orbitCalloutLines text');
  await page.waitForTimeout(1200);
  assert.equal(await page.evaluate(()=>RhineMotif.rotate('turbine')),'turbine');
  await page.waitForSelector('#ui-timed[data-visible] .time-entry');
  await page.waitForTimeout(1000);
  const read = suffix=>loc('#tel-'+suffix).textContent();
  assert.equal(await read('headerTotalHours'),'3,793.50');
  assert.equal(await read('elapsed'),'158 天　01 小时　30 分钟');
  assert.equal(await read('gameCount'),'13 款');
  assert.equal(await read('total3AHeader'),'1,234.90');
  assert.equal(await read('totalLiveHeader'),'2,558.60');
  assert.equal(await loc('.time-entry').count(),10);
  assert.equal(await loc('.time-name small').first().textContent(),'42.6%');
  for(const [width,height] of [[1600,900],[2752,1152],[1280,720],[1024,660],[900,600],[768,1024],[390,844],[320,680]]) {
    await page.setViewportSize({width,height});
    await page.waitForTimeout(450);
    await shot(width);
    if (width <= 860) {
      await loc('#tel-syncDataBtn').scrollIntoViewIfNeeded();
      const box = await loc('#tel-syncDataBtn').boundingBox();
      assert.ok(box.y>=0 && box.y+box.height<=height,'Sync button must be reachable');
      await shot(width+'-bottom');
      await loc('#stageCenter').evaluate(el=>el.scrollTop=0);
    }
    const issues = await page.evaluate(()=>{
      const root = document.querySelector('#ui-timed');
      const rect = selector=>root.querySelector(selector).getBoundingClientRect();
      const bad = [...root.querySelectorAll('.top-header,.top-header>div,.time-index,.terminal-shell,.time-actions,.time-entry,.time-name,.time-log summary')].filter(el=>
        el.scrollWidth > el.clientWidth+1 || el.matches('.time-index') && el.scrollHeight>el.clientHeight+1
      ).map(el=>(el.className||el.tagName)+' '+el.scrollWidth+'/'+el.clientWidth);
      if (rect('.top-header').bottom>rect('.time-banks').top || rect('.time-banks').bottom>rect('.terminal-shell').top+1)
        bad.push('vertical collision');
      if (rect('.time-brand').right>rect('.time-clock').left || rect('.time-actions').right>innerWidth)
        bad.push('horizontal collision');
      if (innerWidth>860 && rect('.terminal-shell').bottom>innerHeight) bad.push('footer clipped');
      return bad;
    });
    if(issues.length) errors.push(width+'px '+issues.join(', '));
    console.log('Layout',width,height,issues);
  }
  await page.setViewportSize({width:1600,height:900});
  await page.waitForTimeout(600);
  // Compare the SVG with the actual WebGL camera, not with the event used to draw it.
  async function checkLeader(side) {
    await page.waitForFunction(()=>RhineMotif.diagnostics().turbine().pickup.progress===1 && document.querySelector('#tel-leader[data-linked] rect')?.style.opacity >= 0.99);
    const result = await page.evaluate(side=>{
      const d = RhineMotif.diagnostics();
      const [a,b] = d.turbine().highlight;
      const id = Math.floor((a+b-1)/2);
      const canvas = RhineMotif.canvas, gl = canvas.getContext('webgl2');
      const program = gl.getParameter(gl.CURRENT_PROGRAM);
      const read = k=>gl.getUniform(program,gl.getUniformLocation(program,k));
      const frame = canvas.getBoundingClientRect(), shift = read('uCameraShift');
      const [,cy,cz] = read('uCamera'), length = Math.hypot(cy,cz);
      function project(local) {
        const [x,y,z] = d.point(id,local);
        const factor = read('uFocal') / (length-(cy*y+cz*z)/length);
        return {x:frame.left+frame.width/2*(1+shift[0]+x*factor/read('uFrameAspect')),
          y:frame.top+frame.height/2*(1-shift[1]-(y*cz-z*cy)*factor/length)};
      }
      const edge = [-0.5,0.5].flatMap(x=>[-0.5,0.5].map(y=>project([x,y,0.18]))).sort((a,b)=>side*(b.x-a.x))[0];
      const marker = document.querySelector('#tel-leader rect').getBoundingClientRect();
      const row = document.querySelector('.time-entry.lit').getBoundingClientRect();
      const path = document.querySelector('#tel-leader path');
      const start = path.getPointAtLength(0).matrixTransform(path.getScreenCTM());
      const wings = [...document.querySelectorAll('.timed-wing')].map(w=>w.getBoundingClientRect());
      const corners = [-0.5,0.5].flatMap(x=>[-0.5,0.5].map(y=>project([0.5,x,y])));
      const top = document.querySelector('#ui-timed .top-header').getBoundingClientRect().bottom;
      return {id, error:Math.hypot(marker.x+marker.width/2-edge.x,marker.y+marker.height/2-edge.y),
        start:Math.hypot(start.y-row.y-row.height/2,start.x-(side<0?row.right-3:row.left+3)),
        fits:corners.every(p=>p.x>wings[0].right && p.x<wings[1].left && p.y>top)};
    },side);
    console.log('Card',result);
    assert.ok(result.fits && result.error<0.15 && result.start<0.15);
    assert.equal(result.id<144,side<0);
  }
  const first = loc('.time-entry').first();
  await first.hover();
  await page.waitForTimeout(950);
  await checkLeader(-1);
  await shot('hover');
  assert.equal(await first.evaluate(el=>el.classList.contains('lit') &&
    getComputedStyle(el).backgroundColor==='rgba(0, 0, 0, 0)' &&
    getComputedStyle(el.querySelector('.time-rank')).color==='rgb(255, 123, 0)'),true);
  const waitTurn = value=>page.waitForFunction(v=>Math.abs(RhineMotif.diagnostics().turbine().turn-v)<0.0001,value);
  await first.click();
  await waitTurn(1);
  await shot('analysis');
  await checkLeader(-1);
  assert.match(await read('analysisSummary'),/组内占比 42.6%，总时长占比 13.9%/);
  // Exercise the complete path from the turned, locked card to its original slot.
  const release = await page.evaluate(async()=>{
    const pickup = ()=>RhineMotif.diagnostics().turbine().pickup;
    const start = performance.now();
    document.getElementById('tel-release').click();
    const frames = [];
    while (pickup().id >= 0 && performance.now()-start < 5000) {
      await new Promise(requestAnimationFrame);
      frames.push(pickup().progress);
    }
    return {ms:performance.now()-start, frames, final:pickup()};
  });
  assert.ok(release.ms > 750 && release.frames.some(p=>p>0.3 && p<0.7));
  assert.ok(release.frames.every((p,i)=>!i || p<=release.frames[i-1]));
  assert.equal(release.final.id,-1);
  assert.equal(release.final.releasing,false);
  console.log('PASS deliberate card return',Math.round(release.ms),'ms');
  await first.click();
  await waitTurn(1);
  await loc('.time-entry').nth(7).hover();
  assert.equal(await first.getAttribute('aria-pressed'),'true');
  await page.keyboard.press('ArrowLeft');
  await waitTurn(0);
  await loc('#tel-showDetail').click();
  await page.waitForSelector('#tel-detailModal.open');
  await page.waitForTimeout(350);
  await shot('detail');
  assert.equal(await loc('#tel-activity').isVisible(),false);
  await page.setViewportSize({width:1280,height:720});
  await page.waitForTimeout(400);
  await shot('detail-small');
  const sheet = await loc('#tel-detailModal .modal-card').boundingBox();
  const actions = await loc('#tel-detailModal .modal-actions').boundingBox();
  assert.ok(actions.y+actions.height<=sheet.y+sheet.height,'Detail actions clipped');
  const leftEdge = await page.evaluate(()=>{
    const d = RhineMotif.diagnostics(), [a,b] = d.turbine().highlight;
    const canvas = RhineMotif.canvas, gl = canvas.getContext('webgl2');
    const program = gl.getParameter(gl.CURRENT_PROGRAM);
    const read = k=>gl.getUniform(program,gl.getUniformLocation(program,k));
    const [,cy,cz] = read('uCamera'), length = Math.hypot(cy,cz);
    const [x,y,z] = d.point(Math.floor((a+b-1)/2),[0.5,-0.5,-0.5]);
    return innerWidth/2*(1+x*read('uFocal')/(length-(cy*y+cz*z)/length)/read('uFrameAspect'));
  });
  assert.ok(sheet.x+sheet.width < leftEdge,'Detail sheet covers the extracted file');
  await page.setViewportSize({width:1600,height:900});
  assert.equal(await loc('#tel-leader').isVisible(),false);
  await loc('#tel-closeDetailBtn').click();
  await page.keyboard.press('Escape');
  await loc('.time-entry').nth(3).hover();
  await loc('.time-entry').nth(5).hover();
  await loc('.time-entry').nth(8).hover();
  await page.waitForTimeout(1200);
  await checkLeader(1);
  await shot('right');
  await loc('.time-entry').nth(8).click();
  await waitTurn(1);
  await checkLeader(1);
  await shot('analysis-live');
  assert.match(await read('analysisSummary'),/95 场.*144 分钟.*当日 33 分钟.*近 7 日 4 时 38 分.*近 30 日 21 时 52 分.*活跃 21 天/);
  await loc('#tel-showDetail').click();
  await page.waitForTimeout(350);
  assert.equal(await loc('#tel-dayBars i').count(),30);
  assert.match(await read('dayValue'),/12-13.*33 分钟/);
  assert.match(await read('activityLongest'),/3 时 04 分/);
  assert.equal(await read('detailLast'),'2026-12-13 10:12');
  await shot('activity-detail');
  await loc('#tel-dayPicker').focus();
  await page.keyboard.press('ArrowLeft');
  assert.match(await read('dayValue'),/12-12.*0 分钟/);
  await page.keyboard.press('Home');
  assert.match(await read('dayValue'),/11-14.*14 分钟/);
  profile.partial = true;
  profile.knownSessions = 90;
  profile.knownMs = 540000000;
  await loc('#tel-syncDataBtn').evaluate(btn=>btn.click());
  await page.waitForFunction(()=>document.querySelector('#tel-activityNote').textContent.includes('部分记录'));
  assert.match(await read('dayValue'),/11-14.*14 分钟/);
  assert.match(await read('analysisSummary'),/90 场.*100 分钟.*部分记录/);
  assert.match(await read('knownSessions'),/可查 90 场/);
  await page.setViewportSize({width:1280,height:720});
  await page.waitForTimeout(350);
  await shot('activity-small');
  const activeSheet = await loc('#tel-detailModal .modal-card').boundingBox();
  const activeActions = await loc('#tel-detailModal .modal-actions').boundingBox();
  assert.ok(activeActions.y+activeActions.height<=activeSheet.y+activeSheet.height,'Activity actions clipped');
  await page.setViewportSize({width:390,height:844});
  await page.waitForTimeout(250);
  assert.equal(await loc('#tel-detailModal .modal-card').evaluate(el=>el.scrollWidth<=el.clientWidth),true);
  await shot('activity-mobile');
  await page.setViewportSize({width:1600,height:900});
  await loc('#tel-closeDetailBtn').click();
  const activeData = data.activity;
  data.activity = null;
  await loc('#tel-syncDataBtn').click();
  await page.waitForFunction(()=>!document.querySelector('#tel-analysisSummary').textContent.includes('近 7 日'));
  data.activity = activeData;
  await page.waitForTimeout(350);
  await page.mouse.move(800,450);
  await page.mouse.down();
  await page.mouse.move(540,450,{steps:6});
  await page.mouse.up();
  await waitTurn(0);
  await loc('#tel-release').click();
  await page.mouse.move(800,750);
  await page.waitForSelector('#tel-leader[data-linked]',{state:'detached'});
  await page.waitForFunction(()=>RhineMotif.diagnostics().turbine().pickup.id===-1);
  assert.equal(await page.evaluate(()=>RhineMotif.diagnostics().turbine().highlight[1]),0);
  await page.emulateMedia({reducedMotion:'reduce'});
  for(const [width,height] of [[900,600],[2752,1152]]) {
    await page.setViewportSize({width,height});
    await first.hover();
    await page.waitForTimeout(250);
    await checkLeader(-1);
    await shot('card-'+width);
    await first.click();
    await waitTurn(1);
    await checkLeader(-1);
    await shot('analysis-'+width);
    await loc('#tel-flip').click();
    await waitTurn(0);
    await first.click();
    assert.equal(await loc('#tel-inspector').isVisible(),false);
  }
  await page.setViewportSize({width:390,height:844});
  await loc('.time-entry').nth(8).click();
  await waitTurn(1);
  await page.waitForTimeout(300);
  await shot('analysis-390');
  const mobile = await loc('#tel-turnSurface').boundingBox();
  assert.ok(mobile && mobile.y>0 && mobile.y+mobile.height<490);
  assert.ok(mobile.x>0 && mobile.x+mobile.width<390 && mobile.width>245,'Mobile card offscreen or too small');
  await loc('#stageCenter').evaluate(el=>el.scrollTop=220);
  await page.waitForTimeout(300);
  const scrolled = await loc('#tel-turnSurface').boundingBox();
  assert.ok(Math.abs(mobile.y-scrolled.y-220)<1,'Card hit region must scroll with the archive');
  await loc('#tel-release').click();
  await loc('#stageCenter').evaluate(el=>el.scrollTop=0);
  await page.setViewportSize({width:1600,height:900});
  await page.emulateMedia({reducedMotion:'no-preference'});
  await loc('.time-log summary').click();
  await page.waitForSelector('#tel-logEntries');
  await shot('log');
  await loc('.time-log summary').click();
  await loc('#tel-folded3AStrip').click();
  const search = loc('#tel-query'), hits = loc('#tel-results [role=option]');
  await page.waitForSelector('#tel-catalog[open]');
  assert.equal(await hits.count(),7);
  assert.equal(await loc('#tel-catalog input[type=checkbox]').count(),0);
  await shot('catalog-solo');
  await search.fill('jourNEY');
  assert.equal(await hits.count(),1);
  await search.press('Enter');
  await waitTurn(1);
  await checkLeader(-1);
  assert.equal(await loc('.time-entry[data-guest] .time-rank').textContent(),'A-06');
  await shot('found');
  await page.keyboard.press('Escape');
  await page.waitForSelector('#tel-catalog[open]');
  assert.equal(await search.inputValue(),'jourNEY');
  assert.equal(await loc('#tel-ledger3AList .time-entry').count(),5);
  await search.fill('638230');
  assert.equal(await hits.count(),1);
  await search.fill('B-02');
  assert.equal(await hits.count(),0);
  await loc('[data-scope=LIVE]').click();
  assert.equal(await hits.count(),1);
  assert.match(await hits.first().textContent(),/鸣潮/);
  await search.press('Escape');
  await page.waitForSelector('#tel-catalog[open]',{state:'hidden'});
  await page.keyboard.press('Control+k');
  await page.waitForSelector('#tel-catalog[open]');
  assert.equal(await hits.count(),13);
  await page.mouse.move(50,120);
  await page.waitForTimeout(500);
  await shot('catalog');
  await search.fill('无匹配ABC');
  assert.equal(await hits.count(),0);
  assert.equal(await loc('#tel-catalogEmpty').isVisible(),true);
  await search.fill('');
  for(let i=0;i<11;i++) await search.press('ArrowDown');
  const previous = await search.getAttribute('aria-activedescendant');
  const offset = await loc('#tel-results').evaluate(el=>el.scrollTop);
  assert.ok(offset>0);
  await search.press('Enter');
  await waitTurn(1);
  await loc('#tel-release').click();
  assert.equal(await search.getAttribute('aria-activedescendant'),previous);
  assert.equal(await loc('#tel-results').evaluate(el=>el.scrollTop),offset);
  await loc('#tel-catalogClose').click();
  await page.setViewportSize({width:390,height:844});
  await loc('#tel-find').click();
  await shot('catalog-390');
  await search.fill('忘却');
  await hits.first().click();
  await waitTurn(1);
  assert.equal(await loc('.time-entry[data-guest] .time-rank').textContent(),'B-06');
  await loc('#tel-release').click();
  assert.equal(await search.inputValue(),'忘却');
  await loc('#tel-catalogClose').click();
  await page.setViewportSize({width:1600,height:900});
  await page.waitForTimeout(500);
  await loc('#tel-track3ABtn').click();
  await page.waitForSelector('#tel-trackingModal.open');
  assert.equal(await loc('.tracking-row input:checked').count(),0);
  assert.equal(await loc('.tracking-row').count(),7);
  for(const {name,appid} of solo) await loc('.tracking-row input[value="3A:'+(appid??name)+'"]').check();
  await page.waitForTimeout(380);
  await shot('tracking');
  await loc('#tel-doneTrackingBtn').click();
  await loc('#tel-trackLiveBtn').click();
  assert.equal(await loc('.tracking-row').count(),6);
  await loc('.tracking-row input').first().check();
  await loc('#tel-clearTrackingBtn').click();
  assert.equal(await loc('.tracking-row input:checked').count(),0);
  await loc('#tel-doneTrackingBtn').click();
  const entries = loc('#tel-ledger3AList .time-entry');
  assert.equal(await entries.count(),7);
  assert.equal(await entries.last().locator('.time-rank').textContent(),'A-07');
  assert.equal(await entries.last().locator('.time-name small').textContent(),'0.0%');
  assert.equal(await loc('.time-name small').first().textContent(),'42.6%');
  assert.equal(await read('headerTotalHours'),'3,793.50');
  await page.waitForFunction(()=>getComputedStyle(document.querySelector('.timed-wing')).opacity==='1');
  await shot('seven');
  await page.keyboard.press('Control+k');
  assert.equal(await loc('#tel-catalog .catalog-title em').count(),7);
  await loc('#tel-catalogClose').click();
  async function sync(solo,expected) {
    data = {ok:true,generatedAt:'2020-01-01T00:00:00Z',tracked:[],steam:{solo}};
    await loc('#tel-syncDataBtn').click();
    await page.waitForFunction(text=>document.querySelector('#tel-headerTotalHours').textContent===text,expected);
  }
  await sync([...solo,{name:'第八款游戏',hours:0.5}],'1,235.40');
  await loc('#tel-track3ABtn').click();
  assert.equal(await loc('.tracking-row input:disabled').count(),1);
  await loc('#tel-doneTrackingBtn').click();
  await page.keyboard.press('Control+k');
  await search.fill('第八款');
  await search.press('Enter');
  await waitTurn(1);
  await checkLeader(-1);
  assert.equal(await entries.count(),8);
  await page.keyboard.press('Escape');
  assert.equal(await entries.count(),7);
  assert.equal(await loc('#tel-catalog .catalog-title em').count(),0);
  await search.fill('');
  assert.equal(await loc('#tel-catalog .catalog-title em').count(),7);
  await search.press('Escape');
  await entries.last().click();
  await waitTurn(1);
  assert.match(await read('analysisSummary'),/0.00 小时/);
  await sync([{name:'单机记录',hours:23.999}],'24.00');
  assert.equal(await loc('#tel-inspector').isVisible(),false);
  assert.equal(await read('elapsed'),'1 天　00 小时　00 分钟');
  assert.match(await read('playtimeStatus'),/快照较旧/);
  await sync([],'0.00');
  assert.equal(await loc('.time-empty').count(),2);
  assert.equal(await read('elapsed'),'0 天　00 小时　00 分钟');
  assert.deepEqual(errors,[]);
  console.log('PASS totals, hover, turn, drag, reduced motion, mobile scroll, detail, catalog, keyboard, tracking isolation, rollover and snapshot replacement');
  await page.close();
}
(async()=>{
  const browser = await chromium.launch({channel:'msedge',headless:true,args:['--enable-unsafe-swiftshader']});
  try { await check(browser); } finally { await browser.close(); }
})().catch(e=>{console.error(e);process.exitCode=1});
