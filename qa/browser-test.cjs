const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const path = require('node:path');
const base = process.env.OFFICE_URL || 'http://127.0.0.1:8138/';
const out = process.env.OFFICE_OUTPUT || '/tmp';
const settings = { ...(process.env.CHROMIUM ? {executablePath:process.env.CHROMIUM} : {}), headless:true, args:['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'] };
(async () => {
  const browser = await chromium.launch(settings);
  try {
    for (const [mode, vw, vh] of [['PC',1440,900], ['Mobile',390,844], ['Narrow',320,640]]) {
      const ctx = await browser.newContext({viewport:{width:vw,height:vh},isMobile:mode!=='PC',hasTouch:mode!=='PC'});
      const page = await ctx.newPage(), errors = [], outside = [];
      page.on('pageerror', (err) => errors.push(String(err)));
      await page.route('**/*', (rt) => {
        if (new URL(rt.request().url()).origin === new URL(base).origin) return rt.continue();
        outside.push(rt.request().url());
        return rt.abort();
      });
      await page.goto(base+'?still&lite');
      await page.waitForFunction(() => window.__office?.stats().frame > 1 && document.querySelector('#live-text')?.textContent === 'デモ');
      assert.equal(await page.getAttribute('html','lang'),'ja');
      await page.locator('#lift [data-floor="運用フロア"]').click();
      await page.waitForFunction(() => document.querySelector('.bub.is-waiting .bub-step')?.textContent === '見出し案を選んでください');
      const layout = await page.evaluate(() => {
        const brand=document.querySelector('#brand').getBoundingClientRect(), pulse=document.querySelector('#pulse').getBoundingClientRect();
        return {x:document.documentElement.scrollWidth, vw:innerWidth, overlap: !(brand.right <= pulse.left || brand.bottom <= pulse.top), frames:window.__office.stats().frame};
      });
      assert.equal(layout.x,layout.vw); assert.equal(layout.overlap,false); assert.ok(layout.frames > 0);
      assert.equal(await page.locator('.bub.is-waiting .wave').count(),1);
      if (mode !== 'PC') {
        const layout = await page.evaluate(() => {
          const nav=document.querySelector('#lift'), bounds=nav.getBoundingClientRect();
          const buttons=[...nav.querySelectorAll('button')];
          const r=buttons.map(x=>x.getBoundingClientRect());
          const stage=document.querySelector('#stage').getBoundingClientRect();
          return {n:r.length, overflow:nav.scrollWidth > nav.clientWidth, clipped:r.some(b=>b.left<bounds.left || b.right>bounds.right || b.top<bounds.top || b.bottom>bounds.bottom),
            stageClear:stage.top>=bounds.bottom, bubble:getComputedStyle(document.querySelector('.bub.is-waiting')).visibility,
            waiting:document.querySelector('.mobile-ask-step')?.textContent};
        });
        assert.deepEqual(layout,{n:4,overflow:false,clipped:false,stageClear:true,bubble:'hidden',waiting:'見出し案を選んでください'});
        const long='大事な確認です。'.repeat(12)+'末尾まで表示する';
        await page.evaluate(step=>window.__office.ingest({bot:'Beta',status:'waiting_user',step}),long);
        const ask=page.locator('.mobile-ask[data-bot="orca-beta"]');
        await ask.locator('.mobile-ask-step').filter({hasText:'末尾まで表示する'}).waitFor();
        await ask.tap();
        await page.locator('#card .now p').getByText(long,{exact:true}).waitFor();
        assert.equal(await page.locator('#card .now p').evaluate(p=>p.scrollWidth <= p.clientWidth),true);
        await page.getByRole('button',{name:'閉じる'}).click();
        await page.evaluate(()=>window.__office.ingest({bot:'Beta',status:'waiting_user',step:'見出し案を選んでください'}));
        await page.locator('.mobile-ask-step').getByText('見出し案を選んでください',{exact:true}).waitFor();
        console.log(`${mode}: 4ボタン完全表示、確認待ちは3Dと分離、長文タップで末尾まで PASS`);
      }

      await page.waitForTimeout(800);
      await page.screenshot({path:path.join(out,`GrokBot_Office_${mode}.png`)});
      const hand = page.locator('#card [data-bot="handman-γ"]');
      await hand.click();
      await page.getByText('運用ログの整理（デモ）',{exact:true}).waitFor();
      await page.getByRole('button',{name:'閉じる'}).click();
      await page.locator('#lift [data-floor="休止中フロア"]').click();
      await page.locator('#card [data-bot="alpha-お休み中"]').click();
      await page.locator('.state').filter({hasText:'お休み中'}).waitFor();
      assert.deepEqual(outside,[]);
      assert.deepEqual(errors,[]);
      console.log(`${mode} ${vw}×${vh}: WebGL、表示・タップ・定期作業・休止、外部通信なし PASS`);
      await ctx.close();
    }
    const page = await browser.newPage({viewport:{width:1050,height:800}});
    const outside = [], errors=[];
    page.on('pageerror', e=>errors.push(String(e)));
    await page.route('**/*', rt=>new URL(rt.request().url()).origin===new URL(base).origin ? rt.continue() : (outside.push(rt.request().url()),rt.abort()));
    await page.addInitScript(() => {
      window.__feeds = [];
      window.EventSource = class {
        constructor(url) { this.url=url; window.__feeds.push(this); setTimeout(()=>this.onopen?.(),0); }
        event(body,time=Date.now()/1000) { this.onmessage({data:JSON.stringify({event:'message',time,message:typeof body==='string'?body:JSON.stringify(body)})}); }
      };
    });
    await page.goto(base+'?lite#topic=fixture-local-only');
    await page.waitForFunction(()=>window.__feeds.length===1 && document.querySelector('#live-text')?.textContent==='ライブ');
    const result = await page.evaluate(async ()=>{
      const {state,isDone} = await import('/src/store.js');
      const {getTopic} = await import('/src/feed.js');
      const feed = window.__feeds[0], now=Date.now()/1000;
      const initial = state.bots.size;
      feed.event({bot:'Beta',status:'waiting_user',step:'<b>見出し確認</b>'},now);
      feed.event({bot:'HandMan-α',status:'working',step:'動かないはず'},now);
      feed.event({bot:'新規ボット',status:'working',step:'入力の確認'},now);
      feed.event({bot:'壊れたボット',status:'constructor'},now);
      feed.event('{malformed',now);
      feed.event({routines:{bot:'Delta',items:[{name:'計画確認',schedule:'毎週',next_run:'2027-01-01T00:00:00Z'}]}},now);
      feed.event({routines:{bot:'Gamma',items:[{name:'棚卸し',schedule:'毎日'}]}},now);
      feed.event({bot:'Beta',status:'working',step:'古い情報'},now-5);
      const beta=state.bots.get('orca-beta');
      const snapshot=[initial,state.bots.size,beta.state,beta.task,state.bots.get('alpha-お休み中').state,state.routines.map(x=>x.bot).join(',')];
      feed.event({bot:'Gamma',status:'done',step:'確認完了'},now);
      const bot=state.bots.get('handman-γ');
      return {snapshot,url:feed.url,doneNow:isDone(bot,bot.doneAt),doneLater:isDone(bot,bot.doneAt+2200),topics:['?topic=fixture','#fixture','?topic=bad%2Ftopic','#bad%ZZ','?demo#fixture'].map(x=>getTopic('https://example.invalid/'+x))};
    });
    assert.deepEqual(result.snapshot,[9,10,'waiting','<b>見出し確認</b>','resting','Orca-Delta,HandMan-γ']);
    assert.equal(result.url,'https://ntfy.sh/fixture-local-only/sse?since=24h');
    assert.equal(result.doneNow,true);assert.equal(result.doneLater,false);
    assert.deepEqual(result.topics,['fixture','fixture','','','']);
    await page.locator('#lift [data-floor="運用フロア"]').click();
    await page.waitForFunction(() => document.querySelector('.bub.is-waiting .bub-step')?.textContent === '<b>見出し確認</b>');
    assert.equal(await page.locator('.bub-step b').count(),0);
    await page.waitForTimeout(2400);
    assert.equal(await page.locator('.bub.is-done').count(),0);
    await page.evaluate(()=>window.__feeds[0].event({roster:[{name:'Beta', team:'カスタム', shape:'round', color:'#123456'}]}));
    await page.waitForFunction(()=>document.querySelector('[data-floor="カスタム"]'));
    assert.equal(await page.locator('#lift [data-floor]').count(),1);
    assert.deepEqual(outside,[]);assert.deepEqual(errors,[]);
    console.log('SSEローカル代替：形式2種、別名、不明ボット、固定睡眠、古い履歴、完了→待機、テキスト表示、名簿置換、URLの検証 PASS');
    const fallback = await browser.newPage({viewport:{width:390,height:844}});
    await fallback.addInitScript(() => {
      const ctx = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function(type,...args) {
        return type.startsWith('webgl') ? null : ctx.call(this,type,...args);
      };
    });
    await fallback.goto(base+'?still');
    await fallback.getByText('3D表示を開始できません。フロア切替と作業状況の確認はできます。').waitFor();
    await fallback.locator('#lift [data-floor="運用フロア"]').click();
    await fallback.locator('#card .mobile-ask[data-bot="orca-beta"]').click();
    await fallback.getByText('見出し案を選んでください',{exact:true}).first().waitFor();
    console.log('WebGLなし：日本語案内、フロア選択・ボット詳細 PASS');
  } finally { await browser.close(); }
})().catch((e)=>{ console.error(e); process.exitCode=1; });
