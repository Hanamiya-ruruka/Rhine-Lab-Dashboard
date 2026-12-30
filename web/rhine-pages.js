'use strict';

// Animate only the visible rows at panel entry, never on a data refresh.
function revealArchiveCards(list, delay = 90) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return [];
  const {top, bottom} = list.getBoundingClientRect();
  const visible = [...list.children].filter(row => {
    if (!row.matches('.orbit-node,.game-item') || row.hidden) return false;
    const rect = row.getBoundingClientRect();
    return rect.bottom > top && rect.top < bottom;
  });
  const stagger = Math.min(105, 550 / Math.max(1, visible.length - 1));
  // Use the current frame as the origin even when the next WebGL frame is late.
  const start = document.timeline.currentTime;
  return visible.map((row, i) => {
    const animation = row.animate([
      { opacity: 0, clipPath: 'inset(0 100% 0 0)' },
      { opacity: 1, clipPath: 'inset(0 0% 0 0)' }
    ], {
      delay: delay + i * stagger, duration: 290, fill: 'backwards',
      easing: 'cubic-bezier(.22,.68,.25,1)'
    });
    if (start != null) animation.startTime = start;
    return animation;
  });
}

(() => {
  const shell = document.getElementById('rhine-shell');
  const backdrop = document.getElementById('rhine-backdrop');
  const slot = document.getElementById('rhine-motif-slot');
  const dailyChrome = shell.querySelectorAll(
    ':scope > :is(.hud-tl, .hud-tr, .left-rail, .archive-inline, .hud-bl, .hud-br, .specimen-panel)'
  );
  const pages = {
    mobius: document.getElementById('ui-daily'),
    turbine: document.getElementById('ui-timed'),
    dna: document.getElementById('ui-ledger'),
  };
  const motif = window.RhineMotif ??= {};
  const dailyCards = document.getElementById('orbitNodes');
  window.addEventListener('rhine:boot-deploy', () => {
    updateVisibleClock();
    const entry = revealArchiveCards(dailyCards, 215);
    window.addEventListener('rhine:boot-end', event => {
      if (event.detail?.skipped) entry.forEach(anim => anim.cancel());
    }, {once:true});
  }, {once:true});
  const fadeOutMs = 300;
  const revealDelayMs = 1140;
  let activeForm = 'mobius';
  shell.dataset.form = activeForm;
  shell.toggleAttribute('data-shared-stage', true);
  let outgoingForm = activeForm;
  let revealAt = 0;
  let revealTimer;
  let fadeOutTimer;

  const clockNodes = {
    mobius: ['hudClockHM', 'hudClockSec'],
    turbine: ['tel-clockHM', 'tel-clockSec', 'tel-clockDate'],
    dna: ['hudClockHM', 'hudClockSec', 'ledgerClockDate'],
  };
  const padded = value => String(value).padStart(2, '0');
  function updateVisibleClock(form = activeForm) {
    if (document.hidden) return;
    if (!form) {
      if (!shell.hasAttribute('data-shared-stage')) return;
      form = outgoingForm;
    }
    if (form !== 'turbine' && shell.hasAttribute('data-clock-frozen')) return;
    const now = new Date();
    const values = [
      padded(now.getHours()) + ':' + padded(now.getMinutes()),
      padded(now.getSeconds()),
      now.getFullYear() + '.' + padded(now.getMonth() + 1) + '.' + padded(now.getDate()),
    ];
    clockNodes[form].forEach((id, index) => {
      const node = document.getElementById(id);
      if (node && node.textContent !== values[index]) node.textContent = values[index];
    });
  }
  updateVisibleClock();
  window.addEventListener('rhine:boot-end',()=>updateVisibleClock(),{once:true});
  document.getElementById('time-access').addEventListener('clock-resume', () => updateVisibleClock());
  setInterval(updateVisibleClock, 1000);
  document.addEventListener('visibilitychange', () => updateVisibleClock());

  function setDailyVisible(visible) {
    shell.toggleAttribute('data-daily-off', !visible);
    for (const element of dailyChrome) {
      element.inert = !visible && !(shell.hasAttribute('data-shared-stage') && element.matches('.hud-tl,.hud-tr'));
    }
    shell.querySelector('.telemetry-vertical').inert = !visible;
  }

  function setDailyDormant(dormant) {
    pages.mobius.toggleAttribute('data-dormant', dormant);
    shell.toggleAttribute('data-daily-dormant', dormant);
  }

  function syncPage() {
    const form = motif?.form() ?? 'mobius';
    if (activeForm === form) return;
    if (performance.now() < revealAt) return;
    // A cancelled morph can finish without changing form. On a running morph,
    // wait for the renderer to report the new form before revealing anything.
    if (slot.hasAttribute('data-rhine-rotating') && form === outgoingForm) return;

    setDailyVisible(form === 'mobius');
    if (form === 'mobius') setDailyDormant(false);
    document.getElementById('stageCenter').scrollTop = 0;
    backdrop.toggleAttribute('data-dark', form === 'turbine');
    shell.dataset.form = form;
    document.getElementById('brandTitle').firstChild.nodeValue = form === 'dna' ? 'Game Ledger' : 'Daily Archive';
    document.getElementById('terminalPage').textContent = form === 'dna' ? '02' : '01';
    updateVisibleClock(form);
    if (form === 'turbine') {
      const back = document.getElementById('tel-rhine-return');
      back.dataset.origin = outgoingForm === 'dna' ? 'dna' : 'mobius';
      back.textContent = outgoingForm === 'dna' ? uiText('← 返回账本') : uiText('← 返回日常');
    }
    pages[form].inert = false;
    pages[form].setAttribute('data-visible', '');
    pages[form].dispatchEvent(new Event('rhine-page-shown'));
    activeForm = form;
    if (form === 'mobius') revealArchiveCards(dailyCards);
    window.RhineAudio?.enter(form, outgoingForm, motif?.flat);
  }

  function onRotation() {
    if (!slot.hasAttribute('data-rhine-rotating')) {
      shell.toggleAttribute('data-shared-stage', motif?.form() !== 'turbine');
      setDailyVisible(motif?.form()==='mobius');
      delete shell.dataset.morphFrom;
      delete shell.dataset.morphTarget;
      backdrop.toggleAttribute('data-dark', motif?.form() === 'turbine');
      syncPage();
      if (activeForm === 'turbine' && document.activeElement === document.body)
        document.getElementById('tel-rhine-return').focus({preventScroll:true});
      else if (outgoingForm === 'turbine' && document.activeElement === document.body)
        document.getElementById('time-access').focus({preventScroll:true});
      return;
    }
    clearTimeout(revealTimer);
    clearTimeout(fadeOutTimer);
    if (activeForm) {
      outgoingForm = activeForm;
      pages[activeForm].inert = true;
      pages[activeForm].removeAttribute('data-visible');
      pages[activeForm].dispatchEvent(new Event('rhine-page-hidden'));
    }
    const targetForm = slot.dataset.rhineTarget || '';
    window.RhineAudio?.transition(targetForm);
    backdrop.toggleAttribute('data-dark', targetForm === 'turbine');
    shell.toggleAttribute('data-shared-stage', targetForm !== 'turbine');
    shell.dataset.morphFrom = outgoingForm || '';
    shell.dataset.morphTarget = targetForm;
    shell.dataset.form = 'morph';
    activeForm = null;
    setDailyVisible(false);
    revealAt = performance.now() + revealDelayMs;
    fadeOutTimer = setTimeout(() => setDailyDormant(true), fadeOutMs);
    revealTimer = setTimeout(syncPage, revealDelayMs + 1);
  }

  // The attribute marks the start. The event can arrive earlier or later than
  // the reveal window depending on when the renderer crosses the midpoint.
  new MutationObserver(onRotation).observe(slot, {
    attributes: true,
    attributeFilter: ['data-rhine-rotating'],
  });
  slot.addEventListener('rhine-form-change', syncPage);

  // Retain the current document, open editors and data subscriptions on GPU loss.
  function enableFlatPages() {
    if (motif.flat) return;
    let form = activeForm || slot.dataset.rhineTarget || outgoingForm;
    clearTimeout(fadeOutTimer);
    clearTimeout(revealTimer);
    revealAt = 0;
    slot.removeAttribute('data-rhine-rotating');
    shell.dataset.renderer = 'flat';
    slot.dataset.rhine3d = 'fallback';
    for (const key of Object.keys(motif)) if (key!=='mount') delete motif[key];
    motif.flat = true;
    motif.form = ()=>form;
    motif.previewLedger = motif.setIntercept = ()=>{};
    motif.rotate = target=>{
      if (!Object.hasOwn(pages,target) || target===form) return null;
      outgoingForm = form;
      window.RhineAudio?.transition(target);
      pages[form].inert = true;
      pages[form].removeAttribute('data-visible');
      pages[form].dispatchEvent(new Event('rhine-page-hidden'));
      form = target;
      setDailyDormant(form!=='mobius');
      onRotation();
      slot.dispatchEvent(new Event('rhine-form-change'));
      pages[form].querySelector('button[data-jump],#tel-rhine-return,#led-rhine-return')?.focus({preventScroll:true});
      return form;
    };
    for (const button of shell.querySelectorAll('[data-jump]')) {
      button.onclick=()=>motif.rotate(button.dataset.jump);
    }
    document.getElementById('tel-holdHint').textContent=uiText('选择游戏查看时长分析');
    document.getElementById('tel-turnSurface').hidden=true;
    setDailyDormant(form!=='mobius');
    onRotation();
  }
  slot.addEventListener('rhine-renderer-lost', enableFlatPages);
  if (!motif?.canvas) enableFlatPages();
})();

