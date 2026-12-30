
const STORAGE_KEY = "game_checklist_auto_reset_v3";

// The desktop host owns the window state, including restores from the tray.
(() => {
  const host = window.chrome?.webview;
  if (!host?.postMessage || !host.addEventListener) return;
  const daily = document.querySelector('.fullscreen-toggle');
  const timed = daily.cloneNode(true);
  document.querySelector('.time-clock .time-hm').prepend(timed);
  const toggle = () => host.postMessage('rhine:toggle-fullscreen');
  const escapeTargets = [
    'dialog[open]', '#specimenPanel:not([hidden])', '.modal-overlay.open',
    '#rhine-hold-ring[data-active]', 'html[data-intercept]', 'html[data-rotation-hold]',
    '#rhine-shell:not([data-daily-off]) :is(.daily-tools[open],.stage-console.expanded)',
    '#ui-timed[data-locked]:not([inert])',
    '#ui-ledger:not([inert]) :is(#led-drawerBackdrop:not([hidden]),#led-rows.expanded,#led-close)'
  ].join(',');
  let fullscreen = false;
  for (const button of [daily, timed]) button.addEventListener('click', toggle);
  host.addEventListener('message', ({data}) => {
    if (data !== 'rhine:fullscreen' && data !== 'rhine:windowed') return;
    fullscreen = data === 'rhine:fullscreen';
    for (const button of [daily, timed]) {
      button.hidden = false;
      button.setAttribute('aria-pressed', String(fullscreen));
      button.title = fullscreen ? uiText('退出全屏 (Esc / F11)') : uiText('进入全屏 (F11)');
    }
  });
  window.addEventListener('keydown', e => {
    if (e.isComposing || e.keyCode===229 || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
    const escape = e.key === 'Escape' && fullscreen && !document.querySelector(escapeTargets);
    if (!escape && e.key !== 'F11') return;
    e.preventDefault();
    e.stopImmediatePropagation();
    if (e.repeat) return;
    if (escape) host.postMessage('rhine:exit-fullscreen');
    else toggle();
  }, true);
})();
const OLD_STORAGE_KEYS = [
  "game_checklist_auto_reset_v2",
  "game_checklist_auto_reset_v1",
  "game_checklist_auto_reset"
];

const defaultGames = [
  "二重螺旋",
  "鸣潮",
  "绝区零",
  "星之拯救者",
  "忘却前夜",
  "卡厄斯"
];

const PLACEHOLDER_NAME = "***";

// Commit retired IDs alongside the edit. Dropping a large result must not
// make an old write eligible to run again after a restart.
function assistantReceiptState(source, additions){
  const merged = Object.assign(Object.create(null), source.assistantReceipts);
  const retired = source.retiredAssistantIds ?? [];
  if(!Array.isArray(retired) || retired.some(id=>typeof id!=='string')) throw new Error(uiText('无效的存档格式'));
  // Integer-looking request IDs are enumerated numerically by JavaScript.
  const order = key => Number.isSafeInteger(merged[key]?.sequence) ? merged[key].sequence : 0;
  let sequence = 0;
  for(const key of Object.keys(merged)) sequence = Math.max(sequence, order(key));
  for(const [key, receipt] of Object.entries(additions || {})){
    merged[key] = {...receipt, sequence: ++sequence};
  }
  const keys = Object.keys(merged).sort((a,b) => order(a)-order(b));
  const evicted = keys.slice(0, Math.max(0, keys.length - 512));
  for(const key of evicted) delete merged[key];
  return {assistantReceipts:merged, retiredAssistantIds:retired.concat(evicted)};
}

// 存档里的 "***"/空名只是占位：只在渲染与统计层过滤，
// 绝不从 state.games 删除——history / weeklyHistory 按下标对齐，删了就错位。
function isActiveGame(game){
  const name = game && typeof game.name === "string" ? game.name.trim() : "";
  return Boolean(name) && name !== PLACEHOLDER_NAME;
}

const DAY_MS = 86400000;
const JST_OFFSET_MS = 9 * 60 * 60 * 1000;
const RESET_HOUR = 5;

const DESKTOP = location.hostname === "127.0.0.1" || location.hostname === "app.local";
const TOKEN = window.rhineWebToken || "";
let state;
let nativeRaw = null;
let saveQueue = Promise.resolve();
let importingArchive = false;
let noticeTimer;
let saveRevision = 0;

let assistantAllowed = false;
let assistantLoopStarted = false;
async function api(endpoint, body, revision = saveRevision){
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ['browse','storage','terminal'].includes(endpoint) ||
    (endpoint === 'updates' && body?.action === 'install') ? 600000 : 10000);
  try {
    const response = await fetch(`api/${endpoint}`, {
      method: body === undefined ? "GET" : "POST",
      headers: {"Content-Type":"application/json", "X-Desktop-Token":TOKEN, "X-Save-Revision":String(revision)},
      signal: controller.signal,
      body: body === undefined ? undefined : JSON.stringify(body)
    });
    const result = await response.json();
    if(!response.ok) throw Object.assign(new Error(result.error || uiText("操作失败")), {status:response.status});
    return result;
  } catch(error) {
    if(error.name === 'AbortError') throw new Error(uiText('操作超时，请重试；若文件选择窗口已打开，请先关闭它'));
    throw error;
  } finally { clearTimeout(timer); }
}
function notify(message){
  const settings = document.getElementById("settingsDialog");
  if(settings.open) {
    document.getElementById("settingsStatus").textContent = message;
    return;
  }
  const box = document.getElementById("notice");
  box.textContent = message; box.hidden = false;
  clearTimeout(noticeTimer); noticeTimer = setTimeout(() => { box.hidden = true; }, 6000);
}
function newGame(name = uiText("新游戏")){
  return {id:crypto.randomUUID(), name, launchPath:"", processName:"", watchMode:"auto", dailySeconds:120, daily:false, dailyRevision:0, dailyCancelledOn:"", weekly:false,
    cardLeft:0, cardLastKey:dailyKey(new Date()), versionEndDate:"", currentUp:"", nextStart:"", nextEnd:"", nextUp:"", characterPulls:0, bannerPulls:0,
    characterFixed:"", bannerFixed:"", characterFixedLocked:false, bannerFixedLocked:false,
    characterGuaranteed:false, bannerGuaranteed:false};
}
function normalizeState(parsed){
  if(!parsed || !Array.isArray(parsed.games) || parsed.games.some(g => !g || typeof g !== "object")) throw new Error(uiText("无效的存档格式"));
  const now = new Date(), ids = new Set();
  const num = value => Number.isFinite(Number(value)) ? Math.max(0, Number(value)) : 0;
  const history = source => Object.fromEntries(Object.entries(source || {}).filter(([key,value]) => Array.isArray(value)).map(([key,value]) => [key,value.map(v => v == null ? null : !!v)]));
  return {
    lastDailyKey: typeof parsed.lastDailyKey === "string" && validVersionDate(parsed.lastDailyKey) ? parsed.lastDailyKey : dailyKey(now),
    lastWeeklyKey: /^\d{4}-W(?:0[1-9]|[1-4]\d|5[0-3])$/.test(parsed.lastWeeklyKey || "") ? parsed.lastWeeklyKey : weeklyKey(now),
    history:history(parsed.history), weeklyHistory:history(parsed.weeklyHistory),
    lastDailyCompleteKey:parsed.lastDailyCompleteKey || "",
    trackedIds:Array.isArray(parsed.trackedIds) ? parsed.trackedIds.filter(id=>typeof id==='string') : undefined,
    ...assistantReceiptState(parsed),
    games:parsed.games.map(g => {
      const item = newGame(String(g.name ?? uiText("新游戏")));
      if(typeof g.id === "string" && g.id && !ids.has(g.id)) item.id = g.id;
      ids.add(item.id); item.launchPath = String(g.launchPath || "");
      item.processName = typeof g.processName==='string' ? g.processName : '';
      if(['auto','time','off'].includes(g.watchMode)) item.watchMode=g.watchMode;
      if(Number.isInteger(g.dailySeconds) && g.dailySeconds>=1 && g.dailySeconds<=86400) item.dailySeconds=g.dailySeconds;
      for(const key of ["daily","weekly","characterFixedLocked","bannerFixedLocked","characterGuaranteed","bannerGuaranteed"]) item[key] = !!g[key];
      if(Number.isSafeInteger(g.dailyRevision) && g.dailyRevision >= 0) item.dailyRevision = g.dailyRevision;
      if(typeof g.dailyCancelledOn === "string") item.dailyCancelledOn = g.dailyCancelledOn;
      for(const key of ["cardLeft","characterPulls","bannerPulls"]) item[key] = num(g[key]);
      for(const key of ["characterFixed","bannerFixed"]) item[key] = g[key] == null || g[key] === "" ? "" : num(g[key]);
      item.cardLastKey = /^\d{4}-\d{2}-\d{2}$/.test(g.cardLastKey || "") ? g.cardLastKey : dailyKey(now);
      item.versionEndDate = validVersionDate(g.versionEndDate) ? g.versionEndDate : "";
      for(const key of ["currentUp","nextUp"]) item[key] = typeof g[key] === "string" ? g[key].slice(0,80) : "";
      item.nextStart = validVersionDate(g.nextStart) ? g.nextStart : "";
      item.nextEnd = validVersionDate(g.nextEnd) ? g.nextEnd : "";
      return item;
    })
  };
}
async function boot(){
  try{
    if(DESKTOP){ const result = await api("state"); saveRevision=Number(result.revision)||0; nativeRaw = result.state ? JSON.stringify(result.state) : null; }
    state = loadState(); autoResetIfNeeded(); syncCurrentDailyDraftFromCheckedState(); render();
    setupSettings(); save().catch(() => {});
    window.dispatchEvent(new Event('rhine:archive-ready'));
    setInterval(() => { if(autoResetIfNeeded()) render(); }, 60000);
    scheduleReset();
    document.addEventListener("visibilitychange", () => { if(!document.hidden && autoResetIfNeeded()) render(); });
    window.addEventListener("focus", () => { if(autoResetIfNeeded()) render(); });
    if(DESKTOP){
      setInterval(() => { api("heartbeat",{}).catch(() => {}); }, 15000);
      await setupAssistant().catch(error => { document.getElementById("assistantStatus").textContent = uiText("AI连接未就绪：") + error.message; });
    }else{
      document.getElementById("assistantEnabled").disabled = true;
      document.getElementById("assistantStatus").textContent = uiText("请通过桌面版连接AI助手");
    }
  }catch(error){
    window.dispatchEvent(new Event('rhine:archive-error'));
    document.getElementById("saveStatus").textContent = uiText("读取失败"); notify(error.message + uiText("；请关闭后重试，原存档未覆盖。")); }
}
function scheduleReset(){
  setTimeout(() => { if(autoResetIfNeeded()) render(); scheduleReset(); }, Math.max(1,nextDailyReset(new Date()).getTime()-Date.now()));
}

