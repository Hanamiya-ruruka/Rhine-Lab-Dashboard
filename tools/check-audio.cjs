'use strict';
// Real Edge Web Audio nodes, isolated state, launch, storage and exit endpoints.
const assert = require('node:assert/strict');
const path = require('node:path');
const {chromium} = require('playwright');
const manifest = require('../web/audio/voices.json');

async function check(browser) {
  const page = await browser.newPage({viewport:{width:1280,height:720}});
  page.setDefaultTimeout(12000);
  const errors = [];
  page.on('pageerror',e => { errors.push(e.message); console.error(e.stack); });
  const games = ['One','Two','Three'].map((name,i)=>({name,id:'g'+i,launchPath:'mock',daily:false}));
  let rejectSave=false, pendingSave;
  let launch, failLaunch=false, exit=false, badSnapshot=false;
  await page.route('**/*',async route => {
    const {hostname,pathname:p} = new URL(route.request().url());
    if (hostname !== 'app.local') return route.abort();
    const json = data => route.fulfill({json:data});
    if (p === '/api/state') return json({state:{games}});
    if (p === '/api/assistant/poll') return route.abort();
    if (p === '/api/ledger') return json({status:'missing',ledger:null});
    if (p === '/api/save') {
      if (pendingSave) await pendingSave.promise;
      if (rejectSave) return route.fulfill({status:500,json:{error:'mock save failed'}});
    }
    if (p === '/api/launch') {
      if (launch) await launch.promise;
      return failLaunch ? route.fulfill({status:409,json:{error:'mock'}}) : json({ok:true});
    }
    if (p === '/api/exit') exit=true;
    if (p.startsWith('/api/')) return json({ok:true,entries:[],prefs:{'rhine.audio':'1'}});
    if (p === '/data/playtime.json') return json({ok:!badSnapshot,steam:{solo:games.map(g=>({name:g.name,hours:4}))}});
    if (/^\/(?:[\w.-]+\.(?:html|js|css)|audio\/[\w.-]+\.(?:ogg|wav|json))$/.test(p))
      return route.fulfill({path:path.join(__dirname,'../web',p)});
    return route.abort();
  });
  await page.addInitScript(()=>{
    const tags=new WeakMap();
    const read=Response.prototype.arrayBuffer, decode=AudioContext.prototype.decodeAudioData;
    Response.prototype.arrayBuffer=async function() {
      const data=await read.call(this);
      tags.set(data,this.url.split('/').pop());
      return data;
    };
    AudioContext.prototype.decodeAudioData=async function(data) {
      const buf=await decode.call(this,data);
      tags.set(buf,tags.get(data));
      return buf;
    };
    const start=AudioBufferSourceNode.prototype.start;
    window.events=[];
    AudioBufferSourceNode.prototype.start=function(at=0,offset=0) {
      const event={file:tags.get(this.buffer),at,offset,now:this.context.currentTime};
      events.push(event);
      this.addEventListener('ended',()=>event.end=this.context.currentTime);
      return start.call(this,at,offset);
    };
  });
  await page.goto('https://app.local/index.html?noboot');
  await page.waitForSelector('#orbitNodes .q-daily');
  await page.waitForFunction(()=>document.documentElement.dataset.audio==='on');
  const wait = files=>page.waitForFunction(list=>events.some(e=>list.includes(e.file)),files);
  const hear = key=>wait(manifest.voices[key]);
  const reset = ()=>page.evaluate(()=>{events=[];});
  const played = ()=>page.evaluate(()=>events);
  const clicks = async sel=>page.locator(sel).first().evaluate(el=>el.click());
  const settle = form=>page.waitForFunction(f=>document.getElementById('rhine-shell').dataset.form===f &&
    !document.querySelector('[data-rhine-rotating],html[data-intercept]'),form);

  const files = [...new Set([...Object.values(manifest.voices).flat(),...Object.values(manifest.sfx)])];
  const lengths=await page.evaluate(async list=>{
    const ctx=new AudioContext(), result=[];
    for (const file of list) {
      const response=await fetch('audio/'+file);
      if (!response.ok) throw Error(file);
      const buf=await ctx.decodeAudioData(await response.arrayBuffer());
      result.push([buf.numberOfChannels,buf.duration]);
    }
    await ctx.close();
    return result;
  },files);
  assert.equal(new Set(Object.values(manifest.voices).flat()).size,92);
  assert.ok(lengths.every(([c,t],i)=>t>0 && c===(Object.values(manifest.sfx).includes(files[i])?2:1)));
  console.log('PASS decode all',files.length,'assets');

  const auto = await page.evaluate(async()=>{
    const g=state.games[0];
    return executeAssistantCommand({action:'set_completion',gameId:g.id,field:'daily',done:true,
      expectedDay:state.lastDailyKey,expectedDailyRevision:g.dailyRevision},null,true);
  });
  assert.equal(auto.ok,true,JSON.stringify(auto));
  await page.waitForTimeout(300);
  assert.deepEqual(await played(),[]);
  rejectSave=true;
  const failures=[];
  for (const key of ['topup','count','reset']) {
    await reset();
    await page.evaluate(async key=>{
      if (key==='topup') applyTopup('g1');
      if (key==='count') applyPulls('g1','character',1);
      if (key==='reset') applyGuarantee('g1','character',true);
      await saveQueue.catch(()=>{});
    },key);
    await page.waitForTimeout(750);
    if ((await played()).some(e=>manifest.voices[key].includes(e.file))) failures.push(key);
  }
  assert.deepEqual(failures,[],'Failed saves must not announce success');
  rejectSave=false;
  await reset();
  pendingSave=Promise.withResolvers();
  await page.evaluate(()=>applyPulls('g1','character',1));
  await wait([manifest.sfx.count]);
  await page.waitForTimeout(700);
  assert.deepEqual((await played()).map(e=>e.file),[manifest.sfx.count]);
  pendingSave.resolve();
  pendingSave=null;
  await hear('count');
  console.log('PASS failed saves stay silent and slow saves preserve immediate count taps');
  await reset();
  const dailyButton = '#orbitNodes [data-id=g1] .q-daily';
  const rapid = await page.locator(dailyButton).evaluate(async button=>{
    const values = [];
    for (let i=0; i<2; i++) {
      button.click();
      values.push(gameById('g1').daily);
    }
    await saveQueue;
    return values;
  });
  assert.deepEqual(rapid,[true,false],'Repeated clicks must read the latest state before the roster redraws');
  await reset();
  await clicks(dailyButton);
  await hear('daily');
  await reset();
  await clicks('#orbitNodes [data-id=g2] .q-daily');
  await hear('complete');
  assert.equal((await played()).filter(e=>manifest.voices.daily.includes(e.file)).length,0);
  for (const [fn,key] of [['applyWeekly','weekly'],['applyTopup','topup'],['applyGuarantee','reset']]) {
    await reset();
    await page.evaluate(name=>window[name]('g1',name==='applyGuarantee'?'character':true,true),fn);
    await hear(key);
  }
  await reset();
  for (let i=0;i<4;i++) {
    await page.evaluate(()=>applyPulls('g1','character',1));
    await page.waitForTimeout(100);
  }
  await page.waitForTimeout(900);
  const taps = await played();
  assert.equal(taps.filter(e=>e.file===manifest.sfx.count).length,4);
  assert.equal(taps.filter(e=>manifest.voices.count.includes(e.file) && (!e.end || e.end>e.at)).length,1);
  console.log('PASS automatic silence, daily completion, weekly, topup, reset and debounced counter');

  await reset();
  launch=Promise.withResolvers();
  const sent=page.waitForRequest('**/api/launch');
  await clicks('#orbitNodes [data-id=g1] .q-launch');
  await sent;
  assert.deepEqual(await played(),[]);
  launch.resolve();
  await hear('launch');
  await reset();
  failLaunch=true;
  await clicks('#orbitNodes [data-id=g1] .q-launch');
  await hear('launchFailed');
  assert.ok(!(await played()).some(e=>manifest.voices.launch.includes(e.file)));
  console.log('PASS launch waits for acknowledgement and errors are exclusive');

  await reset();
  await clicks('#orbitNodes .node-main-click');
  await hear('open');
  await clicks('#orbitNodes .orbit-node:nth-child(2) .node-main-click');
  await hear('switch');
  await clicks('#specimenCloseBtn');
  await hear('close');
  await page.waitForSelector('#specimenPanel',{state:'hidden'});
  const picks=[];
  for (let i=0;i<6;i++) {
    await reset();
    await page.evaluate(()=>{RhineAudio.voice('open');});
    await hear('open');
    await page.waitForTimeout(350);
    picks.push((await played()).find(e=>manifest.voices.open.includes(e.file)).file);
  }
  assert.ok(picks.every((f,i)=>i===0 || f!==picks[i-1]));
  await clicks('#audioToggle');
  await page.waitForFunction(()=>events.every(e=>e.end));
  await reset();
  await page.evaluate(()=>{RhineAudio.voice('open');});
  await clicks('#audioToggle');
  await page.waitForTimeout(400);
  assert.deepEqual(await played(),[]);
  console.log('PASS no immediate repeats, mute cancels active and scheduled playback');

  const clock=page.locator('#time-access');
  await clock.focus();
  await page.keyboard.down('Space');
  await hear('denied');
  await page.waitForSelector('html[data-intercept=denied]',{state:'attached'});
  await page.keyboard.up('Space');
  await page.waitForFunction(()=>events.every(e=>e.end));
  assert.ok(!(await played()).some(e=>e.file===manifest.sfx.impact));
  await reset();
  await page.keyboard.down('Space');
  await hear('processing');
  await page.keyboard.up('Space');
  await settle('turbine');
  await hear('zeroThree');
  const takeover=await played();
  const begin=file=>takeover.find(e=>e.file===file).at;
  const hit=begin(manifest.sfx.impact)+.245;
  assert.ok(Math.abs(begin(manifest.voices.archive[0])-hit-1.024)<.06);
  assert.equal(takeover.filter(e=>e.file===manifest.voices.archive[0]).length,1);
  await reset();
  await clicks('#ui-timed .time-entry');
  await hear('lock');
  assert.ok(!(await played()).some(e=>manifest.voices.analysis.includes(e.file)));
  await clicks('#tel-flip');
  await clicks('#tel-flip');
  await hear('analysis');
  await clicks('#tel-release');
  await hear('release');
  await clicks('#tel-track3ABtn');
  await reset();
  rejectSave=true;
  await clicks('#tel-trackingList input');
  await page.evaluate(()=>saveQueue.catch(()=>{}));
  await page.waitForTimeout(350);
  assert.ok(!(await played()).some(e=>manifest.voices.track.includes(e.file)));
  rejectSave=false;
  await clicks('#tel-trackingList input:checked');
  await hear('untrack');
  await reset();
  await clicks('#tel-trackingList input');
  await hear('track');
  await clicks('#tel-trackingList input:checked');
  await hear('untrack');
  await clicks('#tel-doneTrackingBtn');
  badSnapshot=true;
  await clicks('#tel-syncDataBtn');
  await hear('syncFailed');
  badSnapshot=false;
  await clicks('#tel-syncDataBtn');
  await hear('sync');
  await clicks('#tel-rhine-return');
  await settle('mobius');
  await hear('returnDaily');
  console.log('PASS cancelled hold, V2 timing, lock, manual flip, release, sync and return');

  await reset();
  const hitArea=page.locator('#rhine-rotate-hit');
  await hitArea.hover();
  await page.mouse.down();
  await wait([manifest.sfx.ledger]);
  await settle('dna');
  await page.mouse.up();
  await hear('ledger');
  await reset();
  await clock.focus();
  await page.keyboard.down('Space');
  await hear('processing');
  await page.keyboard.up('Space');
  await settle('turbine');
  await reset();
  await clicks('#tel-rhine-return');
  await settle('dna');
  await hear('returnLedger');
  assert.equal((await played()).filter(e=>manifest.voices.ledger.includes(e.file)).length,1);
  await reset();
  await hitArea.hover();
  await page.mouse.down();
  await wait([manifest.sfx.returnHold]);
  await page.mouse.up();
  await page.waitForFunction(()=>events.every(e=>e.end));
  assert.equal(await page.locator('#rhine-shell').getAttribute('data-form'),'dna');
  assert.deepEqual((await played()).map(e=>e.file),[manifest.sfx.returnHold]);
  await reset();
  await page.mouse.down();
  await wait([manifest.sfx.returnHold]);
  await settle('mobius');
  await page.mouse.up();
  await hear('returnDaily');
  const back=await played();
  assert.equal(back.filter(e=>e.file===manifest.sfx.returnHold).length,1);
  assert.equal(back.filter(e=>manifest.voices.returnDaily.includes(e.file)).length,1);
  console.log('PASS ledger return hold, cancellation and single return announcement');
  await reset();
  await clicks('#exitButton');
  await hear('exit');
  assert.equal(exit,false);
  await page.waitForFunction(()=>events.every(e=>e.end));
  await page.waitForTimeout(150);
  assert.equal(exit,true);
  assert.ok((await played()).some(e=>e.file===manifest.sfx.exit));
  assert.deepEqual(errors,[]);
  console.log('PASS ledger hold, return and exit waits for sound completion');
}
(async()=>{
  const browser=await chromium.launch({channel:'msedge',headless:true,
    args:['--enable-unsafe-swiftshader','--autoplay-policy=no-user-gesture-required']});
  try { await check(browser); } finally { await browser.close(); }
})().catch(e=>{console.error(e);process.exitCode=1;});
