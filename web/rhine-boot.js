(() => {
  'use strict';
  const root = document.documentElement;
  if (!root.hasAttribute('data-startup')) return;
  const byId = id => document.getElementById(id);
  const screen = byId('boot-screen'), shell = byId('rhine-shell');
  const slot = byId('rhine-motif-slot'), caption = shell.querySelector('.daily-caption');
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  // Existing power track: relay at 1.55, first fin contact at 1.63.
  const aligned=1.55, releaseAt=aligned+.08, unfold=2.02, lock=3.65, duration=6;
  const reveal={
    title:[4.85,5.16], stats:[4.92,5.18], clock:[5.00,5.25],
    rail:[5.04,5.22], guides:[5.16,5.59], instruments:[5.31,5.76],
    controls:[5.47,5.82], console:[5.57,5.97]
  };
  const bootStyle=(key,value)=>root.style.setProperty('--boot-'+key,value);
  let scriptsReady = false, ready = false, failed = false, finished = false, skipped = reduce.matches;
  let watchdog;
  let start, grant, frame, timer, phase = '', sound = '';
  const css = (key,value) => screen.style.setProperty('--'+key,value);
  const blend = (t,a,b) => {
    const x = Math.min(1,Math.max(0,(t-a)/(b-a)));
    return x*x*(3-2*x);
  };
  function label(key, message) {
    if (phase===key) return;
    phase=key;
    root.dataset.startup=key;
    if (key==='deploy') window.dispatchEvent(new Event('rhine:boot-deploy'));
    byId('boot-phase').textContent=message;
  }
  function align() {
    const rect=slot.getBoundingClientRect();
    if (!rect.height) return;
    css('cx',rect.left+rect.width/2+'px');
    css('cy',rect.top+rect.height/2+'px');
    css('diameter',rect.height*.8+'px');
  }
  const resize = new ResizeObserver(align);
  function finish() {
    if (finished || !scriptsReady) return;
    finished=true;
    clearTimeout(watchdog);
    clearTimeout(timer);
    cancelAnimationFrame(frame);
    resize.disconnect();
    window.RhineAudio?.stopBootSounds();
    delete slot.dataset.bootClock;
    delete slot.dataset.bootGrant;
    // Don't start the usual page-change fades when cutting directly to Daily Archive.
    root.setAttribute('data-boot-cut','');
    delete root.dataset.startup;
    for (const key of ['model','brand',...Object.keys(reveal)]) root.style.removeProperty('--boot-'+key);
    screen.hidden=true;
    shell.inert=false;
    caption.hidden=false;
    window.removeEventListener('keydown',escape,true);
    screen.removeEventListener('click',skip);
    reduce.removeEventListener('change',preference);
    window.dispatchEvent(new CustomEvent('rhine:boot-end',{detail:{skipped}}));
    void shell.offsetWidth;
    root.removeAttribute('data-boot-cut');
  }
  function waitForArchive() {
    if (watchdog) return;
    label('waiting','ARCHIVE / LOCAL');
    screen.querySelector('.boot-power').style.opacity=0;
    css('dial',0);css('chrome',1);css('access',1);
    byId('boot-status').textContent=uiText('正在读取本地档案');
    watchdog ??= setTimeout(()=>{
      if (finished || ready || failed) return;
      const lang = root.lang.split('-')[0];
      byId('boot-status').textContent=({en:'Archive timed out',ja:'読み込みがタイムアウトしました'})[lang] || '档案读取超时';
      const retry = document.createElement('button');
      retry.type='button';
      retry.textContent=({en:'Reload',ja:'再読み込み'})[lang] || '重新加载';
      retry.style.pointerEvents='auto';
      retry.onclick=e=>{ e.stopPropagation(); location.reload(); };
      byId('boot-desc').replaceChildren(retry);
      retry.focus();
    }, 20000);
    byId('boot-desc').textContent='PERSONAL TERMINAL / 01';
    bootStyle('brand',1);
    bootStyle('model',1);
    window.RhineAudio?.stopBootSounds();
  }
  function skip() {
    if (finished) return;
    skipped=true;
    delete slot.dataset.bootClock;
    delete slot.dataset.bootGrant;
    cancelAnimationFrame(frame);
    window.RhineAudio?.stopBootSounds();
    if (ready || failed) finish(); else waitForArchive();
  }
  function escape(e) {
    if (e.key==='Escape') { e.preventDefault();e.stopImmediatePropagation();skip(); }
  }
  function preference(e) { if (e.matches) skip(); }
  function complete() {
    // At low frame rates the deadline can precede the first deployment frame.
    // Let visible cards finish independently once the terminal accepts input.
    if (!skipped && !failed && !document.hidden && phase!=='deploy') label('deploy','05 / DAILY ARCHIVE');
    finish();
  }
  function play(key,origin) {
    if (sound===key || root.dataset.audio!=='on' || !window.RhineAudio) return;
    sound=key;
    try { window.RhineAudio.playStartup(key,origin); }
    catch { /* Audio device failure must not block the terminal. */ }
  }
  function tick() {
    if (finished || skipped) return;
    const now=performance.now();
    let t=Math.max(0,(now-start)/1000);
    if (t>=lock && !ready) {
      waitForArchive();
      return;
    }
    if (t>=lock && grant===undefined) {
      grant=now;
      slot.dataset.bootGrant=String(grant);
      byId('boot-status').textContent='ACCESS GRANTED';
      byId('boot-desc').textContent='PERSONAL TERMINAL / 01';
      timer=setTimeout(complete,(duration-lock)*1000);
    }
    if (grant!==undefined) t=lock+(now-grant)/1000;
    if (t>=duration) {complete();return;}
    if (t<lock) play('power',start);
    else play('access',grant);
    if (t<.65) label('power','01 / POWER');
    else if (t<releaseAt) label('identify','02 / NODE IDENTIFICATION');
    else if (t<lock) label('assemble','03 / MOBIUS　·　240');
    else if (t<4.85) label('access','04 / LOCAL ACCESS');
    else label('deploy','05 / DAILY ARCHIVE');
    if (t<.9) {
      css('crop-x',50*(1-blend(t,.03,.34))+'%');
      css('crop-y',49.87*(1-blend(t,.28,.64))+'%');
    }
    screen.querySelector('.boot-power').style.opacity=1-blend(t,.63,.85);
    bootStyle('brand',blend(t,.61,.84));
    css('chrome',blend(t,.61,.84)*(1-blend(t,4.68,4.97)));
    css('dial',blend(t,.54,.84)*(1-blend(t,releaseAt,1.97)));
    const release=blend(t,releaseAt,1.88);
    css('mark',blend(t,.67,.89)*(1-release));
    css('mark-size',1-.36*release);
    css('ticks',.68*blend(t,1.1,1.39)*(1-blend(t,releaseAt,1.79)));
    css('datum',.38*blend(t,1.11,1.39)*(1-release));
    css('contact',t<aligned?0:1-release);
    if (t<2) {
      byId('boot-track').setAttribute('transform','rotate('+(-286+241*blend(t,.56,aligned))+')');
      byId('boot-inner').setAttribute('transform','rotate('+(215-260*blend(t,.72,aligned))+')');
    }
    css('access',blend(t,lock,3.89)*(1-blend(t,4.8,5.12)));
    bootStyle('model',blend(t,releaseAt,1.79));
    if (phase==='deploy') {
      for (const [key,[from,to]] of Object.entries(reveal)) bootStyle(key,blend(t,from,to));
    }
    frame=requestAnimationFrame(tick);
  }
  window.addEventListener('rhine:archive-ready',()=>{
    ready=true;
    if (skipped) finish();
    else if (phase==='waiting') frame=requestAnimationFrame(tick);
  },{once:true});
  window.addEventListener('rhine:archive-error',()=>{failed=true;finish();},{once:true});
  screen.addEventListener('click',skip);
  window.addEventListener('keydown',escape,true);
  reduce.addEventListener('change',preference);
  document.addEventListener('DOMContentLoaded',async()=>{
    scriptsReady=true;
    if (failed) {finish();return;}
    if (skipped) {skip();return;}
    resize.observe(slot);align();
    // Keep the visual clock independent of a slow preference response.
    if (window.rhinePrefsReady) {
      await Promise.race([window.rhinePrefsReady, new Promise(resolve=>setTimeout(resolve,200))]);
    }
    if (finished || skipped) return;
    if (root.dataset.audio==='on') {
      try {
        await Promise.race([window.RhineAudio.prepareStartup(), new Promise(resolve=>setTimeout(resolve,150))]);
      } catch { /* Start without sound. */ }
    }
    if (finished || skipped) return;
    start=performance.now();
    play('power',start);
    slot.dataset.bootClock=[start,unfold,lock,releaseAt].join(',');
    frame=requestAnimationFrame(tick);
  },{once:true});
})();