function freshState(){
  const now = new Date();
  return {
    lastDailyKey: dailyKey(now),
    lastWeeklyKey: weeklyKey(now),
    history: {},
    weeklyHistory: {},
    assistantReceipts: Object.create(null),
    games: defaultGames.map(name => newGame(name))
  };
}

function findSavedStateRaw(){
  if(DESKTOP) return nativeRaw;
  const direct = localStorage.getItem(STORAGE_KEY);
  if(direct) return direct;

  for(const key of OLD_STORAGE_KEYS){
    const raw = localStorage.getItem(key);
    if(raw) return raw;
  }

  // 兜底迁移：如果以前改过 STORAGE_KEY，尽量从同源 localStorage 里找回旧版数据。
  for(let i = 0; i < localStorage.length; i++){
    const key = localStorage.key(i);
    if(!key || !key.startsWith("game_checklist")) continue;
    const raw = localStorage.getItem(key);
    try{
      const parsed = JSON.parse(raw);
      if(parsed && Array.isArray(parsed.games)) return raw;
    }catch(e){}
  }

  return null;
}

function loadState(){
  const raw = findSavedStateRaw();
  return raw ? normalizeState(JSON.parse(raw)) : freshState();
}
function save(){ return enqueueSave(); }
function saveWithFeedback(key){
  save();
  if(!key) return;
  // Wait for every write already queued by the interaction.
  const confirmed = awaitPendingStateSaves().then(() => true, () => false);
  window.RhineAudio?.voice(key, {confirmed});
}
function enqueueSave(projectGames){
  // Game edits are isolated until their own write is acknowledged. Later saves
  // must see the committed game list, including changes made while awaiting I/O.
  const revision = ++saveRevision;
  const status = document.getElementById("saveStatus");
  status.textContent = uiText("保存中…");
  saveQueue = saveQueue.catch(() => {}).then(async () => {
    // A later settings projection may fail. Commit earlier edits independently.
    const snapshot = projectGames ? projectGames(state) : state;
    if(DESKTOP) await api("save", snapshot, revision);
    else localStorage.setItem(STORAGE_KEY, JSON.stringify(snapshot));
    if(projectGames) {
      state = projectGames(state);
      render();
    }
    if(revision === saveRevision) status.textContent = uiText("已保存");
  });
  saveQueue.catch(error => { status.textContent = uiText("保存失败"); notify(uiText("保存失败：") + error.message); });
  return saveQueue;
}

