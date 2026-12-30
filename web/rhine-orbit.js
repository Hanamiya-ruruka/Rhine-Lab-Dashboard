/* 莱茵生命观测终端 · 日常档案、环上投影与标本面板 */
(function () {
  const shell = document.getElementById('rhine-shell');
  const orbitNodesEl = document.getElementById('orbitNodes');
  const calloutLinesSvg = document.getElementById('orbitCalloutLines');
  const specimenPanel = document.getElementById('specimenPanel');
  const specimenBody = document.getElementById('specimenBody');
  const specimenTitle = document.getElementById('specimenTitle');
  const specimenIndex = document.getElementById('specimenIndex');
  const specimenStatusTag = document.getElementById('specimenStatusTag');
  const specimenGhost = document.getElementById('specimenGhost');
  const specimenLaunchBtn = document.getElementById('specimenLaunchBtn');
  const specimenCloseBtn = document.getElementById('specimenCloseBtn');
  const railTelemetry = document.getElementById('railTelemetry');
  const filterBadge = document.getElementById('filterBadge');
  let selectedIndex = -1;

  // 1. 入场描边生长启动
  requestAnimationFrame(() => {
    setTimeout(() => shell.classList.add('booted'), 100);
  });

  let returnFocus;
  const archive = document.querySelector('.archive-inline');
  const tools = document.querySelector('.daily-tools');
  const logButton = document.getElementById('toggleLog');
  let selectedId = null;
  let previewId = null;
  let hoverDelay;
  function endPreview() {
    clearTimeout(hoverDelay);
    if (!specimenPanel.hidden) return;
    window.RhineMotif?.clearFocus?.();
    if (previewId != null) highlight(null, false);
  }
  orbitNodesEl.addEventListener('keydown', event => {
    if (!['ArrowDown','ArrowUp'].includes(event.key)) return;
    const rows = [...orbitNodesEl.children].filter(n => !n.hidden);
    const index = rows.indexOf(event.target.closest('.orbit-node'));
    if (index < 0) return;
    event.preventDefault();
    const next = rows[index + (event.key === 'ArrowDown' ? 1 : -1)];
    next?.querySelector('.node-main-click').focus();
  });
  // Animate only the feedback owned by this control, leaving the retrieval timeline alone.
  function feedback(el, frames, duration, delay = 0) {
    if (!el?.animate || motionReduce() || shell.hasAttribute('data-daily-off')) return;
    el.animate(frames, {duration, delay, easing:'cubic-bezier(.2,.72,.2,1)', fill:'backwards'});
  }

  function setLog(expanded) {
    if (expanded === (logButton.getAttribute('aria-expanded') === 'true')) return;
    logButton.setAttribute('aria-expanded', String(expanded));
    logButton.textContent = expanded ? uiText('收起 −') : uiText('展开 ＋');
    logButton.closest('.stage-console').classList.toggle('expanded', expanded);
    renderDailyLog();
    document.getElementById('fakeTerminalFeed').scrollTop = 0;
    if (expanded) feedback(logButton.closest('.stage-console'),
      [{clipPath:'inset(85% 0 0)',translate:'0 12px'}, {clipPath:'inset(0)',translate:'0 0'}], 235);
  }
  logButton.onclick = () => setLog(logButton.getAttribute('aria-expanded') !== 'true');
  document.addEventListener('click', e => {
    if (!tools.contains(e.target) || e.target.closest('.batch button')) tools.open = false;
  });
  document.addEventListener('keydown', e => {
    if (e.isComposing || e.keyCode===229 || e.key !== 'Escape' || e.repeat || shell.hasAttribute('data-daily-off') ||
        document.querySelector('dialog[open]')) return;
    if (tools.open) tools.open = false;
    else if (!specimenPanel.hidden) closeSpecimen();
    else setLog(false);
  });

  // ── 锚点投影：与 3D 环体同一套几何与相机（rhine-motif.js 的 rl_curve + focal 投影）──
  // 旧实现把锚点放在 SVG 的 r=215 圆弧上，环体换成 Gerono 双纽线后引线就悬空了。
  function computeExternalOrbit(idx, total) {
    const half = Math.ceil(total / 2);
    const spread = Math.min(380, Math.max(200, (half - 1) * 145));
    const left = idx < half;
    const count = left ? half : total - half;
    const rank = left ? idx : idx - half;
    const ratio = count === 1 ? 0 : rank / (count - 1) - 0.5;
    const cardX = left ? 205 : 995;
    const cardY = 285 + ratio * spread;
    return {
      side: left ? 'left' : 'right',
      cardX, cardY,
    };
  }

  function closeSpecimen() {
    if (specimenPanel.hidden || !specimenPanel.dataset.idx) return;
    window.RhineAudio?.voice('close');
    specimenPanel.dataset.idx = '';
    specimenPanel.inert = true;
    clearTimeout(hoverDelay);
    const returningId = selectedId;
    selectedId = previewId = null;
    selectedIndex = -1;
    window.RhineMotif?.clearFocus?.();
    window.RhineMotif?.setMenuFrame?.(null);
    syncActiveFin();
    const opacity = getComputedStyle(specimenPanel).opacity;
    panelAnimation?.cancel();
    const finish = () => {
      panelAnimation = null;
      specimenPanel.hidden = true;
      shell.classList.remove('has-selection');
      archive.inert = false;
      renderOrbit();
      const origin = [...orbitNodesEl.children].find(n => n.dataset.id === returningId && !n.hidden);
      const source = returnFocus && [...document.querySelectorAll(returnFocus)].find(el => el.dataset.id === returningId);
      const target = source || origin?.querySelector('.node-main-click') || document.querySelector('.filter-tabs .active');
      target.focus({preventScroll:true});
      // Restoring keyboard focus after Escape must not pin the last file.
      if (!target.matches(':hover,:focus-visible')) endPreview();
    };
    if (motionReduce() || typeof specimenPanel.animate !== 'function') { finish(); return; }
    const anim = panelAnimation = specimenPanel.animate(
      [{ opacity }, { opacity: 0, offset: 0.20 }, { opacity: 0 }],
      { duration: 510, easing: 'linear', fill: 'forwards' }
    );
    const finishClosing = () => {
      clearTimeout(timeout);
      if (panelAnimation !== anim) return;
      finish();
      anim.cancel();
    };
    const timeout = setTimeout(finishClosing, 655);
    anim.addEventListener('finish', finishClosing, { once: true });
  }
  specimenCloseBtn.addEventListener('click', closeSpecimen);

  // 总览数字与分段刻度共享同一份有效游戏计数。
  function fillStrip(stripEl, done, total) {
    if (!stripEl) return;
    const n = Math.max(0, Math.min(48, Number(total) || 0));
    if (stripEl.children.length !== n) {
      stripEl.innerHTML = Array.from({ length: n }, () => '<i></i>').join('');
    }
    const d = Math.max(0, Number(done) || 0);
    const before = Number(stripEl.dataset.count);
    stripEl.dataset.count = d;
    const changed = Number.isFinite(before) && before !== d;
    const direction = d > before ? 1 : -1;
    [...stripEl.children].forEach((cell, i) => {
      cell.classList.toggle('on', i < d);
      if (changed && (i < d) !== (i < before)) {
        const frames = [{clipPath:'inset(0 100% 0 0)'}, {clipPath:'inset(0)'}];
        feedback(cell, direction > 0 ? frames : [
          {background:'var(--ink)',clipPath:'inset(0)'}, {background:'var(--ink)',clipPath:'inset(0 100% 0 0)'}
        ], 185, 40 + Math.min(6, Math.abs(i - Math.min(before,d))) * 24);
      }
    });
    if (changed) feedback(stripEl.previousElementSibling.querySelector('strong'),
      [{translate:'0 ' + direction * 40 + '%',opacity:.25}, {translate:'0 0',opacity:1}], 180, 30);
    if (d !== Number(total)) stripEl.classList.remove('just-completed');
  }

  function renderSummary(games) {
    const total = games.length;
    const daily = games.filter(g => g.daily).length;
    const weekly = games.filter(g => g.weekly).length;
    const monthly = games.filter(g => g.cardLeft > 0).length;
    for (const [key, count] of Object.entries({daily, weekly, monthly})) {
      document.getElementById(key).textContent = count;
      fillStrip(document.getElementById('strip-' + key), count, total);
    }
    document.getElementById('daily-total').textContent = total;
    document.getElementById('weekly-total').textContent = total;
    const note = document.getElementById('summary');
    if (RhineI18n.japanese) {
      note.textContent = !total ? '設定からゲームを追加してください。' : daily === total ?
        '今日のデイリーはすべて完了。あとはご自由に。' : `今日のデイリーはあと${total - daily}本です。`;
    } else if (RhineI18n.english) {
      const left = total - daily;
      note.textContent = !total ? 'Add games in Settings.' : left ?
        left + (left === 1 ? ' check-in left today.' : ' check-ins left today.') : 'All done. The rest of the day is yours.';
    }
    else if (!total) note.textContent = '还没有游戏。打开「设置」添加，或在设置里恢复默认。';
    else if (daily === total) note.textContent = '今日已完成，剩下的时间留给自己。';
    else note.textContent = `还有 ${total - daily} 款游戏的日常待完成。`;
  }

  // ── 右栏：每款游戏 = 版本剩余 + 角色池/武器池两条抽卡进度 ──
  const VERSION_CYCLE_DAYS = 28;
  document.getElementById('versionCycleDays').textContent = VERSION_CYCLE_DAYS;

  function readWish(game, pool) {
    return {pulls:game[pool+'Pulls'], total:game[pool+'Fixed'], guaranteed:game[pool+'Guaranteed']};
  }

  // Both strands run bottom to top. A normalized length lets each pool
  // advance independently without changing the geometry of the other.
  function poolGauge() {
    const a = 'M27 56 C27 46 45 46 45 36 S27 26 27 16';
    const b = 'M45 56 C45 46 27 46 27 36 S45 26 45 16';
    const strand = (path, key) => `<path d="${path}" class="strand-base"/>
      <path d="${path}" pathLength="100" class="strand ${key}"/>`;
    return `<svg viewBox="0 0 72 72" class="gauge" fill="none" aria-hidden="true">
      <circle cx="36" cy="36" r="34" pathLength="120" stroke-dasharray=".5 2.5" stroke="#8e897e" stroke-width="2"/>
      <circle cx="36" cy="36" r="29" stroke="#d6d3cb" stroke-width="4"/>
      <circle cx="36" cy="36" r="29" pathLength="100" transform="rotate(-90 36 36)" class="version-arc" stroke-width="4"/>
      <g class="helix"><g transform="rotate(45 36 36)">
      <path d="M28 19H44 M31 23H41 M31 29H41 M28 33H44 M27 37H45 M30 41H42 M31 49H41 M28 53H44" stroke="#afa99f" stroke-width="1.4"/>
      ${strand(a,'character')}${strand(b,'banner')}
      </g></g>
    </svg>`;
  }

  // Freeze the last visible reading while the dossier covers the instruments.
  // On return each channel travels from that reading to its own new value.
  function setGauge(g, selector, value) {
    const path = g.querySelector(selector);
    path.setAttribute('stroke-dasharray', value + ' 100');
    const startup=document.documentElement.dataset.startup;
    if (archive.inert || (startup && startup!=='deploy')) return;
    const first = path.dataset.game !== g.dataset.id;
    const old = first ? 0 : Number(path.dataset.reading);
    path.dataset.game = g.dataset.id;
    path.dataset.reading = value;
    if (old === value || skipGaugeIntro) return;
    path.getAnimations().forEach(anim => anim.cancel());
    const strand = path.classList.contains('strand');
    const delay = first ? Number(g.dataset.idx) * 32 + (strand ? 105 : 0) : 90;
    const deploy=startup==='deploy';
    feedback(path, [{strokeDasharray:old + ' 100'}, {strokeDasharray:value + ' 100'}],
      deploy ? 410 : first ? 530 : 355, delay + (deploy ? 460 : 0));
    if (!first && strand && value === 100)
      feedback(path, [{strokeWidth:3.8},{strokeWidth:6},{strokeWidth:3.8}], 300, delay + 310);
  }

  let skipGaugeIntro=false;
  window.addEventListener('rhine:boot-deploy',renderPoolGauges,{once:true});
  window.addEventListener('rhine:boot-end',event=>{
    skipGaugeIntro=event.detail.skipped;
    if (skipGaugeIntro) archive.querySelectorAll('.version-arc,.strand').forEach(path=>path.getAnimations().forEach(anim=>anim.cancel()));
    renderPoolGauges();
    skipGaugeIntro=false;
  },{once:true});
  function renderPoolGauges() {
    const list = document.getElementById('poolList');
    if (!list || !state) return;
    const games = activeGames();
    if (list.children.length !== games.length) {
      list.innerHTML = games.map(() => `
        <button type="button" class="pool-group">
          <span class="pool-title"><span class="pool-code"></span><strong class="pver"></strong></span>
          <span class="pool-values">
            <span class="character"><b class="c-txt"></b></span>
            <span class="banner"><b class="w-txt"></b></span>
          </span>
          ${poolGauge()}
          <strong class="pdays"></strong>
        </button>`).join('');
    }

    games.forEach((game, i) => {
      const days = versionDays(game.versionEndDate);
      const character = readWish(game, 'character');
      const banner = readWish(game, 'banner');
      const g = list.children[i];
      if (!g) return;
      g.dataset.id = game.id;
      g.dataset.idx = String(i);
      const code = pad(i+1);
      g.querySelector('.pool-code').textContent = code;
      const empty = days == null && ![character,banner].some(w=>w.pulls || w.total || w.guaranteed);
      g.classList.toggle('unconfigured', empty);
      g.classList.toggle('is-done', game.daily);
      g.querySelector('.pver').textContent = game.name.trim();
      const pct = days == null ? 0 : Math.max(0, Math.min(100, 100 * days / VERSION_CYCLE_DAYS));
      g.classList.toggle('is-low', days != null && days >= 0 && days < 5);
      g.querySelector('.pdays').textContent = empty ? uiText('＋ 设置') : days < 0 ? uiText('已结束') : days == null ? uiText('未设置') : days + uiText('天');
      const label = [code, g.querySelector('.pver').textContent, g.querySelector('.pdays').textContent];
      if (g.classList.contains('is-done')) label.push(uiText('日常已完成'));
      if (days != null && days >= 0) label.push(Math.round(pct) + '%');
      setGauge(g, '.version-arc', pct);
      for (const [key, txtSel, w] of [['character', '.c-txt', character], ['banner', '.w-txt', banner]]) {
        const progress = w.total > 0 ? Math.max(0, Math.min(100, 100 * w.pulls / w.total)) : 0;
        setGauge(g, '.strand.' + key, progress);
        const text = g.querySelector(txtSel);
        text.textContent = w.total > 0 ? `${w.pulls}/${w.total}` : w.pulls ? `${w.pulls}/—` : '—';
        text.parentElement.classList.toggle('guaranteed', w.guaranteed);
        text.parentElement.title = w.guaranteed ? uiText('大保底') : '';
        label.push((key === 'character' ? uiText('角色 ') : uiText('武器 ')) + text.textContent + text.parentElement.title);
      }
      g.title = label.join(' · ') + ' · '+uiText('查看档案');
      g.setAttribute('aria-label', g.title);
    });
  }

  const filters = document.querySelectorAll('.filter-tabs button[data-filter]');
  for (const btn of filters) btn.addEventListener('click', () => {
    for (const tab of filters) tab.classList.toggle('active', tab === btn);
    applyFilterVisual();
  });

  function applyFilterVisual() {
    const todo = document.querySelector('.filter-tabs .active')?.dataset.filter === 'todo';
    const nodes = [...orbitNodesEl.children];
    const reflow = filterBadge.textContent !== (todo ? 'PENDING' : 'ALL') &&
      nodes.some(n => n.hidden !== (todo && n.classList.contains('is-done')));
    const tops = reflow && !motionReduce() ? nodes.map(n => n.hidden ? null : n.getBoundingClientRect().top) : null;
    nodes.forEach(n => { n.hidden = todo && n.dataset.id !== selectedId && n.classList.contains('is-done'); });
    if (tops) nodes.forEach((n,i) => {
      if (n.hidden) return;
      const offset = tops[i] == null ? -8 : tops[i] - n.getBoundingClientRect().top;
      if (offset) feedback(n, [{transform:'translateY(' + offset + 'px)',opacity:tops[i] == null ? 0 : 1},
        {transform:'none',opacity:1}], 220);
    });
    filters.forEach(btn => btn.setAttribute('aria-pressed', String(btn.classList.contains('active'))));
    const visible = nodes.filter(n => !n.hidden);
    const empty = document.getElementById('rosterEmpty');
    empty.hidden = visible.length > 0;
    empty.textContent = nodes.length ? uiText('今日日常已完成') : uiText('请在设置中添加游戏');
    filterBadge.textContent = todo ? 'PENDING' : 'ALL';
    for (const el of calloutLinesSvg.children) el.classList.toggle('is-filtered-out', !!nodes[el.dataset.idx]?.hidden);
    const source = archive.querySelector('[data-id]:focus, [data-id]:hover');
    const preferred = nodes.find(n => n.dataset.id === selectedId) || source || visible.find(n => n.dataset.id === previewId);
    highlight(preferred?.dataset.id ?? null, false);
  }

  function syncActiveFin() {
    const motif = window.RhineMotif;
    if (!motif) return;
    const activeId = selectedId ?? previewId;
    const nodes = [...orbitNodesEl.children];
    const idx = activeId == null ? -1 : nodes.findIndex(n => n.dataset.id === activeId);
    const param = idx >= 0 ? calloutParams[idx] : null;
    if (param == null) motif.clearSelect?.();
    else motif.selectAt?.(param, true);
  }

  let lastLinkedId;
  function highlight(id, direct) {
    const previous = orbitNodesEl.querySelector('.linked')?.dataset.id || lastLinkedId;
    const entering = id != null && id !== previewId && specimenPanel.hidden;
    previewId = id;
    const nodes = [...orbitNodesEl.children];
    const idx = nodes.findIndex(n => n.dataset.id === id);
    for (const el of [...nodes, ...document.querySelectorAll('#poolList .pool-group'), ...calloutLinesSvg.children])
      el.classList.toggle('linked', Number(el.dataset.idx) === idx);
    if (idx >= 0) {
      const from = nodes.find(n => n.dataset.id === previous && !n.hidden);
      const offset = from && from !== nodes[idx] && !motionReduce() ? from.offsetTop - nodes[idx].offsetTop : 0;
      nodes[idx].style.setProperty('--rail-offset', offset + 'px');
      lastLinkedId = id;
    }
    document.querySelectorAll('#history [data-id]').forEach(el =>
      el.classList.toggle('linked', el.dataset.id === id));
    if (entering && idx >= 0) {
      const line = calloutLinesSvg.querySelector('path[data-idx="' + idx + '"]');
      feedback(line, [{strokeDasharray:'100 100',strokeDashoffset:-100},
        {strokeDasharray:'100 100',strokeDashoffset:0}], 180);
      feedback(line?.nextElementSibling, [{strokeWidth:1}, {strokeWidth:5}, {strokeWidth:1}], 200, 75);
    }
    syncActiveFin();
    if (direct && specimenPanel.hidden && calloutParams[idx] != null) {
      clearTimeout(hoverDelay);
      hoverDelay = setTimeout(() => {
        if (specimenPanel.hidden && previewId === id && !shell.hasAttribute('data-daily-off'))
          window.RhineMotif?.focusAt?.(calloutParams[idx]);
      }, 78);
    }
  }
  for (const list of [orbitNodesEl, document.getElementById('poolList'), document.getElementById('history')]) {
    function preview(e) {
      const row = e.target.closest('[data-id]');
      if (row && !row.contains(e.relatedTarget) && specimenPanel.hidden) highlight(row.dataset.id, true);
    }
    list.addEventListener('pointerover', preview);
    list.addEventListener('focusin', e => {
      if (list !== orbitNodesEl || e.target.matches(':focus-visible')) preview(e);
    });
    list.addEventListener('pointerout', e => {
      const row = e.target.closest('[data-id]');
      if (row && !row.contains(e.relatedTarget) && !row.matches(':focus-visible')) endPreview();
    });
    list.addEventListener('focusout', endPreview);
    list.addEventListener('pointerleave', endPreview);
  }
  function selectFile(id, source) {
    returnFocus = source;
    selectedId = previewId = id;
    renderOrbit();
    if (!compactStage.matches) {
      orbitNodesEl.querySelector('.is-selected')?.scrollIntoView({block:'nearest'});
    }
  }
  archive.addEventListener('click', event => {
    const source = event.target.closest('[data-id]');
    if (source) selectFile(source.dataset.id, source.matches('.pool-group') ? '#poolList button' : '#history .m-head');
  });
  archive.addEventListener('pointerleave', endPreview);

  // ── 终端日志：记录每天「何时完成了哪个游戏的日常」 ──
  // 主存储是宿主 dataDir/daily-log.json（跨端口、跨启动、清浏览器数据都不丢）；
  // 只有脱离宿主直接开页面时才退回 localStorage。
  const DAILY_LOG_KEY = 'rhine-daily-log-v1';
  const LOG_API = 'api/log';
  const LOG_HOSTED = location.hostname === '127.0.0.1' || location.hostname === 'app.local';
  let dailyLogCache = [];

  function logToken() {
    return window.rhineWebToken || '';
  }
  async function logRequest(method, body) {
    const response = await fetch(LOG_API, {
      method,
      headers: {'Content-Type': 'application/json', 'X-Desktop-Token': logToken()},
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || uiText('日志接口失败'));
    return result;
  }
  function loadLocalLog() {
    try { const log = JSON.parse(localStorage.getItem(DAILY_LOG_KEY) || '[]'); return Array.isArray(log) ? log : []; } catch (e) { return []; }
  }
  function saveLocalLog(list) {
    try { localStorage.setItem(DAILY_LOG_KEY, JSON.stringify(list.slice(-200))); } catch (e) {}
  }

  function renderDailyLog() {
    const feed = document.getElementById('fakeTerminalFeed');
    if (!feed) return;
    const expanded = logButton.getAttribute('aria-expanded') === 'true';
    const list = dailyLogCache.filter(e => e && typeof e === 'object').slice(expanded ? 0 : -2).reverse();
    if (!list.length) {
      feed.innerHTML = '<div class="console-line"><span>'+uiText('IDLE · 勾选任意游戏的「日常」即写入日志')+'</span><span>STANDBY</span></div>';
      return;
    }
    feed.innerHTML = list.map(e => {
      const done = e.act === '完成';
      const label = done ? (e.src === 'auto' ? uiText('自动完成') : uiText('日常完成')) : uiText('已撤销');
      return `<div class="console-line"><span><b class="c-tag">[${escapeHtml(String(e.time ?? ""))}]</b> ${escapeHtml(String(e.code ?? ""))} ${escapeHtml(e.name)} · ${label}</span><span>${escapeHtml(String(e.date ?? ""))}</span></div>`;
    }).join('');
  }

  async function syncDailyLog() {
    if (!LOG_HOSTED) { dailyLogCache = loadLocalLog(); renderDailyLog(); return; }
    try {
      const result = await logRequest('GET');
      if (Array.isArray(result.entries)) dailyLogCache = result.entries;
    } catch (e) {
      dailyLogCache = loadLocalLog();
    }
    renderDailyLog();
  }

  async function logDailyEvent(game, idx, checked, src, day) {
    const now = new Date();
    const entry = {
      time: now.toTimeString().slice(0, 8),
      date: `${now.getMonth() + 1}/${now.getDate()}`,
      code: `SEC-${String(idx + 1).padStart(2, '0')}`,
      name: game.name.trim(),
      gameId: game.id,
      day,
      act: checked ? '完成' : '撤销',
      src: src === 'auto' ? 'auto' : 'user',
    };
    dailyLogCache = dailyLogCache.concat([entry]).slice(-200);
    renderDailyLog();
    const line = document.querySelector('#fakeTerminalFeed .console-line');
    line?.classList.add('is-new');
    feedback(line, [{clipPath:'inset(0 100% 0 0)'},{clipPath:'inset(0)'}], 225, 225);
    feedback(line?.nextElementSibling, [{translate:'0 -100%'},{translate:'0 0'}], 175, 160);
    if (!LOG_HOSTED) { saveLocalLog(dailyLogCache); return; }
    try {
      const result = await logRequest('POST', {action: 'append', entry});
      if (result && Number.isFinite(result.count) && dailyLogCache.length > result.count) {
        dailyLogCache = dailyLogCache.slice(-result.count);
      }
    } catch (e) {
      saveLocalLog(dailyLogCache); // 接口不可用时兜底，下次同步不会丢太多
    }
  }

  const dailyChanges = new Map();
  function stampChanges() {
    for (const [id, checked] of dailyChanges) {
      const row = [...orbitNodesEl.children].find(n => n.dataset.id === id);
      if (!row || row.classList.contains('is-done') !== checked) continue;
      const cell = document.querySelectorAll('#history .cell')[Number(row.dataset.idx)];
      if (checked) feedback(row.querySelector('.daily-tick path'),
        [{strokeDashoffset:1}, {strokeDashoffset:0}], 165);
      else feedback(row.querySelector('.q-daily'), [{opacity:.5},{opacity:1}], 140);
      feedback(cell, checked ? [{scale:1.28,opacity:0},{scale:.91,opacity:1},{scale:1}] :
        [{scale:.75,opacity:.2},{scale:1,opacity:1}], 205, 115);
    }
    dailyChanges.clear();
  }

  // 单项日常变更由 app.js 发出，附带存档使用的业务日。
  // 不再监听 DOM change —— 那条路上出现过「人没撤销、日志多一笔撤销」的幽灵记录。
  window.addEventListener('rhine:daily-change', event => {
    const detail = event.detail || {};
    const games = activeGames();
    const sector = games.findIndex(g => g.id === detail.id);
    if (sector < 0) return;
    logDailyEvent(games[sector], sector, !!detail.value, detail.src, detail.day);
    dailyChanges.set(detail.id, !!detail.value);
    // A save can complete before or after the roster refresh.
    if (!pendingRebuild && orbitNodesEl.children[sector]?.classList.contains('is-done') === !!detail.value)
      stampChanges();
    if (motionReduce() || shell.hasAttribute('data-daily-off')) return;
    if (detail.firstComplete) document.getElementById('strip-daily').classList.add('just-completed');
    const param = calloutParams[sector];
    if (param != null) window.RhineMotif?.pulseFin?.(param, detail.value, detail.firstComplete);
    else window.RhineMotif?.pulseAt?.(sector, games.length);
  });

  // ── 引脚线绑定：锚点不再是椭圆的近似位置，而是环上真实那片鳍片的屏幕坐标 ──
  const calloutRootSvg = calloutLinesSvg ? calloutLinesSvg.ownerSVGElement : null;
  function toViewBox(clientX, clientY) {
    if (!calloutRootSvg) return null;
    const m = calloutRootSvg.getScreenCTM();
    if (!m) return null;
    const pt = calloutRootSvg.createSVGPoint();
    pt.x = clientX; pt.y = clientY;
    const p2 = pt.matrixTransform(m.inverse());
    return { x: p2.x, y: p2.y };
  }

  // Match the CSS breakpoint that hides the SVG but keeps the cards interactive.
  const narrowPortrait = matchMedia('(orientation: portrait) and (max-width: 1300px)');
  let calloutRaf = 0;
  let calloutParams = [];        // 每张卡片绑定的曲线参数（分带分配，一卡一片）
  let calloutDirections = [];    // 与锚点一起保留，重绘任务状态时编号仍向同一侧让位
  let calloutZones = [];         // 每张卡片对应的静止环瓣分区热区（SVG viewBox 多边形点串）
  let zonesDirty = false;
  let calloutRoster = '';
  function syncCompletedFins() {
    const done = [...orbitNodesEl.children].filter(n=>n.hasAttribute('data-daily'));
    window.RhineMotif?.setDailyFins?.(done.map(n=>calloutParams[n.dataset.idx]).filter(Number.isFinite));
  }

  // Summary totals include completed games even when the pending filter hides them.
  const metrics = [...shell.querySelectorAll('.tv-metric')];
  let activeMetric = null;
  function syncMetricPreview() {
    const key = activeMetric?.dataset.metric;
    const matches = new Set();
    if (key) {
      for (const node of orbitNodesEl.children) {
        if (node.hasAttribute('data-' + key)) matches.add(Number(node.dataset.idx));
      }
    }
    for (const el of calloutLinesSvg.children)
      el.classList.toggle('metric-match', matches.has(Number(el.dataset.idx)));
    const params = [...matches].map(i => calloutParams[i]).filter(Number.isFinite);
    window.RhineMotif?.previewMetric?.(params);
  }

  function showMetric(metric) {
    if (activeMetric === metric) return;
    activeMetric?.classList.remove('previewing');
    activeMetric = metric;
    activeMetric?.classList.add('previewing');
    syncMetricPreview();
  }
  for (const metric of metrics) {
    metric.addEventListener('pointerenter', e => {
      if (e.pointerType !== 'touch') showMetric(metric);
    });
    metric.addEventListener('pointerleave', () => {
      if (activeMetric === metric) showMetric(null);
    });
    metric.addEventListener('focus', () => {
      if (metric.matches(':focus-visible')) showMetric(metric);
    });
    metric.addEventListener('blur', () => {
      if (activeMetric === metric) showMetric(null);
    });
  }
  window.addEventListener('blur', () => showMetric(null));
  document.getElementById('rhine-motif-slot').addEventListener('rhine-form-change', () => showMetric(null));

  function assignLobe(refs, candidates) {
    if (!refs.length || candidates.length < refs.length) return [];
    refs.sort((a, b) => a.y - b.y);
    candidates.sort((a, b) => a.y - b.y);
    const top = candidates[0].y;
    const bandHeight = (candidates.at(-1).y - top) / refs.length;
    const bands = refs.map(() => []);
    for (const [rank, fin] of candidates.entries()) {
      const band = bandHeight ? Math.floor((fin.y - top) / bandHeight) : rank;
      bands[Math.min(band, refs.length - 1)].push(fin);
    }
    // Keep every band populated when the projection is sparsely sampled.
    if (bands.some(band => !band.length)) {
      bands.forEach((_, i) => {
        bands[i] = candidates.slice(
          Math.floor(i * candidates.length / refs.length),
          Math.floor((i + 1) * candidates.length / refs.length)
        );
      });
    }

    const depths = candidates.map(fin => fin.depth);
    const nearestDepth = Math.min(...depths);
    const depthRange = Math.max(...depths) - nearestDepth || 1;
    // Reserve extra room between adjacent bands' anchors. Among sequences
    // with the same spacing penalty, prefer short leads and front-facing fins.
    const preferredGap = bandHeight * 1.12;
    let previous = [];
    for (const [i, band] of bands.entries()) {
      const ref = refs[i];
      const current = [];
      for (const fin of band) {
        const cost = Math.hypot(fin.x - ref.x, fin.y - ref.y)
          + 3 * (fin.depth - nearestDepth) / depthRange;
        let best = i === 0 ? { fin, gapCost: 0, cost, parent: null } : null;
        for (const parent of previous) {
          const gap = fin.y - parent.fin.y;
          if (gap <= 0) continue;
          const gapCost = parent.gapCost + Math.max(0, preferredGap - gap) ** 2;
          const totalCost = parent.cost + cost;
          if (!best || gapCost < best.gapCost || (gapCost === best.gapCost && totalCost < best.cost)) {
            best = { fin, gapCost, cost: totalCost, parent };
          }
        }
        if (best) current.push(best);
      }
      previous = current;
    }
    previous.sort((a, b) => a.gapCost - b.gapCost || a.cost - b.cost);
    const params = [];
    for (let choice = previous[0]; choice; choice = choice.parent) params.unshift(choice.fin.param);
    return params;
  }

  // 根据静止环瓣轮廓与纵向锚点中点切分静态分区热区，并精准避开中心长按切页圆盘。
  function buildZonePolygon(lobe, yTop, yBottom, side, centerX, hx, hy, holeR) {
    const y0 = Math.max(lobe.cy - lobe.ry, yTop);
    const y1 = Math.min(lobe.cy + lobe.ry, yBottom);
    if (y1 - y0 < 2) return '';
    const steps = 16;
    const leftPts = [];
    const rightPts = [];
    for (let i = 0; i <= steps; i++) {
      const y = y0 + (y1 - y0) * (i / steps);
      const ny = (y - lobe.cy) / lobe.ry;
      const dx = lobe.rx * Math.sqrt(Math.max(0, 1 - ny * ny));
      let xl = side === 0 ? lobe.cx - dx : Math.max(lobe.cx - dx, centerX);
      let xr = side === 0 ? Math.min(lobe.cx + dx, centerX) : lobe.cx + dx;
      const dyh = y - hy;
      if (Math.abs(dyh) < holeR) {
        const hdx = Math.sqrt(holeR * holeR - dyh * dyh);
        if (side === 0) xr = Math.min(xr, hx - hdx);
        else xl = Math.max(xl, hx + hdx);
      }
      if (xr > xl + 1) {
        leftPts.push(`${xl.toFixed(1)},${y.toFixed(1)}`);
        rightPts.push(`${xr.toFixed(1)},${y.toFixed(1)}`);
      }
    }
    if (leftPts.length < 2) return '';
    return [...leftPts, ...rightPts.reverse()].join(' ');
  }

  function renderCalloutZones() {
    if (!calloutLinesSvg) return;
    calloutLinesSvg.querySelectorAll('polygon.callout-zone').forEach(el => el.remove());
    if (!calloutZones.length) return;
    const nodes = [...orbitNodesEl.children];
    const frag = document.createDocumentFragment();
    calloutZones.forEach((points, idx) => {
      if (!points) return;
      const zone = document.createElementNS('http://www.w3.org/2000/svg', 'polygon');
      zone.setAttribute('class', 'callout-zone');
      zone.setAttribute('points', points);
      zone.dataset.idx = String(idx);
      zone.classList.toggle('is-filtered-out', !!nodes[idx]?.hidden);
      frag.appendChild(zone);
    });
    // 插在引线/圆点/标签之前，保证 path.nextElementSibling 仍是 circle 且文本标签位于上层
    calloutLinesSvg.prepend(frag);
  }

  function computeCalloutZones(refs, candidates, params) {
    const motif = window.RhineMotif;
    if (!motif?.paramScreen || !calloutRootSvg) return;
    const hitEl = document.getElementById('rhine-rotate-hit');
    const hitRect = hitEl?.getBoundingClientRect();
    let hx = 600, hy = 285, holeR = 84;
    if (hitRect && hitRect.width > 4) {
      const hc = toViewBox(hitRect.left + hitRect.width / 2, hitRect.top + hitRect.height / 2);
      const he = toViewBox(hitRect.right, hitRect.top + hitRect.height / 2);
      if (hc && he) {
        hx = hc.x;
        hy = hc.y;
        holeR = Math.max(82, Math.hypot(he.x - hc.x, he.y - hc.y) + 10);
      }
    }
    const zones = [];
    for (const [side, lobeRefs] of refs.entries()) {
      if (!lobeRefs.length) continue;
      const lobePts = candidates[side].map(c => toViewBox(c.x, c.y)).filter(Boolean);
      if (!lobePts.length) continue;
      let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
      for (const p of lobePts) {
        if (p.x < minX) minX = p.x;
        if (p.x > maxX) maxX = p.x;
        if (p.y < minY) minY = p.y;
        if (p.y > maxY) maxY = p.y;
      }
      const x0 = side === 0 ? minX - 46 : Math.max(600, minX - 18);
      const x1 = side === 0 ? Math.min(600, maxX + 18) : maxX + 46;
      const y0 = minY - 58;
      const y1 = maxY + 46;
      const lobe = { cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, rx: (x1 - x0) / 2, ry: (y1 - y0) / 2 };

      const anchors = lobeRefs.map(({ idx }) => {
        const scr = params[idx] == null ? null : motif.paramScreen(params[idx], true);
        const pt = scr && toViewBox(scr.x, scr.y);
        return { idx, y: pt ? pt.y : lobe.cy };
      }).sort((a, b) => a.y - b.y);

      anchors.forEach((item, i) => {
        const top = i === 0 ? lobe.cy - lobe.ry : (anchors[i - 1].y + item.y) / 2;
        const bottom = i === anchors.length - 1 ? lobe.cy + lobe.ry : (item.y + anchors[i + 1].y) / 2;
        zones[item.idx] = buildZonePolygon(lobe, top, bottom, side, 600, hx, hy, holeR);
      });
    }
    calloutZones = zones;
    zonesDirty = false;
    renderCalloutZones();
  }

  function assignCallouts() {
    const motif = window.RhineMotif;
    const svg = calloutRootSvg;
    const m = svg?.getScreenCTM();
    if (!motif?.paramScreen || !m) return;
    const nodes = [...document.querySelectorAll('#orbitNodes .orbit-node')];
    if (!nodes.length) return;

    const refs = [[], []];
    for (const node of nodes) {
      const poly = calloutLinesSvg.querySelector(`path[data-idx="${node.dataset.idx}"]`);
      const [x, y] = (poly?.dataset.card || '600,285').split(',').map(Number);
      const screen = new DOMPoint(x, y).matrixTransform(m);
      const side = node.classList.contains('side-left') ? 0 : 1;
      refs[side].push({ idx: Number(node.dataset.idx), x: screen.x, y: screen.y });
    }
    const centerX = new DOMPoint(600, 285).matrixTransform(m).x;
    const candidates = [[], []];
    for (let i = 0; i < motif.finCount; i++) {
      const param = i / motif.finCount;
      const screen = motif.paramScreen(param, true);
      if (screen) candidates[screen.x < centerX ? 0 : 1].push({ ...screen, param });
    }

    const params = [], directions = [];
    for (const [side, lobeRefs] of refs.entries()) {
      const assigned = assignLobe(lobeRefs, candidates[side]);
      if (assigned.length !== lobeRefs.length) return;
      lobeRefs.forEach(({ idx, y }, i) => {
        params[idx] = assigned[i];
        const anchor = motif.paramScreen(assigned[i], true);
        // Pick a stable direction before motion starts, especially at the two tips.
        directions[idx] = anchor && anchor.y < y ? 1 : -1;
      });
    }
    calloutParams = params;
    calloutDirections = directions;
    syncCompletedFins();
    computeCalloutZones(refs, candidates, params);
    if (activeMetric) syncMetricPreview();
    syncActiveFin();
    layoutSpecimenFrame();
  }

  function updateCalloutAnchors() {
    cancelAnimationFrame(calloutRaf);
    calloutRaf = 0;
    const motif = window.RhineMotif;
    if (!calloutLinesSvg || !motif?.paramScreen || document.hidden) return;
    if (calloutParams.length && !specimenPanel.hidden) return;
    if (narrowPortrait.matches) {
      // The same assignments support fin picking, hover focus and the specimen
      // panel. Keep them, but skip projections and writes for hidden SVG paths.
      if (!calloutParams.length) assignCallouts();
      return;
    }
    const polys = [...calloutLinesSvg.querySelectorAll('path[data-idx]')];
    const project = poly => {
      const param = calloutParams[Number(poly.dataset.idx)];
      return param == null ? null : motif.paramScreen(param);
    };
    let points = polys.map(project);
    if (points.some(point => !point) || zonesDirty) {
      assignCallouts();
      points = polys.map(project);
    }
    polys.forEach((poly, i) => {
      const point = points[i];
      const anchor = point && toViewBox(point.x, point.y);
      const dot = calloutLinesSvg.querySelector(`circle[data-idx="${poly.dataset.idx}"]`);
      const zone = calloutLinesSvg.querySelector(`polygon.callout-zone[data-idx="${poly.dataset.idx}"]`);
      poly.style.display = anchor ? '' : 'none';
      if (dot) dot.style.display = poly.style.display;
      if (zone) zone.style.display = poly.style.display;
      const label = calloutLinesSvg.querySelector('text[data-idx="' + i + '"]');
      const hit = label?.previousElementSibling;
      if (label) label.style.display = hit.style.display = poly.style.display;
      if (!anchor) return;
      const cardParts = (poly.dataset.card || '600,285').split(',').map(Number);
      const [cx0, homeY] = cardParts;
      // Move the label clear of the exposed edge without moving its original hit target.
      const space = Math.min(60, 320 / Math.ceil(polys.length / 2));
      const offset = (calloutDirections[i] || 1) * space * (point.extension || 0);
      const cy0 = homeY + offset;
      if (label && label.getAttribute('y') !== String(cy0 + 6)) {
        label.setAttribute('y', cy0 + 6);
        hit.setAttribute('y', Math.min(cy0, homeY) - 13);
        hit.setAttribute('height', 26 + Math.abs(offset));
      }
      const side = cx0 < 600 ? 1 : -1;
      const bend = cx0 + side * Math.max(0, side * (anchor.x - cx0) * 0.4);
      poly.setAttribute('d', 'M' + anchor.x.toFixed(1) + ',' + anchor.y.toFixed(1) +
        ' L' + bend.toFixed(1) + ',' + cy0 + ' H' + cx0);
      if (dot) {
        dot.setAttribute('cx', anchor.x.toFixed(1));
        dot.setAttribute('cy', anchor.y.toFixed(1));
      }
    });
  }
  function requestCallout() {
    if (!calloutRaf) calloutRaf = requestAnimationFrame(updateCalloutAnchors);
  }

  window.addEventListener('resize', () => {
    zonesDirty = true;
    requestCallout();
  });
  requestCallout();

  function pickFinAt(clientX, clientY) {
    const motif = window.RhineMotif;
    if (!motif?.paramScreen) return null;
    let best = null;
    for (let i = 0; i < motif.finCount; i++) {
      const param = i / motif.finCount;
      const scr = motif.paramScreen(param);
      if (!scr) continue;
      const d = Math.hypot(scr.x - clientX, scr.y - clientY);
      if (!best || d < best.d || (d === best.d && scr.depth < best.depth)) {
        best = { param, d, depth: scr.depth };
      }
    }
    return best && best.d <= 30 ? best.param : null;
  }

  function blocksFinPick(target) {
    return target instanceof Element && target.closest('button, a, input, select, textarea, label, #orbitCalloutLines, [role="button"], .orbit-node, .specimen-panel, .filter-tabs, .rail-pools, .stage-console, .hud-tl, .hud-tr, .hud-bl, .hud-br');
  }

  calloutLinesSvg.addEventListener('pointerover', event => {
    const idx = event.target.dataset?.idx;
    const node = idx == null ? null : orbitNodesEl.children[idx];
    if (node && !node.hidden && specimenPanel.hidden && node.dataset.id !== previewId) {
      highlight(node.dataset.id, true);
    }
  });
  calloutLinesSvg.addEventListener('pointerleave', endPreview);
  calloutLinesSvg.addEventListener('click', event => {
    const idx = event.target.dataset?.idx;
    const node = idx == null ? null : orbitNodesEl.children[idx];
    if (node && !node.hidden && specimenPanel.hidden && !shell.hasAttribute('data-daily-off')) {
      node.querySelector('.node-main-click').click();
    }
  });
  const motifSlot = document.getElementById('rhine-motif-slot');
  motifSlot.addEventListener('rhine-fin-projection', updateCalloutAnchors);
  document.addEventListener('pointerdown', event => {
    if (event.button !== 0 || !specimenPanel.hidden || blocksFinPick(event.target)) return;
    const param = pickFinAt(event.clientX, event.clientY);
    const idx = calloutParams.indexOf(param);
    if (!calloutParams.length) return;
    if (idx < 0) {
      return;
    }
    const clickable = document.querySelector(`#orbitNodes .orbit-node[data-idx="${idx}"] .node-main-click`);
    if (!clickable || shell.hasAttribute('data-daily-off') || clickable.parentElement.hidden) return;
    event.preventDefault();
    clickable.click();
  });

  syncDailyLog();

  function renderOrbit() {
    if (!state) return;
    if (selectedIndex < 0) window.RhineMotif?.clearFocus?.();
    const games = activeGames();
    const roster = JSON.stringify(games.map(game => game.id));
    if (roster !== calloutRoster) {
      calloutRoster = roster;
      calloutParams = [];
      calloutDirections = [];
      calloutZones = [];
    }
    requestCallout();
    const total = games.length;
    if (selectedId != null) {
      selectedIndex = games.findIndex(game => game.id === selectedId);
      if (selectedIndex < 0) { closeSpecimen(); return; }
    }
    const focused = orbitNodesEl.contains(document.activeElement) ? document.activeElement : null;
    const focusId = focused?.closest('[data-id]')?.dataset.id;
    const focusClass = focused?.classList[0];

    if (railTelemetry) {
      railTelemetry.textContent = `NODES // ${String(total).padStart(2, '0')} ACTIVE`;
    }

    orbitNodesEl.innerHTML = '';
    if (calloutLinesSvg) calloutLinesSvg.innerHTML = '';

    games.forEach((game, idx) => {
      const {daily:dailyChecked, weekly:weeklyChecked, cardLeft:monthDays} = game;
      const gameName = game.name.trim();
      const pos = computeExternalOrbit(idx, total);
      const codeStr = String(idx + 1).padStart(2, '0');

      // 绘制 SVG 折线引线（环上锚点 -> 拐点 -> 编号标签）
      if (calloutLinesSvg) {
        const poly = document.createElementNS('http://www.w3.org/2000/svg', 'path');
        poly.style.display = 'none';
        poly.dataset.idx = String(idx);
        poly.setAttribute('pathLength','100');
        poly.dataset.card = `${pos.cardX},${pos.cardY}`;
        calloutLinesSvg.appendChild(poly);

        const dot = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
        dot.style.display = 'none';
        dot.setAttribute('r', '5.5');
        dot.dataset.idx = String(idx);
        dot.setAttribute('class', `anchor-dot ${dailyChecked ? 'is-done' : ''}`);
        calloutLinesSvg.appendChild(dot);
        const hit = document.createElementNS(dot.namespaceURI, 'rect');
        hit.dataset.idx = String(idx);
        hit.setAttribute('class', 'label-hit');
        hit.setAttribute('fill', 'transparent');
        hit.setAttribute('x', pos.side === 'left' ? pos.cardX-80 : pos.cardX);
        hit.setAttribute('width', 80);
        hit.setAttribute('y', pos.cardY-13);
        hit.setAttribute('height', 26);
        calloutLinesSvg.appendChild(hit);
        const label = document.createElementNS(dot.namespaceURI, 'text');
        label.dataset.idx = String(idx);
        label.style.display = 'none';
        label.textContent = 'SEC.' + codeStr + (dailyChecked ? ' ✓' : '');
        label.setAttribute('aria-label', gameName + (dailyChecked ? uiText(' 日常已完成') : uiText(' 日常未完成')));
        label.classList.toggle('completed', dailyChecked);
        label.setAttribute('x', pos.cardX + (pos.side === 'left' ? -1 : 1) * (dailyChecked ? 4 : 10));
        label.setAttribute('y', pos.cardY + 6);
        label.setAttribute('text-anchor', pos.side === 'left' ? 'end' : 'start');
        calloutLinesSvg.appendChild(label);
      }

      // 档案列保留独立的快速动作，避免嵌套交互。
      const node = document.createElement('div');
      node.className = 'orbit-node'
        + (pos.side === 'left' ? ' side-left' : ' side-right')
        + (dailyChecked ? ' is-done' : '')
        + (selectedIndex === idx ? ' is-selected' : '');
      node.dataset.idx = String(idx);
      node.dataset.id = game.id;
      node.toggleAttribute('data-daily', dailyChecked);
      node.toggleAttribute('data-weekly', weeklyChecked);
      node.toggleAttribute('data-monthly', monthDays > 0);
      node.title = gameName;
      node.setAttribute('role', 'listitem');
      const canLaunch = !!game.launchPath;
      node.innerHTML = `
        <button type="button" class="node-main-click" title="${uiText('查看与编辑档案')}">
          <span class="file-number">${codeStr}</span>
          <span class="file-info"><strong>${escapeHtml(gameName)}</strong>
          <small><span class="weekly-state" title="${uiText('周常')} ${weeklyChecked?uiText('已完成'):uiText('未完成')}">${uiText('周常')} <span>${weeklyChecked ? uiText('已完成') : uiText('未完成')}</span></span>　${uiText('月卡')} ${monthDays} ${uiText('天')}</small></span>
        </button>
        <button type="button" class="q-daily" aria-pressed="${dailyChecked}" title="${uiText('切换日常完成状态')}">${dailyChecked ? '<svg class="daily-tick" viewBox="0 0 14 12" aria-hidden="true"><path pathLength="1" d="M1 6L5 10L13 2"/></svg> '+uiText('已完成') : uiText('完成日常')}</button>
        <button type="button" class="q-launch" title="${uiText('启动游戏')}" aria-label="${uiText('启动游戏')}" ${canLaunch ? '' : 'disabled'}>▶</button>
      `;
      const main = node.querySelector('.node-main-click');
      main.title = gameName + ' · '+uiText('查看与编辑档案');
      node.querySelector('.q-daily').setAttribute('aria-label', gameName + uiText(' 日常完成'));
      const launch = node.querySelector('.q-launch');
      launch.setAttribute('aria-label', uiText('启动 ') + gameName);
      launch.title = canLaunch ? uiText('启动 ') + gameName : uiText('请在设置中添加启动位置');
      main.addEventListener('click', () => selectFile(game.id, null));
      node.querySelector('.q-daily').addEventListener('click', () => toggleDaily(game.id));
      launch.addEventListener('click', () => launchSelected(game.id));
      orbitNodesEl.appendChild(node);
    });


    renderSummary(games);
    syncCompletedFins();
    document.querySelector('#history .week-label ~ .m-date')?.classList.add('today');
    renderPoolGauges();
    renderCalloutZones();
    applyFilterVisual();
    if (activeMetric) syncMetricPreview();
    stampChanges();
    if (focusId && selectedId == null) {
      const row = [...orbitNodesEl.children].find(n => n.dataset.id === focusId && !n.hidden);
      (row?.querySelector('.' + focusClass) || document.querySelector('.filter-tabs .active')).focus({preventScroll:true});
    }

    if (selectedIndex >= 0) openSpecimenForCard(games[selectedIndex], selectedIndex);
  }

  let panelAnimation = null;

  const compactStage = matchMedia('(max-width:960px),(max-height:600px),(orientation:portrait) and (max-width:1300px)');
  let lastBrowse = -Infinity;
  window.addEventListener('wheel', event => {
    if (selectedId == null || compactStage.matches || event.ctrlKey || !event.deltaY ||
        event.target.closest('button,input,textarea,select,dialog,.specimen-panel,.hud-br,.hud-bl')) return;
    const sheet = specimenPanel.getBoundingClientRect();
    if (event.clientX <= sheet.right || event.clientY < innerHeight * .18 || event.clientY > innerHeight * .82) return;
    const visible = [...orbitNodesEl.children].filter(node => !node.hidden);
    if (visible.length < 2) return;
    event.preventDefault();
    const now = performance.now();
    if (now - lastBrowse < 330) return;
    lastBrowse = now;
    const i = visible.findIndex(node => node.dataset.id === selectedId);
    const next = i < 0 ? 0 : (i + Math.sign(event.deltaY) + visible.length) % visible.length;
    visible[next].querySelector('.node-main-click').click();
  }, { passive:false });

  let readingHeight = 0;
  function layoutSpecimenFrame() {
    if (specimenPanel.hidden || !specimenPanel.dataset.idx) return;
    const slot = document.getElementById('rhine-motif-slot');
    const bounds = slot?.getBoundingClientRect();
    const wide = !compactStage.matches;
    const rail = document.querySelector('.left-rail').getBoundingClientRect();
    // Scale the controls with the sheet. WebGL docks in viewport pixels.
    const scale = wide ? Math.max(1, Math.min(innerWidth / 1180, innerHeight / 676, 1.7)) : 1;
    specimenPanel.style.setProperty('--sheet-scale', scale);
    const { width, height } = specimenPanel.getBoundingClientRect();
    const x = wide ? Math.max(innerWidth * .48, rail.right + width / 2 + 32) : innerWidth / 2;
    const y = wide && bounds ? bounds.top + bounds.height / 2 : window.innerHeight / 2;
    specimenPanel.style.right = 'auto';
    specimenPanel.style.bottom = 'auto';
    const left = Math.round(Math.max(16, Math.min(x - width / 2, window.innerWidth - width - 16)));
    // Keep the header stationary when a reading expands into an editor.
    if (!specimenBody.querySelector('.spec-editor:not([hidden])')) readingHeight = height / scale;
    const reserve = wide ? Math.min(innerHeight - 150, (readingHeight + 96) * scale) : 0;
    const top = Math.round(Math.max(16, Math.min(y - readingHeight * scale / 2,
      innerHeight - reserve - 76, innerHeight - height - 16)));
    specimenPanel.style.left = left / scale + 'px';
    specimenPanel.style.top = top / scale + 'px';

    const motif = window.RhineMotif;
    if (!motif) return;
    const param = calloutParams[Number(specimenPanel.dataset.idx)];
    if (param != null) motif.selectAt?.(param, true);
    else motif.clearSelect?.();
    // A scrolling, narrow stage cannot contain the fixed document's four edges.
    if (!wide || param == null) {
      motif.setMenuFrame?.(null);
      motif.clearFocus?.();
      return;
    }
    const arrivalMs = motif.setMenuFrame?.(param, calloutParams, { ...specimenPanel.getBoundingClientRect().toJSON(), wide });
    motif.clearFocus?.();
    return arrivalMs;
  }

  // The narrow layout scrolls under a fixed reading plate.
  window.addEventListener('scroll', layoutSpecimenFrame, { passive: true });
  new ResizeObserver(layoutSpecimenFrame).observe(specimenPanel);
  window.addEventListener('resize', layoutSpecimenFrame);

  function expandFromCore(opacity, switching, arrivalMs) {
    panelAnimation?.cancel();
    panelAnimation = null;
    window.RhineAudio?.voice(switching ? 'switch' : 'open');
    const duration = compactStage.matches ? 180 : (arrivalMs || (switching ? 465 : 680));
    const revealSpan = switching ? 105 : 156;
    const holdOffset = compactStage.matches ? .16 : Math.max(.18, Math.min(.88, (duration - revealSpan) / duration));
    panelAnimation = specimenPanel.animate([
      { opacity: switching ? 0 : opacity, pointerEvents:'none' },
      { opacity: 0, pointerEvents:'none', offset: Math.min(.12, holdOffset * .5) },
      { opacity: 0, pointerEvents:'none', offset: holdOffset },
      { opacity: 1, pointerEvents:'auto' }
    ], { duration, easing: 'linear' });
    specimenTitle.getAnimations().forEach(animation => animation.cancel());
    specimenTitle.animate([
      { clipPath:'inset(0 100% 0 0)' }, { clipPath:'inset(0 0% 0 0)' }
    ], { delay: duration - 126, duration: 144, easing: 'ease-out', fill:'backwards' });
    if (!switching) {
      [...specimenBody.children].forEach((row, index) => row.animate(
        [{ opacity: 0, translate: '0 5px' }, { opacity: 1, translate: '0 0' }],
        { duration: 120, delay: duration - 115 + index * 22, easing: 'ease-out', fill: 'backwards' }
      ));
    }
  }

  function motionReduce() {
    try { return matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) { return false; }
  }

  // Controls stay mounted across native summary and roster refreshes.
  const spec = id => document.getElementById(id);
  const poolNames = {character:uiText('角色'), banner:uiText('武器')};
  for (const [pool, name] of Object.entries(poolNames)) {
    const block = document.createElement('div');
    block.className = 'spec-wish-block';
    block.dataset.pool = pool;
    block.innerHTML = `
      <button class="spec-reading" aria-controls="spec-${pool}" aria-expanded="false">
        <strong>${name}${uiText('池')}</strong><small></small><b></b>
      </button>
      <div id="spec-${pool}" class="spec-editor" hidden>
        <div class="spec-wish-controls">
          <button data-step="-10">−10</button><button data-step="-1">−1</button>
          <input type="number" class="w-cur" min="0" max="99999" required aria-label="${name}${uiText('已垫抽数')}">
          <button data-step="1" class="w-p1">+1</button><button data-step="10" class="w-p10">+10</button>
        </div>
        <label>${uiText('目标')} <input type="number" class="w-fix" min="0" max="99999" placeholder="${uiText('未设')}" aria-label="${name}${uiText('目标总抽数')}"></label>
        <button class="spec-pity-toggle">${uiText('大保底')}</button><small>${uiText('切换后抽数归零')}</small>
      </div>`;
    spec('specPools').appendChild(block);
  }

  function showEditor(id) {
    for (const toggle of specimenBody.querySelectorAll('[aria-controls]')) {
      const editor = spec(toggle.getAttribute('aria-controls'));
      editor.hidden = editor.id !== id;
      toggle.setAttribute('aria-expanded', String(!editor.hidden));
    }
    if (id) {
      if (!gameById(selectedId)) return;
      if (id === 'specLineupEditor') {
        const game = gameById(selectedId);
        spec('specCurrentUp').value = game.currentUp;
        spec('specNextStart').value = game.nextStart;
        spec('specNextEnd').value = game.nextEnd;
        spec('specNextEnd').min = game.nextStart || '0001-01-01';
        spec('specNextUp').value = game.nextUp;
      }
      if (id === 'specDateEditor') spec('specEndDate').value = gameById(selectedId).versionEndDate;
      spec(id).querySelector('input').focus({preventScroll:true});
      spec(id).scrollIntoView({block:'nearest'});
    }
    return layoutSpecimenFrame();
  }

  function syncReadings(game, reset) {
    if (!game) return;
    if (reset || document.activeElement !== specimenTitle) specimenTitle.textContent = game.name;
    specimenTitle.title = game.name + ' · '+uiText('点击改名');
    specimenStatusTag.textContent = game.daily ? 'STATUS // ARCHIVED' : 'STATUS // ACTIVE';
    specimenLaunchBtn.disabled = !game.launchPath;
    spec('specLaunchHint').textContent = game.launchPath ? 'GAME  /  ' + pad(selectedIndex+1) : uiText('未配置启动位置，请在设置中添加');
    for (const [id, checked] of [['specDailyBtn',game.daily], ['specWeeklyBtn',game.weekly]]) {
      const button = spec(id);
      button.classList.toggle('checked', checked);
      button.setAttribute('aria-pressed', String(checked));
      button.querySelector('span').textContent = checked ? uiText('已完成') : uiText('未完成');
    }
    const setValue = (input, value) => {
      if (reset || document.activeElement !== input) input.value = value;
    };
    spec('specEditDaysBtn').querySelector('strong').textContent = game.cardLeft + uiText(' 天');
    setValue(spec('specCardDays'), game.cardLeft);
    const dateBtn = spec('specEditDateBtn');
    dateBtn.querySelector('strong').textContent = game.versionEndDate.slice(5).replace('-','.') || uiText('设置日期');
    dateBtn.querySelector('small').textContent = game.versionEndDate ? versionCountdown(game.versionEndDate) : '';
    for (const [id, name] of [['specCurrentName', game.currentUp], ['specNextName', game.nextUp]]) {
      const field = spec(id);
      field.title = name;
      field.textContent = name || '—';
    }
    spec('specNextTime').textContent = [game.nextStart,game.nextEnd]
      .map(date => date.slice(5).replace('-','.') || '··.··').join('–');
    for (const block of specimenBody.querySelectorAll('[data-pool]')) {
      const {pulls, total, guaranteed} = readWish(game, block.dataset.pool);
      const level = total ? Math.min(100, 100 * pulls / total) : 0;
      block.style.setProperty('--level', level + '%');
      block.querySelector('.spec-reading b').textContent = pulls + ' / ' + (total || '—');
      block.querySelector('.spec-reading small').textContent = (guaranteed ? uiText('大保底　') : '') +
        (total ? pulls >= total ? uiText('目标达成') : RhineI18n.japanese ? `天井まであと${total-pulls}回` : RhineI18n.english ? RhineI18n.count(total-pulls,'抽') : uiText('还差 ') + (total-pulls) + uiText(' 抽') : uiText('设置目标'));
      setValue(block.querySelector('.w-cur'), pulls);
      setValue(block.querySelector('.w-fix'), total);
      for (const button of block.querySelectorAll('[data-step]'))
        button.disabled = Number(button.dataset.step) < 0 ? pulls <= 0 : pulls >= 99999;
      const pity = block.querySelector('.spec-pity-toggle');
      pity.classList.toggle('active', guaranteed);
      pity.setAttribute('aria-pressed', String(guaranteed));
    }
  }

  function toggleDaily(id) {
    const game = gameById(id);
    if (game) applyDaily(id, !game.daily);
  }
  function launchSelected(id) {
    if (gameById(id)?.launchPath) launchGame(id);
  }
  specimenTitle.addEventListener('keydown', event => {
    if (event.isComposing || event.keyCode===229 || !gameById(selectedId)) return;
    if (event.key === 'Enter') { event.preventDefault(); specimenTitle.blur(); }
    if (event.key === 'Escape') {
      event.stopPropagation();
      specimenTitle.textContent = gameById(selectedId).name;
      specimenTitle.blur();
    }
  });
  specimenTitle.addEventListener('blur', () => {
    const game = selectedId && gameById(selectedId);
    if (!game || specimenTitle.textContent === game.name) return;
    applyName(selectedId, specimenTitle.textContent);
    specimenTitle.textContent = game.name;
  });
  specimenLaunchBtn.onclick = () => launchSelected(selectedId);
  spec('specDailyBtn').onclick = () => toggleDaily(selectedId);
  spec('specWeeklyBtn').onclick = () => {
    const game = gameById(selectedId);
    if (game) applyWeekly(game.id, !game.weekly);
  };
  spec('specTopupBtn').onclick = () => applyTopup(selectedId);
  spec('specNextStart').oninput = event => {
    spec('specNextEnd').min = event.target.value || '0001-01-01';
  };
  spec('specSaveLineup').onclick = () => {
    const game = gameById(selectedId);
    const start = spec('specNextStart');
    const end = spec('specNextEnd');
    if (!game || !start.reportValidity() || !end.reportValidity()) return;
    game.currentUp = spec('specCurrentUp').value.trim();
    game.nextStart = start.value;
    game.nextEnd = end.value;
    game.nextUp = spec('specNextUp').value.trim();
    save();
    render();
    showEditor(null);
    spec('specLineupBtn').focus();
  };
  function commitDate(clear) {
    const date = spec('specEndDate');
    if (!clear && !date.reportValidity()) return;
    if (applyVersionDate(selectedId, clear ? '' : date.value)) {
      showEditor(null);
      spec('specEditDateBtn').focus();
    }
  }
  spec('specSaveDateBtn').onclick = () => commitDate(false);
  spec('specClearDateBtn').onclick = () => commitDate(true);
  specimenBody.addEventListener('click', event => {
    const button = event.target.closest('button');
    if (!button) return;
    if (button.hasAttribute('aria-controls')) {
      showEditor(button.getAttribute('aria-expanded') === 'true' ? null : button.getAttribute('aria-controls'));
      return;
    }
    const pool = button.closest('[data-pool]')?.dataset.pool;
    if (!pool) return;
    if (button.dataset.step) {
      applyPulls(selectedId, pool, Number(button.dataset.step));
      syncReadings(gameById(selectedId), false);
    } else if (button.matches('.spec-pity-toggle')) {
      const game = gameById(selectedId);
      if (game) applyGuarantee(game.id, pool, !game[pool+'Guaranteed']);
    }
  });
  specimenBody.addEventListener('keydown', event => {
    if (event.isComposing || event.keyCode===229 || event.key !== 'Enter' || !event.target.matches('input')) return;
    event.preventDefault();
    if (event.target.id === 'specEndDate') commitDate(false);
    else if (event.target.closest('#specLineupEditor')) spec('specSaveLineup').click();
    else event.target.blur();
  });
  specimenBody.addEventListener('change', event => {
    const input = event.target;
    if (input.type !== 'number' || !selectedId) return;
    const pool = input.closest('[data-pool]')?.dataset.pool;
    if (!input.validity.valid) {
      syncReadings(gameById(selectedId), true);
      return;
    }
    if (input.id === 'specCardDays') applyCardLeft(selectedId, input.value);
    else if (input.matches('.w-cur')) applyPullsValue(selectedId, pool, input.value);
    else if (input.matches('.w-fix')) applyTarget(selectedId, pool, input.value);
    syncReadings(gameById(selectedId), false);
  });

  function openSpecimenForCard(game, idx) {
    const opacity = specimenPanel.hidden ? 0 : Number(getComputedStyle(specimenPanel).opacity);
    const switching = !specimenPanel.hidden && !!specimenPanel.dataset.idx && specimenPanel.dataset.gameId !== game.id;
    const alreadyOpen = !specimenPanel.hidden && !!specimenPanel.dataset.idx && !switching;
    specimenPanel.dataset.gameId = game.id;
    clearTimeout(hoverDelay);
    specimenPanel.inert = false;
    specimenPanel.hidden = false;
    specimenPanel.dataset.idx = String(idx);
    tools.open = false;
    shell.classList.add('has-selection');
    archive.inert = true;
    specimenIndex.textContent = 'SECTOR // ' + pad(idx+1);
    specimenGhost.textContent = pad(idx+1);
    syncReadings(game, !alreadyOpen);
    const arrivalMs = alreadyOpen ? layoutSpecimenFrame() : showEditor(null);
    if (!alreadyOpen) {
      specimenPanel.scrollTop = 0;
      expandFromCore(opacity, switching, arrivalMs);
      specimenCloseBtn.focus({preventScroll:true});
    }
  }

  // Coalesce edits, retaining the current focus and panel until the next refresh.
  let pendingRebuild = null;
  window.addEventListener('rhine:daily-render', () => {
    if (!orbitNodesEl.childElementCount) return renderOrbit();
    if (pendingRebuild) return;
    pendingRebuild = setTimeout(() => {
      pendingRebuild = null;
      renderOrbit();
    }, 120);
  });
  // A local preview or a fast host may have loaded before this script.
  if (state) renderOrbit();
})();
