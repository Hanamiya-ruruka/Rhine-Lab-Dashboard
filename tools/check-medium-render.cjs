'use strict';
// Only synthetic data and local assets are served. WebView messages use an in-memory event target.
const assert = require('node:assert/strict');
const path = require('node:path');
const {chromium} = require('playwright');
const fixture = require('./check-access.cjs');
const errors = [];
async function create(browser, language='zh-CN') {
  const page = await browser.newPage({viewport:{width:1280,height:720}, reducedMotion:'reduce'});
  page.setDefaultTimeout(12000);
  page.on('pageerror', e => errors.push(e.stack));
  await fixture(page);
  await page.route(/^https:\/\/app\.local\/audio\/[\w.-]+\.ogg$/, r=>r.fulfill({
    path:path.join(__dirname,'../web',new URL(r.request().url()).pathname)
  }));
  await page.addInitScript(lang => {
    localStorage.setItem('rhine.ui.language',lang);
    const bridge = new EventTarget();
    window.hostMessages = [];
    bridge.postMessage = message => hostMessages.push(message);
    window.chrome.webview = bridge;
    window.host = data => bridge.dispatchEvent(new MessageEvent('message',{data}));
  },language);
  return page;
}
const url = 'https://app.local/index.html?noboot';
async function allocationFailure(browser, stage) {
  const page = await create(browser);
  await page.addInitScript(stage => {
    const gl = WebGL2RenderingContext.prototype;
    const objects = window.objects = new Set();
    window.created=0;
    for (const kind of ['Shader','Program','VertexArray','Buffer','Texture','Framebuffer']) {
      const make=gl['create'+kind], remove=gl['delete'+kind];
      gl['create'+kind]=function(...args) {
        const object=make.apply(this,args);
        objects.add(object);
        window.created++;
        return object;
      };
      gl['delete'+kind]=function(object) {objects.delete(object);return remove.call(this,object);};
    }
    if (stage==='shader') gl.getShaderParameter=()=>false;
    if (stage==='link') gl.getProgramParameter=()=>false;
    if (stage==='shadow') gl.checkFramebufferStatus=()=>0;
  },stage);
  await page.goto(url);
  await page.waitForFunction(()=>window.__motifError && window.RhineMotif?.flat);
  const [count,remaining]=await page.evaluate(()=>[created,objects.size]);
  assert.ok(count>0);
  assert.equal(remaining,0);
  console.log('PASS cleanup',stage,count);
  await page.close();
}

async function cards(browser,language) {
  const page=await create(browser,language);
  const name='長いタイトル / Long title 示例标题 '.repeat(7);
  await page.route('**/data/playtime.json*',r=>r.fulfill({json:{
    generatedAt:new Date().toISOString(), ok:true,
    steam:{solo:[{name,hours:45678.9}]}, tracked:[{game:'Test',hours:33}]
  }}));
  await page.addInitScript(()=>{
    const proto=CanvasRenderingContext2D.prototype, draw=proto.fillText;
    window.plates=[];
    proto.fillText=function(text,x,y,...args) {
      if (this.canvas.width===800 && this.canvas.height===592 && [128,150].includes(y))
        plates.push({y,text,font:this.font,width:this.measureText(text).width});
      return draw.call(this,text,x,y,...args);
    };
  });
  await page.goto(url);
  await page.waitForSelector('#orbitCalloutLines text');
  await page.evaluate(()=>RhineMotif.rotate('turbine'));
  const row=page.locator('#tel-ledger3AList .time-entry').first();
  await row.hover();
  if(language==='en') for (const id of ['3A','Live'])
    assert.match(await page.locator('#tel-share'+id).textContent(),/^Total share [0-9]+\.\d%$/);
  await page.waitForFunction(()=>[128,150].every(y=>plates.some(p=>p.text.startsWith('長')&&p.y===y)));
  const titles=await page.evaluate(()=>plates.filter(p=>p.text.startsWith('長')));
  for (const t of titles) {
    assert.ok(t.width<=(t.y===128?468:710),JSON.stringify(t));
    assert.ok(t.text.endsWith('…'));
    if (language==='ja') assert.match(t.font,/Yu Gothic/);
  }
  console.log('PASS front/back fitted titles',language);
  await page.close();
}

async function hideAndRestore(browser) {
  const page=await create(browser);
  await page.addInitScript(()=>{
    const create=AudioContext.prototype.createGain;
    const active=window.activeGains=new Set();
    AudioContext.prototype.createGain=function(){
      const gain=create.call(this);
      const disconnect=gain.disconnect.bind(gain);
      active.add(gain);
      gain.disconnect=(...args)=>{active.delete(gain);return disconnect(...args);};
      return gain;
    };
  });
  await page.goto(url);
  await page.waitForSelector('#orbitCalloutLines text');
  await page.evaluate(()=>{RhineAudio.setEnabled(true);RhineAudio.setVolume(NaN);});
  await page.locator('#time-access').focus();
  await page.keyboard.down('Space');
  await page.waitForFunction(()=>document.documentElement.dataset.intercept==='cut');
  await page.evaluate(()=>host('rhine:hidden'));
  await page.keyboard.up('Space');
  await page.waitForFunction(()=>!RhineAudio.isRunning() && document.querySelector('#time-intercept').hidden);
  assert.equal(await page.evaluate(()=>document.documentElement.hasAttribute('data-intercept')),false);
  await page.evaluate(()=>{host('rhine:shown');return RhineAudio.sfx('uiClick');});
  await page.waitForFunction(()=>RhineAudio.isRunning() && activeGains.size<=1);
  console.log('PASS tray pause, release of hold mask, gain cleanup and resume');
  await page.close();
}

