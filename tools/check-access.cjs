'use strict';
// Playwright / Edge. Only static app assets and in-memory fixtures are served.
const assert = require('node:assert/strict');
const path = require('node:path');
const {chromium} = require('playwright');
const shots = process.env.ACCESS_SHOTS;
async function fixture(page) {
  const games = ['二重螺旋','鸣潮','绝区零','星之拯救者','忘却前夜','卡厄斯'].map((name,i)=>({
    name,id:'test-'+i,daily:i<2,weekly:i===0,cardLeft:i===2?12:0,
    characterPulls:15+i*10,characterFixed:80,bannerPulls:7+i*8,bannerFixed:70,
    versionEndDate:new Date(Date.now()+(i+1)*4*86400000).toISOString().slice(0,10)
  }));
  await page.route('**/*',async route=>{
    const {hostname,pathname} = new URL(route.request().url());
    if (hostname!=='app.local') return route.abort();
    if (pathname==='/api/state') return route.fulfill({json:{state:{games}}});
    if (pathname==='/api/ledger') return route.fulfill({json:{status:'missing',ledger:null}});
    if (pathname==='/api/assistant/poll') return route.abort();
    if (pathname.startsWith('/api/')) return route.fulfill({json:{ok:true,entries:[],prefs:{'rhine.audio':'1'}}});
    if (pathname==='/data/playtime.json') return route.fulfill({json:{
      generatedAt:new Date().toISOString(),ok:true,
      tracked:games.map(({name},i)=>({game:name,hours:204-i*29,sessions:70-i*7})),
      steam:{solo:['艾尔登法环','空洞骑士','博德之门 3','死亡搁浅','无人深空','风之旅人'].map((name,i)=>({name,hours:172-i*32}))}
    }});
    if (/^\/(?:[\w.-]+\.(?:html|js|css)|audio\/[\w.-]+\.(?:wav|json))$/.test(pathname))
      return route.fulfill({path:path.join(__dirname,'../web',pathname)});
    return route.abort();
  });
}
async function check(browser) {
  const page = await browser.newPage({viewport:{width:1280,height:720}});
  const errors=[];
  page.on('pageerror',e=>{errors.push(e.message);console.error(e.stack)});
  page.setDefaultTimeout(9500);
  await fixture(page);
  await page.goto('https://app.local/index.html?noboot');
  await page.waitForSelector('#orbitCalloutLines text');
  const shot = name=>shots && page.screenshot({path:path.join(shots,name+'.png')});
  const clock = page.locator('#time-access');
  const state = name=>page.waitForSelector('html[data-intercept='+name+']',{state:'attached'});
  const settled = name=>page.waitForFunction(f=>document.querySelector('#rhine-shell').dataset.form===f &&
    !document.querySelector('[data-rhine-rotating]') && !document.documentElement.dataset.intercept,name);
  await page.waitForTimeout(1500);
  await clock.hover();
  await shot('clock');
  await page.mouse.down();
  await state('denied');
  await shot('denied');
  await page.mouse.up();
  await settled('mobius');
  assert.ok(await clock.getAttribute('data-abort'));
  await page.mouse.down();
  await state('override');
  await shot('override');
  await state('lock');
  await page.mouse.up();
  await page.waitForTimeout(410);
  await shot('lock');
  await settled('turbine');
  const back = page.locator('#tel-rhine-return');
  assert.equal(await back.textContent(),'← 返回日常');
  await page.waitForSelector('#ui-timed .time-entry');
  assert.equal(await page.locator('#tel-triggerFaultBtn').count(),0);
  await shot('timed');
  await page.route('**/data/playtime.json*', r=>r.fulfill({status:503,body:''}),{times:1});
  await page.click('#tel-syncDataBtn');
  await page.waitForSelector('#ui-timed.fault');
  assert.match(await page.textContent('#tel-warningPlaque'),/读取失败/);
  await page.click('#tel-syncDataBtn');
  await page.waitForSelector('#ui-timed:not(.fault)');
  await back.click();
  await settled('mobius');
  await page.waitForTimeout(650);
  await shot('returned');
  console.log('PASS daily, cancellation, takeover and return');
  await page.emulateMedia({reducedMotion:'reduce'});
  await page.waitForFunction(()=>RhineMotif.rotate()==='dna');
  await settled('dna');
  await page.click('#led-openDrawerBtn');
  await clock.focus();
  await page.keyboard.down('Space');
  await page.waitForTimeout(100);
  assert.equal(await page.locator('html').getAttribute('data-intercept'),null);
  await page.keyboard.up('Space');
  await page.click('#led-cancelDrawerBtn');
  await clock.focus();
  await page.keyboard.down('Enter');
  await state('denied');
  await page.keyboard.press('Escape');
  await page.keyboard.up('Enter');
  await settled('dna');
  await page.keyboard.down('Space');
  await state('override');
  await shot('ledger');
  await settled('turbine');
  await page.keyboard.up('Space');
  assert.equal(await back.textContent(),'← 返回账本');
  await back.click();
  await settled('dna');
  console.log('PASS drawer exclusion, reduced motion, keyboard, ledger and return');
  await page.setViewportSize({width:390,height:844});
  await page.waitForTimeout(450);
  await clock.hover();
  await shot('narrow');
  const a=await clock.boundingBox(), b=await page.locator('#audioToggle').boundingBox();
  assert.ok(a.y >= b.y+b.height);
  await page.mouse.down();
  await state('denied');
  await page.mouse.move(10,300);
  await page.mouse.up();
  await settled('dna');
  await page.setViewportSize({width:2752,height:1152});
  await page.emulateMedia({reducedMotion:'no-preference'});
  await page.waitForTimeout(500);
  await clock.hover();
  await page.mouse.down();
  await state('override');
  await shot('wide');
  await settled('turbine');
  await page.mouse.up();
  assert.equal(await back.textContent(),'← 返回账本');
  await back.click();
  await settled('dna');
  assert.equal(await page.evaluate(()=>document.activeElement.id),'time-access');
  assert.deepEqual(errors,[]);
  console.log('PASS narrow clock, pointer cancellation, ultrawide ledger, focus restoration');
  await page.close();
}