function remainingPulls(target, current){
  if(target === "" || target == null) return "";
  return Math.max(0, Number(target || 0) - Number(current || 0));
}

function validVersionDate(value){
  if(typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith("0000")) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0,10) === value;
}
function versionDays(value, now = new Date()){
  return validVersionDate(value) ? diffDailyKeys(dailyKey(now), value) : null;
}
function versionCountdown(value, now = new Date()){
  const days = versionDays(value, now);
  if(days == null) return uiText("未设置日期");
  return days < 0 ? uiText("已结束") : RhineI18n.japanese ? `残り${days}日` : RhineI18n.english ? days + "d left" : `剩余 ${days} 天`;
}

function gameById(id){ return state.games.find(g => g.id === id) || null; }
function activeGames(){ return state.games.filter(isActiveGame); }

function render(){
  renderCalendar();
  window.dispatchEvent(new Event("rhine:daily-render"));
}

function applyName(id, value){
  const g = gameById(id); if(!g) return false;
  const name = String(value == null ? "" : value).replace(/\s+/g, " ").trim();
  if(!name || name === PLACEHOLDER_NAME) return false;
  if(name === g.name) return true;
  g.name = name;
  save();
  render();
  return true;
}
// 日常状态发生真实变化时通知外部：日志流按「状态」记录，不按 DOM 事件，杜绝幽灵记录。
function setDaily(game, value, src, day){
  const changed = game.daily !== value;
  game.daily = value;
  if(changed || src === "user") game.dailyRevision++;
  if(value) game.dailyCancelledOn = "";
  else if(src === "user") game.dailyCancelledOn = day;
  return changed;
}
// Capture the transition before saving. Several changes can share one save acknowledgement.
function markDailyComplete(game, day){
  if(!game.daily || !isActiveGame(game) || state.lastDailyCompleteKey === day ||
     !state.games.every(g => !isActiveGame(g) || g.daily)) return false;
  state.lastDailyCompleteKey = day;
  return true;
}
function publishDailyChange(game, src, day, firstComplete){
  window.dispatchEvent(new CustomEvent("rhine:daily-change", {detail:{id:game.id, value:game.daily, src, day, firstComplete}}));
}
function applyDaily(id, value){
  const g = gameById(id); if(!g) return false;
  autoResetIfNeeded();
  const day = state.lastDailyKey;
  const changed = setDaily(g, !!value, "user", day);
  const firstComplete = changed && markDailyComplete(g, day);
  const revision = g.dailyRevision;
  saveCurrentDailyDraft();
  save();
  const announce = changed && window.RhineAudio?.receipt();
  if(changed) awaitPendingStateSaves().then(() => {
    if(state.lastDailyKey === day && state.games.includes(g) && g.dailyRevision === revision){
      publishDailyChange(g, "user", day, firstComplete);
      announce?.(!g.daily ? "undo" : firstComplete ? "complete" : "daily");
    }
  }).catch(() => {});
  render();
  return true;
}
function applyWeekly(id, value){
  const g = gameById(id); if(!g) return false;
  autoResetIfNeeded();
  const week = state.lastWeeklyKey;
  const changed = g.weekly !== !!value;
  g.weekly = !!value;
  saveCurrentWeeklyDraft();
  save();
  if(changed) {
    const announce = window.RhineAudio?.receipt();
    awaitPendingStateSaves().then(() => {
      if(state.lastWeeklyKey === week && state.games.includes(g) && g.weekly === !!value)
        announce?.(value ? "weekly" : "undo");
    }).catch(() => {});
  }
  render();
  return true;
}
function applyCardLeft(id, value, extend = false){
  const g = gameById(id); if(!g) return false;
  autoResetIfNeeded();
  const before = g.cardLeft;
  const days = extend ? before + 29 : Number(value) || 0;
  g.cardLeft = Math.max(0, Math.min(999, days));
  g.cardLastKey = state.lastDailyKey;
  saveWithFeedback(g.cardLeft > before ? "topup" : null);
  render();
  return true;
}
function applyTopup(id){
  return applyCardLeft(id, null, true);
}
function applyVersionDate(id, value){
  const g = gameById(id); if(!g) return false;
  const next = value ? String(value) : "";
  if(next && !validVersionDate(next)) return false;
  g.versionEndDate = next;
  save();
  render();
  return true;
}
function applyPulls(id, pool, delta){
  const g = gameById(id); if(!g) return false;
  const field = pool === "banner" ? "bannerPulls" : "characterPulls";
  return applyPullsValue(id, pool, Number(g[field] || 0) + Number(delta || 0));
}
function applyPullsValue(id, pool, value){
  const g = gameById(id); if(!g) return false;
  const field = pool === "banner" ? "bannerPulls" : "characterPulls";
  const before = g[field];
  g[field] = Math.max(0, Math.min(99999, Number(value) || 0));
  saveWithFeedback(before !== g[field] ? "count" : null);
  render();
  return true;
}
function applyTarget(id, pool, value){
  const g = gameById(id); if(!g) return false;
  const blank = value === "" || value === null || value === undefined;
  g[pool + "Fixed"] = blank ? "" : Math.max(0, Number(value) || 0);
  g[pool + "FixedLocked"] = !blank;
  save();
  render();
  return true;
}
function applyGuarantee(id, pool, value){
  const g = gameById(id); if(!g) return false;
  g[pool + "Guaranteed"] = !!value;
  g[pool + "Pulls"] = 0;
  saveWithFeedback("reset");
  notify(RhineI18n.japanese ? `「${g.name}」の${pool === "character" ? "キャラ" : "武器"}ガチャの回数をリセットしました` : RhineI18n.english ? g.name + " · " + (pool === "character" ? "Character" : "Weapon") + " pity reset" : `「${g.name}」${pool === "character" ? uiText("角色") : uiText("武器")}抽数已归零`);
  render();
  return true;
}