async function layout(browser) {
  const page=await create(browser);
  const requests=[];
  await page.route('**/review/**',route=>{
    const {pathname}=new URL(route.request().url());
    if (pathname==='/review/api/ledger') {
      requests.push(route.request().headers()['x-desktop-token']);
      return route.fulfill({json:{ledger:{transactions:[
        {id:'review',date:'2026-12-02',category:'buyout',game:'Sample',tag:'Testing',subType:'本体买断',amount:123}
      ]}}});
    }
    if (pathname.startsWith('/review/api/')) return route.fulfill({json:{ok:true,entries:[],prefs:{'rhine.audio':'0'}}});
    if (/^\/review\/[\w.-]+\.(?:html|js|css)$/.test(pathname))
      return route.fulfill({path:path.join(__dirname,'../web',path.basename(pathname))});
    return route.abort();
  });
  await page.addInitScript(()=>{window.rhineWebToken='fixture-token';});
  await page.goto('https://app.local/review/index.html?noboot');
  await page.waitForSelector('#orbitCalloutLines text');
  await page.setViewportSize({width:768,height:1024});
  await page.waitForSelector('#orbitCalloutLines',{state:'hidden'});
  await page.locator('#orbitNodes .node-main-click').first().click();
  const sheet=page.locator('#specimenPanel');
  await sheet.waitFor({state:'visible'});
  await page.waitForTimeout(600);
  const b=await sheet.boundingBox();
  assert.ok(Math.abs(b.x+b.width/2-384)<3 && b.y>=0 && b.y+b.height<=1025,JSON.stringify(b));
  await page.keyboard.press('Escape');
  await sheet.waitFor({state:'hidden'});
  await page.evaluate(()=>RhineMotif.rotate('dna'));
  await page.waitForSelector('#ui-ledger[data-visible]');
  assert.deepEqual(requests,['fixture-token']);
  assert.equal(await page.locator('.left-rail').evaluate(e=>getComputedStyle(e).position),'absolute');
  for (const [selector,activate,deactivate] of [
    ['#led-toast',e=>e.classList.add('show'),e=>e.classList.remove('show')],
    ['#led-probe',e=>{e.hidden=false;},e=>{e.hidden=true;}]
  ]) {
    const tip=page.locator(selector);
    await tip.evaluate(activate);
    assert.ok(await page.evaluate(()=>Number(getComputedStyle(document.querySelector('#ui-ledger')).zIndex)>
      Number(getComputedStyle(document.querySelector('.hud-tl')).zIndex)));
    await tip.evaluate(deactivate);
  }
  const border=await page.locator('#ui-timed').evaluate(timed=>{
    const sample=document.createElement('button');
    sample.className='rhine-header-btn';
    timed.append(sample);
    const styles=getComputedStyle(sample);
    const result=[styles.borderTopWidth,styles.borderTopStyle];
    sample.remove();
    return result;
  });
  assert.deepEqual(border,['1px','solid']);
  for (const [width,height] of [[1280,480],[900,434],[800,360],[568,320]]) {
    await page.setViewportSize({width,height});
    await page.waitForTimeout(300);
    const stream=await page.locator('#ui-ledger .led-stream').boundingBox();
    for (const selector of ['.led-index','.led-side','#led-openDrawerBtn']) {
      const item=page.locator('#ui-ledger '+selector);
      const box=await item.boundingBox();
      assert.ok(box && box.height>0 && box.y>=0 && box.y+box.height<=height+1,selector+JSON.stringify(box));
      const clear=selector==='#led-openDrawerBtn'?box.y>=stream.y+stream.height:box.y+box.height<=stream.y;
      assert.ok(clear,selector+' overlaps stream at '+height);
    }
    await page.locator('#led-openDrawerBtn').click({trial:true,timeout:3000});
    assert.equal(await page.locator('.led-dial').isVisible(),true);
    const filters=page.locator('button.led-break');
    assert.equal(await filters.count(),4);
    await filters.last().click();
    assert.equal(await filters.last().getAttribute('aria-pressed'),'true');
    await filters.last().click();
  }
  console.log('PASS portrait centering, callouts and short ledger layouts');
  await page.close();
}

