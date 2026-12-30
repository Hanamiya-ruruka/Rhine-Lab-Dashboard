'use strict';
// Run with Node + Playwright and Microsoft Edge. Intercept every request, including the ledger.
const assert = require('node:assert/strict');
const path = require('node:path');
const {chromium} = require('playwright');

async function check(browser) {
  const page = await browser.newPage({viewport:{width:1280,height:720},reducedMotion:'reduce'});
  const errors = [];
  page.on('pageerror', e=>{ errors.push(e.message); console.error(e.message); });
  page.setDefaultTimeout(15000);
  let disk = null, fail = false, loseResponse = false, hold;
  const writes = [];
  await page.route('**/*',async route=>{
    const req = route.request();
    const url = new URL(req.url());
    if (url.hostname!=='app.local') return route.abort();
    if (url.pathname==='/api/ledger') {
      if (req.method()==='GET') return route.fulfill({json:{status:disk?'loaded':'missing',ledger:disk}});
      const snapshot = req.postDataJSON();
      writes.push(snapshot);
      if (hold) await hold.promise;
      if (fail) return route.fulfill({status:500,json:{error:'test'}});
      disk = snapshot;
      if (loseResponse) return route.abort();
      return route.fulfill({json:{ok:true}});
    }
    if (url.pathname==='/api/assistant/poll') return route.abort();
    if (url.pathname.startsWith('/api/')) return route.fulfill({json:{ok:true,entries:[],prefs:{}}});
    if (/^\/[\w.-]+\.(html|css|js)$/.test(url.pathname)) {
      return route.fulfill({path:path.join(__dirname,'../web',url.pathname)});
    }
    return route.abort();
  });
  const el = id=>page.locator('#led-'+id);
  const click = id=>el(id).click();
  const shot = async name=>{
    if (process.env.LEDGER_SHOTS) await page.screenshot({path:path.join(process.env.LEDGER_SHOTS,name+'.png')});
  };
  const summary = ()=>page.evaluate(async ()=>(await RhineLedger.list()).summary);
  const capture = ()=>page.evaluate(()=>({
    metrics:[...document.querySelectorAll('#led-metrics b')].map(b=>b.textContent),
    start:document.getElementById('led-start').textContent,
    end:document.getElementById('led-end').textContent,
    rows:document.getElementById('led-rows').textContent,
    rungs:RhineMotif.getLedgerRungs(),
  }));
  async function visit() {
    await page.goto('https://app.local/index.html?noboot');
    await page.waitForFunction(()=>window.RhineMotif?.rotate?.('dna')==='dna');
    await page.waitForSelector('#ui-ledger[data-visible] #led-metrics b');
    await page.click('#ui-ledger [data-period=all]');
    await page.waitForSelector('#led-axis[style]');
  }
  await visit();
  assert.equal((await summary()).count,0);
  assert.equal(await page.evaluate(async ()=>(await RhineLedger.list()).currency),null);
  await shot('empty');
  const sample = [
    ['2026-11-25','甲','氪金',648],['2026-11-25','甲','大小月卡/通行证',1050],
    ['2026-10-20','乙','本体买断',298],['2026-10-12','乙','DLC/扩展包',198],
    ['2025-12-12','丙','本体买断',268]
  ].map(([date,game,subType,amount],i)=>({id:'t'+i,date,game,subType,amount,category:i<2?'gacha':'buyout',tag:'测试'+i}));
  disk={transactions:sample,currency:'CNY'};
  await visit();
  assert.equal(await page.evaluate(async ()=>(await RhineLedger.list()).currency),'CNY');
  const initial=await capture();
  assert.deepEqual(initial.metrics,['¥2,462','¥764','¥1,698']);
  assert.equal(initial.rungs.length,4);
  await page.click('[data-metric-side=A]');
  assert.deepEqual((await capture()).metrics,initial.metrics);
  assert.equal(await el('count').textContent(),'2 款 · 3 笔');
  assert.equal(await page.locator('.led-dial div').textContent(),'买断小计¥764');
  await page.setViewportSize({width:1024,height:660});
  assert.ok((await el('end').boundingBox()).x < 720);
  await shot('buyout');
  await page.click('button[data-part="1"]');
  assert.equal(await el('count').textContent(),'1 款 · 1 笔');
  assert.equal((await capture()).rungs.length,1);
  assert.equal(await page.locator('.led-dial div').textContent(),'DLC小计¥198');
  await page.click('button[data-part="1"]');
  await page.click('.cat-tabs [data-cat=all]');
  assert.deepEqual(await capture(),initial);
  await page.click('#led-games .game-item');
  await click('expand');
  const selected = await capture();
  await click('openDrawerBtn');
  assert.equal(await el('inputGameName').inputValue(),'甲');
  assert.equal(await page.evaluate(()=>document.activeElement.id),'led-inputAmount');
  await el('inputDate').fill('2026-12-12');
  await el('inputAmount').fill('9999999');
  assert.deepEqual(await capture(),selected);
  assert.match(await el('edgeNote').textContent(),/保存后扩展周期/);
  await shot('draft');
  await el('inputDate').fill('2026-11-25');
  assert.deepEqual(await capture(),selected);
  assert.match(await el('preview').textContent(),/B-30.*\n.*10,002,461/);
  await page.waitForFunction(()=>document.querySelector('#led-guide.draft path')?.hasAttribute('d') &&
    document.querySelector('#led-guide').style.visibility==='visible');
  await shot('inside');
  await page.keyboard.press('Escape');
  assert.deepEqual(await capture(),selected);
  assert.equal(await el('expand').getAttribute('aria-expanded'),'true');
  assert.equal(await page.evaluate(()=>document.activeElement.id),'led-openDrawerBtn');
  assert.equal(writes.length,0);
  console.log('PASS filters, empty ledger, mixed dates, shared rung, draft stability, cancel');

  await page.evaluate(()=>{
    window.feedback=[];
    RhineAudio.voice=key=>feedback.push(key);
    RhineAudio.receipt=()=>key=>RhineAudio.voice(key);
    RhineMotif.pulseLedger=key=>feedback.push(key);
  });
  await click('openDrawerBtn');
  const tag = '含有 <>& 的长备注'.repeat(10);
  await el('inputItemTag').fill(tag);
  await el('inputDate').fill('2026-12-12');
  await el('inputAmount').fill('23.45');
  fail=true;
  hold=Promise.withResolvers();
  await click('submit');
  await page.keyboard.press('Escape');
  assert.equal(await el('submit').textContent(),'待保存…');
  assert.equal(await el('submit').isDisabled(),true);
  assert.deepEqual(await capture(),selected);
  assert.equal((await summary()).count,5);
  hold.resolve();
  hold=null;
  await page.waitForSelector('#led-submit.failed');
  assert.deepEqual(await page.evaluate(()=>feedback),['unconfirmed']);
  assert.equal(await el('inputItemTag').inputValue(),tag);
  assert.deepEqual(await capture(),selected);
  await assert.rejects(page.evaluate(()=>RhineLedger.flushPending()), /未保存/);
  await shot('failed');
  fail=false;
  await click('submit');
  await el('drawerBackdrop').waitFor({state:'hidden'});
  assert.equal(writes.length,2);
  assert.equal(disk.currency,'CNY');
  assert.equal(writes[0].transactions[0].id,disk.transactions[0].id);
  assert.equal((await summary()).total,2485.45);
  assert.deepEqual(await page.evaluate(()=>feedback),['unconfirmed','B:0','record']);
  assert.equal(await el('end').textContent(),'2026.12.12');
  const del=page.locator('.led-record .led-delete').first();
  fail=true;
  await del.click();
  assert.equal(writes.length,2);
  assert.equal(await page.evaluate(()=>feedback.at(-1)),'record');
  await del.click();
  await page.waitForSelector('.led-delete.failed');
  await assert.rejects(page.evaluate(()=>RhineLedger.flushPending()), /写入未确认/);
  assert.equal(await page.evaluate(()=>feedback.at(-1)),'unconfirmed');
  assert.ok(await el('panel').evaluate(panel=>panel.scrollWidth<=panel.clientWidth));
  assert.ok(await page.locator('.led-receipt span').first().evaluate(node=>node.scrollWidth<=node.clientWidth));
  assert.equal((await summary()).count,6);
  assert.equal(disk.transactions[0].tag,tag);
  await shot('delete');
  fail=false;
  await del.click();
  await del.click();
  await page.evaluate(()=>RhineLedger.flushPending());
  assert.deepEqual(disk.transactions,sample);
  assert.equal(await page.evaluate(()=>feedback.at(-1)),'delete');
  console.log('PASS pending, retry with same ID, deferred feedback, delete failure and retry');

  await page.setViewportSize({width:1600,height:900});
  await page.emulateMedia({reducedMotion:'no-preference'});
  const add=(game,amount)=>page.evaluate(([game,amount])=>RhineLedger.add({
    date:'2026-08-21',game,amount,subType:'本体买断',tag:'跨月补录'
  },game,'test-'+game),[game,amount]);
  fail=true;
  assert.equal((await add('写入失败',500)).saved,false);
  await assert.rejects(page.evaluate(()=>RhineLedger.flushPending()), /写入未确认/);
  await page.evaluate(()=>RhineLedger.flushPending());
  fail=false;
  const pair=await Promise.all([add('丁',0.1),add('戊',0.2)]);
  assert.ok(pair.every(res=>res.saved));
  assert.equal(disk.transactions.length,7);
  assert.deepEqual(Object.keys(disk.assistantReceipts).sort(),['丁','戊'].sort());
  await visit();
  const reloaded=await page.evaluate(()=>RhineLedger.list());
  assert.equal(reloaded.summary.total,2462.3);
  assert.equal(reloaded.summary.buyoutTotal,764.3);
  assert.deepEqual(reloaded.transactions,disk.transactions);
  await page.waitForFunction(()=>getComputedStyle(document.querySelector('.led-analysis')).opacity==='1');
  await shot('wide');
  console.log('PASS serial writes, failed write isolation, receipt and transaction readback');

  // An assistant write must survive a manual retry, even with a lost response.
  await click('openDrawerBtn');
  await el('inputGameName').fill('手动');
  await el('inputItemTag').fill('充值');
  await el('inputAmount').fill('2.85');
  await el('inputDate').fill('2026-03-02');
  fail=true;
  await click('submit');
  await page.waitForSelector('#led-submit.failed');
  const retryId=writes.at(-1).transactions.find(t=>t.game==='手动').id;
  fail=false;
  loseResponse=true;
  assert.ok((await add('助手',1.15)).saved);
  loseResponse=false;
  assert.equal(disk.transactions.some(t=>t.game==='手动'),false);
  assert.match(await el('preview').textContent(),/2,466.3/);
  await click('submit');
  await el('drawerBackdrop').waitFor({state:'hidden'});
  assert.equal(disk.transactions.length,9);
  assert.equal(disk.transactions.find(t=>t.game==='手动').id,retryId);
  assert.equal((await summary()).total,2466.3);
  assert.ok(disk.assistantReceipts['助手']);
  console.log('PASS lost response, interleaved manual retry and assistant write');

  disk.assistantReceipts=Object.fromEntries(Array.from({length:512},(_,i)=>['request_'+i,{sequence:i+1}]));
  await visit();
  assert.ok((await add('request_512',1)).saved);
  assert.equal(Object.keys(disk.assistantReceipts).length,512);
  assert.deepEqual(disk.retiredAssistantIds,['request_0']);
  await visit();
  assert.ok((await add('request_513',1)).saved);
  assert.deepEqual(disk.retiredAssistantIds,['request_0','request_1']);
  console.log('PASS retired ledger request IDs survive reload and subsequent writes');

  const today=(await page.evaluate(()=>RhineLedger.list())).today;
  disk={transactions:Array.from({length:22},(_,i)=>({...sample[0],id:'scroll'+i,date:today,amount:i+1}))};
  await page.setViewportSize({width:1280,height:720});
  await visit();
  await page.click('#ui-ledger [data-period=month]');
  await page.click('[data-metric-side=A]');
  assert.equal(await el('count').textContent(),'0 款 · 0 笔');
  assert.deepEqual((await capture()).metrics,['¥253','¥0','¥253']);
  await page.click('[data-metric-side=B]');
  await page.click('#led-games .game-item');
  await click('expand');
  const positions=()=>page.evaluate(()=>['games','panel','rows'].map(id=>document.getElementById('led-'+id).scrollTop));
  await page.evaluate(()=>{
    document.getElementById('led-panel').scrollTop=184;
    document.getElementById('led-rows').scrollTop=130;
  });
  const before=await positions();
  assert.ok(before[1]>0 && before[2]>0);
  await click('openDrawerBtn');
  await el('inputDate').fill('2000-01-01');
  assert.match(await el('edgeNote').textContent(),/切至全部周期/);
  assert.equal(await el('edgeNote').getAttribute('data-end'),'start');
  await click('cancelDrawerBtn');
  assert.deepEqual(await positions(),before);
  assert.equal(await el('expand').getAttribute('aria-expanded'),'true');
  assert.deepEqual(errors,[]);
  console.log('PASS month totals, empty filter, scroll and selection restoration');

  await page.emulateMedia({reducedMotion:'reduce'});
  await page.setViewportSize({width:1024,height:660});
  disk={transactions:[...sample]};
  await visit();
  const active=()=>page.evaluate(()=>document.activeElement.outerHTML.slice(0,180));
  const panel=el('panel');
  const editFirst=()=>page.locator('.led-edit').first().click();
  const pick=type=>page.locator(`#led-types input[value="${type}"]`).check();
  assert.match(await el('rows').textContent(),/2026\.11\.25/);
  await page.waitForSelector('#led-axis[style]');
  const point=await page.evaluate(()=>new Promise(resolve=>{
    document.getElementById('rhine-motif-slot').addEventListener('rhine-ledger-projection',e=>{
      resolve(e.detail.find(p=>p.key==='B:0'));
    },{once:true});
    RhineMotif.setLedgerFocus([]);
  }));
  await page.mouse.move(point.x,point.y);
  await el('probe').waitFor();
  assert.match(await el('probe').textContent(),/2026\.11\.19 – 2026\.11\.25 · 持续消费 · 2 笔 · ¥1,698/);
  assert.ok(await el('probe').evaluate(el=>el.getBoundingClientRect().right<document.querySelector('.led-side').getBoundingClientRect().left));
  await page.waitForFunction(()=>document.querySelector('#led-guide').style.visibility==='visible');
  await shot('probe');
  await page.mouse.click(point.x,point.y);
  await page.waitForSelector('.led-bucket-date');
  assert.equal(await panel.locator('.led-total').textContent(),'¥1,698');
  await page.waitForFunction(()=>document.querySelector('#led-guide path').getAttribute('d')?.includes('H') &&
    document.querySelector('#led-guide').style.visibility==='visible');
  await shot('group-start');
  await panel.locator('[data-row="1"]').click();
  assert.match(await active(),/data-row="1"/);
  await click('close');
  assert.match(await active(),/data-row="1"/);
  await click('close');
  await page.locator('.game-item').nth(1).click();
  assert.deepEqual((await page.evaluate(()=>RhineMotif.getLedgerFocus())).keys,['A:3','A:4']);
  await page.waitForFunction(()=>document.querySelector('#led-marks path').getAttribute('d')?.includes('M'));
  await shot('marks');
  await click('otherGame');
  assert.equal(await el('inputGameName').inputValue(),'');
  await click('cancelDrawerBtn');
  await page.click('[data-metric-side=A]');
  await page.click('button[data-part="0"]');
  await page.locator('.game-item').first().click();
  await editFirst();
  assert.equal(await el('inputAmount').inputValue(),'298');
  assert.equal(await el('inputDate').inputValue(),'2026-10-20');
  assert.match(await el('preview').textContent(),/预计本体买断小计 ¥566/);
  for (const [type,tag] of [['本体买断','本体'],['DLC/扩展包','DLC'],['氪金','氪金'],['大小月卡/通行证','小月卡']]) {
    await pick(type);
    await page.locator('#led-subtagChips button').first().click();
    assert.equal(await el('inputItemTag').inputValue(),tag);
  }
  await el('inputAmount').fill('30.01');
  await el('inputItemTag').fill('小月卡 · 补记');
  await el('inputDate').fill('2026-12-01');
  assert.match(await el('preview').textContent(),/取消不匹配的筛选.*\n.*预计全部小计 ¥2,194.01/);
  await shot('correction');
  fail=true;
  await click('submit');
  await page.waitForSelector('#led-submit.failed');
  assert.deepEqual(disk.transactions,sample);
  assert.equal(await el('inputItemTag').inputValue(),'小月卡 · 补记');
  fail=false;
  loseResponse=true;
  await click('submit');
  await el('drawerBackdrop').waitFor({state:'hidden'});
  loseResponse=false;
  assert.equal(disk.transactions.length,5);
  assert.deepEqual(disk.transactions[0],{...sample[2],category:'gacha',subType:'大小月卡/通行证',
    date:'2026-12-01',amount:30.01,tag:'小月卡 · 补记'});
  assert.deepEqual((await capture()).metrics,['¥2,194.01','¥466','¥1,728.01']);
  await visit();
  assert.deepEqual((await capture()).metrics,['¥2,194.01','¥466','¥1,728.01']);
  console.log('PASS projected hover, group navigation, markers, subtype shortcuts, correction retry and reload');

  const sameDay=Array.from({length:22},(_,i)=>({...sample[i%2],id:'b'+i,game:'游戏'+i,amount:i+1}));
  disk={transactions:sameDay};
  await visit();
  await shot('only-b');
  await click('expand');
  const locate=el('rows').locator('[data-group="12"]');
  await locate.scrollIntoViewIfNeeded();
  const streamTop=(await positions())[2];
  await locate.click();
  assert.match(await panel.textContent(),/11\.25.*小计\s*¥253/s);
  const receipt=panel.locator('[data-row="14"]');
  await receipt.evaluate(el=>el.scrollIntoView({block:'center'}));
  const groupTop=(await positions())[1];
  assert.ok(groupTop>0 && streamTop>0);
  await shot('group');
  await receipt.focus();
  await page.keyboard.press('Enter');
  assert.equal(await panel.locator('h2').textContent(),'游戏14');
  await editFirst();
  await el('inputAmount').fill('77.05');
  await page.keyboard.press('Escape');
  assert.match(await active(),/data-edit="14"/);
  await editFirst();
  assert.equal(await el('inputAmount').inputValue(),'15');
  await el('inputAmount').fill('77.05');
  await click('submit');
  await el('drawerBackdrop').waitFor({state:'hidden'});
  assert.equal(disk.transactions[14].amount,77.05);
  assert.equal(disk.transactions[14].id,'b14');
  assert.equal(disk.transactions.length,22);
  await page.keyboard.press('Escape');
  assert.equal((await positions())[1],groupTop);
  assert.equal(await panel.locator('.led-total').textContent(),'¥315.05');
  assert.match(await active(),/data-row="14"/);
  await page.keyboard.press('Escape');
  assert.equal((await positions())[2],streamTop);
  assert.match(await active(),/data-group="12"/);
  console.log('PASS single day, multiple games, group scroll, keyboard and stream focus restoration');

  disk={transactions:Array.from({length:12},(_,i)=>({...sample[0],id:'short'+i,amount:9999998.99}))};
  await visit();
  await page.locator('.game-item').first().click();
  for (const [width,height] of [[1280,480],[900,434],[800,360],[568,320],[568,280],[360,320]]) {
    await page.setViewportSize({width,height});
    const sizes=await page.evaluate(()=>{
      const rect=id=>document.querySelector(id).getBoundingClientRect();
      return {
        title:rect('#brandTitle').bottom, metrics:rect('#led-metrics').toJSON(),
        index:rect('.led-index').toJSON(), side:rect('.led-side').toJSON(),
        panel:rect('#led-panel').toJSON(), stream:rect('.led-stream').toJSON(),
        add:rect('#led-openDrawerBtn').toJSON()
      };
    });
    const layout=width+'×'+height+' '+JSON.stringify(sizes);
    assert.ok(sizes.title<=sizes.metrics.top && sizes.metrics.bottom<=sizes.side.top,layout);
    assert.ok(sizes.index.bottom<=sizes.stream.top && sizes.side.bottom<=sizes.stream.top,layout);
    assert.ok(sizes.add.top>=sizes.stream.bottom && sizes.add.bottom<=height,layout);
    await el('openDrawerBtn').click({trial:true});
    await el('metrics').locator('button').last().click({trial:true});
    assert.ok(sizes.panel.height>=44,layout);

    await panel.evaluate(node=>node.scrollTop=0);
    await panel.focus();
    await page.keyboard.press('PageDown');
    await page.waitForFunction(()=>document.querySelector('#led-panel').scrollTop>0);
    await page.keyboard.press('End');
    await page.waitForFunction(()=>{
      const node=document.querySelector('#led-panel');
      return node.scrollHeight-node.clientHeight-node.scrollTop<=1;
    });
    const lastDelete=panel.locator('.led-delete').last();
    await lastDelete.focus();
    await page.keyboard.press('Shift+Tab');
    const lastEdit=panel.locator('.led-edit').last();
    assert.ok(await lastEdit.evaluate(node=>{
      const {x,y,width,height}=node.getBoundingClientRect();
      return node===document.activeElement && node===document.elementFromPoint(x+width/2,y+height/2);
    }),layout);
    const close=el('close');
    assert.ok(await close.evaluate(node=>node.getBoundingClientRect().bottom<=node.closest('#led-panel').getBoundingClientRect().top),layout);
    await page.keyboard.press('Enter');
    await el('entryForm').waitFor();
    await page.keyboard.press('Escape');
    assert.match(await active(),/data-edit="11"/);
  }
  console.log('PASS short and narrow ledger layouts, keyboard scrolling and edit focus');

  disk={transactions:Array.from({length:6},(_,i)=>({...sample[i%2?2:0],id:'long'+i,game:'长金额',amount:9999998.99}))};
  await page.setViewportSize({width:1024,height:660});
  await visit();
  await page.mouse.move(4,4);
  for (const [width,height] of [[1024,660],[860,720],[390,844]]) {
    await page.setViewportSize({width,height});
    await page.waitForTimeout(180);
    await shot('equal-'+width);
    const overflow=await page.evaluate(()=>[...document.querySelectorAll(
      '#led-panel,#led-metrics b,.led-dial b,#led-games,#led-rows,.led-line,.led-break'
    )].filter(el=>el.scrollWidth>el.clientWidth+1).map(el=>el.outerHTML.slice(0,100)));
    assert.deepEqual(overflow,[],String(width));
  }
  await page.locator('.game-item').first().click();
  await editFirst();
  await shot('narrow-edit');
  assert.ok(await el('entryForm').evaluate(node=>node.scrollWidth<=node.clientWidth));
  await click('cancelDrawerBtn');
  assert.match(await active(),/data-edit="0"/);
  assert.deepEqual(errors,[]);
  console.log('PASS balanced chains, large amounts and narrow windows');
}
(async()=>{
  const browser=await chromium.launch({channel:'msedge',headless:true,args:['--enable-unsafe-swiftshader']});
  try { await check(browser); } finally { await browser.close(); }
})().catch(e=>{console.error(e);process.exitCode=1;});