// The timed page reads the same hosted playtime snapshot as telemetry.
(() => {
  const timed = document.getElementById('ui-timed');
  const byId = (id) => timed.querySelector(`#tel-${id}`);
  const TRACK_LIMIT = 7;
  const LOG_LIMIT = 30;
  const TRACK_KEY = 'rhine.timed.tracked.v1';
  const trackedIds = new Set();
  function restoreTracking() {
    if (!state) return;
    try {
      const saved = state.trackedIds ?? JSON.parse(localStorage.getItem(TRACK_KEY) || '[]');
      if (Array.isArray(saved)) for (const id of saved) if (typeof id === 'string') trackedIds.add(id);
    } catch (error) { /* 坏数据忽略 */ }
    if (!state.trackedIds) persistTracking();
  }
  function persistTracking(feedback) {
    if (!state || JSON.stringify(state.trackedIds) === JSON.stringify([...trackedIds])) return;
    state.trackedIds = [...trackedIds];
    saveWithFeedback(feedback);
  }
  if (state) restoreTracking();
  else window.addEventListener('rhine:archive-ready', () => { restoreTracking(); renderAll(); }, {once:true});
  const trackCategoryOf = (id) => id.split(':')[0];
  const countTrackedIn = (category) =>
    [...trackedIds].filter((id) => trackCategoryOf(id) === category).length;
  let games = [];
  const ringGames = { outer: [], inner: [] };
  const motif = window.RhineMotif;
  let logs = [];
  let readFailed = false;
  function updateInstrument() {
    timed.classList.toggle('fault', readFailed);
    byId('warningPlaque').textContent = readFailed ? uiText('读取失败 · 点击同步重试') : uiText('快照已载入');
    if (readFailed) byId('syncDataBtn').textContent = uiText('重试同步');
    motif?.setTimeFault?.(readFailed);
    byId('activeFocusReadout').textContent = readFailed ? uiText('SYNC FAILED   /   快照读取失败') : focusLabel;
  }
  let playtimeSignature = null;
  let syncInFlight = false;

  function activityTime(ms) {
    if (ms === 0) return uiText('0 分钟');
    if (ms < 60000) return uiText('<1 分钟');
    const minutes = Math.round(ms / 60000);
    return minutes < 60 ? minutes+uiText(' 分钟') :
      Math.floor(minutes/60)+uiText(' 时 ')+String(minutes%60).padStart(2,'0')+uiText(' 分');
  }

  function readActivity(activity, game) {
    const p = activity?.byGame?.[game];
    const key = activity?.dayKey;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(key) || !Number.isFinite(Date.parse(key)) ||
        !Array.isArray(p?.dailyMs) || p.dailyMs.length !== 30 ||
        ![...p.dailyMs,p.lastMs,p.longestMs].every(n=>Number.isSafeInteger(n) && n>=0) ||
        !Number.isSafeInteger(p.knownSessions) || p.knownSessions < 1 ||
        !Number.isSafeInteger(p.knownMs) || p.knownMs < p.longestMs || p.lastMs > p.longestMs ||
        typeof p.lastEnd !== 'string' || !Number.isFinite(Date.parse(p.lastEnd))) return null;
    const daily = p.dailyMs;
    const sum = days=>daily.slice(-days).reduce((a,b)=>a+b,0);
    const windows = [1,7,30].map(days=>activityTime(sum(days)));
    const active = daily.filter(n=>n>0).length;
    const partial = !!p.partial;
    const summary = (partial?uiText('部分记录，'):'')+key+uiText(' 当日 ')+windows[0]+uiText('，近 7 日 ')+windows[1]+
      uiText('，近 30 日 ')+windows[2]+uiText('，活跃 ')+active+uiText(' 天');
    return {key, daily, windows, active, partial, summary, last:p.lastMs, longest:p.longestMs,
      lastEnd:p.lastEnd, sessions:p.knownSessions, minutes:p.knownMs/60000};
  }

  async function syncPlaytime(manual = false) {
    if (syncInFlight) return;
    const announce = manual ? window.RhineAudio?.receipt() : null;
    syncInFlight = true;
    const syncButton = byId('syncDataBtn');
    syncButton.disabled = true;
    syncButton.textContent = uiText('同步中…');
    try {
      const response = await fetch(`data/playtime.json?_=${Date.now()}`, { cache: 'no-store' });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const data = await response.json();
      const solo = data.steam?.solo ?? data['3A_SOLO'];
      const live = data.tracked ?? data.steam?.live;
      if (data.ok === false) throw new Error('Snapshot unavailable');
      if (!Array.isArray(solo) && !Array.isArray(live)) throw new Error('Missing playtime records');
      games = [
        ['3A', solo, 'STEAM_RECORD'],
        ['LIVE', live, data.tracked ? 'LOCAL_TRACK' : 'STEAM_RECORD'],
      ].flatMap(([category, records, source]) => (Array.isArray(records) ? records : [])
        .filter(record => record && (record.name || record.game) &&
          Number.isFinite(record.hours) && record.hours >= 0)
        .map(record => ({
          ...record,
          id: `${category}:${record.appid ?? record.name ?? record.game}`,
          title: record.name ?? record.game,
          titleEn: record.nameEn ?? '',
          category,
          source,
          activity: source === 'LOCAL_TRACK' ? readActivity(data.activity, record.game) : null,
        })));
      // A missing source or an incomplete Steam scan is not an untrack request.
      const generatedAt = typeof data.generatedAt === 'string' ? Date.parse(data.generatedAt) : NaN;
      const updated = Number.isFinite(generatedAt) ? new Date(generatedAt).toLocaleString(RhineI18n.locale, {
        timeZone: 'Asia/Tokyo', hour12: false,
      }) + ' JST' : uiText('生成时间未知');
      const stale = Number.isFinite(generatedAt) && Date.now() - generatedAt > 180000;
      const recovered = readFailed;
      readFailed = false;
      if (recovered) writeAuditLogs([{time:getTimestamp(), text:uiText('时长快照已恢复'), code:'[RESTORED]'}]);
      byId('playtimeStatus').textContent = updated + (stale ? uiText(' · 快照较旧') : '');
      renderAll();
      announce?.('sync');
      // 外部 watcher 每分钟回报一次：数据变动时记审计日志；手动点 SYNC 无论是否变化都给明确回执
      const signature = games.map(game => `${game.id}:${game.hours}`).join('|');
      if (signature !== playtimeSignature) {
        const first = playtimeSignature === null;
        playtimeSignature = signature;
        writeAuditLogs([{
          time: getTimestamp(),
          text: RhineI18n.japanese ? (first ? "読み込み完了 · " : "プレイ時間を更新 · ") + games.length + "件" : RhineI18n.english ? (first ? "Snapshot loaded · " : "Updated · ") + games.length + " records" : first ? `遥测同步完成 · ${games.length} 条记录` : `时长回报更新 · ${games.length} 条记录`,
          code: first ? '[SYNC OK]' : '[REPORT]',
        }]);
      } else if (manual) {
        writeAuditLogs([{
          time: getTimestamp(),
          text: RhineI18n.japanese ? `同期完了 · ${games.length}件（変更なし）` : RhineI18n.english ? "Synced · No changes" : `手动同步完成 · ${games.length} 条记录（无新变化）`,
          code: '[SYNC OK]',
        }]);
      }
    } catch {
      announce?.('syncFailed');
      readFailed = true;
      byId('playtimeStatus').textContent = playtimeSignature === null ? uiText('暂无可用快照') : uiText('保留上次成功读取的时长');
      writeAuditLogs([{ time: getTimestamp(), text: uiText('遥测快照读取失败'), code: '[SYNC FAIL]', crit: true }]);
    } finally {
      syncButton.disabled = false;
      syncButton.textContent = uiText('同步时长');
      updateInstrument();
      syncInFlight = false;
    }
  }

  let selectedGameId = null;
  let turn = 0, drag = null;
  const surface = byId('turnSurface');
  const inspector = byId('inspector');
  function showTurn(value, manual = true) {
    if (manual && value !== turn && value % 2) window.RhineAudio?.voice('analysis');
    turn = value;
    motif?.setArchiveTurn?.(turn);
    byId('flip').textContent = turn % 2 ? uiText('翻至正面') : uiText('翻至分析');
  }
  let fromCatalog = false;
  function lockGame(id, viaCatalog = false) {
    const refresh = fromCatalog || viaCatalog;
    fromCatalog = viaCatalog;
    drag = null;
    surface.hidden = true;
    selectedGameId = id;
    timed.toggleAttribute('data-locked',!!id);
    inspector.hidden = !id;
    byId('holdHint').hidden = !!id;
    byId('release').firstChild.textContent = fromCatalog ? uiText('返回检索 ') : uiText('解锁 ');
    if (refresh) renderIndexes(games.reduce((sum,g)=>sum+g.hours,0));
    showTurn(id ? 1 : 0, false);
    if (id) window.RhineAudio?.voice('lock');
    highlightGame(null);
    if (id && !guide.clientWidth) document.getElementById('stageCenter').scrollTop = 0;
  }
  function releaseGame() {
    if (!selectedGameId) return;
    window.RhineAudio?.voice('release');
    motif?.releaseArchiveCard?.();
    const back = fromCatalog;
    if (!back) timed.querySelector('.time-entry[aria-pressed=true]')?.focus({preventScroll:true});
    lockGame(null);
    if (back) openCatalog();
  }
  byId('flip').addEventListener('click',()=>showTurn(turn % 2 ? turn-1 : turn+1));
  byId('release').addEventListener('click',releaseGame);
  byId('showDetail').addEventListener('click',()=>openDetail(selectedGameId));
  document.addEventListener('keydown',event=>{
    if (event.isComposing || event.keyCode===229) return;
    if (motif.flat && ['ArrowLeft','ArrowRight'].includes(event.key)) return;
    if (!selectedGameId || timed.inert || catalog.open || timed.querySelector('.modal-overlay.open') ||
        event.altKey || event.ctrlKey || event.metaKey || event.repeat || drag) return;
    if (event.key === 'Escape') releaseGame();
    else if (event.key === 'ArrowLeft' || event.key === 'ArrowRight')
      showTurn(turn + (event.key === 'ArrowRight' ? 1 : -1));
    else return;
    event.preventDefault();
    event.stopPropagation();
  });
  surface.addEventListener('pointerdown',event=>{
    if (!event.isPrimary || event.button !== 0 || !selectedGameId) return;
    byId('flip').focus({preventScroll:true});
    surface.setPointerCapture(event.pointerId);
    drag = {pointer:event.pointerId,x:event.clientX,span:Math.max(130,surface.clientWidth*0.72),distance:0};
  });
  surface.addEventListener('pointermove',event=>{
    if (drag?.pointer !== event.pointerId) return;
    drag.distance = event.clientX-drag.x;
    if (Math.abs(drag.distance)>4)
      motif.setArchiveTurn?.(turn+Math.max(-1,Math.min(1,drag.distance/drag.span)),true);
  });
  function finishDrag(event) {
    if (drag?.pointer !== event.pointerId) return;
    const {distance,span} = drag;
    drag = null;
    if (event.type !== 'pointerup') showTurn(turn);
    else if (Math.abs(distance)<=4) showTurn(turn % 2 ? turn-1 : turn+1);
    else showTurn(turn + (Math.abs(distance)>=span*0.4 ? Math.sign(distance) : 0));
  }
  for (const name of ['pointerup','pointercancel','lostpointercapture']) surface.addEventListener(name,finishDrag);
  let focusLabel = '';
  const hours = n => n.toLocaleString(RhineI18n.locale, {minimumFractionDigits:2, maximumFractionDigits:2});
  const itemOf = el => el instanceof Element && el.closest('.time-banks [data-game-id]');
  function durationText(game) {
    const sessions = game.activity?.sessions ?? game.sessions;
    if (Number.isFinite(sessions) && sessions>0) {
      const average = (game.activity?.minutes ?? game.hours*60)/sessions;
      return RhineI18n.count(sessions,'场')+(RhineI18n.japanese?'  /  平均 ':RhineI18n.english?'  /  avg. ':'  /  场均 ')+(average>0 && average<1 ? '<1' : Math.round(average))+uiText(' 分钟');
    }
    const m = Math.round(game.hours*60);
    return Math.floor(m/1440)+uiText(' 天 ')+Math.floor(m/60)%24+uiText(' 小时 ')+m%60+uiText(' 分钟');
  }
  function highlightGame(id) {
    const focus = detailEl().classList.contains('open') ? detailGameId : (selectedGameId || id);
    const current = games.find(g => g.id === focus);
    const role = current?.category === '3A' ? 'outer' : 'inner';
    const entries = ringGames[role];
    const index = entries.findIndex(game => game.id === current?.id);
    let heroMeta = null;
    if (current && index >= 0) {
      const peers = games.filter(g => g.category === current.category).sort((a, b) => b.hours - a.hours);
      const peerTotal = peers.reduce((sum, g) => sum + g.hours, 0);
      const rank = Math.max(1, peers.findIndex(g => g.id === current.id) + 1);
      const bank = current.category === '3A' ? 'A' : 'B';
      const total = games.reduce((sum,g)=>sum+g.hours,0);
      heroMeta = {
        id: current.id,
        bank,
        sectorLabel: bank === 'A' ? '3A SINGLE' : 'LIVE OPS',
        code: `${bank}-${String(rank).padStart(2, '0')}`,
        rank,
        totalInBank: peers.length,
        title: current.title,
        titleEn: current.titleEn || '',
        hours: current.hours,
        hoursText: hours(current.hours),
        totalShare: total>0 ? current.hours/total*100 : 0,
        durationText: durationText(current),
        activity: current.activity,
        share: peerTotal > 0 ? (current.hours / peerTotal) * 100 : 0,
        source: current.source === 'STEAM_RECORD' ? 'STEAM' : 'LOCAL',
        appid: current.appid || null,
        sessions: Number.isFinite(current.sessions) ? current.sessions : null,
      };
    }
    motif?.highlightTurbineSector?.(index >= 0 ? role : null, index, entries.length, heroMeta);
    for (const el of timed.querySelectorAll('.time-banks [data-game-id]')) {
      el.classList.toggle('lit', current?.id === el.dataset.gameId);
      if (el.classList.contains('time-entry'))
        el.setAttribute('aria-pressed', String(selectedGameId === el.dataset.gameId));
    }
    const summary = selectedGameId && heroMeta ?
      RhineI18n.japanese ? [heroMeta.title, heroMeta.hoursText+"時間", "グループ内"+heroMeta.rank+"位", heroMeta.durationText, heroMeta.activity?.summary].filter(Boolean).join("、") :
      RhineI18n.english ? [heroMeta.title, heroMeta.hoursText+' h', 'Rank '+heroMeta.rank, heroMeta.durationText, heroMeta.activity?.summary].filter(Boolean).join(', ') : `${heroMeta.title}，${heroMeta.hoursText} 小时，组内第 ${heroMeta.rank} 名，组内占比 ${heroMeta.share.toFixed(1)}%，总时长占比 ${heroMeta.totalShare.toFixed(1)}%，${heroMeta.durationText}` + (heroMeta.activity ? '，'+heroMeta.activity.summary : '') : '';
    if (byId('analysisSummary').textContent !== summary) byId('analysisSummary').textContent = summary;
    const markers = timed.querySelectorAll('.column-guide span');
    markers[0].classList.toggle('active', current?.category === '3A');
    markers[1].classList.toggle('active', current?.category === 'LIVE');
    focusLabel = current
      ? (current.category === '3A' ? 'A' : 'B') + '   /   ' + current.title + '   ·   ' + hours(current.hours) + ' h'
      : motif.flat ? uiText('平面模式　/　时长档案') : 'ARCHIVE ARRAY     /     5 × 48';
    if (!readFailed) byId('activeFocusReadout').textContent = focusLabel;
  }
  // A sheet can close directly over a different game. Wait for actual pointer motion.
  let hoveredRow = null;
  timed.addEventListener('pointermove', e => {
    const row = itemOf(e.target);
    if (row === hoveredRow || selectedGameId) return;
    hoveredRow = row;
    highlightGame(row?.dataset.gameId);
  });
  timed.addEventListener('focusin', e => {
    const row = itemOf(e.target);
    if (!selectedGameId && row && e.target.matches(':focus-visible')) highlightGame(row.dataset.gameId);
  });
  for (const event of ['pointerout','focusout']) timed.addEventListener(event, e => {
    if (itemOf(e.target) && !itemOf(e.relatedTarget)) {
      hoveredRow = null;
      if (!selectedGameId) highlightGame(null);
    }
  });
  const archiveSlot = document.getElementById('rhine-motif-slot');
  const leader = byId('leader');
  const [wire, terminal, address] = leader.children;
  let lastLink = '';
  const guide = timed.querySelector('.column-guide');
  new ResizeObserver(([entry])=>motif?.setArchiveAperture?.(entry.contentRect.width)).observe(guide);
  archiveSlot.addEventListener('rhine-form-change', () => {
    leader.removeAttribute('data-linked');
    hoveredRow = null;
    if (catalog.open) catalog.close();
    lockGame(null);
  });
  archiveSlot.addEventListener('rhine-archive-projection', ({detail:edge}) => {
    if (!drag) {
      const box = edge?.bounds;
      surface.hidden = !box || !selectedGameId || edge.id !== selectedGameId || timed.inert || inspector.inert;
      if (!surface.hidden) {
        const root = timed.getBoundingClientRect();
        surface.style.left = box.left-root.left+'px';
        surface.style.top = box.top-root.top+'px';
        surface.style.width = box.right-box.left+'px';
        surface.style.height = box.bottom-box.top+'px';
      }
    }
    const row = edge && timed.querySelector('.time-entry.lit');
    if (!row || row.dataset.gameId !== edge.id || !guide.clientWidth || timed.inert || row.closest('[inert]')) {
      leader.removeAttribute('data-linked');
      return;
    }
    const bounds = timed.getBoundingClientRect();
    const r = row.getBoundingClientRect();
    const clip = row.parentElement.getBoundingClientRect();
    const direction = -edge.side;
    const x = (direction > 0 ? r.right : r.left) - bounds.left - direction*3;
    const y = r.top + r.height/2 - bounds.top;
    const endX = edge.x - bounds.left, endY = edge.y - bounds.top;
    const width = (endX-x)*direction;
    if (width < 12 || y+bounds.top < clip.top || y+bounds.top > clip.bottom) {
      leader.removeAttribute('data-linked');
      return;
    }
    // The telemetry texture continues updating after the glass stops moving.
    const key = [edge.id,edge.progress,x,y,endX,endY,edge.lane,edge.row].join('|');
    if (lastLink === key && leader.hasAttribute('data-linked')) return;
    lastLink = key;
    // Leave a horizontal run at both ends. In tight spaces the elbow steepens.
    const bend = Math.min(Math.abs(endY-y), width*0.56);
    const run = (width-bend)*0.6;
    const a = x+direction*run, b = a+direction*bend;
    const reveal = Math.min(1, Math.max(0,(edge.progress-0.22)/0.72));
    wire.setAttribute('d', 'M'+x+' '+y+' H'+a+' L'+b+' '+endY+' H'+endX);
    wire.style.strokeDashoffset = 1-reveal;
    terminal.setAttribute('x',endX-3.5);
    terminal.setAttribute('y',endY-3.5);
    terminal.style.opacity = String(Math.max(0, (reveal-0.84)/0.16));
    address.setAttribute('text-anchor',direction>0?'start':'end');
    address.setAttribute('x',x+direction*10);
    address.setAttribute('y',y-8);
    address.style.opacity = run>94 ? terminal.style.opacity : '0';
    const coordinate = 'C'+String(edge.lane+1).padStart(2,'0')+' / R'+String(edge.row+1).padStart(2,'0');
    if (address.textContent !== coordinate) address.textContent = coordinate;
    leader.toggleAttribute('data-linked',true);
  });

  byId('rhine-return').addEventListener('click', () => {
    const origin = byId('rhine-return').dataset.origin === 'dna' ? 'dna' : 'mobius';
    motif?.rotate(origin);
  });


  function getTimestamp(d = new Date()) {
    if (!Number.isFinite(d.getTime())) return '—';
    return [d.getHours(), d.getMinutes(), d.getSeconds()]
      .map((n) => String(n).padStart(2, '0'))
      .join(':');
  }

  let lastFaultVoiceAt = -Infinity;
  function reportTrackingLimit() {
    const now = performance.now();
    if (now - lastFaultVoiceAt > 1500) {
      lastFaultVoiceAt = now;
      window.RhineAudio?.voice('full');
    }
    writeAuditLogs([{ time: getTimestamp(), text: uiText('该分类最多追踪 ') + TRACK_LIMIT + uiText(' 款游戏'),
      code: '[ERR: 0x4F_REJECT]', crit: true }]);
  }

  function writeAuditLogs(entries) {
    logs = [...entries, ...logs].slice(0, LOG_LIMIT);
    renderLogs();
  }

  /* ======================================================================
     3. SECTOR PARTITION HELPER
     ====================================================================== */
  function getSectorPartition(category, source = games) {
    const allInCat = source
      .filter((g) => g.category === category)
      .sort((a, b) => b.hours - a.hours);

    const tracked = allInCat.filter((g) => trackedIds.has(g.id));
    const visible = countTrackedIn(category) ? [...tracked] : allInCat.slice(0, 5);
    // A folded hit borrows a slot only for this reading. Never persist it as a tracker.
    const guest = fromCatalog && allInCat.find(g=>g.id===selectedGameId && !visible.includes(g));
    if (guest) visible.unshift(guest);
    const folded = allInCat.filter((g) => !visible.includes(g));
    const totalHours = allInCat.reduce((sum, g) => sum + g.hours, 0);
    const denominator = visible.reduce((sum, g) => sum + g.hours, 0);
    const foldedHours = Math.max(0, totalHours - denominator);
    const unitCount = allInCat.length;

    return {
      all: allInCat,
      visible,
      guest, trackedCount: tracked.length,
      folded,
      totalHours,
      denominator,
      foldedHours,
      unitCount
    };
  }

  function renderBank(category, key, total) {
    const part = getSectorPartition(category);
    const ratio = n => part.totalHours ? n / part.totalHours * 100 : 0;
    ringGames[category === '3A' ? 'outer' : 'inner'] = part.visible;
    byId('total' + key + 'Header').textContent = hours(part.totalHours);
    const unavailable = countTrackedIn(category) - part.trackedCount;
    byId('count' + key + 'Label').textContent = unavailable ? unavailable+uiText(' 款追踪暂不可用') : part.guest
      ? uiText('临时调阅 · ') + codeFor(category,part.all.indexOf(part.guest)+1) : part.trackedCount
      ? uiText('已追踪 ') + part.trackedCount + ' / ' + TRACK_LIMIT : uiText('时长排名 · 前 ') + part.visible.length;
    byId('share' + key).textContent = uiText('占总时长 ') + (total ? 100 * part.totalHours / total : 0).toFixed(1) + '%';
    const rest = byId('folded' + key + 'Strip');
    rest.hidden = !part.all.length;
    byId('folded' + key + 'Count').textContent = part.folded.length
      ? (RhineI18n.japanese ? 'ほか'+part.folded.length+'本' : RhineI18n.english ? part.folded.length + ' more' : '其余 ' + part.folded.length + ' 款') + '　' + hours(part.foldedHours) + ' h'
      : uiText('共 ') + RhineI18n.count(part.all.length,'款');
    rest.onclick = () => openCatalog(category);
    byId('strip' + key).innerHTML = part.visible.filter(g => g.hours > 0).map(g =>
      `<button tabindex="-1" data-game-id="${escapeHtml(g.id)}" title="${escapeHtml(g.title)} · ${ratio(g.hours).toFixed(1)}%" style="width:${ratio(g.hours)}%"></button>`).join('');
    byId('ledger' + key + 'List').innerHTML = part.visible.map(g => {
      const share = ratio(g.hours).toFixed(1);
      const rank = String(part.all.indexOf(g) + 1).padStart(2,'0');
      return `<button class="time-entry" ${g===part.guest ? 'data-guest' : ''} data-game-id="${escapeHtml(g.id)}" title="${escapeHtml(g.title)} · ${uiText('点击锁定或解除分析')}">
        <span class="time-rank">${category === '3A' ? 'A' : 'B'}-${rank}</span>
        <span class="time-name">
          <strong>${escapeHtml(g.title)}</strong>
          <small aria-label="${uiText('占本组时长')} ${share}%"><i aria-hidden="true" style="--share:${ratio(g.hours)}%"></i>${share}%</small>
        </span>
        <span class="time-value">${hours(g.hours)} <small>h</small></span>
      </button>`;
    }).join('') || (unavailable ? '<p class="time-empty">'+uiText('等待追踪数据恢复')+'</p>' : '<p class="time-empty">'+uiText('暂无时长记录')+'</p>');
  }

  timed.querySelector('.time-banks').addEventListener('click', e => {
    const row = itemOf(e.target);
    if (!row) return;
    if (selectedGameId === row.dataset.gameId) releaseGame();
    else lockGame(row.dataset.gameId);
  });

  function renderLogs() {
    const container = byId('logEntries');
    const visibleLogs = logs.length ? logs : [{ time: '--:--:--', text: uiText('等待审计事件'), code: '[STANDBY]' }];
    byId('logCountReadout').textContent = `${String(logs.length).padStart(2, '0')} ${logs.length === 1 ? 'EVENT' : 'EVENTS'}`;

    container.innerHTML = visibleLogs
      .map(
        (l) => `
        <div class="log-row">
          <span class="log-time">[${escapeHtml(l.time)}]</span>
          <span class="log-msg zh" title="${escapeHtml(l.text)}">${escapeHtml(l.text)}</span>
          <span class="log-tag ${l.crit ? 'crit' : ''}">${escapeHtml(l.code)}</span>
        </div>
      `
      )
      .join('');
    container.scrollTop = 0;
  }

  /* ======================================================================
     7. CENTER STAGE CONTROLS & MODAL HANDLERS
     ====================================================================== */
  (function bindDetailModal() {
    const detailModal = detailEl();
    if (!detailModal) return;
    ['closeDetailBtn', 'closeDetailBtn2'].forEach((id) => {
      const btn = byId(id);
      if (btn) btn.addEventListener('click', closeDetail);
    });
    detailModal.addEventListener('click', (e) => {
      if (e.target === detailModal) closeDetail();
    });
    const focusBtn = byId('focusDetailBtn');
    if (focusBtn) focusBtn.addEventListener('click', () => {
      closeDetail();
      if (selectedGameId === detailGameId) releaseGame();
      else lockGame(detailGameId);
    });
    document.addEventListener('keydown', (e) => {
      if (!e.isComposing && e.keyCode!==229 && !timed.inert && e.key === 'Escape') {
        const modal = detailEl();
        if (modal && modal.classList.contains('open')) closeDetail();
      }
    });
  })();

  byId('syncDataBtn').addEventListener('click', () => syncPlaytime(true));

  // Read-only lookup and the two editable tracking sheets share the same rank
  // and search keys. Ranks always refer to the complete group, even after filtering.
  const catalog = byId('catalog');
  const query = byId('query');
  const results = byId('results');
  const scopes = [...catalog.querySelectorAll('[data-scope]')];
  let scope = 'all', activeHit = null, savedScroll = 0;
  let catalogOpener;
  const codeFor = (category,rank)=>(category==='3A'?'A-':'B-')+String(rank).padStart(2,'0');
  const normalize = text => String(text).normalize('NFKC').toLowerCase().replace(/[\s·:：-]/g,'');
  function findRecords(value) {
    const key = normalize(value);
    const ranks = {'3A':0,LIVE:0};
    return [...games].sort((a,b)=>b.hours-a.hours).map(game=>{
      const code = codeFor(game.category,++ranks[game.category]);
      return {game,code};
    }).filter(({game,code})=> !key || normalize(game.title).includes(key) ||
      normalize(game.titleEn).includes(key) || (game.appid && String(game.appid).includes(key)) ||
      (/^[ab]\d+$/.test(key) && normalize(code)===key));
  }

  function selectHit(row,reveal=false) {
    const previous = results.querySelector('[aria-selected=true]');
    if (previous !== row) previous?.setAttribute('aria-selected','false');
    if (!row) {
      activeHit = null;
      query.removeAttribute('aria-activedescendant');
      return;
    }
    activeHit = row.dataset.record;
    row.setAttribute('aria-selected','true');
    query.setAttribute('aria-activedescendant',row.id);
    if (reveal) row.scrollIntoView({block:'nearest'});
  }

  function renderCatalog(reset=false) {
    const scroll = reset ? 0 : results.scrollTop;
    const all = findRecords(query.value);
    for (const button of scopes) {
      const group = button.dataset.scope;
      button.setAttribute('aria-pressed',String(scope===group));
      button.querySelector('small').textContent = group==='all' ? all.length :
        all.filter(({game})=>game.category===group).length;
    }
    const matches = all.filter(({game})=>scope==='all' || game.category===scope);
    results.innerHTML = matches.map(({game,code},i)=>{
      const alias = game.titleEn && game.titleEn!==game.title ? game.titleEn : '';
      return `<div role="option" aria-selected="false" id="tel-hit-${i}" class="catalog-record"
          data-record="${escapeHtml(game.id)}" title="${escapeHtml(game.title)}">
        <span class="catalog-code">${code}</span>
        <span class="catalog-title"><strong><span>${escapeHtml(game.title)}</span>
          ${trackedIds.has(game.id)?'<em>'+uiText('追踪中')+'</em>':''}</strong>
          ${alias?'<small>'+escapeHtml(alias)+'</small>':''}</span>
        <span class="catalog-hours">${hours(game.hours)} <small>h</small></span>
      </div>`;
    }).join('');
    const empty = byId('catalogEmpty');
    empty.hidden = !!matches.length;
    empty.textContent = matches.length ? '' : !games.length && readFailed ? uiText('读取失败，请关闭检索后重试同步') :
      query.value.trim() ? uiText('没有匹配的档案，请更换关键词或切换范围') : uiText('当前范围暂无时长记录');
    const sum = matches.reduce((total,{game})=>total+game.hours,0);
    byId('matchCount').textContent = RhineI18n.count(matches.length,'款')+'　/　'+hours(sum)+' h';
    selectHit((!reset && [...results.children].find(row=>row.dataset.record===activeHit)) || results.firstElementChild);
    results.scrollTop = scroll;
  }

  function openCatalog(category) {
    if (timed.inert || drag || timed.querySelector('.modal-overlay.open')) return;
    if (category) {
      catalogOpener = category==='all' ? byId('find') : byId(category==='3A'?'folded3AStrip':'foldedLiveStrip');
      scope = category;
      query.value = '';
      activeHit = null;
      savedScroll = 0;
    }
    timed.querySelector('.time-log').open = false;
    if (!catalog.open) {
      catalog.showModal();
      renderCatalog();
      results.scrollTop = savedScroll;
    }
    query.focus({preventScroll:true});
    query.select();
  }
  function closeCatalog() {
    savedScroll = results.scrollTop;
    catalog.close();
    (catalogOpener?.hidden ? byId('find') : catalogOpener)?.focus({preventScroll:true});
  }
  function inspectHit() {
    if (!activeHit || !games.some(g=>g.id===activeHit)) return;
    closeCatalog();
    hoveredRow = null;
    lockGame(activeHit,true);
    const row = timed.querySelector('.time-entry[aria-pressed=true]');
    if (row && guide.clientWidth) row.scrollIntoView({block:'nearest'});
    byId('flip').focus({preventScroll:true});
  }

  byId('find').addEventListener('click',()=>openCatalog('all'));
  byId('catalogClose').addEventListener('click',closeCatalog);
  catalog.addEventListener('cancel',e=>{e.preventDefault();closeCatalog()});
  // A native search input otherwise consumes Escape to clear its text.
  catalog.addEventListener('keydown',e=>{
    if (e.key!=='Escape' || e.isComposing || e.keyCode===229) return;
    e.preventDefault();
    e.stopPropagation();
    closeCatalog();
  });
  catalog.addEventListener('click',e=>{
    if (e.target!==catalog) return;
    const r = catalog.getBoundingClientRect();
    if (e.clientX<r.left || e.clientX>r.right || e.clientY<r.top || e.clientY>r.bottom) closeCatalog();
  });
  for (const button of scopes) button.addEventListener('click',()=>{
    scope = button.dataset.scope;
    renderCatalog(true);
    query.focus({preventScroll:true});
  });
  query.addEventListener('input',()=>renderCatalog(true));
  query.addEventListener('keydown',e=>{
    if (e.isComposing || e.keyCode===229) return;
    if (e.key==='Enter') {
      e.preventDefault();
      inspectHit();
    } else if (e.key==='ArrowUp' || e.key==='ArrowDown') {
      e.preventDefault();
      const row = results.querySelector('[aria-selected=true]');
      if (row) selectHit((e.key==='ArrowUp' ? row.previousElementSibling : row.nextElementSibling) || row,true);
    }
  });
  results.addEventListener('pointermove',e=>{
    const row = e.target.closest('[data-record]');
    if (row && e.pointerType==='mouse' && row.dataset.record!==activeHit) selectHit(row);
  });
  results.addEventListener('click',e=>{
    const row = e.target.closest('[data-record]');
    if (row) { selectHit(row); inspectHit(); }
  });
  document.addEventListener('keydown',e=>{
    if (timed.inert || !(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey ||
        e.key.toLowerCase()!=='k' || e.isComposing) return;
    e.preventDefault();
    if (catalog.open) {
      query.focus();
      query.select();
    } else if (trackingModal.classList.contains('open')) {
      trackingSearch.focus();
      trackingSearch.select();
    } else if (!e.repeat) openCatalog('all');
  });

  const trackingModal = byId('trackingModal');
  const trackingSearch = byId('trackingSearch');
  // The instrument and the other category stay visible beneath the sheet, but do not receive keyboard input.
  function setSheetOpen(open) {
    for (const el of timed.querySelectorAll('.top-header,.time-banks,.terminal-shell')) el.inert = open;
    document.getElementById('rhine-rotate-hit').inert = open;
    inspector.inert = open;
    if (open) surface.hidden = true;
  }
  const trackingList = byId('trackingList');
  const trackingCount = byId('trackingCount');
  const detailTrackNotice = byId('detailTrackNotice');
  const trackDetailBtn = byId('trackDetailBtn');
  let trackingOpener, trackingGroup;
  function renderTracking() {
    const focused = trackingList.contains(document.activeElement) && document.activeElement.value;
    const scroll = trackingList.scrollTop;
    const count = countTrackedIn(trackingGroup);
    const full = count>=TRACK_LIMIT;
    const matches = findRecords(trackingSearch.value).filter(({game})=>game.category===trackingGroup);
    trackingCount.textContent = (full ? uiText('已满 ') : uiText('已追踪 ')) + count + ' / ' + TRACK_LIMIT;
    byId('clearTrackingBtn').disabled = !count;
    const missing = [...trackedIds].filter(id=>trackCategoryOf(id)===trackingGroup &&
      !games.some(g=>g.id===id) && id.toLowerCase().includes(trackingSearch.value.trim().toLowerCase()));
    const unavailable = missing.map(id=>{
      const key = id.slice(id.indexOf(':')+1);
      const title = trackingGroup==='3A' && /^\d+$/.test(key) ? 'Steam App '+key : key;
      return `<label class="tracking-row" data-unavailable>
        <input type="checkbox" value="${escapeHtml(id)}" checked>
        <span class="micro">—</span><span class="zh tracking-title">${escapeHtml(title)}</span>
        <span class="micro">${uiText('数据暂不可用')}</span></label>`;
    }).join('');
    trackingList.innerHTML = unavailable + matches.map(({game:g,code}) => `
      <label class="tracking-row">
        <input type="checkbox" value="${escapeHtml(g.id)}" ${trackedIds.has(g.id) ? 'checked' : full ? 'disabled' : ''}>
        <span class="micro">${code}</span>
        <span class="zh tracking-title" title="${escapeHtml(g.titleEn)}">${escapeHtml(g.title)}</span>
        <span class="micro">${hours(g.hours)} H</span>
      </label>
    `).join('') || '<div class="micro">'+uiText('没有匹配的游戏')+'</div>';
    trackingList.scrollTop = scroll;
    if (focused) [...trackingList.querySelectorAll('input')].find(input=>input.value===focused)?.focus({preventScroll:true});
  }

  function setTracking(id, checked) {
    if (!id) return false;
    if (checked && !trackedIds.has(id) && countTrackedIn(trackCategoryOf(id)) >= TRACK_LIMIT) {
      reportTrackingLimit();
      return false;
    }
    if (trackedIds.has(id) === checked) return true;
    if (checked) trackedIds.add(id);
    else trackedIds.delete(id);
    persistTracking(checked ? 'track' : 'untrack');
    renderAll();
    return true;
  }

  function closeTracking() {
    trackingModal.classList.remove('open');
    setSheetOpen(false);
    highlightGame(null);
    trackingOpener?.focus({preventScroll:true});
  }

  ['track3ABtn', 'trackLiveBtn'].forEach((id) => {
    byId(id).addEventListener('click', (event) => {
      trackingOpener = event.currentTarget;
      trackingGroup = id === 'track3ABtn' ? '3A' : 'LIVE';
      byId('trackingTitle').textContent = trackingGroup==='3A' ? uiText('A　单机游戏 / 管理追踪') : uiText('B　持续运营 / 管理追踪');
      trackingModal.dataset.dock = id === 'track3ABtn' ? 'left' : 'right';
      trackingSearch.value = '';
      trackingList.scrollTop = 0;
      renderTracking();
      setSheetOpen(true);
      trackingModal.classList.add('open');
      trackingSearch.focus();
    });
  });
  ['closeTrackingBtn', 'doneTrackingBtn'].forEach((id) => {
    byId(id).addEventListener('click', closeTracking);
  });
  trackingModal.addEventListener('click', (event) => {
    if (event.target === trackingModal) closeTracking();
  });
  document.addEventListener('keydown', (event) => {
    if (!event.isComposing && event.keyCode!==229 && !timed.inert && event.key === 'Escape' && trackingModal.classList.contains('open')) closeTracking();
  });
  trackingSearch.addEventListener('input', () => {
    trackingList.scrollTop = 0;
    renderTracking();
  });
  trackingList.addEventListener('change', (event) => {
    const checkbox = event.target;
    if (!setTracking(checkbox.value, checkbox.checked)) {
      checkbox.checked = trackedIds.has(checkbox.value);
      trackingCount.textContent = uiText('该组已满 · 上限 ') + TRACK_LIMIT + uiText(' 款');
    }
  });
  byId('clearTrackingBtn').addEventListener('click', () => {
    for (const id of trackedIds) if (trackCategoryOf(id)===trackingGroup) trackedIds.delete(id);
    persistTracking('untrack');
    renderAll();
    trackingList.scrollTop = 0;
  });
  trackDetailBtn.addEventListener('click', () => {
    detailTrackNotice.textContent = setTracking(detailGameId, !trackedIds.has(detailGameId))
      ? '' : `${uiText('该扇区已满')} / ${TRACK_LIMIT}`;
    trackDetailBtn.textContent = trackedIds.has(detailGameId) ? uiText('移出追踪') : uiText('加入追踪');
  });

  function detailEl() { return byId('detailModal'); }
  let detailGameId = null;

  const dayPicker = byId('dayPicker');
  function showDay(activity) {
    const index = Number(dayPicker.value);
    const day = new Date(Date.parse(activity.key) - (29-index)*86400000).toISOString().slice(0,10);
    const value = day+'  /  '+(activity.partial && !activity.daily[index] ? uiText('无记录') : activityTime(activity.daily[index]));
    dayPicker.setAttribute('aria-valuetext', value);
    byId('dayValue').textContent = value;
    [...byId('dayBars').children].forEach((bar,i)=>bar.classList.toggle('picked',i===index));
  }
  dayPicker.addEventListener('input', () => {
    const game = games.find(g=>g.id===detailGameId);
    if (game?.activity) showDay(game.activity);
  });

  function renderDetail(game) {
    const peers = games.filter((g) => g.category === game.category)
      .sort((a, b) => b.hours - a.hours);
    const total = peers.reduce((sum, g) => sum + g.hours, 0);
    const rank = peers.findIndex((g) => g.id === game.id) + 1;
    const share = total > 0 ? (game.hours / total) * 100 : 0;
    const set = (id, text) => {
      const el = byId(id);
      if (el) el.textContent = text;
    };
    set('detailSector', game.category === '3A' ? '3A_SINGLE' : 'LIVE_OPS');
    set('detailName', game.title);
    byId('detailName').dataset.gameId = game.id;
    set('detailNameEn', game.titleEn ? `EN // ${game.titleEn}` : '');
    set('detailHours', `${hours(game.hours)} H`);
    set('detailRank', `#${String(rank).padStart(2, '0')} / ${String(peers.length).padStart(2, '0')}`);
    const allHours = games.reduce((sum,g)=>sum+g.hours,0);
    const overall = allHours > 0 ? game.hours/allHours*100 : 0;
    set('detailShare', `${share.toFixed(1)}% / ${overall.toFixed(1)}%`);
    set('detailSource', game.source === 'STEAM_RECORD' ? uiText('Steam 累计') : uiText('本地进程计时'));
    set('detailSessions', Number.isFinite(game.sessions) ? `${RhineI18n.count(game.sessions,'场')}` : uiText('无逐场记录'));
    const last = game.activity?.lastEnd || game.last;
    set('detailLast', Number.isFinite(Date.parse(last)) ? new Date(Date.parse(last)+32400000).toISOString().slice(0,16).replace('T',' ') : '—');
    set('lastDuration', game.activity ? uiText('单场 ')+activityTime(game.activity.last) : '');
    set('knownSessions', game.activity?.partial ? uiText('可查 ')+RhineI18n.count(game.activity.sessions,'场') : '');
    set('detailAppid', game.appid ? `APP ${game.appid}` : '—');
    const activity = game.activity;
    byId('detailAppid').parentElement.hidden = !!activity;
    byId('activity').hidden = !activity;
    if (activity) {
      set('activityNote', (activity.partial ? uiText('仅部分记录') : uiText('已结束会话'))+uiText(' · 05:00 JST 换日'));
      set('activityDays', uiText('活跃 ')+activity.active+uiText(' 天'));
      set('activityLongest', uiText('最长单场 ')+activityTime(activity.longest));
      const max = Math.max(1,...activity.daily);
      byId('dayBars').replaceChildren(...activity.daily.map(ms=>{
        const bar = document.createElement('i');
        bar.style.height = (ms ? Math.max(7,100*ms/max) : 0)+'%';
        return bar;
      }));
      showDay(activity);
    }
    byId('focusDetailBtn').textContent = selectedGameId === game.id ? uiText('解锁归位') : uiText('锁定分析');
    trackDetailBtn.textContent = trackedIds.has(game.id) ? uiText('移出追踪') : uiText('加入追踪');
  }

  function openDetail(gameId) {
    const game = games.find((g) => g.id === gameId);
    const modal = detailEl();
    if (!game || !modal) return;
    detailGameId = game.id;
    dayPicker.value = '29';
    renderDetail(game);
    detailTrackNotice.textContent = '';
    modal.dataset.dock = game.category === '3A' ? 'left' : 'right';
    setSheetOpen(true);
    modal.classList.add('open');
    byId('closeDetailBtn').focus();
    highlightGame(game.id);
  }

  function closeDetail() {
    const modal = detailEl();
    if (modal) modal.classList.remove('open');
    setSheetOpen(false);
    [...timed.querySelectorAll('.time-entry')].find(row => row.dataset.gameId === detailGameId)?.focus({preventScroll:true});
    highlightGame(null);
  }

  function renderIndexes(total) {
    renderBank('3A', '3A', total);
    renderBank('LIVE', 'Live', total);
    motif?.setTurbineSectors?.(
      ringGames.outer.map(g => g.hours),
      ringGames.inner.map(g => g.hours),
    );
  }

  function renderAll() {
    const total = games.reduce((s, g) => s + g.hours, 0);
    const focused = itemOf(document.activeElement);
    const focusId = focused?.classList.contains('time-entry') && focused.dataset.gameId;
    const minutes = Math.round(total * 60);
    const pair = n => String(n).padStart(2, '0');
    byId('headerTotalHours').textContent = hours(total);
    byId('elapsed').textContent = Math.floor(minutes / 1440) + uiText(' 天　') +
      pair(Math.floor(minutes / 60) % 24) + uiText(' 小时　') + pair(minutes % 60) + uiText(' 分钟');
    byId('gameCount').textContent = RhineI18n.count(games.length,'款');
    renderIndexes(total);
    if (catalog.open) renderCatalog();
    if (trackingModal.classList.contains('open')) renderTracking();
    if (detailEl().classList.contains('open')) {
      const game = games.find(g=>g.id===detailGameId);
      if (game) renderDetail(game);
      else closeDetail();
    }
    if (selectedGameId && ![...ringGames.outer,...ringGames.inner].some(g => g.id === selectedGameId)) {
      if (detailEl().classList.contains('open')) closeDetail();
      lockGame(null);
    }
    const rows = [...timed.querySelectorAll('.time-entry')];
    if (focusId) rows.find(row => row.dataset.gameId === focusId)?.focus({preventScroll:true});
    highlightGame(rows.find(row => row.matches(':focus-visible'))?.dataset.gameId || hoveredRow?.dataset.gameId);
  }

  renderAll();
  renderLogs();
  // 首屏只装好界面，真正的数据抓取等第一次切到时长页再做，避免和日常页抢线程
  let refreshTimer;
  function updateTimedRefresh() {
    clearInterval(refreshTimer);
    if (document.hidden || timed.inert || !timed.hasAttribute('data-visible')) return;
    syncPlaytime();
    refreshTimer = setInterval(syncPlaytime, 60000);
  }
  timed.addEventListener('rhine-page-shown', updateTimedRefresh);
  timed.addEventListener('rhine-page-hidden', updateTimedRefresh);
  document.addEventListener('visibilitychange', updateTimedRefresh);
  updateTimedRefresh();
})();