function autoResetIfNeeded(persist = true){
  const now = new Date();
  const currentDaily = dailyKey(now);
  const currentWeekly = weeklyKey(now);

  let changed = false;

  // 月卡：按跨过的日常刷新日自动扣天数
  state.games.forEach(g => {
    const diff = diffDailyKeys(g.cardLastKey || currentDaily, currentDaily);
    if(diff > 0){
      if(g.cardLeft > 0){
        g.cardLeft = Math.max(0, g.cardLeft - diff);
      }
      g.cardLastKey = currentDaily;
      changed = true;
    }
  });

  // 日常：跨过 05:00 后，记录上一个日常周期，然后清空
  if(state.lastDailyKey < currentDaily){
    // 如果用户已经点过“记录今天并清空日常”，这里不能用清空后的状态覆盖已有记录。
    if(!Array.isArray(state.history[state.lastDailyKey])){
      recordDailySnapshot(state.lastDailyKey, state.games.map(g => !!g.daily));
    }

    const missingDays = diffDailyKeys(state.lastDailyKey, currentDaily) - 1;
    if(missingDays > 0){
      const d = keyToDate(currentDaily);
      d.setUTCDate(d.getUTCDate() - Math.min(35, missingDays) - 1);
      for(let i = 0; i < Math.min(35, missingDays); i++){
        d.setUTCDate(d.getUTCDate() + 1);
        const missingKey = dateToKey(d);
        if(!Array.isArray(state.history[missingKey])){
          recordDailySnapshot(missingKey, state.games.map(() => false));
        }
      }
    }

    state.games.forEach(g => { g.daily = false; });
    state.lastDailyKey = currentDaily;
    changed = true;
  }

  if(state.lastWeeklyKey < currentWeekly){
    // 周常：跨过周一 05:00 后，记录上一个周常周期，然后清空。
    // 勾选时也会实时写入草稿，这里再补一次，避免刷新/打开时机导致“无记录”。
    recordWeeklySnapshot(state.lastWeeklyKey, state.games.map(g => !!g.weekly));
    state.games.forEach(g => { g.weekly = false; });
    state.lastWeeklyKey = currentWeekly;
    changed = true;
  }

  trimHistory();
  if(changed && persist) save();
  return changed;
}

function recordDailySnapshot(key, doneArray){
  state.history[key] = doneArray.slice();
}

function saveCurrentDailyDraft(){
  // 勾选/取消日常时就把当天状态存一份草稿。
  // 这样刷新页面后，小日历不会因为还没到 05:00 自动刷新而显示“无记录”。
  recordDailySnapshot(dailyKey(new Date()), state.games.map(g => !!g.daily));
}

function syncCurrentDailyDraftFromCheckedState(){
  // 兼容旧数据：如果刷新页面时已经有日常勾选，但当天还没有小日历记录，补写一次。
  // 全部未勾选时不主动写入，避免只是打开页面就生成一排“未完成”。
  const key = dailyKey(new Date());
  if(state.lastDailyKey === key && !Array.isArray(state.history[key]) && state.games.some(g => !!g.daily)){
    recordDailySnapshot(key, state.games.map(g => !!g.daily));
    save();
  }
}

function recordWeeklySnapshot(key, doneArray){
  if(!state.weeklyHistory) state.weeklyHistory = {};
  state.weeklyHistory[key] = doneArray.slice();
}

function saveCurrentWeeklyDraft(){
  // 勾选周常时就把本周状态存一份草稿。
  // 到下周一 05:00 后，“上周周常状态”可以直接读取这份记录，避免只显示“无记录”。
  recordWeeklySnapshot(weeklyKey(new Date()), state.games.map(g => !!g.weekly));
}

function recordTodayNow(promptText = uiText("确定要把当前日常勾选状态记录到今天，并清空日常吗？")){
  if(!confirm(promptText)) return;
  const key = dailyKey(new Date());
  recordDailySnapshot(key, state.games.map(g => !!g.daily));
  state.games.forEach(g => { if(g.daily) setDaily(g, false, "user", key); });
  state.lastDailyKey = key;
  trimHistory();
  save();
  render();
}

