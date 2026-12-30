'use strict';

// Only editable fields belong to the draft. Daily flags, counters and receipts
// are maintained by the running terminal, even while the dialog is open.
function gameFields({id,name,launchPath,processName,watchMode,dailySeconds}) {
  return {id,name,launchPath,processName,watchMode,dailySeconds};
}

function gameProjection(draft) {
  const additions = new Map(draft.filter(g=>!gameById(g.id)).map(g=>[g.id,newGame()]));
  return live => {
    const result = {...live};
    const indices = new Map(live.games.map((g,i)=>[g.id,i]));
    result.games = draft.map(g=>({...(live.games[indices.get(g.id)] ?? additions.get(g.id)), ...g}));
    for (const field of ['history','weeklyHistory']) {
      result[field] = draft.length ? Object.fromEntries(Object.entries(live[field]).map(([key,row])=>
        [key, draft.map(g=>row[indices.get(g.id)] ?? null)])) : {};
    }
    return result;
  };
}

function setupGameEditor(dialog, setBusy) {
  const by = id=>document.getElementById(id);
  const list = by('gameIndex'), editor = by('settingsGames'), status = by('settingsStatus');
  const commit = by('saveGames'), discard = by('discardGames');
  let draft, selected, baseline;
  const dirty = ()=>JSON.stringify(draft)!==baseline;
  const number = i=>String(i+1).padStart(2,'0');
  function feedback(text) {
    const changed = dirty();
    dialog.toggleAttribute('data-dirty',changed);
    discard.hidden = commit.hidden = !changed;
    status.textContent = text || (changed ? uiText('游戏配置尚未保存') : uiText('已保存'));
  }
  function renderIndex() {
    list.replaceChildren(...draft.map((game,i)=>{
      const btn = document.createElement('button');
      btn.setAttribute('aria-pressed',String(game.id===selected));
      btn.innerHTML = '<span>'+number(i)+'</span><b></b>';
      btn.querySelector('b').textContent = game.name || uiText('未命名');
      btn.title = game.name;
      btn.onclick = ()=>{
        select(game.id);
        list.children[i].focus({preventScroll:true});
      };
      return btn;
    }));
  }
  function select(id) {
    selected = id;
    renderIndex();
    const index = draft.findIndex(g=>g.id===id), game = draft[index];
    if (!game) {
      editor.textContent = uiText('暂无游戏。点击「添加游戏」建立档案。');
      return;
    }
    editor.innerHTML = `<div class="settings-game">
      <div class="config-section"><b>${uiText('档案')} ${number(index)}</b><span>GAME PROFILE</span></div>
      <label>${uiText('游戏名称')}<input class="setting-name" type="text"></label>
      <label>${uiText('启动位置')}<span class="path-field"><input class="setting-path" type="text" placeholder="${uiText('.exe、.lnk 或 Steam 链接')}"><button class="browse secondary" type="button">${uiText('浏览')}</button></span></label>
      <div class="config-section"><b>${uiText('进程与计时')}</b><span>WATCHER</span></div>
      <div class="watch-rule">
        <label>${uiText('游戏进程名')}<input class="process-name" type="text" placeholder="${uiText('内置规则或 Game.exe')}" maxlength="255"></label>
        <label>${uiText('计时规则')}<select class="watch-mode"><option value="auto">${uiText('计时并打卡')}</option><option value="time">${uiText('仅计时')}</option><option value="off">${uiText('关闭计时')}</option></select></label>
        <label>${uiText('打卡阈值（秒）')}<input class="daily-seconds" type="number" min="1" max="86400" step="1"></label>
      </div>
      <div class="rule-tail"><span>${uiText('进程名留空沿用内置规则。')}<br>${uiText('计时器下次启动时读取新规则。')}</span>
      <button type="button" class="delete">${uiText('删除游戏')}</button></div>
    </div>`;
    const [name, path, exe, mode, seconds] = editor.querySelectorAll('input,select');
    name.value = game.name;
    path.value = game.launchPath;
    exe.value = game.processName;
    mode.value = game.watchMode;
    seconds.value = game.dailySeconds;
    seconds.disabled = mode.value!=='auto';
    function update() {
      game.name = name.value;
      game.launchPath = path.value.trim().replace(/^"|"$/g,'');
      game.processName = exe.value.trim();
      game.watchMode = mode.value;
      seconds.disabled = mode.value!=='auto';
      if (seconds.disabled && (!Number.isInteger(Number(seconds.value)) || Number(seconds.value)<1 || Number(seconds.value)>86400)) seconds.value = '120';
      game.dailySeconds = seconds.value ? Number(seconds.value) : null;
      const btn = list.children[index];
      btn.title = game.name;
      btn.querySelector('b').textContent = game.name || uiText('未命名');
      feedback();
    }
    editor.oninput = update;
    editor.onchange = update;
    editor.querySelector('.browse').onclick = async()=>{
      if (!DESKTOP) return notify(uiText('浏览程序需要桌面版，请手动填写路径。'));
      setBusy(true);
      status.textContent=uiText('正在选择程序…');
      try {
        const result=await api('browse',{});
        if (result.path) { path.value=result.path; update(); }
        else feedback();
      } catch(error) { feedback(error.message); }
      finally { setBusy(false); }
    };
    editor.querySelector('.delete').onclick = ()=>{
      if (!confirm(RhineI18n.japanese ? `「${game.name}」を削除しますか？保存するとデイリーとウィークリーの履歴、月パス、ガチャ記録、起動先も削除されます。` : RhineI18n.english ? 'Delete '+game.name+'? Saving removes its check-ins, pass, pulls and launch path.' : '确定从配置中删除「'+game.name+'」？保存后会删除它的日常、周常历史、月卡、抽卡记录和启动路径。')) return;
      draft.splice(index,1);
      select((draft[index] || draft[index-1])?.id);
      feedback();
    };
    editor.scrollTop=0;
    list.children[index].scrollIntoView({block:'nearest',inline:'nearest'});
  }
  function reset() {
    draft = state.games.map(gameFields);
    baseline = JSON.stringify(draft);
    select(draft.some(g=>g.id===selected) ? selected : draft[0]?.id);
    feedback();
  }
  dialog.addEventListener('games-replaced',reset);
  by('addGame').onclick=()=>{
    draft.push(gameFields(newGame()));
    select(draft.at(-1).id);
    feedback();
    editor.querySelector('.setting-name').select();
  };
  discard.onclick=reset;
  commit.onclick=async()=>{
    if (!dirty()) return;
    const games = draft.map(g=>({...g,name:g.name.trim()}));
    for (const game of games) {
      const exe = game.processName;
      const invalid = !game.name ? ['.setting-name',uiText('请填写游戏名称')] :
        game.name === PLACEHOLDER_NAME && state.games.find(g=>g.id===game.id)?.name.trim() !== PLACEHOLDER_NAME ?
          ['.setting-name',uiText('*** 是占位名，请使用其他名称。')] :
        exe && (!/^[^\\/:*?"<>|]+\.exe$/i.test(exe) || /^(launcher|hoyoplay)\.exe$/i.test(exe)) ?
          ['.process-name',uiText('请填写游戏本体的进程名，例如 Game.exe')] :
        exe && game.watchMode!=='off' && games.some(g=>g!==game && g.watchMode!=='off' && g.processName.toLowerCase()===exe.toLowerCase()) ?
          ['.process-name',uiText('这个进程已分配给其他游戏')] :
        !Number.isInteger(game.dailySeconds) || game.dailySeconds<1 || game.dailySeconds>86400 ?
          ['.daily-seconds',uiText('打卡阈值请输入 1 至 86400 之间的整数')] : null;
      if (invalid) {
        select(game.id);
        editor.querySelector(invalid[0]).focus();
        feedback(invalid[1]);
        return;
      }
    }
    setBusy(true);
    feedback(uiText('正在保存游戏配置…'));
    try {
      await enqueueSave(gameProjection(games));
      reset();
    } catch (error) { feedback(uiText('保存失败，草稿已保留。')+error.message); }
    finally { setBusy(false); }
  };
  return {reset,dirty,feedback};
}

function setupUpdates(dialog) {
  if (!DESKTOP) return;
  const by = id => document.getElementById(id);
  const section = by('updateSection'), toggle = by('updateAuto'), check = by('updateCheck');
  const settings = by('settingsButton'), notes = by('updateNotes'), result = by('updateResult');
  const install = by('updateInstall');
  const summary = document.createElement('div');
  summary.id = 'releaseSummary';
  summary.hidden = true;
  section.append(summary);
  const title = settings.title;
  let state, timer, busy = false, hidden = false, due = 0;
  let retryDelay = 1000;
  function acknowledge() {
    state.unseen = false;
    api('updates', {action:'seen'}).catch(() => {});
  }
  function remind() {
    if (!state?.enabled || !state.available || !state.unseen || hidden || document.hidden || dialog.open) return;
    notify(uiText('发现新版本') + ' v' + state.latest + ' · ' + uiText('设置') + ' → ' + uiText('系统更新'));
    acknowledge();
  }
  window.chrome?.webview?.addEventListener('message', event => {
    if (event.data === 'rhine:hidden') hidden = true;
    if (event.data === 'rhine:shown') { hidden = false; remind(); }
  });
  document.addEventListener('visibilitychange', remind);
  dialog.addEventListener('close', remind);
  function display(data) {
    const justReady = data.delivery === 'ready' && ['downloading','waiting'].includes(state?.delivery);
    state = data;
    due = Date.now() + (Number.isFinite(data.next) ? Math.min(86400000, Math.max(0,data.next)) : 86400000);
    section.hidden = false;
    toggle.checked = data.enabled;
    settings.classList.toggle('has-update', data.available);
    section.classList.toggle('has-update', data.available);
    settings.title = data.available ? title + ' · ' + uiText('发现新版本') + ' v' + data.latest : title;
    by('updateVersions').textContent = uiText('当前版本') + ' v' + data.current +
      (data.latest ? '   /   ' + uiText('最新版本') + ' v' + data.latest : '');
    by('updateTime').textContent = data.checkedAt ? uiText('上次成功检查') + ' ' +
      new Date(data.checkedAt).toLocaleString(RhineI18n.locale) : uiText('尚未检查更新');
    notes.hidden = !data.latest;
    summary.textContent = data.notes || '';
    summary.hidden = !data.latest || !data.notes || !(data.available || data.latest === data.current);
    install.hidden = !data.available || !data.delivery || data.delivery === 'source';
    install.textContent = uiText(['ready','waiting','installing'].includes(data.delivery) ? '重启并安装' : '一键更新');
    result.textContent = !data.latest ? '' : uiText(data.available ? '发现新版本' :
      data.latest === data.current ? '已是最新版本' : '当前版本高于公开版本');
    const message = {ready:'更新包已验证，请确认重启。', waiting:'等待计时结束或后台服务就绪。',
      failed:'下载或签名校验失败，原版本未更改。', installing:'正在保存并重启…'};
    if (message[data.delivery]) result.textContent = uiText(message[data.delivery]);
    if (data.delivery === 'downloading') result.textContent = uiText('下载并校验中') + (data.progress ? ' · ' + data.progress + '%' : '…');
    if (justReady && !dialog.open) notify(uiText(message.ready));
  }
  async function run(action) {
    if (busy) return;
    busy = toggle.disabled = check.disabled = notes.disabled = true;
    install.disabled = true;
    if (action === 'check') result.textContent = uiText('正在检查更新…');
    try {
      const data = await api('updates', action && action !== 'poll' ? {action} : undefined);
      if (!data.current) return;
      display(data);
      if (action === 'check' && data.error)
        result.textContent = uiText(data.error === 'limited' ? 'GitHub 限制了请求，请稍后重试。' : '无法检查更新，请稍后重试。');
      if (action === 'check' && !data.error && data.available && data.unseen) acknowledge();
      if (!action || action === 'auto') remind();
    } catch {
      if (state) toggle.checked = state.enabled;
      if (action && action !== 'auto' && action !== 'poll') result.textContent = uiText(['download','install'].includes(action) ?
        '无法启动更新，请检查目录权限。' : action === 'open' ? '无法打开更新日志。' :
        action === 'check' ? '无法检查更新，请稍后重试。' : '无法保存更新设置。');
    } finally {
      busy = toggle.disabled = check.disabled = notes.disabled = false;
      install.disabled = ['waiting','downloading','installing'].includes(state?.delivery);
      clearTimeout(timer);
      if (!state) {
        // Retry only the local status GET. Preserve opt-out until it can be read.
        timer = setTimeout(() => run(), retryDelay);
        retryDelay = Math.min(60000, retryDelay * 2);
      } else if (install.disabled) timer = setTimeout(() => run('poll'), state.delivery === 'waiting' ? 3000 : 900);
      else if (state?.enabled) timer = setTimeout(() => run('auto'), Math.min(86400000, Math.max(15000, due - Date.now())));
    }
  }
  toggle.onchange = () => run(toggle.checked ? 'enable' : 'disable');
  check.onclick = () => run('check');
  notes.onclick = () => run('open');
  install.onclick = () => run(state.delivery === 'ready' ? 'install' : 'download');
  run();
}

function setupTerminalSettings(dialog) {
  setupUpdates(dialog);
  const by = id => document.getElementById(id);
  const status = by('settingsStatus');
  const tabs = [...dialog.querySelectorAll('[data-panel]')];
  const controls = [...dialog.querySelectorAll('[data-option],[data-storage]')];
  let current, busy = false, generation = 0, refresh;
  function setBusy(value) {
    busy = value;
    generation++;
    dialog.toggleAttribute('data-busy',value);
    for (const el of dialog.querySelectorAll('.config-panel,.config-nav,.settings-footer button')) el.inert=value;
    display();
  }
  const editor = setupGameEditor(dialog,setBusy);
  const language = by('uiLanguage');
  language.value = document.documentElement.lang;
  language.onchange = async () => {
    if (busy || editor.dirty() || window.terminalClosing) {
      language.value = document.documentElement.lang;
      return;
    }
    setBusy(true);
    try {
      await awaitPendingStateSaves();
      await window.RhineLedger?.flushPending();
      localStorage.setItem(RhineI18n.key, language.value);
      location.reload();
    } catch {
      language.value = document.documentElement.lang;
      setBusy(false);
      status.textContent = uiText('切换语言失败，请确认数据已保存。');
    }
  };
  const monitor = setupWatcherMonitor(by('watchMonitor'));
  function switchTab(tab) {
    if (busy) return;
    if (editor.dirty() && tab.dataset.panel!=='games') {
      editor.feedback(uiText('请先保存或撤销游戏配置'));
      return;
    }
    for (const item of tabs) item.setAttribute('aria-pressed', String(tab === item));
    for (const panel of dialog.querySelectorAll('.config-panel'))
      panel.hidden = panel.id !== (tab.dataset.panel === 'games' ? 'gamesConfig' : tab.dataset.panel);
    if (!editor.dirty()) status.textContent = tab.dataset.panel==='games' ? uiText('已保存') :
      tab.dataset.panel==='storage' ? uiText('导入前建议先备份存档') : uiText('修改后自动保存');
    dialog.querySelector('.config-panel:not([hidden])').scrollTop=0;
    if (tab.dataset.panel==='services') monitor();
  }
  for (const tab of tabs) tab.onclick = () => switchTab(tab);
  function display() {
    for (const input of controls) input.disabled = busy || !current;
    by('closeSettings').disabled = busy;
    if (!current) return;
    const {options, startup, canRegister, legacy, directory, service, steam} = current;
    by('exitOnClose').value = options.exitOnClose ? 'exit' : 'tray';
    for (const id of ['trayLogin','animation','watcher']) by(id).checked = !!options[id];
    by('startup').checked = startup;
    by('startup').disabled = busy || !canRegister;
    by('trayLogin').disabled = busy || !startup;
    by('legacyNotice').hidden = !legacy;
    by('watchStatus').textContent = uiText(service);
    by('steamStatus').textContent = uiText(steam) || uiText('暂无快照');
    by('dataDirectory').textContent = directory;
    if (!canRegister && !by('general').hidden) status.textContent = uiText('无法管理登录启动项，请检查权限或同名启动项。');
  }
  async function load() {
    if (busy || !DESKTOP) return;
    const ticket = ++generation;
    try {
      const result = await api('terminal');
      if (ticket !== generation) return;
      if (!result.options) throw new Error(uiText('请完全退出后启动新版终端'));
      current = result;
      display();
    } catch (error) {
      if (ticket === generation && !editor.dirty()) status.textContent = uiText('无法读取终端设置。') + error.message;
    }
  }
  by('settingsButton').onclick = () => {
    editor.reset();
    switchTab(tabs[0]);
    display();
    dialog.showModal();
    if (by('updateSection').classList.contains('has-update'))
      by('updateSection').scrollIntoView({block:'nearest'});
    if (!DESKTOP) status.textContent = uiText('请在桌面终端中管理系统设置。');
    else load();
    clearInterval(refresh);
    refresh = setInterval(() => { if (!by('services').hidden) { load(); monitor(); } }, 5000);
  };
  const canClose = ()=>!busy && (!editor.dirty() || confirm(uiText('游戏配置尚未保存。放弃本次修改并关闭？')));
  by('closeSettings').onclick=()=>{ if (canClose()) dialog.close(); };
  dialog.addEventListener('cancel', event => { if (!canClose()) event.preventDefault(); });
  dialog.addEventListener('close', () => { clearInterval(refresh); generation++; });
  for (const input of controls) {
    input.addEventListener(input.dataset.storage ? 'click' : 'change', async () => {
      if (busy || !current) return;
      let key = input.id;
      const value = key === 'exitOnClose' ? input.value === 'exit' : input.checked;
      if (key === 'watcher' && value && current.legacy) {
        if (!current.startup) { display(); status.textContent = uiText('请先在常规中开启登录自启。'); return; }
        if (!confirm(uiText('由终端接管计时？将移除本项目的 AutoDailyWatch 登录启动项，独立进程退出后自动接管。'))) { display(); return; }
        key = 'takeover';
      }
      setBusy(true);
      status.textContent = uiText('正在处理…');
      try {
        if (input.dataset.storage) {
          await flushAssistantSave();
          await window.RhineLedger?.flushPending();
          const result = await api('storage', {action:input.dataset.storage});
          status.textContent = result.message;
        } else {
          if (key === 'watcher' || key === 'takeover') await flushAssistantSave();
          current = await api('terminal', {key,value});
          status.textContent = uiText('设置已保存');
        }
      } catch (error) { status.textContent = error.message; }
      finally { setBusy(false); }
    });
  }
}

// Read only the managed watcher's snapshot. Editing never touches daily commands.
function setupWatcherMonitor(root) {
  const lang = document.documentElement.lang.slice(0,2);
  const t = (cn,en,ja) => lang==='ja' ? ja : lang==='en' ? en : cn;
  function el(parent,tag,text,cls) {
    const node=document.createElement(tag);
    if (cls) node.className=cls;
    if (text!=null) node.textContent=text;
    parent.append(node);
    return node;
  }
  function button(parent,label,click) {
    const b=el(parent,'button',label);
    b.type='button';
    b.onclick=click;
    return b;
  }
  const clock = iso => Number.isFinite(Date.parse(iso)) ? new Date(Date.parse(iso)+32400000).toISOString().slice(0,19) : '';
  const stamp = iso => clock(iso).slice(5).replace('T',' ');
  const duration = n => [Math.floor(n/3600),Math.floor(n%3600/60),Math.floor(n%60)]
    .map(x=>String(x).padStart(2,'0')).join(':');
  const heading=el(root,'div',null,'wm-head');
  el(heading,'strong',t('计时诊断','Timer diagnostics','計測診断'));
  const status=el(heading,'span');
  const rules=el(root,'div',null,'wm-rules');
  const bar=el(root,'div',null,'wm-head');
  el(bar,'strong',t('最近 100 场与修正记录','Last 100 sessions & edits','直近100件と修正履歴'));
  const add=button(bar,t('＋ 补录','＋ Add','＋ 追加'),()=>edit());
  const notice=el(root,'div',null,'wm-note');
  notice.setAttribute('role','status');
  const form=el(root,'div',null,'wm-form');
  form.hidden=true;
  const history=el(root,'div',null,'wm-history');
  let snapshot, submitting=false, waiting=false, loading=false, lastHistory='', enabled=false;
  let monitorGeneration=0;
  const reasons={
    recovered:t('异常中断恢复','Recovered','中断から復元'),
    manual:t('手动补录','Manual entry','手動追加'),
    manual_cancel_detected:t('手动撤销打卡','Daily undone','手動で取消'),
    track_only:t('仅计时','Time only','計測のみ'),
    daily_already_true:t('已打卡','Already done','完了済み'),
    readback_true:t('退出后打卡成功','Marked on exit','終了時に完了'),
    monitoring_stopped:t('服务停止','Service stopped','サービス停止'),
    monitoring_gap:t('采样中断','Sampling gap','計測中断'),
    process_scan_failed:t('采样失败','Scan failed','取得失敗'),
    start_day_expired:t('已跨日','Day expired','日付変更'),
    awaiting_helper:t('等待连接','Waiting for connection','接続待ち')
  };
  reasons.disk_daily_true=reasons.daily_already_true;
  const suspend=t('挂起残留已忽略','Suspended client ignored','停止中のプロセスを除外');
  function edit(row) {
    form.replaceChildren();
    form.hidden=false;
    const game=el(form,'select');
    for(const name of row?[row.game]:snapshot.rules.map(r=>r.game)) game.add(new Option(name,name));
    const fields=[t('开始','From','開始'),t('结束','To','終了')].map((label,i)=>{
      const input=el(el(form,'label',label+' · JST '),'input');
      input.type='datetime-local';
      input.step=1;
      input.required=true;
      input.value=clock(row?(i?row.end:row.start):new Date(Date.now()-(i?0:3600000)).toISOString());
      return input;
    });
    el(form,'small',t('仅调整时长统计，不补打卡。请避开已有时段。','Statistics only. Avoid existing intervals.','統計のみ変更。既存の時間帯との重複は不可。'));
    button(form,t('保存','Save','保存'),()=>{
      if (!fields.every(f=>f.reportValidity())) return;
      const [start,end]=fields.map(f=>f.value+(f.value.length===16?':00':'')+'+09:00');
      submit({action:'save',game:game.value,id:row?.id||'',start,end});
    });
    button(form,t('取消','Cancel','キャンセル'),()=>{form.hidden=true;});
    form.scrollIntoView({block:'nearest'});
  }
  const pending=t('等待下一次采样确认…','Waiting for next sample…','次の取得を待機中…');
  async function submit(change) {
    if(waiting || !enabled) return;
    // A poll started before this edit cannot confirm or reject it.
    monitorGeneration++;
    loading=false;
    submitting=true;
    waiting=crypto.randomUUID();
    notice.textContent=pending;
    try {
      await api('monitor',{...change,nonce:waiting});
      await refresh(true);
    } catch(e) { waiting=false; notice.textContent=e.message; }
    finally { submitting=false; }
  }
  function renderHistory(rows) {
    const key=JSON.stringify(rows);
    if(lastHistory===key) return;
    lastHistory=key;
    history.replaceChildren();
    if(!rows.length) el(history,'small',t('暂无已结束会话','No closed sessions','終了したセッションなし'));
    for(const r of rows) {
      const line=el(history,'div',null,'wm-line');
      const detail=el(line,'div');
      el(detail,'b',r.game+' · '+duration(r.seconds));
      el(detail,'small',stamp(r.start)+' → '+stamp(r.end)+' JST');
      const below=/^duration_below_(\d+)/.exec(r.reason);
      const reason=below?t('未达阈值','Below threshold','基準未満')+' '+below[1]+'s':reasons[r.reason]||r.reason||r.action;
      el(detail,'small',[r.counted?t('已计时','Counted','集計済み'):t('未计时','Excluded','対象外'),
        r.edited?t('已修正','Edited','修正済み'):'',r.suspended?suspend:'',reason].filter(Boolean).join(' · '));
      const actions=el(line,'div',null,'wm-actions');
      button(actions,t('修正','Edit','修正'),()=>edit(r));
      if(r.counted && r.reason!=='manual')
        button(actions,t('排除挂机','Exclude','除外'),()=>submit({id:r.id,action:'exclude'}));
      if(r.edited) button(actions,t('撤销修正','Undo','元に戻す'),()=>submit({id:r.id,action:'undo'}));
    }
  }
  async function refresh(afterSubmit=false) {
    if(loading || (submitting && !afterSubmit) || !DESKTOP || root.closest('section').hidden) return;
    const generation=monitorGeneration;
    loading=true;
    try {
      const response=await api('monitor');
      if(generation!==monitorGeneration) return;
      snapshot=response.data;
      const stale=snapshot && Date.now()-Date.parse(snapshot.sample)>35000;
      if(waiting && !response.pending && snapshot && snapshot.result?.nonce!==waiting && !submitting) {
        waiting=false;
        notice.textContent=t('修正未确认，请核对记录','Edit unconfirmed. Check history.','修正未確認。履歴を確認してください');
      }
      enabled=response.running && snapshot && !stale && !response.pending && !snapshot.failed;
      status.textContent=!response.running?t('托管已停止','Stopped','停止中'):
        !snapshot?t('等待首次采样','Waiting for sample','取得待ち'):
        [stale?t('快照已过期','Stale','期限切れ'):snapshot.failed?reasons.process_scan_failed:
        snapshot.rules.length+t(' 条规则',' rules',' 件'),stamp(snapshot.sample)+' JST'].join(' · ');
      rules.replaceChildren();
      if(!snapshot) {
        history.replaceChildren();
        lastHistory='';
        if(waiting) notice.textContent=t('服务停止，修正未确认','Stopped. Edit unconfirmed.','停止のため未確認');
        waiting=false;
        form.hidden=true;
        return;
      }
      if(waiting && !response.pending && snapshot.result?.nonce===waiting) {
        waiting=false;
        const ok=snapshot.result.status==='ok';
        if(ok || snapshot.result.status==='export_failed') form.hidden=true;
        notice.textContent=ok?t('统计已更新','Updated','更新済み'):snapshot.result.status==='export_failed'?
          t('修正已保存，统计快照更新失败','Saved. Statistics export failed.','保存済み。統計の出力に失敗しました'):snapshot.result.status==='overlap'?
          t('与已有会话重叠','Overlapping session','時間帯が重複しています'):t('请检查起止时间和游戏','Check game and times','ゲームと日時を確認してください');
      }
      for(const r of [...snapshot.rules].sort((a,b)=>Number(!!b.start)-Number(!!a.start))) {
        const line=el(rules,'div',null,'wm-line');
        const info=el(line,'div');
        el(info,'b',r.game);
        el(info,'small',[r.timeOnly?reasons.track_only:t('自动打卡','Daily','自動記録'),
          ...(r.minimum && r.minimum<r.threshold?[t('计时门槛','Time minimum','計測基準')+' '+r.minimum+'s']:[]),
          ...r.matches.map(m=>'PID '+m.pid+' / '+m.via)].join(' · '));
        const meter=el(line,'div',null,'wm-meter');
        const state=stale||snapshot.failed?'—':r.suspended&&!r.start?suspend:!r.start?t('未运行','Idle','未起動'):
          r.suspended?t('挂起确认中','Suspended','停止確認中'):r.seconds>=r.threshold?
          t('达标，等待退出结算','Ready · awaiting exit','終了待ち'):t('计时中','Timing','計測中');
        el(meter,'small',state+' · '+duration(r.seconds)+' / '+r.threshold+'s');
        const progress=el(meter,'progress');
        progress.max=r.threshold;
        progress.value=r.seconds;
      }
      renderHistory(snapshot.history);
    } catch(e) {
      if(generation!==monitorGeneration) return;
      enabled=false;
      rules.replaceChildren();
      status.textContent=e.message;
    } finally {
      if(generation===monitorGeneration) {
        loading=false;
        add.disabled=!enabled || !snapshot?.rules.length;
        history.inert=form.inert=!enabled;
      }
    }
  }
  return refresh;
}