async function escapePriority(browser) {
  const page=await create(browser);
  await page.route('**/api/ledger',route=>route.fulfill({json:{ledger:{transactions:[
    {id:'review',date:'2026-12-02',category:'buyout',game:'Sample',tag:'Testing',subType:'本体买断',amount:123}
  ]}}}));
  await page.goto(url);
  await page.evaluate(()=>host('rhine:fullscreen'));
  const press=()=>page.keyboard.press('Escape');
  const messages=()=>page.evaluate(()=>hostMessages.filter(message=>message==='rhine:exit-fullscreen'));
  await page.locator('.daily-tools summary').click();
  await press();
  assert.equal(await page.locator('.daily-tools').getAttribute('open'),null);
  await page.locator('#toggleLog').click();
  await press();
  assert.equal(await page.locator('#toggleLog').getAttribute('aria-expanded'),'false');
  await page.waitForFunction(()=>RhineMotif.rotate('turbine')==='turbine');
  await page.locator('#ui-timed .time-entry').first().click();
  await page.waitForSelector('#ui-timed[data-locked]',{state:'attached'});
  await press();
  await page.waitForSelector('#ui-timed[data-locked]',{state:'detached'});
  await page.waitForFunction(()=>RhineMotif.rotate('dna')==='dna');
  await page.locator('#ui-ledger [data-period=all]').click();
  await page.locator('#led-games .game-item').first().click();
  await page.locator('#led-expand').click();
  await page.locator('#led-openDrawerBtn').click();
  await press();
  assert.equal(await page.locator('#led-drawerBackdrop').isHidden(),true);
  assert.equal(await page.locator('#led-expand').getAttribute('aria-expanded'),'true');
  await press();
  assert.equal(await page.locator('#led-expand').getAttribute('aria-expanded'),'false');
  await press();
  assert.equal(await page.locator('#led-close').count(),0);
  assert.deepEqual(await messages(),[]);
  await press();
  assert.deepEqual(await messages(),['rhine:exit-fullscreen']);
  await page.close();
  console.log('PASS fullscreen Escape closes each active page control before exiting fullscreen');
}

async function lostProjection(browser) {
  const page=await create(browser);
  await page.goto(url);
  await page.waitForSelector('#rhine-motif-slot[data-rhine3d=ready]');
  await page.waitForFunction(()=>RhineMotif.rotate('turbine')==='turbine');
  await page.locator('#tel-ledger3AList .time-entry').first().click();
  const surface=page.locator('#tel-turnSurface');
  await surface.waitFor({state:'visible'});
  await page.evaluate(()=>{
    const canvas=RhineMotif.canvas;
    canvas.getBoundingClientRect=()=>new DOMRect();
    RhineMotif.setArchiveAperture(0);
    RhineMotif.setArchiveTurn(0);
  });
  await surface.waitFor({state:'hidden'});
  assert.equal(await page.locator('#tel-leader').getAttribute('data-linked'),null);
  await page.evaluate(()=>{
    delete RhineMotif.canvas.getBoundingClientRect;
    RhineMotif.setArchiveTurn(0);
  });
  await surface.waitFor({state:'visible'});
  await page.close();
  console.log('PASS invalid card projection clears the turn surface and leader, then recovers');
}

async function lowPriority(browser) {
  const page=await create(browser,'en');
  await page.setViewportSize({width:390,height:844});
  await page.addInitScript(()=>{
    HTMLCanvasElement.prototype.getContext=()=>null;
    const start=window.setInterval, stop=window.clearInterval;
    window.refreshes=new Set();
    window.setInterval=(fn,ms,...args)=>{
      const id=start(fn,ms,...args);
      if (fn.name==='syncPlaytime') refreshes.add(id);
      return id;
    };
    window.clearInterval=id=>{refreshes.delete(id);stop(id);};
  });
  await page.goto(url);
  await page.waitForSelector('.weekly-state');
  assert.equal(await page.locator('.weekly-state').first().getAttribute('title'),'Weekly Done');
  assert.equal(await page.evaluate(()=>RhineI18n.count(1,'抽')),'1 pull left');
  const clock=await page.locator('#hudClockHM').boundingBox();
  assert.ok(clock && clock.x>=0 && clock.x+clock.width<=390);
  assert.equal(await page.evaluate(()=>refreshes.size),0);
  await page.evaluate(()=>RhineMotif.rotate('turbine'));
  await page.waitForSelector('.time-entry');
  assert.equal(await page.evaluate(()=>refreshes.size),1);
  await page.evaluate(()=>RhineMotif.rotate('mobius'));
  assert.equal(await page.evaluate(()=>refreshes.size),0);
  console.log('PASS narrow flat clock, English labels and timed refresh lifecycle');
  await page.close();
}

(async()=>{
  const browser=await chromium.launch({channel:'msedge',headless:true,args:['--enable-unsafe-swiftshader','--autoplay-policy=no-user-gesture-required']});
  try {
    const cases={layout,escapePriority,lostProjection,hideAndRestore,lowPriority};
    for (const stage of ['shader','link','shadow']) cases[stage]=b=>allocationFailure(b,stage);
    for (const lang of ['zh-CN','ja','en']) cases[lang]=b=>cards(b,lang);
    for(const [key,run] of Object.entries(cases)) {
      if (process.argv.length>2 && !process.argv.slice(2).includes(key)) continue;
      try {await run(browser);} catch(e) {errors.push(key+' '+e.stack);console.error(key,e.message);}
    }
    assert.deepEqual(errors,[]);
  } finally {await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
