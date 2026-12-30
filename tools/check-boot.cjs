// Isolated Edge startup regression. BOOT_SHOTS optionally saves composited frames.
'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const path=require('node:path');
const {chromium}=require('playwright');
const shots=process.env.BOOT_SHOTS;
const sample=['二重螺旋','鸣潮','绝区零','星之拯救者','忘却前夜','卡厄斯'].map((name,i)=>({
  name,id:'test-'+i,daily:i<2,weekly:i===0,cardLeft:i===2?12:0,
  characterPulls:15+i*10,characterFixed:80,bannerPulls:7+i*8,bannerFixed:70,
  versionEndDate:new Date(Date.now()+(i+1)*4*86400000).toISOString().slice(0,10)
}));
async function check(browser) {
  const page=await browser.newPage({viewport:{width:1280,height:720}});
  const errors=[];
  page.on('pageerror',e=>{errors.push(e.message); console.error(e.stack);});
  page.setDefaultTimeout(12000);
  let muted=true, failure=false, pending;
  await page.route('**/*',async route=>{
    const {hostname,pathname}=new URL(route.request().url());
    if (hostname!=='app.local') return route.abort();
    if (pathname==='/api/state') {
      if (pending) await pending;
      if (failure) return route.fulfill({status:500,json:{error:'模拟读取失败'}});
      return route.fulfill({json:{state:{games:sample}}});
    }
    if (pathname==='/api/assistant/poll') return route.abort();
    if (pathname.startsWith('/api/')) return route.fulfill({json:{ok:true,entries:[],prefs:{'rhine.audio':muted?'0':'1'}}});
    if (/^\/(?:[\w.-]+\.(?:html|js|css)|audio\/(?:voices\.json|v2_[\w-]+\.(?:ogg|wav)))$/.test(pathname))
      return route.fulfill({path:path.join(__dirname,'../web',pathname)});
    return route.abort();
  });
  await page.addInitScript(()=>{
    const trace=window.trace={sounds:[],ends:[],sources:0,stopped:0};
    for(const method of ['start','stop']){
      const actual=AudioBufferSourceNode.prototype[method];
      AudioBufferSourceNode.prototype[method]=function(...args){
        trace[method==='start'?'sources':'stopped']++;
        return actual.apply(this,args);
      };
    }
    addEventListener('rhine:archive-ready',()=>trace.ready=true);
    addEventListener('rhine:boot-end',e=>trace.ends.push(e.detail.skipped));
    addEventListener('rhine:boot-deploy',()=>trace.deploy=performance.now());
    document.addEventListener('DOMContentLoaded',()=>{
      const play=RhineAudio.playStartup;
      RhineAudio.playStartup=(key,origin)=>{
        trace.sounds.push(key);
        return play(key,origin);
      };
    },true);
  });
  const shot=async name=>{
    if (shots) await page.screenshot({path:path.join(shots,'boot-'+name+'.png')});
  };
  const visit=async()=>{
    await page.goto('https://app.local/index.html');
    await page.evaluate(()=>window.rhinePrefsReady);
  };
  const done=async skipped=>{
    await page.waitForFunction(()=>trace.ends.length,{},{polling:30});
    const info=await page.evaluate(()=>({
      ends:trace.ends,hidden:document.querySelector('#boot-screen').hidden,
      inert:document.querySelector('main').inert,hint:document.querySelector('.daily-caption').hidden,
      opacity:getComputedStyle(document.querySelector('.left-rail')).opacity,
      clock:document.querySelector('#rhine-motif-slot').dataset.bootClock
    }));
    assert.deepEqual(info,{ends:[skipped],hidden:true,inert:false,hint:false,opacity:'1',clock:undefined});
  };
  const brand=()=>page.locator('.brand-line-1').boundingBox();
  const angles=()=>page.evaluate(()=>['boot-track','boot-inner'].map(id=>document.getElementById(id).getAttribute('transform')));
  const rowOpacity=()=>page.evaluate(()=>[...document.querySelectorAll('#orbitNodes .orbit-node')].map(node=>{
    let visible=1;
    for(let p=node;p;p=p.parentElement) visible*=Number(getComputedStyle(p).opacity);
    return visible;
  }));
  const real=new Date();
  await page.clock.install({time:real});
  await page.clock.pauseAt(new Date(+real+1500));
  await visit();
  let last=0;
  const advance=async ms=>{
    await page.clock.fastForward(ms-last);
    last=ms;
    // Playwright's clock drives RAF and timers, but not the compositor's WAAPI timeline.
    await page.evaluate(()=>{
      if (trace.deploy===undefined) return;
      const elapsed=performance.now()-trace.deploy;
      if (!trace.animations) trace.animations=document.getAnimations().filter(a=>
        a.effect.target.matches('.orbit-node,.strand,.version-arc'));
      for(const anim of trace.animations) {anim.pause();anim.currentTime=elapsed;}
    });
  };
  await advance(180);
  await shot('power');
  await advance(1150);
  const initial=await brand();
  assert.notEqual(...await angles());
  await advance(1555);
  assert.deepEqual(await angles(),['rotate(-45)','rotate(-45)']);
  await shot('lock');
  await advance(1625);
  assert.deepEqual(await angles(),['rotate(-45)','rotate(-45)']);
  assert.equal(await page.locator('.boot-contact').evaluate(el=>getComputedStyle(el).opacity),'1');
  await advance(1750);
  await shot('raise');
  await advance(2720);
  await shot('fold');
  await advance(3570);
  await shot('seam');
  await advance(3650);
  await advance(4200);
  await shot('grant');
  assert.equal(await page.locator('#boot-status').textContent(),'ACCESS GRANTED');
  assert.equal(await page.locator('#rhine-motif-slot').getAttribute('data-rhine3d'),'ready');
  await advance(4850);
  await advance(5250);
  await shot('first');
  const first=await rowOpacity();
  assert.equal(first.length,6);
  assert.ok(first[0]>.65 && first[1]>.25 && first[2]===0,JSON.stringify(first));
  await advance(5430);
  await shot('half');
  const half=await rowOpacity();
  assert.ok(half[2]>.6 && half[4]===0,JSON.stringify(half));
  await advance(5990);
  assert.ok((await rowOpacity()).every(v=>v===1));
  await advance(6020);
  await done(false);
  await shot('ready');
  assert.deepEqual(await brand(),initial);
  assert.deepEqual(await page.evaluate(()=>trace.sounds),[]);
  assert.equal(await page.evaluate(()=>trace.sources),0);
  console.log('PASS 80ms lock, WebGL assembly, fixed brand, muted boot, composited first / half / ready',first,half);

  // Run the remaining scenarios on real browser time.
  await page.clock.resume();
  muted=false;
  await visit();
  await page.waitForFunction(()=>trace.sources>0 && trace.ready);
  await page.mouse.click(240,200);
  await done(true);
  assert.ok(await page.evaluate(()=>trace.stopped>0));
  await page.waitForSelector('#orbitNodes .orbit-node');
  await page.click('#settingsButton');
  await page.waitForSelector('#settingsDialog[open]');
  console.log('PASS audible source scheduled and stopped on click, immediate input');
  let release;
  pending=new Promise(resolve=>{release=resolve;});
  await visit();
  await page.waitForSelector('html[data-startup=waiting]');
  assert.equal(await page.locator('#boot-status').textContent(),'正在读取本地档案');
  assert.equal(await page.locator('#rhine-motif-slot').getAttribute('data-boot-grant'),null);
  assert.deepEqual(await page.evaluate(()=>trace.sounds),['power']);
  await shot('waiting');
  release(); pending=null;
  await page.waitForSelector('html[data-startup=deploy]');
  await page.waitForTimeout(400);
  await page.keyboard.press('Escape');
  await done(true);
  assert.deepEqual(await page.evaluate(()=>trace.sounds),['power','access']);
  assert.ok((await rowOpacity()).every(v=>v===1));
  assert.equal(await page.evaluate(()=>document.querySelector('#poolList').getAnimations({subtree:true}).length),0);
  console.log('PASS slow archive, delayed grant, Esc during cards and gauges');
  failure=true;
  await visit();
  await done(false);
  assert.match(await page.locator('#notice').textContent(),/模拟读取失败/);
  assert.equal(await page.locator('#boot-status').textContent(),'');
  failure=false;
  await page.emulateMedia({reducedMotion:'reduce'});
  await visit();
  await done(true);
  assert.deepEqual(await page.evaluate(()=>trace.sounds),[]);
  console.log('PASS read failure and reduced motion');
  await page.emulateMedia({reducedMotion:'no-preference'});
  muted=true;
  await page.addInitScript(()=>{
    // Starve only the startup frame loop near the deadline, leaving WAAPI on real time.
    const raf=requestAnimationFrame;
    window.requestAnimationFrame=fn=>raf(function wait(time){
      const grant=Number(document.querySelector('#rhine-motif-slot')?.dataset.bootGrant);
      if(fn.name==='tick' && time-grant>1050 && time-grant<1800) raf(wait);
      else fn(time);
    });
  });
  await visit();
  await done(false);
  const tail=await rowOpacity();
  assert.ok(tail[0]>tail.at(-1),JSON.stringify(tail));
  await page.waitForTimeout(1100);
  assert.ok((await rowOpacity()).every(v=>v===1));
  await page.click('#exitButton');
  assert.ok(await page.isDisabled('#exitButton'));
  await page.waitForSelector('#exitButton:enabled',{timeout:6000});
  assert.match(await page.locator('#notice').textContent(),/托盘/);
  console.log('PASS exit acknowledgement without a host save request restores the button');
  assert.deepEqual(errors,[]);
  console.log('PASS late deployment lets the final cards finish',tail);
}
(async()=>{
  const browser=await chromium.launch({channel:'msedge',headless:true,args:['--enable-unsafe-swiftshader','--autoplay-policy=no-user-gesture-required']});
  try {
    await checkBootRaces(browser);
    if (!process.argv.includes('--races-only')) await check(browser);
  } finally {await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});

async function checkBootRaces(browser) {
  const cases=[
    {mirror:'1',prefs:{'rhine.audio':'0'},on:false},
    {mirror:'0',prefs:{'rhine.audio':'1'},on:true},
    {mirror:null,prefs:{},on:true},
    {mirror:'1',status:503,on:false},
    {mirror:'1',timeout:true,on:false},
    {mirror:'1',prefs:{'rhine.audio':'0'},toggle:true,on:true},
    {mirror:'0',prefs:{'rhine.audio':'1'},toggle:true,twice:true,on:false}
  ];
  for (const {mirror,prefs,status,timeout,toggle,twice,on} of cases) {
    const page=await browser.newPage();
    let releasePrefs;
    const writes=[];
    const prefsGate=new Promise(resolve=>{releasePrefs=resolve;});
    await page.addInitScript(mirror=>{
      if (mirror!==null) localStorage.setItem('rhine.audio',mirror);
      const trace=window.audioTrace={power:[],sources:0};
      const start=AudioBufferSourceNode.prototype.start;
      AudioBufferSourceNode.prototype.start=function(...args){
        trace.sources++;
        return start.apply(this,args);
      };
      document.addEventListener('DOMContentLoaded',()=>{
        const play=RhineAudio.playStartup;
        RhineAudio.playStartup=(key,origin)=>{
          if (key==='power') trace.power.push({origin,at:performance.now()});
          return play(key,origin);
        };
      },true);
    },mirror);
    await page.route('**/*',async route=>{
      const {hostname,pathname}=new URL(route.request().url());
      if (hostname!=='app.local' || pathname==='/api/assistant/poll') return route.abort();
      if (pathname==='/api/prefs') {
        if (route.request().method()==='POST') {
          writes.push(route.request().postDataJSON());
          return route.fulfill({json:{ok:true}});
        }
        await prefsGate;
        return route.fulfill(status?{status}:{json:{prefs}});
      }
      if (pathname.startsWith('/api/')) return route.fulfill({json:{state:{games:sample}}});
      if (/^\/(?:[\w.-]+\.(?:html|js|css)|audio\/[\w.-]+\.(?:ogg|wav|json))$/.test(pathname))
        return route.fulfill({path:path.join(__dirname,'../web',pathname)});
      return route.abort();
    });
    try {
      await page.goto('https://app.local/index.html');
      await page.waitForTimeout(450);
      assert.deepEqual(await page.evaluate(()=>audioTrace),{power:[],sources:0});
      const slot=page.locator('#rhine-motif-slot');
      const clock=await slot.getAttribute('data-boot-clock');
      assert.ok(clock,'Visual clock starts while preferences are pending');
      assert.equal(await page.locator('#audioToggle').getAttribute('aria-checked'),'false');

      if (toggle) {
        await page.keyboard.press('Escape');
        const clickToggle=()=>Promise.all([
          page.waitForResponse(response=>response.url().endsWith('/api/prefs') &&
            response.request().method()==='POST'),
          page.click('#audioToggle')
        ]);
        await clickToggle();
        assert.equal(await page.locator('html').getAttribute('data-audio'),'on');
        if (twice) await clickToggle();
      }
      if (!timeout) releasePrefs();
      await page.evaluate(()=>window.rhinePrefsReady);
      assert.equal(await page.locator('html').getAttribute('data-audio'),on?'on':'off');
      assert.equal(await page.locator('#audioToggle').getAttribute('aria-checked'),String(on));
      if (toggle) {
        const expected=twice?['1','0']:['1'];
        assert.deepEqual(writes,expected.map(value=>({key:'rhine.audio',value})));
        assert.equal(await page.evaluate(()=>audioTrace.power.length),0);
      } else if (on) {
        await page.waitForFunction(()=>audioTrace.sources>0);
        const [power]=await page.evaluate(()=>audioTrace.power);
        assert.equal(power.origin,Number(clock.split(',')[0]));
        assert.ok(power.at-power.origin>150);
      } else {
        assert.deepEqual(await page.evaluate(()=>audioTrace),{power:[],sources:0});
        if (timeout || status) assert.equal(await page.evaluate(()=>localStorage.getItem('rhine.audio')),mirror);
      }
    } finally {releasePrefs();await page.close();}
  }
  const page=await browser.newPage({reducedMotion:'reduce'});
  await page.addInitScript(()=>localStorage.setItem('game_checklist_auto_reset_v3','{'));
  await page.route('http://rhine.test/**',async route=>{
    const {pathname}=new URL(route.request().url());
    if (!/^\/[\w.-]+\.(?:html|js|css)$/.test(pathname)) return route.abort();
    const file=path.join(__dirname,'../web',pathname);
    if (pathname!=='/rhine-pages.js') return route.fulfill({path:file});
    await new Promise(resolve=>setTimeout(resolve,300));
    return route.fulfill({contentType:'application/javascript',body:
      await fs.readFile(file,'utf8')+'\naddEventListener("rhine:boot-end", e => window.lateBootEnd = e.detail.skipped);'});
  });
  await page.goto('http://rhine.test/index.html');
  assert.equal(await page.evaluate(()=>window.lateBootEnd),true);
  assert.match(await page.locator('#notice').textContent(),/读取失败|原存档未覆盖/);
  await page.close();
  console.log('PASS pending, conflicting and unavailable audio preferences, user overrides, early archive error');
}
