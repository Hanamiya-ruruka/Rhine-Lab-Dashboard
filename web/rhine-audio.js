// All speech and its associated cues belong to one cancellable interaction.
// UI clicks are independent, but share mute, visibility and master volume.
(() => {
  'use strict';
  const root = document.documentElement;
  const cache = new Map();
  const last = new Map();
  let manifest, ctx, master, current;
  let volume = .32;
  let generation = 0;
  const clicks = new Set();
  let hostHidden = false;
  const enabled = () => !hostHidden && root.dataset.audio === 'on' && !document.hidden;

  function ensure() {
    if (!enabled()) return false;
    try {
      if (!ctx) {
        ctx = new (window.AudioContext || window.webkitAudioContext)();
        master = ctx.createGain();
        master.gain.value = volume;
        master.connect(ctx.destination);
      }
      if (ctx.state === 'suspended') ctx.resume().catch(() => {});
      return ctx.state !== 'closed';
    } catch { return false; }
  }

  async function read(url) {
    const response = await fetch('audio/' + url, {cache:'no-cache'});
    if (!response.ok) throw new Error('Audio HTTP ' + response.status);
    return response;
  }
  function catalog() {
    if (!manifest) manifest = read('voices.json').then(r => r.json()).then(data => ({
      voices:data?.voices || {}, actions:data?.actions || {}, sfx:data?.sfx || {}
    })).catch(() => {
      manifest = null;
      return null;
    });
    return manifest;
  }
  function load(file) {
    if (!file) return Promise.resolve(null);
    if (!cache.has(file)) {
      cache.set(file, read(file).then(r => r.arrayBuffer()).then(b => ctx.decodeAudioData(b))
        .catch(() => { cache.delete(file); return null; }));
    }
    return cache.get(file);
  }

  // Begin loading before the visual deadline, without queuing a spoken action.
  async function warm(voices, cues) {
    if (!ensure()) return;
    const m = await catalog();
    if (!m || !enabled()) return;
    await Promise.all([...voices.flatMap(k => m.voices[k]), ...cues.map(k => m.sfx[k])].map(load));
  }
  function prepareStartup() {
    return warm(['request','process','authorized'], ['power','grant']);
  }

  function stopSpeech() {
    generation++;
    const old = current;
    current = null;
    if (!old) return;
    if (old.pending && ctx.currentTime < old.pending.at) {
      // Interrupted during the cue. The user never heard the new choice.
      last.set(old.kind,old.pending.previous);
    }
    // Ramp down even on a busy wheel / counter. Retire future sources too.
    const now = ctx.currentTime;
    old.bus.gain.setValueAtTime(1,now);
    old.bus.gain.linearRampToValueAtTime(0, now + .012);
    for (const src of old.sources) src.stop(now + .012);
    // The context clock can pause before onended runs when hidden to tray.
    if (hostHidden || document.hidden || !old.sources.size) old.bus.disconnect();
    else setTimeout(() => old.bus.disconnect(), 40);
    old.cancel?.();
  }
  function begin(kind) {
    if (!ensure() || current?.kind === 'exit') return null;
    stopSpeech();
    const bus = ctx.createGain();
    bus.connect(master);
    current = {kind, bus, sources:new Set(), origin:performance.now()};
    return current;
  }

  // Only the current interaction may start a source, including after decode
  // or an autoplay delay. Clocked scenes follow the existing animation clock.
  async function play(session, file, at=0, options={}) {
    const buffer = await load(file);
    if (!buffer || session !== current || !enabled()) return;
    if (ctx.state !== 'running') await ctx.resume();
    if (session !== current || !enabled()) return;
    const elapsed = options.origin == null ? 0 : (performance.now()-options.origin)/1000;
    const offset = Math.max(0,elapsed-at);
    if (offset >= buffer.duration || (options.speech && offset > .12)) return;
    const start = ctx.currentTime + Math.max(0,at-elapsed);
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    const gain = ctx.createGain();
    gain.gain.value = options.volume ?? 1;
    if (options.duck != null) {
      // 5B: lower the effect bed by 4 dB under the voice.
      const t = start + Math.max(0,options.duck-offset);
      gain.gain.setValueAtTime(1, Math.max(start,t-.04));
      gain.gain.linearRampToValueAtTime(.631,t);
      if (options.power) {
        // Restore the assembly sound between the two opening lines.
        const from = start - offset;
        const cue = seconds => Math.max(t, from + seconds);
        gain.gain.setValueAtTime(.631,cue(1.49));
        gain.gain.linearRampToValueAtTime(1,cue(1.56));
        gain.gain.setValueAtTime(1,cue(1.9));
        gain.gain.linearRampToValueAtTime(.631,cue(1.96));
        gain.gain.setValueAtTime(.631,cue(3.34));
        gain.gain.linearRampToValueAtTime(1,cue(3.47));
      }
    }
    src.connect(gain);
    gain.connect(session.bus);
    session.sources.add(src);
    return new Promise(resolve => {
      src.onended = () => { session.sources.delete(src); src.disconnect(); gain.disconnect(); resolve(); };
      src.start(start, offset);
    });
  }
  function track(session, file, at, options) {
    return play(session, file, at, options).catch(() => {});
  }
  function pick(key, files) {
    if (!Array.isArray(files) || !files.length) return null;
    const pool = files.length > 1 ? files.filter(f => f !== last.get(key)) : files;
    return pool[Math.floor(Math.random()*pool.length)];
  }
  async function action(session, key, {delay, confirmed}) {
    const m = await catalog();
    if (!m || current !== session || !m.voices[key]) return;
    const spec = m.actions[key];
    const file = pick(key, m.voices[key]);
    const cue = m.sfx[spec?.cue];
    const [buffer] = await Promise.all([load(file),load(cue)]);
    // Count taps are tactile. Only the spoken result needs to wait for disk.
    const tap = key === 'count';
    if (!tap && confirmed && !await confirmed) return;
    if (current !== session || !enabled()) return;
    const lag = delay ?? spec?.delay ?? 0;
    const origin = performance.now();
    const endCue = key === 'exit';
    const sound = track(session, cue, endCue ? Math.max(0,(buffer?.duration || 0)-.364) : 0,
      {origin,duck:endCue ? null : lag,volume:endCue ? .73 : 1});
    if (tap && confirmed && !await confirmed) return;
    if (current !== session || !enabled()) return;
    const remaining = Math.max(0,lag-(performance.now()-origin)/1000);
    const spoken = track(session,file,remaining,{speech:true});
    if (buffer) {
      session.pending = {at:ctx.currentTime+remaining, previous:last.get(key)};
      last.set(key,file);
    }
    await Promise.all([sound,spoken]);
  }
  function voice(key, options = {}) {
    if (root.hasAttribute('data-startup') || root.hasAttribute('data-intercept')) return;
    const session = begin(key);
    if (!session) return;
    const done = action(session,key,options).catch(() => {});
    if (key !== 'exit') return done;
    // A muted, suspended or missing audio device must never hold the host open.
    return new Promise(resolve => {
      const timeout = setTimeout(finish,2800);
      function finish() {
        clearTimeout(timeout);
        session.cancel = null;
        if (current === session) stopSpeech();
        resolve();
      }
      session.cancel = finish;
      done.then(finish);
    });
  }

  // A receipt belongs to its initiating action. A later gesture, mute or
  // navigation invalidates it without touching the underlying save/request.
  function receipt() {
    const ticket = ++generation;
    const audible = enabled();
    return key => {
      if (audible && ticket === generation) window.RhineAudio.voice(key);
    };
  }

  function playStartup(key, origin) {
    const s = begin('boot');
    if (!s) return;
    catalog().then(m => {
      if (!m || s !== current || !root.hasAttribute('data-startup')) return;
      const power = key === 'power';
      track(s,m.sfx[power ? 'power' : 'grant'],0,{origin,power,duck:power ? .14 : .26});
      const lines = power ? [['request',.105],['process',1.875]] : [['authorized',.165]];
      for (const [line,at] of lines) track(s,m.voices[line]?.[0],at,{origin,speech:true});
    });
  }
  function stopBootSounds() {
    if (current?.kind === 'boot') stopSpeech();
  }

  function hold(target) {
    const s = begin(target);
    if (!s) return;
    if (target === 'turbine') {
      warm(['processing','archive','number','zeroThree'],['impact','locator']);
    } else if (target === 'dna') warm(['ledger'],['ledger','returnHold']);
    catalog().then(m => {
      if (!m || s !== current) return;
      const origin = s.origin;
      if (target === 'turbine') {
        track(s,m.sfx.intercept,0,{origin});
        track(s,m.voices.denied?.[0],.414,{origin,speech:true});
      } else if (target === 'dna') {
        track(s,m.sfx.ledger,0,{origin,duck:2.28});
      } else if (target === 'mobius') {
        track(s,m.sfx.returnHold,0,{origin,volume:1.35});
      }
    });
  }
  function cancelHold(target) {
    if (current?.kind === target && !current.committed) stopSpeech();
  }
  function commitAccess() {
    const s = current;
    if (s?.kind !== 'turbine') return;
    s.committed = true;
    const origin = performance.now();
    // V2 is split at the successful 1.8 s gesture. Nothing after the cut
    // can be scheduled by an aborted hold.
    catalog().then(m => {
      if (!m || s !== current) return;
      track(s,m.voices.processing?.[0],-.03,{origin});
      track(s,m.sfx.impact,.457,{origin});
      track(s,m.sfx.locator,.702,{origin});
      for (const [key,at] of [['archive',1.726],['number',4.878],['zeroThree',6.104]]) {
        track(s,m.voices[key]?.[0],at,{origin,speech:true});
      }
    });
  }
  function transition(target) {
    if (current?.kind !== target) stopSpeech();
    else current.committed = true;
  }
  function enter(form, from, flat) {
    if (form === from) { stopSpeech(); return; }
    if (form === 'turbine') {
      // Flat navigation skips the denial and override.
      if (flat) voice('archive');
    } else if (form === 'mobius') voice('returnDaily');
    else if (from === 'turbine') voice('returnLedger');
    else if (current?.kind === 'dna') {
      const s = current;
      catalog().then(m => {
        if (!m || s !== current) return;
        const file = pick('ledger',m.voices.ledger);
        last.set('ledger',file);
        track(s,file,Math.max(0,2.262-(performance.now()-s.origin)/1000));
      });
    } else if (flat) voice('ledger',{delay:.2});
  }

  let click;
  async function sfx(key, volume=1) {
    if (!ensure() || current?.kind === 'exit') return;
    const token = click = {};
    const m = await catalog();
    if (!m || click !== token) return;
    if (!m.sfx?.[key]) return;
    if (ctx.state === 'suspended') {
      try { await ctx.resume(); } catch { return; }
    }
    const buf = await load(m.sfx[key]);
    if (!buf || click !== token || !enabled() || ctx.state !== 'running') return;
    const src = ctx.createBufferSource(), gain = ctx.createGain();
    src.buffer = buf;
    src.connect(gain);
    gain.gain.value = volume;
    gain.connect(master);
    clicks.add(src);
    src.onended = () => { clicks.delete(src); src.disconnect(); gain.disconnect(); };
    src.start();
  }
  function silence() {
    stopSpeech();
    for (const src of clicks) src.stop();
    clicks.clear();
    click = null;
  }
  function setEnabled(on) {
    root.dataset.audio = on ? 'on' : 'off';
    if (!on) silence();
    else if (!root.hasAttribute('data-startup')) warm([],['uiClick','uiToggle']);
  }
  function setVolume(v) {
    if (!Number.isFinite(v)) return;
    volume = Math.max(0,Math.min(1,v));
    if (master) master.gain.value = volume;
  }
  window.RhineAudio = {
    voice, receipt, sfx, stopSpeech, hold, cancelHold, commitAccess, transition, enter,
    playStartup, prepareStartup, stopBootSounds, setEnabled, setVolume,
    isRunning: () => ctx?.state === 'running'
  };
  window.addEventListener('rhine:audio', e => setEnabled(e.detail?.on));
  document.addEventListener('visibilitychange', () => { if (document.hidden) silence(); });
  window.chrome?.webview?.addEventListener?.('message', event => {
    if (event.data === 'rhine:hidden') { hostHidden = true; silence(); ctx?.suspend().catch(()=>{}); }
    if (event.data === 'rhine:shown') hostHidden = false;
  });
  window.addEventListener('pagehide', silence);
  window.addEventListener('rhine:boot-end', () => warm(['open','daily'],['open','daily']));

  document.addEventListener('click', e => {
    const el = e.target.closest?.('button:not(:disabled), input[type="checkbox"]');
    if (!el || el.closest('#boot-screen,#time-access,#rhine-rotate-hit,#exitButton,.orbit-node,' +
      '#specimenLaunchBtn,#specimenCloseBtn,#specDailyBtn,#specWeeklyBtn,#specTopupBtn,[data-step],.spec-pity-toggle,' +
      '#led-submit,[data-row],[data-txid],[data-jump],#led-rhine-return,#tel-rhine-return,#tel-syncDataBtn,' +
      '#tel-flip,#tel-release,.time-entry,#tel-trackDetailBtn,#tel-trackingList,#tel-clearTrackingBtn')) return;
    if (el.matches('button.danger,button.fault-btn')) sfx('uiAlert',1.6);
    else if (el.matches('button[type="submit"],#closeSettings,#tel-doneTrackingBtn')) sfx('uiConfirm',1.7);
    else if (el.matches('.filter-tabs button,.period-pills button,.cat-tabs button,.subtag-chips button,#audioToggle,input[type="checkbox"]')) sfx('uiToggle',1.5);
    else sfx('uiClick',1.5);
  },true);
})();