function renderCalendar(){
  const el = document.getElementById("history");
  if(!el) return;
  const dates = recentDailyKeys(3);
  const active = state.games.map((g, i) => ({ g, i })).filter(x => isActiveGame(x.g));

  if(!active.length){
    el.style.gridTemplateColumns = "1fr";
    el.innerHTML = '<div class="sub">'+uiText('暂无游戏')+'</div>';
    return;
  }

  el.style.gridTemplateColumns = `max-content repeat(${active.length}, minmax(22px, 1fr))`;
  const previous = state.weeklyHistory?.[previousWeeklyKey(new Date())];
  let html = '<span aria-hidden="true"></span>' + active.map(({g}, index) =>
    `<button class="m-head" type="button" data-id="${escapeHtml(g.id)}" title="${escapeHtml(g.name)}" aria-label="${pad(index+1)} ${escapeHtml(g.name)} · ${uiText('查看档案')}">${pad(index+1)}</button>`
  ).join("");
  html += '<span class="m-date week-label">'+uiText('上周周常')+'</span>' + active.map(({g, i}) => {
    const done = !!previous?.[i];
    const label = escapeHtml(g.name) + uiText(" 上周周常") + (done ? uiText("已完成") : uiText("未完成"));
    return `<span class="week-mark${done ? " done" : ""}" data-id="${escapeHtml(g.id)}" role="img" aria-label="${label}" title="${label}">${done ? "✓" : ""}</span>`;
  }).join("");

  html += dates.map(key => {
    const rec = state.history[key];
    const cells = active.map(x => {
      const v = rec ? rec[x.i] : null;
      const who = escapeHtml(x.g.name);
      return `<span class="cell${v ? ' yes' : ''}" data-id="${escapeHtml(x.g.id)}" title="${formatKeyShort(key)} ${who}：${v ? uiText('已完成') : uiText('未完成')}">${v ? '✓' : '×'}</span>`;
    }).join("");
    return `<span class="m-date">${formatKeyShort(key)}</span>` + cells;
  }).join("");

  el.innerHTML = html;
}

for(const [id, action] of Object.entries({
  clearDaily: manualClearDaily,
  clearWeekly: manualClearWeekly,
  logLastWeek: recordLastWeekNow,
  logToday: recordTodayNow,
  resetTerminal: resetEverything
})){
  document.getElementById(id).addEventListener('click', () => action());
}

function manualClearDaily(){
  recordTodayNow(uiText("确定要把当前日常状态记录到今天，并清空所有日常勾选吗？"));
}

function recordLastWeekNow(){
  if(!confirm(uiText("确定要把当前周常勾选状态补录为上周记录吗？适合在今天已经显示‘无记录’时手动补救。"))) return;
  const key = previousWeeklyKey(new Date());
  recordWeeklySnapshot(key, state.games.map(g => !!g.weekly));
  save();
  render();
}

function manualClearWeekly(){
  if(!confirm(uiText("确定要清空所有周常勾选吗？"))) return;
  state.games.forEach(g => { g.weekly = false; });
  state.lastWeeklyKey = weeklyKey(new Date());
  save();
  render();
}

function resetEverything(){
  if(!confirm(uiText("确定要全部重置吗？游戏名、勾选状态、月卡剩余、抽卡记录、大保底状态、小日历都会恢复初始状态。"))) return;
  // The daily reset leaves the separate playtime selection intact.
  const trackedIds = state.trackedIds;
  state = freshState();
  state.trackedIds = trackedIds;
  save();
  render();
}

// 所有周期固定采用日本时间（UTC+9），不受设备时区影响。
// 日期键使用 UTC 日期对象承载，避免本地时区和夏令时干扰。
function dailyKey(date){
  return dateToKey(new Date(date.getTime() + JST_OFFSET_MS - RESET_HOUR * 3600000));
}