// Hosted transactions retain the existing ledger format. File previews use sample data.
(() => {
  const ledger = document.getElementById('ui-ledger');
  const byId = id => ledger.querySelector('#led-' + id);

  /* ==========================================================================
     INITIAL DATASET (ANCHORED AROUND 2026-11-25)
     ========================================================================== */
  const INITIAL_TRANSACTIONS = [
    { id: 't-01', date: '2026-11-25', game: '绝区零', category: 'gacha', subType: '氪金', tag: '648单 · 限定代理人十连', amount: 648 },
    { id: 't-02', date: '2026-11-18', game: '绝区零', category: 'gacha', subType: '大小月卡/通行证', tag: '大小月卡 · 丽都城募', amount: 68 },
    { id: 't-03', date: '2026-11-14', game: '鸣潮', category: 'gacha', subType: '氪金', tag: '328单 · 角色限定池补星声', amount: 328 },
    { id: 't-04', date: '2026-11-08', game: '艾尔登法环', category: 'buyout', subType: 'DLC/扩展包', tag: 'DLC扩展 · 黄金树幽影', amount: 198 },
    { id: 't-05', date: '2026-11-02', game: '明日方舟', category: 'gacha', subType: '氪金', tag: '每月寻访组合包', amount: 168 },
    { id: 't-06', date: '2026-10-24', game: '崩坏：星穹铁道', category: 'gacha', subType: '氪金', tag: '328单 · 版本双倍古老梦华', amount: 328 },
    { id: 't-07', date: '2026-08-20', game: '黑神话：悟空', category: 'buyout', subType: '本体买断', tag: '本体买断 · Steam 标准版', amount: 268 },
    { id: 't-08', date: '2026-04-10', game: '艾尔登法环', category: 'buyout', subType: '本体买断', tag: '本体买断 · Steam 豪华版', amount: 298 },
    { id: 't-09', date: '2026-03-01', game: '明日方舟', category: 'gacha', subType: '大小月卡/通行证', tag: '大小月卡 · 常规补给 ×2', amount: 60 },
    { id: 't-10', date: '2025-12-12', game: '鸣潮', category: 'gacha', subType: '大小月卡/通行证', tag: '大小月卡 · 先约电台', amount: 98 }
  ];

  const SUB_TYPE_CONFIG = [
    { key: '氪金', color: '#ff7b00' },
    { key: '本体买断', color: '#232321' },
    { key: '大小月卡/通行证', color: '#b81c1c' },
    { key: 'DLC/扩展包', color: '#8b8882' }
  ];

  const SUB_TYPE_CATEGORY = {
    '氪金': 'gacha',
    '大小月卡/通行证': 'gacha',
    '本体买断': 'buyout',
    'DLC/扩展包': 'buyout',
  };

  function nextTxId() {
    return 't-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 6);
  }

  function isValidDateStamp(value) {
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    const [y, m, d] = value.split('-').map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d));
    return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
  }

  // Ignore object property order when verifying an acknowledged snapshot.
  function sameSnapshot(a, b) {
    if (a === b) return true;
    if (!a || !b || typeof a !== 'object' || typeof b !== 'object' || Array.isArray(a)!==Array.isArray(b)) return false;
    const keys = Object.keys(a);
    return keys.length === Object.keys(b).length && keys.every(k => Object.hasOwn(b,k) && sameSnapshot(a[k],b[k]));
  }

  function ledgerRequest(options = {}) {
    return fetch('api/ledger', {
      cache:'no-store', signal:AbortSignal.timeout(10000), ...options,
      headers:{...options.headers, 'X-Desktop-Token':window.rhineWebToken || ''}
    });
  }

  // Only the standalone preview starts with demonstration records.
  async function loadLedger() {
    if (!DESKTOP) return;
    const response = await ledgerRequest();
    if (!response.ok) throw new Error('HTTP ' + response.status);
    const payload = await response.json();
    if (payload.status === 'missing' && payload.ledger === null) {
      transactions = [];
      return;
    }
    const list = payload.ledger?.transactions;
    if (!Array.isArray(list) || !list.every(tx => tx && typeof tx.game === 'string' &&
        typeof tx.tag === 'string' && isValidDateStamp(tx.date) && Number.isFinite(tx.amount) && tx.amount > 0 &&
        tx.id != null && String(tx.id).trim())) {
      throw new Error(uiText('账本格式或宿主版本不兼容'));
    }
    const currency = payload.ledger.currency;
    ledgerCurrency = typeof currency === 'string' && /^[A-Z]{3}$/.test(currency) ? currency : null;
    assistantLedgerReceipts = assistantReceiptState(payload.ledger);
    transactions = list.map(tx => tx.subType === '抽卡/十连充值' ? { ...tx, subType: '氪金' } : tx);
  }

  const deleting = new Map();
  function paintDelete(button) {
    const state = deleting.get(button.dataset.txid);
    button.disabled = state === 'pending';
    button.classList.toggle('failed', state === 'failed');
    button.textContent = button.disabled ? uiText('待删除') : state === 'failed' ? uiText('删除失败\n重试') : '×';
    button.title = state ? button.textContent : uiText('删除这笔支出');
    button.setAttribute('aria-label', button.title);
  }

  async function deleteTransaction(button) {
    const txId = button.dataset.txid;
    const target = transactions.find(tx => tx.id === txId);
    if (!target || deleting.get(txId) === 'pending') return;
    const announce = window.RhineAudio?.receipt();
    deleting.set(txId, 'pending');
    paintDelete(button);
    try {
      await persistLedger(list => list.filter(tx => tx.id !== txId), null, 'delete:'+txId);
    } catch {
      announce?.('unconfirmed');
      deleting.set(txId, 'failed');
      byId('panel').querySelectorAll('[data-txid]').forEach(el => {
        if (el.dataset.txid === txId) paintDelete(el);
      });
      showToast(uiText('删除失败，原记录已保留'));
      return;
    }
    announce?.('delete');
    deleting.delete(txId);
    refreshCommitted();
    showToast(`${uiText('已删除')} · ${target.game} ${money(target.amount)}`);
  }

  // 行内二次确认：首击只变红（不写盘），3 秒内同一条再击才真正删除；
  // 超时或点到别处自动恢复为 ×。spec：点击热区不小于 24×24（视觉仍克制）。
  const DELETE_CONFIRM_MS = 3000;
  let pendingDelete = null;

  function resetPendingDelete() {
    if (!pendingDelete) return;
    clearTimeout(pendingDelete.timer);
    const button = pendingDelete.button;
    button.classList.remove('is-confirming');
    paintDelete(button);
    pendingDelete = null;
  }

  function bindDeleteButtons(scope) {
    scope.querySelectorAll('[data-txid]').forEach(button => {
      paintDelete(button);
      button.addEventListener('click', event => {
        event.stopPropagation();
        event.preventDefault();
        const txId = button.dataset.txid;
        if (pendingDelete && pendingDelete.button === button && pendingDelete.txId === txId) {
          resetPendingDelete();
          deleteTransaction(button);
          return;
        }
        resetPendingDelete();
        button.classList.add('is-confirming');
        button.textContent = uiText('确认?');
        button.setAttribute('title', uiText('再次点击确认删除'));
        button.setAttribute('aria-label', uiText('再次点击确认删除'));
        pendingDelete = { button, txId, timer: setTimeout(resetPendingDelete, DELETE_CONFIRM_MS) };
      });
    });
  }

  // 点到别处即撤销确认态
  document.addEventListener('pointerdown', event => {
    if (!pendingDelete) return;
    if (event.target === pendingDelete.button) return;
    resetPendingDelete();
  }, true);

  let ledgerSaveQueue = Promise.resolve();
  const unconfirmedWrites = new Set();
  let assistantLedgerReceipts = assistantReceiptState({});
  let ledgerCurrency = null;

  async function writeLedger(next, receipts) {
    const body = JSON.stringify({transactions:next, currency:ledgerCurrency, ...receipts, savedAt:new Date().toISOString()});
    let response;
    try {
      response = await ledgerRequest({
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body,
      });
      if (response.ok && (await response.json()).ok === true) return;
    } catch {
      // A lost response can follow a successful atomic replace. Verify the exact
      // snapshot before reporting a failure or starting another queued write.
      const check = await ledgerRequest();
      if (check.ok && sameSnapshot((await check.json()).ledger, JSON.parse(body))) return;
      throw new Error(uiText('未收到保存确认'));
    }
    throw new Error(response.ok ? uiText('未收到保存确认') : 'HTTP ' + response.status);
  }

  // Build each write from the last acknowledged version, including assistant receipts.
  // A failed operation never leaks into the next queued snapshot.
  function persistLedger(change, receipt, operation) {
    const job = ledgerSaveQueue.catch(() => {}).then(async () => {
      const next = change(transactions);
      const receipts = assistantReceiptState(assistantLedgerReceipts, receipt);
      if (DESKTOP) await writeLedger(next, receipts);
      transactions = next;
      assistantLedgerReceipts = receipts;
    });
    // Keep the queue drainable. An unrelated success must not hide a
    // rejected delete or assistant write from a subsequent close or backup.
    ledgerSaveQueue = job.then(
      () => { if (operation) unconfirmedWrites.delete(operation); },
      () => { if (operation) unconfirmedWrites.add(operation); }
    );
    return job;
  }

  function saveTransaction(tx, receipt, original, operation) {
    return persistLedger(list => {
      if (original && !list.includes(original)) throw new Error(uiText('原流水已变更'));
      if (original && tx.date===original.date) return list.map(item=>item===original?tx:item);
      const next = list.filter(item => item.id !== tx.id);
      const idx = next.findIndex(item => item.date < tx.date);
      next.splice(idx < 0 ? next.length : idx, 0, tx);
      return next;
    }, receipt, operation);
  }

  let transactions = DESKTOP ? [] : [...INITIAL_TRANSACTIONS];
  let ledgerHydratePromise = null;
  function ensureHydrated() {
    if (!ledgerHydratePromise) {
      ledgerHydratePromise = loadLedger().then(() => {
        renderAll();
        return true;
      }).catch(error => {
        ledgerHydratePromise = null;
        showToast(uiText('账本读取失败，可重试：') + error.message);
        return false;
      });
    }
    return ledgerHydratePromise;
  }
  let activePeriod = 'month';   // 'month' | 'quarter' | 'year' | 'all'

  const pad2 = value => String(value).padStart(2, '0');
  function todayStamp(now = new Date()) {
    return `${now.getFullYear()}-${pad2(now.getMonth() + 1)}-${pad2(now.getDate())}`;
  }
  const motif = window.RhineMotif;
  const slot = document.getElementById('rhine-motif-slot');
  const form = byId('entryForm');
  const drawer = byId('drawerBackdrop');
  const guide = byId('guide');
  const money = n => '¥' + n.toLocaleString(RhineI18n.locale, {maximumFractionDigits:2});
  const sum = rows => Math.round(rows.reduce((n,t) => n+t.amount,0)*100)/100;
  const esc = escapeHtml;
  const types = [
    ['本体买断',uiText('本体买断'),'#b2a292'], ['DLC/扩展包',uiText('DLC'),'#d8cbbb'],
    ['氪金',uiText('氪金'),'#343938'], ['大小月卡/通行证',uiText('月卡 / 通行证'),'#777e7d']
  ];
  let activeCat = 'all', selected = '', pinned = '', part = -1, expanded =
    !!motif.flat && matchMedia('(min-width:961px) and (min-height:601px) and (orientation:landscape)').matches;
  let categoryRows = [], rows = [], games = [], windowDates, map = new Map(), points = [];
  const categoryLabels = {all:uiText('全部'),buyout:uiText('买断'),gacha:uiText('持续消费')};
  const filterLabel = () => part < 0 ? categoryLabels[activeCat] : types[part][1];
  const matchesCategory = t => activeCat === 'all' || t.category === activeCat;
  const matchesPart = t => part < 0 || t.subType === types[part][0];
  // Keep navigation tied to a receipt, since changing the period can move every rung.
  let bucketId = null, groupReturn = null, streamReturn = null;
  function currentBucket() {
    const tx=bucketId==null?null:rows.find(t=>t.id===bucketId);
    return tx?indexKey(tx):'';
  }
  let markedKeys = [];
  const axis = byId('axis'), marks = byId('marks');
  let anchor = null, targetKey = '', hoveredKey = '', toastTimer;
  const sideOf = t => t.category === 'buyout' ? 'A' : 'B';
  const day = stamp => Date.parse(stamp+'T00:00:00Z') / 86400000;
  const indexKey = t => sideOf(t)+':'+groupOf(t);
  const keyLabel = key => key[0]+'-'+pad2(30-Number(key.slice(2)));
  function periodRange(period, list) {
    const now = new Date(), y = now.getFullYear(), m = now.getMonth();
    if (period === 'all') {
      const dates = list.map(t=>t.date).sort();
      return [dates[0] || todayStamp(), dates.at(-1) || todayStamp()];
    }
    return [todayStamp(new Date(y,period==='year'?0:m-(period==='quarter'?2:0),1)),
      todayStamp(new Date(y,period==='year'?12:m+1,0))];
  }
  function inRange(t, range) { return t.date>=range[0] && t.date<=range[1]; }
  // The model's group zero is at the right end. Time runs left to right.
  function groupOf(t) {
    const start = day(windowDates[0]), span = day(windowDates[1])-start;
    return span ? 29-Math.round(29*(day(t.date)-start)/span) : 15;
  }
  const dateLabel = stamp => stamp.slice(windowDates[0].slice(0,4)===windowDates[1].slice(0,4)?5:0).replaceAll('-','.');
  function bucketDates(key) {
    const start=day(windowDates[0]), span=day(windowDates[1])-start;
    // Invert round(29 * offset / span) on whole UTC days. Upper bound is exclusive.
    const i=29-Number(key.slice(2));
    const stamp=offset=>dateLabel(new Date((start+offset)*86400000).toISOString().slice(0,10));
    const first=stamp(Math.max(0,Math.ceil((i-.5)*span/29)));
    const last=stamp(span?Math.min(span,Math.ceil((i+.5)*span/29)-1):0);
    return first===last?first:first+' – '+last;
  }
  function bucketType(list) {
    if (list.every(t=>t.subType===list[0].subType)) return types.find(t=>t[0]===list[0].subType)?.[1] || list[0].subType;
    return categoryLabels[list[0].category];
  }
  function showToast(msg) {
    const el=byId('toast');
    el.textContent=msg;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer=setTimeout(()=>el.classList.remove('show'),2600);
  }
  function syncHelix() {
    map = new Map();
    for (const tx of rows) {
      const key = indexKey(tx);
      if (!map.has(key)) map.set(key,[]);
      map.get(key).push(tx);
    }
    const a=sum(rows.filter(t=>sideOf(t)==='A')), b=sum(rows.filter(t=>sideOf(t)==='B'));
    motif?.setLedgerShare?.(a,b);
    byId('keyA').classList.toggle('inactive',!a);
    byId('keyB').classList.toggle('inactive',!b);
    const bins = [...map].map(([key,items])=>({side:key[0],group:+key.slice(2),amount:sum(items)}));
    motif?.setLedgerRungs?.(bins);
  }
  function highlight(items, el, key = '', lock=false) {
    const keys = new Set(key?[key]:[]);
    for (const item of items) keys.add(indexKey(item));
    targetKey = key || keys.values().next().value || '';
    if (anchor!==el) guide.style.visibility='hidden';
    anchor = el;
    motif?.setLedgerFocus?.([...keys].map(k=>({side:k[0],group:+k.slice(2)})),lock);
    if (!targetKey || !el) guide.style.visibility='hidden';
  }
  function restore() {
    hoveredKey='';
    byId('probe').hidden=true;
    if (!drawer.hidden) return preview();
    const bucketKey=currentBucket();
    if (bucketKey) return highlight(map.get(bucketKey),byId('panel').querySelector('.led-detail-head'),bucketKey,true);
    if (pinned) {
      const tx=rows.find(t=>t.id===pinned);
      if (tx) return highlight(rows.filter(t=>t.game===selected),byId('panel').querySelector('[aria-pressed=true]'),indexKey(tx),true);
    }
    if (selected) return highlight(rows.filter(t=>t.game===selected),byId('panel').querySelector('.led-detail-head'),'',true);
    if (part>=0) return highlight(rows,byId('panel').querySelector('[aria-pressed=true]'),'',true);
    highlight([],null);
  }
  function renderAll() {
    windowDates=periodRange(activePeriod,transactions);
    const periodRows=transactions.filter(t=>inRange(t,windowDates));
    categoryRows=periodRows.filter(matchesCategory).sort((a,b)=>b.date.localeCompare(a.date));
    rows=categoryRows.filter(matchesPart);
    const grouped=new Map();
    for (const t of rows) {
      if (!grouped.has(t.game)) grouped.set(t.game,[]);
      grouped.get(t.game).push(t);
    }
    games=[...grouped].map(([game,list])=>({game,list,total:sum(list)})).sort((a,b)=>b.total-a.total);
    if (!grouped.has(selected)) selected='';
    if (!rows.some(t=>t.id===pinned && t.game===selected)) pinned='';
    for (const btn of ledger.querySelectorAll('[data-period],.cat-tabs button')) {
      const active=btn.dataset.period===activePeriod||btn.dataset.cat===activeCat;
      btn.classList.toggle('active',active);
      btn.setAttribute('aria-pressed',active);
    }
    const total=sum(periodRows);
    byId('metrics').innerHTML=[uiText('周期支出'),uiText('买断支出'),uiText('持续消费')].map((label,i)=>{
      const cat=['all','buyout','gacha'][i];
      const n=i?sum(periodRows.filter(t=>t.category===cat)):total;
      return `<button data-metric-side="${['','A','B'][i]}" aria-pressed="${cat===activeCat}"><span>${label}</span><b>${money(n)}</b><i style="--pct:${total?n/total*100:0}%;--tone:${['#242421','#aa9882','#515955'][i]}"></i></button>`;
    }).join('');
    byId('scope').textContent=activeCat==='all' && part<0?uiText('全部游戏'):filterLabel();
    byId('count').textContent=RhineI18n.count(games.length,'款')+' · '+RhineI18n.count(rows.length,'笔');
    byId('start').textContent=windowDates[0].replaceAll('-','.');
    byId('end').textContent=windowDates[1].replaceAll('-','.');
    byId('games').innerHTML=games.map(({game,list,total},i)=>`
      <button class="game-item" data-game-index="${i}" aria-pressed="${selected===game}">
        <em>${pad2(i+1)}</em><span><strong>${esc(game)}</strong><small>${money(total)} · ${RhineI18n.count(list.length,'笔')}</small></span>
        <span class="led-samples">${[...new Set(list.map(sideOf))].sort().map(side=>`<i class="${side}" title="${side==='A'?uiText('买断'):uiText('持续消费')}"></i>`).join('')}</span>
      </button>`).join('')||'<p class="led-empty">'+(periodRows.length?uiText('当前筛选无流水，选择「全部游戏」查看本期支出'):uiText('本期暂无支出'))+'</p>';
    byId('knownGamesList').innerHTML=[...new Set(transactions.map(t=>t.game))].map(name=>`<option value="${esc(name)}"></option>`).join('');
    syncHelix();
    renderStream();
    renderPanel();
    byId('metrics').querySelectorAll('b').forEach(el=>el.classList.toggle('long-amount',el.textContent.length>10));
  }
  function renderStream() {
    byId('streamScope').textContent=filterLabel()+' · '+(expanded?uiText('流水'):uiText('近期流水'));
    byId('expand').setAttribute('aria-expanded',expanded);
    byId('expand').lastElementChild.textContent=expanded?uiText('收起 －'):uiText('展开 ＋');
    byId('rows').classList.toggle('expanded',expanded);
    byId('rows').innerHTML=rows.slice(0,expanded?rows.length:2).map((t,i)=>{
      const key=indexKey(t), count=map.get(key).length;
      return `<div class="led-stream-row">
        <button class="led-locate" data-group="${i}" title="${uiText('定位')} ${keyLabel(key)} · ${bucketDates(key)} · ${RhineI18n.count(count,'笔')}">${keyLabel(key)}${count>1?' ×'+count:' ↗'}</button>
        <button class="led-line" data-row="${i}"><time>${dateLabel(t.date)}</time><span>${esc(t.game)}　${esc(t.tag)}</span><b>${money(t.amount)}</b></button></div>`;
    }).join('')||'<div class="led-empty">'+uiText('尚无流水')+'</div>';
  }
  function renderPanel() {
    resetPendingDelete();
    const panel=byId('panel');
    const bucketKey=currentBucket();
    byId('openDrawerBtn').textContent=selected?uiText('＋ 为该游戏追加'):uiText('＋ 记录消费');
    markedKeys=[...new Set(rows.filter(t=>t.game===selected).map(indexKey))];
    marks.style.visibility=markedKeys.length?'visible':'hidden';
    ledger.querySelectorAll('.game-item').forEach((el,i)=>el.setAttribute('aria-pressed',games[i].game===selected));
    if (bucketKey) {
      const list=map.get(bucketKey);
      panel.innerHTML=`<div class="led-detail">
        <div class="led-detail-head">${keyLabel(bucketKey)}　${RhineI18n.count(list.length,'笔')}<button id="led-close">${uiText('归位 ×')}</button></div>
        <div class="led-bucket-date">${bucketDates(bucketKey)}<br>${esc(bucketType(list))} · ${uiText('小计')}</div>
        <div class="led-total">${money(sum(list))}</div>
        ${list.map(t=>`<button class="led-receipt" data-row="${rows.indexOf(t)}"><time>${esc(t.date)}</time><b>${money(t.amount)}</b><span>${esc(t.game)} · ${esc(uiText(t.subType))} · ${esc(t.tag)}</span></button>`).join('')}</div>`;
    } else if (selected) {
      const list=rows.filter(t=>t.game===selected);
      panel.innerHTML=`<div class="led-detail">
        <div class="led-detail-head">FILE / ${pad2(games.findIndex(g=>g.game===selected)+1)}　${RhineI18n.count(list.length,'笔')}<button id="led-close">${groupReturn?uiText('← 返回分组'):uiText('归位 ×')}</button></div>
        <h2>${esc(selected)}</h2><div class="led-total">${money(sum(list))}</div>
        <button class="led-add" id="led-otherGame">${uiText('＋ 其他游戏')}</button>
        ${rows.map((t,i)=>t.game!==selected?'':`<div class="led-record"><button class="led-receipt" data-row="${i}" aria-pressed="${pinned===t.id}">
          <time>${esc(t.date)} · ${keyLabel(indexKey(t))}</time><b>${money(t.amount)}</b><span>${esc(uiText(t.subType))} · ${esc(t.tag)}</span>
          </button><div class="led-actions"><button class="led-edit" data-edit="${i}">${uiText('更正')}</button><button class="led-delete" data-txid="${esc(String(t.id))}" aria-label="${uiText('删除这笔支出')}">×</button></div></div>`).join('')}</div>`;
      bindDeleteButtons(panel);
    } else {
      // Keep the breakdown relative to the parent category so a subtype can be toggled off.
      const total=sum(categoryRows);
      let cursor=0;
      const segments=types.map(([type,label,color],i)=>{
        const n=sum(categoryRows.filter(t=>t.subType===type)), pct=total?100*n/total:0;
        const offset=cursor;
        cursor+=pct;
        return {type,label,color,n,pct,offset,i};
      }).filter(s=>activeCat==='all'||SUB_TYPE_CATEGORY[s.type]===activeCat);
      panel.innerHTML=`<div class="led-analysis"><div class="led-heading"><strong>${activeCat==='all'?uiText('消费构成'):categoryLabels[activeCat]+uiText('构成')}</strong><small>${uiText('筛选')} · ${RhineI18n.count(rows.length,'笔')}</small></div>
        <div class="led-dial"><svg viewBox="0 0 200 200" fill="none">
          <circle cx="100" cy="100" r="97" stroke="#57564d" stroke-width="4" pathLength="120" stroke-dasharray=".14 .86"/>
          <circle cx="100" cy="100" r="82" stroke="#26241d12" stroke-width="12"/>
          ${segments.map(({i,color,offset,pct})=>!pct?'':`<circle data-part="${i}" cx="100" cy="100" r="82" stroke="${color}" stroke-width="${part===i?17:12}" transform="rotate(-90 100 100)" pathLength="100" stroke-dasharray="${Math.max(pct*.8,pct-.5)} 100" stroke-dashoffset="-${offset}"/>`).join('')}
          <circle cx="100" cy="100" r="67" stroke="#29282042" stroke-dasharray="2 3"/></svg>
          <div><small>${RhineI18n.japanese && activeCat==='all' && part<0 ? '合計' : RhineI18n.english && filterLabel()==='All' ? 'Total' : filterLabel()+uiText('小计')}</small><b>${money(sum(rows))}</b></div>
        </div>
        ${segments.map(({label,color,n,pct,i})=>`<button class="led-break" data-part="${i}" aria-pressed="${part===i}">
          <div><small>${i<2?'A':'B'}</small>${label}<b>${money(n)}</b><small>${pct.toFixed(1)}%</small></div>
          <i style="--tone:${color};--pct:${pct}%"></i></button>`).join('')}</div>`;
    }
    const dial=panel.querySelector('.led-dial b');
    if (dial) dial.classList.toggle('long-amount',dial.textContent.length>10);
    panel.scrollTop=0;
    restore();
  }
  function resetNavigation() {
    bucketId=groupReturn=streamReturn=null;
  }
  function openBucket(tx,top=0,focusRow=false) {
    selected=pinned='';
    groupReturn=null;
    bucketId=tx.id;
    expanded=false;
    renderStream();
    renderPanel();
    byId('panel').scrollTop=top;
    const target=focusRow?byId('panel').querySelector(`[data-row="${rows.indexOf(tx)}"]`):byId('close');
    target?.focus({preventScroll:true});
  }
  function goBack() {
    if (groupReturn) {
      const tx=rows.find(t=>t.id===groupReturn.id);
      if (tx) return openBucket(tx,groupReturn.top,true);
    }
    const source=streamReturn;
    chooseGame('');
    if (source) {
      expanded=source.expanded;
      renderStream();
      byId('rows').scrollTop=source.top;
      const index=rows.findIndex(t=>t.id===source.id);
      byId('rows').querySelector(`[data-${source.kind}="${index}"]`)?.focus({preventScroll:true});
    }
  }
  function chooseGame(name,tx='',fromGroup=false) {
    if (fromGroup) groupReturn={id:tx,top:byId('panel').scrollTop};
    else resetNavigation();
    bucketId=null;
    selected=name; pinned=tx;
    renderPanel();
    if (tx) {
      const el=byId('panel').querySelector('[aria-pressed=true]');
      el?.scrollIntoView({block:'nearest'});
      el?.focus({preventScroll:true});
    }
  }
  function selectTx(tx,keepSource=false) {
    if (!keepSource) resetNavigation();
    if (!inRange(tx,periodRange(activePeriod,transactions))) activePeriod='all';
    if (activeCat!=='all' && activeCat!==tx.category) activeCat='all';
    if (!matchesPart(tx)) part=-1;
    selected=tx.game; pinned=tx.id;
    renderAll();
    byId('panel').querySelector('[aria-pressed=true]')?.scrollIntoView({block:'nearest'});
  }
  let entry = null;
  // Keep the open sheet's axis and DOM intact even if another write finishes.
  function refreshCommitted(tx) {
    if (entry) return preview();
    if (tx) selectTx(tx);
    else renderAll();
  }
  function readEntry() {
    const subType=form.elements.subType.value;
    return {...entry.original,id:entry.id,game:byId('inputGameName').value.trim(),tag:byId('inputItemTag').value.trim(),
      subType,category:SUB_TYPE_CATEGORY[subType],date:byId('inputDate').value,amount:byId('inputAmount').valueAsNumber};
  }
  function preview() {
    const draft=readEntry(), valid=isValidDateStamp(draft.date);
    const outside=valid && !inRange(draft,windowDates);
    const keepCategory=matchesCategory(draft), keepPart=matchesPart(draft);
    const widen=outside && activePeriod!=='all';
    const key=valid && !outside ? indexKey(draft) : '';
    const note=byId('edgeNote');
    note.hidden=!outside;
    note.dataset.end=draft.date<windowDates[0]?'start':'end';
    const rangeHint=widen?uiText('保存后切至全部周期'):uiText('保存后扩展周期');
    note.textContent=outside?draft.date.replaceAll('-','.')+' · '+rangeHint:'';
    const hint=!valid?uiText('请选择日期'):outside?rangeHint:keyLabel(key);
    const scope=!keepCategory?uiText('全部'):!keepPart?categoryLabels[activeCat]:filterLabel();
    let detail=uiText('请输入有效金额');
    if (Number.isFinite(draft.amount) && byId('inputAmount').validity.valid) {
      const base=transactions.filter(t=>t.id!==draft.id && (widen||activePeriod==='all'||inRange(t,windowDates)) &&
        (!keepCategory||matchesCategory(t)) && (!keepPart||matchesPart(t)));
      detail=(entry.original?money(entry.original.amount)+' → ':uiText('本笔 '))+money(draft.amount);
      if (valid) detail+=uiText(' · 预计')+scope+uiText('小计 ')+money(sum([...base,draft]));
    }
    byId('preview').textContent=hint+(!keepCategory||!keepPart?uiText(' · 保存后取消不匹配的筛选'):'')+'\n'+detail;
    motif?.setLedgerDraft?.(key);
    targetKey=key;
    anchor=byId('preview');
    if (!key) guide.style.visibility='hidden';
  }
  function setEntryState(state) {
    entry.state=state;
    form.setAttribute('aria-busy',state==='pending');
    for (const el of form.querySelectorAll('input,select,button')) el.disabled=state==='pending';
    const submit=byId('submit');
    submit.textContent=state==='pending'?uiText('待保存…'):state==='failed'?uiText('未保存 · 重试'):entry.original?uiText('确认更正'):uiText('确认入账');
    submit.classList.toggle('failed',state==='failed');
  }
  function renderTags() {
    const tags={
      '本体买断':['本体','豪华版','预购'],
      'DLC/扩展包':['DLC','扩展包','季票'],
      '氪金':['氪金','充值','648 单'],
      '大小月卡/通行证':['小月卡','大月卡','通行证']
    };
    byId('subtagChips').innerHTML=(tags[form.elements.subType.value]||[]).map(uiText).map(tag=>
      `<button type="button" data-tag="${tag}">${tag}</button>`).join('');
  }
  async function openDrawer(opener,original=null) {
    if (!await ensureHydrated() || entry || ledger.inert || !opener.isConnected) return;
    if (original && deleting.get(original.id)==='pending') return showToast(uiText('正在删除这笔支出'));
    const prefill=selected && opener.id==='led-openDrawerBtn';
    const tx=original || (prefill && (rows.find(t=>t.id===pinned)||rows.find(t=>t.game===selected)));
    entry={id:original?.id??nextTxId(),original,base:transactions,opener,panelTop:byId('panel').scrollTop,rowsTop:byId('rows').scrollTop};
    form.reset();
    setEntryState('editing');
    byId('entryTitle').textContent=original?uiText('更正消费记录'):prefill?uiText('追加游戏支出'):uiText('记一笔游戏支出');
    byId('inputDate').value=original?.date||todayStamp();
    if (tx) byId('inputGameName').value=tx.game;
    form.elements.subType.value=tx?.subType||types[part]?.[0]||(activeCat==='buyout'?'本体买断':'氪金');
    renderTags();
    if (original) {
      byId('inputItemTag').value=original.tag;
      byId('inputAmount').value=original.amount;
    }
    drawer.hidden=false;
    form.scrollTop=0;
    ledger.querySelector('.led-side').hidden=true;
    ledger.querySelectorAll('.led-tools,.led-index,.led-stream,.led-metrics').forEach(el=>el.inert=true);
    document.getElementById('rhine-rotate-hit').inert=true;
    byId('probe').hidden=true;
    guide.classList.add('draft');
    preview();
    byId(tx?'inputAmount':'inputGameName').focus();
    if (original) byId('inputAmount').select();
  }
  function closeDrawer(saved) {
    if (!entry || (!saved && entry.state==='pending')) return;
    const {opener,base,panelTop,rowsTop,original}=entry;
    entry=null;
    drawer.hidden=true;
    byId('edgeNote').hidden=true;
    motif?.setLedgerDraft?.('');
    ledger.querySelector('.led-side').hidden=false;
    ledger.querySelectorAll('.led-tools,.led-index,.led-stream,.led-metrics').forEach(el=>el.inert=false);
    document.getElementById('rhine-rotate-hit').inert=false;
    guide.classList.remove('draft');
    if (saved) {
      expanded=false;
      selectTx(saved,original && (groupReturn?.id===saved.id || streamReturn?.id===saved.id));
      byId('panel').querySelector('[aria-pressed=true]')?.focus({preventScroll:true});
      return;
    }
    if (base!==transactions) renderAll();
    else restore();
    byId('panel').scrollTop=panelTop;
    byId('rows').scrollTop=rowsTop;
    const edit=original && byId('panel').querySelector(`[data-edit="${rows.findIndex(t=>t.id===original.id)}"]`);
    (opener.isConnected?opener:edit||byId('openDrawerBtn')).focus({preventScroll:true});
  }
  // Project bridge centers from the renderer. Keep the center long-press disc unobstructed.
  function positionAxis() {
    const ends=['29','0'].map(group=>{
      const a=points.find(p=>p.key==='A:'+group), b=points.find(p=>p.key==='B:'+group);
      return a && b && {x:(a.x+b.x)/2,y:(a.y+b.y)/2};
    });
    if (ends.some(p=>!p)) return;
    const [left,right]=ends;
    const gap=(right.x-left.x)*.13+12;
    // One box spans the projected axis. Keep all four labels level and clear of the rotating chains.
    const box=[left.x,right.y-gap,right.x-left.x,left.y-right.y+2*gap].map(Math.round);
    const style=`left:${box[0]}px;top:${box[1]}px;width:${box[2]}px;height:${box[3]}px`;
    if (axis.getAttribute('style')!==style) axis.setAttribute('style',style);
    if (!markedKeys.length || entry) return;
    const [latest,...rest]=markedKeys.map(key=>points.find(p=>p.key===key)).filter(Boolean);
    if (!latest) return;
    marks.lastElementChild.setAttribute('cx',latest.x);
    marks.lastElementChild.setAttribute('cy',latest.y);
    marks.firstElementChild.setAttribute('d',rest.map(p=>`M${p.x-1.5} ${p.y-5}l3 10`).join(' '));
  }
  slot.addEventListener('rhine-ledger-projection',e=>{
    if (ledger.inert) return;
    points=e.detail;
    positionAxis();
    const point=points.find(p=>p.key===targetKey);
    if (!point || !anchor?.isConnected) {guide.style.visibility='hidden';return;}
    const rect=anchor.getBoundingClientRect();
    const probe=anchor===byId('probe');
    const left=rect.right<innerWidth/2;
    const x=left?rect.right:rect.left,y=rect.top+rect.height/2;
    const bend=x+(left?16:-16);
    const clip=anchor.closest('#led-panel,#led-games,#led-rows,.entry-drawer');
    const bounds=clip?.getBoundingClientRect();
    if (bounds && (y<bounds.top||y>bounds.bottom)) {guide.style.visibility='hidden';return;}
    guide.style.visibility='visible';
    const origin=probe?`M${Math.max(rect.left+10,Math.min(rect.right-10,point.x))} ${rect.bottom}`:`M${x} ${y}H${bend}`;
    guide.firstElementChild.setAttribute('d',`${origin}L${point.x} ${point.y}`);
    const pin=guide.lastElementChild;
    pin.setAttribute('cx',point.x); pin.setAttribute('cy',point.y);
  });
  function nearBridge(e) {
    if (ledger.inert || !drawer.hidden || e.target.closest('#ui-ledger,button,input,#rhine-rotate-hit,.hud-tr')) return null;
    let near=null,dist=13;
    for (const p of points) {
      if (!map.has(p.key)) continue;
      const d=Math.hypot(p.x-e.clientX,p.y-e.clientY);
      if (d<dist) {dist=d;near=p;}
    }
    return near;
  }
  document.addEventListener('pointermove',e=>{
    if (ledger.inert||!drawer.hidden) return;
    const p=nearBridge(e);
    if (!p) {if (hoveredKey) {restore(); const item=e.target.closest(inspectable); if(item) inspect(item);}return;}
    const list=map.get(p.key);
    hoveredKey=p.key;
    const probe=byId('probe');
    probe.hidden=false;
    probe.textContent=bucketDates(p.key)+' · '+bucketType(list)+' · '+RhineI18n.count(list.length,'笔')+' · '+money(sum(list));
    const box=axis.getBoundingClientRect();
    const width=probe.offsetWidth;
    const margin=Math.max(8,Math.min(box.left,(innerWidth-width)/2));
    probe.style.left=Math.max(margin,Math.min(innerWidth-width-margin,p.x-width/2))+'px';
    probe.style.top=Math.max(8,Math.min(box.top,p.y)-probe.offsetHeight-14)+'px';
    highlight(list,probe,p.key);
  });
  document.addEventListener('click',e=>{
    const p=nearBridge(e);
    if (!p) return;
    const list=map.get(p.key);
    resetNavigation();
    if (list.length===1) chooseGame(list[0].game,list[0].id);
    else openBucket(list[0]);
  });
  const inspectable='[data-game-index],[data-row],[data-group],[data-part],[data-metric-side]';
  function inspect(el) {
    if (!drawer.hidden) return;
    const d=el.dataset;
    if (d.gameIndex!==undefined) highlight(games[d.gameIndex].list,el);
    if (d.group!==undefined) highlight(map.get(indexKey(rows[d.group])),el);
    if (d.row!==undefined) {
      const tx=rows[d.row];
      highlight(selected===tx.game?rows.filter(t=>t.game===selected):[tx],el,indexKey(tx),tx.id===pinned);
    }
    if (d.part!==undefined) highlight(categoryRows.filter(t=>t.subType===types[d.part][0]),el);
    if (d.metricSide!==undefined) highlight(rows.filter(t=>!d.metricSide||sideOf(t)===d.metricSide),el);
  }
  function init() {
    for (const event of ['pointerover','focusin','pointerout','focusout']) {
      ledger.addEventListener(event,e=>{
        const el=e.target.closest(inspectable);
        if (!el||el.contains(e.relatedTarget)) return;
        if (event.endsWith('out')) restore(); else inspect(el);
      });
    }
    ledger.addEventListener('click',e=>{
      const el=e.target.closest('button,[data-part]');
      if (!el) return;
      const d=el.dataset;
      if (d.period||d.metricSide!==undefined||el.closest('.cat-tabs')) {
        if (d.period) activePeriod=d.period;
        else {
          activeCat=d.cat||({A:'buyout',B:'gacha'}[d.metricSide]||'all');
          part=-1;
        }
        resetNavigation();
        selected=pinned='';renderAll();
        if (d.metricSide!==undefined) byId('metrics').querySelector('[aria-pressed=true]').focus({preventScroll:true});
      } else if (d.gameIndex!==undefined) {
        const name=games[d.gameIndex].game;
        chooseGame(selected===name?'':name);
      } else if (d.edit!==undefined) {
        openDrawer(el,rows[d.edit]);
      } else if (d.group!==undefined) {
        const tx=rows[d.group];
        streamReturn={id:tx.id,kind:'group',expanded,top:byId('rows').scrollTop};
        openBucket(tx);
      } else if (d.row!==undefined) {
        const tx=rows[d.row];
        if (el.closest('#led-panel')&&selected===tx.game) {
          pinned=pinned===tx.id?'':tx.id;
          byId('panel').querySelectorAll('[data-row]').forEach(btn=>btn.setAttribute('aria-pressed',rows[btn.dataset.row].id===pinned));
          restore();
        } else if (el.closest('#led-panel') && bucketId!=null) {
          chooseGame(tx.game,tx.id,true);
        } else {
          const source={id:tx.id,kind:'row',expanded,top:byId('rows').scrollTop};
          expanded=false;renderStream();chooseGame(tx.game,tx.id);
          streamReturn=source;
        }
        if (pinned === tx.id) window.RhineAudio?.voice('locate');
      } else if (d.part!==undefined) {
        part=part===+d.part?-1:+d.part;
        renderAll();
        byId('panel').querySelector(`button[data-part="${d.part}"]`)?.focus({preventScroll:true});
      } else if (el.id==='led-close') goBack();
      else if (el.id==='led-expand') {expanded=!expanded;renderStream();}
      else if (el.id==='led-openDrawerBtn'||el.id==='led-otherGame') openDrawer(el);
      else if (el.id==='led-closeDrawerBtn'||el.id==='led-cancelDrawerBtn') closeDrawer();
      else if (el.id==='led-rhine-return') {
        motif?.rotate('mobius');
      }
    });
    document.addEventListener('keydown',e=>{
      if (e.isComposing || e.keyCode===229 || ledger.inert || e.key!=='Escape' ||
          e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || e.repeat || document.querySelector('dialog[open]')) return;
      if (!drawer.hidden) closeDrawer();
      else if (expanded) {expanded=false;renderStream();}
      else if (selected || currentBucket()) goBack();
    });
    form.addEventListener('input',e=>{
      if (e.target.name==='subType') renderTags();
      preview();
    });
    byId('subtagChips').addEventListener('click',e=>{
      const chip=e.target.closest('[data-tag]');
      if (!chip) return;
      byId('inputItemTag').value=chip.dataset.tag;
      byId('inputItemTag').focus();
      preview();
    });
    form.addEventListener('submit',async e=>{
      e.preventDefault();
      if (!entry || entry.state==='pending') return;
      const tx=readEntry(), original=entry.original;
      if (!tx.game||!tx.tag) return showToast(uiText('请填写游戏名称和备注'));
      if (!tx.category) return showToast(uiText('请选择消费类型'));
      if (!isValidDateStamp(tx.date)) return showToast(uiText('请选择有效日期'));
      const announce = window.RhineAudio?.receipt();
      setEntryState('pending');
      try {
        await saveTransaction(tx,null,original);
      } catch {
        announce?.('unconfirmed');
        setEntryState('failed');
        byId('submit').focus();
        showToast(uiText('保存未确认，输入已保留，请重试'));
        return;
      }
      deleting.delete(tx.id);
      closeDrawer(tx);
      motif?.pulseLedger?.(indexKey(tx));
      announce?.(original ? 'edit' : 'record');
      showToast(tx.game+(original?uiText(' · 已更正 '):uiText(' · 已入账 '))+money(tx.amount));
    });

    // Initial Boot：界面先就位，账本数据等第一次切到账本页或 AI 调用时再读盘渲染
    if (ledger.hasAttribute('data-visible')) ensureHydrated();
    new MutationObserver(() => {
      if (ledger.hasAttribute('data-visible')) {
        const refresh = !!ledgerHydratePromise;
        ensureHydrated().then(ok => {
          if (!ok || ledger.inert) return;
          if (refresh && !entry) renderAll();
          revealArchiveCards(byId('games'));
        });
      }
      else {
        guide.style.visibility='hidden';
        byId('probe').hidden=true;
        motif?.setLedgerFocus?.([]);
      }
    }).observe(ledger, { attributes: true, attributeFilter: ['data-visible'] });

    function filterByPeriod(list, period) {
      const range=periodRange(period,list);
      return list.filter(tx=>inRange(tx,range));
    }

    window.RhineLedger = {
      async flushPending() {
        if (ledgerHydratePromise) await ledgerHydratePromise;
        let pending;
        do {
          pending = ledgerSaveQueue;
          await pending;
        } while (pending !== ledgerSaveQueue);
        if (entry?.state==='failed') throw new Error(uiText('账本有未保存的输入，请重试或取消'));
        if (unconfirmedWrites.size) {
          // Failed operations never entered the committed snapshot. Report them
          // once at the boundary without turning a rollback into a permanent lock.
          unconfirmedWrites.clear();
          throw new Error(uiText('账本写入未确认，请核对记录后重试'));
        }
      },
      async list(opts = {}) {
        if (!await ensureHydrated()) return {ok:false, code:'ledger_read_failed', message:uiText('账本读取失败，请重试')};
        const period = ['month', 'quarter', 'year', 'all'].includes(opts.period) ? opts.period : 'all';
        const gameFilter = typeof opts.game === 'string' ? opts.game.trim() : '';
        const limit = Number.isInteger(opts.limit) && opts.limit >= 1 && opts.limit <= 500 ? opts.limit : 50;

        let filtered = filterByPeriod(transactions, period);
        if (gameFilter) filtered = filtered.filter(tx => tx.game === gameFilter);
        const sorted = [...filtered].sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));

        const buyoutTotal = Math.round(sorted.filter(t => t.category === 'buyout').reduce((s, t) => s + t.amount, 0) * 100) / 100;
        const gachaTotal = Math.round(sorted.filter(t => t.category === 'gacha').reduce((s, t) => s + t.amount, 0) * 100) / 100;
        const total = Math.round((buyoutTotal + gachaTotal) * 100) / 100;

        const bySubType = SUB_TYPE_CONFIG.map(cfg => ({
          subType: cfg.key,
          total: Math.round(sorted.filter(t => t.subType === cfg.key).reduce((s, t) => s + t.amount, 0) * 100) / 100,
        }));

        const gameTotals = new Map();
        sorted.forEach(tx => {
          const entry = gameTotals.get(tx.game) || { game: tx.game, category: tx.category, total: 0, count: 0 };
          entry.total = Math.round((entry.total + tx.amount) * 100) / 100;
          entry.count += 1;
          gameTotals.set(tx.game, entry);
        });
        const byGame = Array.from(gameTotals.values()).sort((a, b) => b.total - a.total);
        const knownGames = Array.from(new Set(transactions.map(t => t.game)));

        const returned = sorted.slice(0, limit).map(tx => ({
          id: tx.id,
          date: tx.date,
          game: tx.game,
          category: tx.category,
          subType: tx.subType,
          tag: tx.tag,
          amount: tx.amount,
        }));

        return {
          ok: true,
          period,
          game: gameFilter || null,
          today: todayStamp(),
          currency: ledgerCurrency,
          summary: {
            total,
            buyoutTotal,
            gachaTotal,
            count: sorted.length,
            bySubType,
            byGame,
          },
          knownGames,
          returnedCount: returned.length,
          transactions: returned,
        };
      },

      async add(entry = {}, requestId, signature) {
        if (!await ensureHydrated()) return {ok:false, code:'ledger_read_failed', message:uiText('账本读取失败，请重试')};
        const game = typeof entry.game === 'string' ? entry.game.trim() : '';
        const subType = typeof entry.subType === 'string' ? entry.subType.trim() : '';
        const tag = typeof entry.tag === 'string' ? entry.tag.trim() : '';
        const rawAmount = Number(entry.amount);
        const rawDate = typeof entry.date === 'string' ? entry.date.trim() : '';

        if (!game || game.length > 64) {
          return { ok: false, code: 'invalid_arguments', message:uiText('请提供有效的游戏名称（1到64个字符）') };
        }
        if (!Object.prototype.hasOwnProperty.call(SUB_TYPE_CATEGORY, subType)) {
          return { ok: false, code: 'invalid_arguments', message:uiText('消费类别必须为：氪金、大小月卡/通行证、本体买断 或 DLC/扩展包') };
        }
        if (!tag || tag.length > 120) {
          return { ok: false, code: 'invalid_arguments', message:uiText('请提供有效的消费内容（1到120个字符）') };
        }
        if (!Number.isFinite(rawAmount) || rawAmount <= 0 || rawAmount > 9999999 || Math.round(rawAmount * 100) !== Math.round(rawAmount * 10000) / 100) {
          return { ok: false, code: 'invalid_arguments', message:uiText('金额必须为大于0且最多两位小数的有效数字') };
        }
        if (rawDate && !isValidDateStamp(rawDate)) {
          return { ok: false, code: 'invalid_arguments', message:uiText('消费日期必须为有效的YYYY-MM-DD日期') };
        }

        const category = SUB_TYPE_CATEGORY[subType];
        const amount = Math.round(rawAmount * 100) / 100;
        const tx = {
          id: nextTxId(),
          date: rawDate || todayStamp(),
          game,
          category,
          subType,
          tag,
          amount,
        };

        const success = {
          ok: true,
          applied: true,
          saved: true,
          message: `${uiText("已记录")}「${tx.game}」${uiText(tx.subType)} ¥${tx.amount}（${tx.tag}，${tx.date}）`,
          transaction: tx,
        };
        const receipt = requestId && signature ? {[requestId]:{signature, result:success}} : null;
        const announce = ledger.hasAttribute('data-visible') ? window.RhineAudio?.receipt() : null;
        try {
          await saveTransaction(tx, receipt, null, 'assistant:'+(requestId || tx.id));
        } catch (error) {
          if (ledger.hasAttribute('data-visible')) announce?.('unconfirmed');
          showToast(uiText('助手记账未确认')+' · '+tx.game+' '+money(tx.amount));
          return {
            ok: false,
            code: 'save_failed',
            applied: false,
            saved: false,
            message: uiText('账本写入未确认，请核对记录后重试') + ' · ' + error.message,
            transaction: tx,
          };
        }
        refreshCommitted(tx);
        if (ledger.hasAttribute('data-visible')) {
          announce?.('record');
          showToast(`AI_LOGGED // [${tx.game}] ¥${tx.amount} · ${uiText(tx.subType)}`);
        }
        return success;
      },
    };
  }

  init();
})();