// Sample the last full-viewport frame and the settled frame. A screenshot taken
// only after the resize misses both the zoom snap and the displaced SVG guides.
async function checkReturn(browser) {
  const page = await browser.newPage({viewport:{width:1280,height:720}});
  await fixture(page);
  // A busy renderer can deliver the slot resize after the first settled frame.
  // Hold that notification during the final handoff to exercise this ordering.
  await page.addInitScript(()=>{
    const NativeObserver = window.ResizeObserver;
    window.ResizeObserver = class extends NativeObserver {
      constructor(callback) {
        super((entries,observer)=>{
          if (window.holdSlotResize && entries.some(e=>e.target.id==='rhine-motif-slot')) return;
          callback(entries,observer);
        });
      }
    };
  });
  await page.route('**/api/ledger', r=>r.fulfill({json:{status:'loaded',ledger:{transactions:[
    {id:'test',date:'2026-12-02',category:'buyout',game:'鸣潮',tag:'测试',subType:'本体买断',amount:110}
  ]}}}));
  const now=Date.now();
  await page.clock.install({time:new Date(now)});
  await page.clock.pauseAt(new Date(now+1000));
  await page.goto('https://app.local/index.html?noboot');
  const advance=async ms=>{
    while(ms>0) { const step=Math.min(ms,90); await page.clock.fastForward(step); ms-=step; }
  };
  const inspect=()=>page.evaluate(()=>{
    const canvas=RhineMotif.canvas, gl=canvas.getContext('webgl2');
    const program=gl.getParameter(gl.CURRENT_PROGRAM);
    const read=k=>gl.getUniform(program,gl.getUniformLocation(program,k));
    const box=canvas.getBoundingClientRect(),shift=read('uCameraShift');
    const guides=document.getElementById('mobiusSvg').getBoundingClientRect();
    return {
      scale:box.height*read('uFocal')/Math.hypot(...read('uCamera')),
      x:box.left+box.width*(1+shift[0])/2,
      y:box.top+box.height*(1-shift[1])/2,
      gx:guides.left+guides.width/2,gy:guides.top+guides.height/2,
      rotating:!!document.querySelector('[data-rhine-rotating]')
    };
  });
  const rotate=async target=>{
    assert.equal(await page.evaluate(t=>RhineMotif.rotate(t),target),target);
    await advance(1900);
  };
  await advance(2000);
  for(const form of ['mobius','dna']) {
    if(form==='dna') {
      await rotate('dna');
      await page.evaluate(()=>document.querySelector('#ui-ledger [data-period=all]').click());
      await page.waitForSelector('#led-games .game-item',{state:'attached'});
      await page.evaluate(()=>document.querySelector('#led-games .game-item').click());
    }
    await rotate('turbine');
    if(form==='dna') await page.setViewportSize({width:1600,height:900});
    await page.evaluate(()=>document.getElementById('tel-rhine-return').click());
    await advance(1698);
    const end=await inspect();
    assert.ok(end.rotating);
    if (form==='dna') await page.evaluate(()=>{ window.holdSlotResize=true; });
    await advance(180);
    const settled=await inspect();
    assert.ok(!settled.rotating);
    assert.ok(Math.abs(end.scale/settled.scale-1)<.005,JSON.stringify({end,settled}));
    for(const axis of ['x','y']) {
      assert.ok(Math.abs(end[axis]-settled[axis])<1);
      assert.ok(Math.abs(end['g'+axis]-settled[axis])<1);
    }
    if(form==='dna') {
      const distance=await page.evaluate(()=>{
        const pin=document.querySelector('#led-guide circle');
        if(getComputedStyle(pin).visibility!=='visible') throw Error('Missing ledger guide');
        const {records,color}=RhineMotif.diagnostics().measure();
        const r=RhineMotif.canvas.getBoundingClientRect();
        const centers=color.filter(p=>p.point==='center' && records[p.id].role==='bridge');
        return Math.min(...centers.map(({newCss:[x,y]})=>Math.hypot(
          x+r.left-pin.cx.baseVal.value,y+r.top-pin.cy.baseVal.value)));
      });
      assert.ok(distance<1,'Guide error '+distance);
      console.log('Ledger guide error in CSS pixels',distance);
    }
    console.log('PASS archive return',form,end,settled);
  }
  await page.close();
}
module.exports = fixture;
if (require.main===module) (async()=>{
  const browser=await chromium.launch({channel:'msedge',headless:true,args:['--enable-unsafe-swiftshader']});
  try {await checkReturn(browser); await check(browser)} finally {await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