function dateToKey(d){
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth()+1)}-${pad(d.getUTCDate())}`;
}

function keyToDate(key){
  return new Date(key + "T00:00:00Z");
}

function diffDailyKeys(fromKey, toKey){
  return Math.round((keyToDate(toKey) - keyToDate(fromKey)) / DAY_MS);
}

function weeklyKey(date){
  const d = keyToDate(dailyKey(date));
  const day = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - day);
  const year = d.getUTCFullYear();
  const weekNo = Math.ceil(((d - Date.UTC(year, 0, 1)) / DAY_MS + 1) / 7);
  return `${year}-W${pad(weekNo)}`;
}

function previousWeeklyKey(date){
  return weeklyKey(new Date(date.getTime() - 7 * DAY_MS));
}

function nextDailyReset(now){
  return new Date(keyToDate(dailyKey(now)).getTime() + DAY_MS
    + RESET_HOUR * 3600000 - JST_OFFSET_MS);
}

function recentDailyKeys(n){
  const today = keyToDate(dailyKey(new Date()));
  const arr = [];
  for(let i = 0; i < n; i++){
    const d = new Date(today);
    d.setUTCDate(d.getUTCDate() - i);
    arr.push(dateToKey(d));
  }
  return arr;
}

function trimHistory(){
  const keep = new Set(recentDailyKeys(35));
  Object.keys(state.history).forEach(k => {
    if(!keep.has(k)) delete state.history[k];
  });
}

function formatKeyShort(key){
  const [,m,d] = key.split("-");
  return `${m}/${d}`;
}

function escapeHtml(value){
  return String(value).replace(/[&<>"']/g, char => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  })[char]);
}

function pad(n){
  return String(n).padStart(2, "0");
}

async function launchGame(id){
  const announce = window.RhineAudio?.receipt();
  if(!DESKTOP){
    announce?.('launchFailed');
    notify(uiText('启动功能请通过「启动小助手.cmd」打开桌面版使用。'));
    return;
  }
  try{
    await save();
    const result = await api('launch',{id});
    if(result.ok === false) throw new Error(result.error || uiText('请求未获确认'));
    announce?.('launch');
    notify(uiText('已发送启动请求'));
  } catch(error){
    announce?.('launchFailed');
    notify(uiText('启动失败：')+error.message);
  }
}

async function setupAssistant(){
  const checkbox = document.getElementById("assistantEnabled");
  const status = document.getElementById("assistantStatus");
  const settings = await api("assistant/settings");
  assistantAllowed = settings.enabled === true;
  checkbox.checked = assistantAllowed;
  const showStatus = () => { status.textContent = assistantAllowed ? uiText("已开启") : uiText("已关闭"); };
  showStatus();
  checkbox.addEventListener("change", async () => {
    checkbox.disabled = true;
    try{
      const result = await api("assistant/settings", {enabled:checkbox.checked});
      assistantAllowed = result.enabled === true;
      checkbox.checked = assistantAllowed;
      showStatus();
    }catch(error){ checkbox.checked = assistantAllowed; status.textContent = uiText("开关未保存：") + error.message; }
    finally{ checkbox.disabled = false; }
  });
  setTimeout(pollAssistant, 0);
}
let assistantInFlight = Promise.resolve();

async function prepareTerminalClose(ticket){
  window.terminalClosing = true;
  try {
    await assistantInFlight;
    if (state) await flushAssistantSave();
    await window.RhineLedger?.flushPending();
    window.chrome.webview.postMessage(ticket + ":ok");
  } catch (error) {
    window.chrome.webview.postMessage(ticket + ":failed");
  }
}

async function pollAssistant(){
  if(assistantLoopStarted || !DESKTOP) return;
  assistantLoopStarted = true;
  // Long polling keeps commands on the same state/save path as manual edits.
  while(true){
    try{
      const response = await api("assistant/poll", {});
      if(!response.command) continue;
      const command = response.command;
      let finish;
      assistantInFlight = new Promise(resolve => { finish = resolve; });
      try {
        const result = window.terminalClosing
          ? {ok:false, code:"not_executed", message:"终端正在关闭，指令未执行"}
          : await executeAssistantCommand(command.request, command.signature, command.localWatcher === true);
        // Retry only the receipt. Never re-execute an action after a lost response.
        for(let attempt=0; attempt<4; attempt++){
          try{ await api("assistant/complete", {requestId:command.requestId,lease:command.lease,result}); break; }
          catch(error){
            if(window.terminalClosing || attempt===3 || (error.status>=400 && error.status<500 && error.status!==429)) {
              console.warn("Assistant receipt unconfirmed", command.requestId);
              break;
            }
            await new Promise(resolve => setTimeout(resolve, 1000));
          }
        }
      } finally { finish(); }
    }catch(error){ await new Promise(resolve => setTimeout(resolve, 2000)); }
  }
}
async function flushAssistantSave(){
  await save();
  await awaitPendingStateSaves();
}
async function awaitPendingStateSaves({replacingState = false} = {}){
  // Edits made during a save may have queued a more recent snapshot.
  let pending;
  do{
    pending = saveQueue;
    try { await pending; }
    catch(error) { if(!replacingState) throw error; }
  }while(pending !== saveQueue);
}
async function executeAssistantCommand(request, signature, localWatcher = false){
  try{
    if(importingArchive) return {ok:false,code:'not_executed',message:uiText('正在读取本地档案')};
    if(localWatcher && request?.action !== 'list' && !(request?.action === 'set_completion' &&
      request.field === 'daily' && request.done === true && request.expectedDay && Number.isSafeInteger(request.expectedDailyRevision)))
      return {ok:false,code:'unsupported',message:'不支持的计时操作'};
    if(!localWatcher && !assistantAllowed) return {ok:false,code:"disabled",message:"AI操作已关闭，指令未执行"};
    if(!request || !["list","set_completion","launch","topup_monthcard","set_pool_date","set_pool_info","add_pulls","ledger_list","add_ledger"].includes(request.action)) return {ok:false,code:"unsupported",message:"不支持此操作"};
    if(request.action === "ledger_list"){
      if(!window.RhineLedger || typeof window.RhineLedger.list !== "function") return {ok:false,code:"ledger_unavailable",message:"账本模块尚未就绪"};
      return await window.RhineLedger.list({period:request.period,game:request.game,limit:request.limit});
    }
    if(request.action === "add_ledger"){
      if(!window.RhineLedger || typeof window.RhineLedger.add !== "function") return {ok:false,code:"ledger_unavailable",message:"账本模块尚未就绪"};
      const ledgerResult = await window.RhineLedger.add({game:request.game,subType:request.subType,tag:request.tag,amount:request.amount,date:request.date}, request.requestId, signature);
      if(ledgerResult?.ok && ledgerResult.message) {
        const tx = ledgerResult.transaction;
        if (tx && (RhineI18n.english || RhineI18n.japanese)) {
          notify(['AI', uiText('已入账'), tx.game, uiText(tx.subType), '¥'+tx.amount, tx.tag, tx.date].join(' · '));
        } else notify("AI：" + ledgerResult.message);
      }
      return ledgerResult;
    }
    if(autoResetIfNeeded()) render();
    if(request.action === "list"){
      return {ok:true,day:dailyKey(new Date()),calendarDate:dateToKey(new Date(Date.now()+JST_OFFSET_MS)),week:weeklyKey(new Date()),timezone:"Asia/Tokyo",resetHour:5,
        games:state.games.map(assistantGameSnapshot)};
    }
    const game = state.games.find(g => g.id === request.gameId);
    if(!game) return {ok:false,code:"game_not_found",message:"游戏不存在，请重新查看游戏列表"};
    if(request.action === "set_pool_info"){
      const patch = {};
      for(const key of ["poolEndDate","currentUp","nextStart","nextEnd","nextUp"]){
        if(!Object.prototype.hasOwnProperty.call(request,key)) continue;
        const value = request[key];
        const date = key === "poolEndDate" || key === "nextStart" || key === "nextEnd";
        if(typeof value !== "string" || (date ? value !== "" && !validVersionDate(value) : value.length > 80 || /[\r\n]/.test(value)))
          return {ok:false,code:"invalid_arguments",message:"卡池信息无效：" + key};
        patch[key === "poolEndDate" ? "versionEndDate" : key] = value.trim();
      }
      if(!Object.keys(patch).length) return {ok:false,code:"invalid_arguments",message:"至少提供一项卡池信息"};
      const start = patch.nextStart ?? game.nextStart, end = patch.nextEnd ?? game.nextEnd;
      if(start && end && start > end)
        return {ok:false,code:"invalid_arguments",message:"下期截止日期不能早于开始日期"};
      Object.assign(game,patch);
      render();
      try{ await flushAssistantSave(); }
      catch(error){
        return {ok:false,code:"save_failed",applied:true,saved:false,message:"卡池信息保存未确认：" + error.message,game:assistantGameSnapshot(game)};
      }
      if(!state.games.includes(game) || Object.entries(patch).some(([key,value])=>game[key] !== value))
        return {ok:false,code:"state_changed",applied:true,saved:true,message:"保存期间卡池信息已变化，请重新查询"};
      notify(["AI",game.name,uiText("卡池追踪")].join(" · "));
      return {ok:true,applied:true,saved:true,message:"已更新「"+game.name+"」卡池信息",game:assistantGameSnapshot(game)};
    }
    if(["topup_monthcard","set_pool_date","add_pulls"].includes(request.action)){
      let field, expected, message, before, added;
      const appliedDay = dailyKey(new Date());
      if(request.action === "topup_monthcard"){
        field = "cardLeft";
        before = Number(game.cardLeft || 0);
        if(!Number.isFinite(before) || before < 0 || before > 999) return {ok:false,code:"invalid_state",message:"当前月卡天数超出0到999范围，请先在界面检查"};
        expected = Math.min(999, before + 29);
        added = expected - before;
        game.cardLastKey = appliedDay;
        message = `「${game.name}」月卡增加 ${added} 天，执行后剩余 ${expected} 天` + (added < 29 ? "（已达到999天上限）" : "");
      }else if(request.action === "set_pool_date"){
        if(!validVersionDate(request.date)) return {ok:false,code:"invalid_arguments",message:"请提供有效的YYYY-MM-DD卡池日期"};
        field = "versionEndDate";
        expected = request.date;
        message = `已将「${game.name}」卡池截止日期设为 ${expected}，${versionCountdown(expected)}`;
      }else{
        if(!["character","weapon"].includes(request.pool) || !Number.isInteger(request.count) || request.count < 1 || request.count > 99999) return {ok:false,code:"invalid_arguments",message:"请明确角色/武器池，并提供1到99999的整数抽数"};
        field = request.pool === "character" ? "characterPulls" : "bannerPulls";
        before = Number(game[field] || 0);
        if(!Number.isFinite(before) || before < 0 || before > 99999) return {ok:false,code:"invalid_state",message:"当前抽数超出0到99999范围，请先在界面检查"};
        expected = Math.min(99999, before + request.count);
        added = expected - before;
        message = `「${game.name}」${request.pool === "character" ? "角色" : "武器"}抽数增加 ${added} 抽，执行后为 ${expected} 抽` + (added < request.count ? "（已达到99999抽上限）" : "");
      }
      game[field] = expected;
      const success = {ok:true,applied:true,saved:true,message,before,added,game:assistantGameSnapshot(game)};
      if(signature && (request.action === "add_pulls" || request.action === "topup_monthcard")){
        Object.assign(state, assistantReceiptState(state, {
          [request.requestId]: {signature, result:success}
        }));
      }
      render();
      try{ await flushAssistantSave(); }
      catch(error){
        return {ok:false,code:"save_failed",applied:true,saved:false,message:"操作已更新到当前界面，但保存未确认：" + error.message + "。请先恢复保存，不要重复充值或累加抽数",game:assistantGameSnapshot(game)};
      }
      if(!state.games.includes(game) || game[field] !== expected || (request.action === "topup_monthcard" && dailyKey(new Date()) !== appliedDay)){
        return {ok:false,code:"state_changed",applied:true,saved:true,message:"本次操作已应用，但保存期间记录或刷新周期发生变化，请重新查看当前状态，不要重复充值或累加抽数"};
      }
      // The saved assistant receipt keeps its original text. Localize only the notification.
      if (RhineI18n.english || RhineI18n.japanese) {
        let detail;
        if (field === "versionEndDate") {
          detail = uiText("卡池截止") + " " + expected + " · " + versionCountdown(expected);
        } else if (field === "cardLeft") {
          detail = RhineI18n.japanese ? `月パス ＋${added}日 · 残り${expected}日` :
            `Pass +${added}d · ${expected}d left`;
          if (added < 29) detail += " · " + uiText("已达上限");
        } else {
          const pool = uiText(request.pool === "character" ? "角色" : "武器");
          detail = RhineI18n.japanese ? `${pool}ガチャ ＋${added}回 · 計${expected}回` :
            `${pool} pulls +${added} · ${expected} total`;
          if (added < request.count) detail += " · " + uiText("已达上限");
        }
        notify(["AI", game.name, detail].join(" · "));
      } else notify("AI：" + message);
      return success;
    }
    if(request.action === "set_completion"){
      if(!["daily","weekly"].includes(request.field) || typeof request.done !== "boolean") return {ok:false,code:"invalid_arguments",message:"完成状态参数无效"};
      const appliedDay = dailyKey(new Date()), appliedWeek = weeklyKey(new Date());
      if(request.expectedDay !== undefined &&
         (request.expectedDay !== appliedDay || state.lastDailyKey !== appliedDay ||
          request.expectedDailyRevision !== game.dailyRevision || game.dailyCancelledOn === appliedDay)){
        return {ok:false,code:"daily_conflict",message:"日常周期或勾选状态已变化，自动勾选未执行"};
      }
      let dailyChanged = false;
      if(request.field === "daily"){
        dailyChanged = setDaily(game, request.done, "auto", appliedDay);
        saveCurrentDailyDraft();
      }else{
        game.weekly = request.done;
        saveCurrentWeeklyDraft();
      }
      const firstComplete = dailyChanged && markDailyComplete(game, appliedDay);
      render();
      await flushAssistantSave();
      if(!state.games.includes(game) || game[request.field] !== request.done ||
        (request.field === "daily" ? dailyKey(new Date()) !== appliedDay : weeklyKey(new Date()) !== appliedWeek)){
        return {ok:false,code:"state_changed",message:"保存期间记录或刷新周期发生变化，请重新查看当前状态"};
      }
      if(dailyChanged) publishDailyChange(game, "auto", appliedDay, firstComplete);
      const message = `已将「${game.name}」的${request.field === "daily" ? "日常" : "周常"}设为${request.done ? "已完成" : "未完成"}`;
      const label = localWatcher ? uiText("自动打卡") : "AI";
      const detail = RhineI18n.english || RhineI18n.japanese
        ? [game.name, uiText(request.field === "daily" ? "日常" : "周常"), uiText(request.done ? "已完成" : "未完成")].join(" · ")
        : message;
      notify(label + " · " + detail);
      return {ok:true,message,day:appliedDay,week:appliedWeek,game:{id:game.id,name:game.name,daily:game.daily,weekly:game.weekly}};
    }
    if(!game.launchPath) return {ok:false,code:"launch_not_configured",message:"请先在设置中为此游戏配置启动位置"};
    await flushAssistantSave();
    await api("launch", {id:game.id});
    const message = `已向系统发送「${game.name}」启动请求`;
    notify(RhineI18n.english || RhineI18n.japanese ? "AI · " + game.name + " · " + uiText("已发送启动请求") : "AI：" + message);
    return {ok:true,message};
  }catch(error){
    return {ok:false,code:"operation_failed",message:error.message + "；未确认操作成功，请检查保存状态和当前界面"};
  }
}
function assistantGameSnapshot(game){
  return {id:game.id,name:game.name,daily:game.daily,dailyRevision:game.dailyRevision,
    dailyCancelledOn:game.dailyCancelledOn,weekly:game.weekly,cardLeft:game.cardLeft,
    currentUp:game.currentUp,nextStart:game.nextStart,nextEnd:game.nextEnd,nextUp:game.nextUp,
    poolEndDate:game.versionEndDate,poolRemaining:versionCountdown(game.versionEndDate),canLaunch:!!game.launchPath,
    characterPulls:game.characterPulls,weaponPulls:game.bannerPulls,
    characterTargetTotal:game.characterFixed,weaponTargetTotal:game.bannerFixed,
    characterRemaining:remainingPulls(game.characterFixed,game.characterPulls),weaponRemaining:remainingPulls(game.bannerFixed,game.bannerPulls),
    characterGuaranteed:game.characterGuaranteed,weaponGuaranteed:game.bannerGuaranteed};
}
let exitAckTimer;
function resetExitButton(){
  clearTimeout(exitAckTimer);
  const button = document.getElementById('exitButton');
  button.disabled = false;
  button.classList.remove('is-busy');
  button.removeAttribute('aria-busy');
  button.textContent = uiText('退出');
}

async function exitTerminal(event){
  const button = event.currentTarget;
  if(button.disabled || window.terminalClosing) return;
  button.disabled = true;
  button.classList.add('is-busy');
  button.setAttribute('aria-busy', 'true');
  button.textContent = uiText('退出中…');
  try {
    if(!DESKTOP){
      await save();
      notify(uiText('请关闭此预览页面。'));
    } else {
      if(document.documentElement.dataset.audio !== 'off' && window.RhineAudio){
        try { await window.RhineAudio.voice('exit'); } catch {}
      }
      await api('exit', {});
      // Older tray hosts acknowledge the POST but hide without requesting a save.
      // Never interrupt an active save or send another exit on the user's behalf.
      exitAckTimer=setTimeout(()=>{
        if(!button.disabled || window.terminalClosing) return;
        resetExitButton();
        notify(uiText('未收到退出确认，请右键托盘图标选择「完全退出」。'));
      },3000);
      return;
    }
  } catch(error){
    notify(error.message);
  }
  resetExitButton();
}

function setupSettings(){
  const dialog=document.getElementById('settingsDialog');
  document.getElementById('exitButton').addEventListener('click',exitTerminal);
  setupTerminalSettings(dialog);
  document.getElementById('exportButton').addEventListener('click',()=>{
    autoResetIfNeeded();
    const {trackedIds, ...dailyState} = state;
    const blob=new Blob([JSON.stringify({format:'daily-helper',version:1,state:dailyState},null,2)],{type:'application/json'});
    const url=URL.createObjectURL(blob),link=document.createElement('a');
    link.href=url;link.download=`日常小助手备份_${dailyKey(new Date())}.json`;link.click();
    setTimeout(()=>URL.revokeObjectURL(url),1000);
  });
  document.getElementById('importButton').addEventListener('click',()=>document.getElementById('importFile').click());
  document.getElementById('importFile').addEventListener('change',async e=>{
    const file=e.target.files[0];if(!file || importingArchive || window.terminalClosing)return;
    try{
      if(file.size>4*1024*1024)throw new Error(uiText('文件过大'));
      const data=JSON.parse(await file.text());const replacement=normalizeState(data.state||data);
      if(!confirm(uiText('导入会替换游戏设置和日常记录，账本和计时时长保持不变。是否继续？')))return;
      if(importingArchive || window.terminalClosing) return;
      importingArchive=true;
      const shell=document.getElementById('rhine-shell');
      const previousInert=[shell.inert,dialog.inert];
      shell.inert=dialog.inert=true;
      try {
        await assistantInFlight;
        await awaitPendingStateSaves({replacingState:true});
        if(window.terminalClosing) return;
        const previous=state;
        replacement.trackedIds=previous.trackedIds;
        state=replacement;
        let write;
        try {
          autoResetIfNeeded(false);
          write=save();
          await write;
        } catch(error) {
          state=previous;
          // A failed response may follow a committed write. Only clear this
          // rejection if the host confirms the rolled-back view is durable.
          let persisted;
          try {
            persisted=DESKTOP ? JSON.stringify((await api('state')).state) : localStorage.getItem(STORAGE_KEY);
          } catch { /* An unverified write must still block a reload. */ }
          if(write===saveQueue && persisted===JSON.stringify(previous)){
            saveQueue=Promise.resolve();
            document.getElementById('saveStatus').textContent=uiText('已保存');
          }
          throw error;
        }
        render();
        dialog.dispatchEvent(new Event('games-replaced'));
        notify(uiText('日常记录已导入'));
      } finally {
        [shell.inert,dialog.inert]=previousInert;
        importingArchive=false;
      }
    }catch(error){notify(uiText('导入失败：')+error.message);}finally{e.target.value='';}
  });
}

boot();
