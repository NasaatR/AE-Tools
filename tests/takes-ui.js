'use strict';
const assert = require('node:assert/strict');
const path = require('node:path');
const {pathToFileURL} = require('node:url');
const {chromium} = require('playwright-core');
const root = process.argv[2] || require('../tools/build-takes')();

async function test() {
  const browser = await chromium.launch(process.env.CHROME_PATH ? {executablePath:process.env.CHROME_PATH} : {channel:'chrome'});
  try {
    const page = await browser.newPage({viewport:{width:350,height:440}});
    const errors = [];
    page.on('pageerror', e => errors.push(String(e)));
    page.on('console', m => { if (m.type()==='error') errors.push(m.text()); });
    await page.addInitScript(() => {
      const fixture = window.fixture = {token:10, count:5, delay:10, solo:1, running:0, max:0, calls:[], name:'02_Kot_Kontrol_9x16'};
      window.__adobe_cep__ = {
        registerKeyEventsInterest(keys) { fixture.keys = JSON.parse(keys); },
        invokeSync() { return !fixture.hidden; },
        evalScript(code,cb) {
        const match = /^MosaicTakes\.run\((\d+),(\d+),(\d+),(\d+)\)$/.exec(code);
        if (!match) throw Error(code);
        const [,op,ticket,id,flags] = match.map(Number);
        fixture.calls.push({op,ticket,id,flags});
        fixture.max = Math.max(fixture.max,++fixture.running);
        setTimeout(() => {
          fixture.running--;
          if (op===7) return cb('5');
          if (ticket===fixture.token) {
            if (op===1 || op===2) fixture.solo = id;
            if (op===2) fixture.top = id;
            if (op===3) fixture.solo = 0;
          }
          const names = ['Kling40_V2_A','Kling40_V2_B','Seedance26','HappyWan','Muse2'];
          const rows = Array.from({length:fixture.count},(_,i) => {
            const n = i%5;
            return [i+1,i+1,encodeURIComponent('S02_15s_'+names[n]+'_'+(n===4?'720p':'1080p')),
              ['Kling','Kling','Seedance','HappyWan','Muse 2'][n],'15s',+(fixture.solo===i+1),1,n===4?720:1080,1920,1,+(fixture.top===i+1)].join(',');
          });
          cb([fixture.token,fixture.count?22:0,encodeURIComponent(fixture.name),rows.join(';'),op===5?'Opened':''].join('|'));
        },fixture.delay);
      }};
    });
    await page.goto(pathToFileURL(path.resolve(root,'index.html')).href);
    const wait = id => page.waitForSelector('article.active[data-id="'+id+'"]');
    const shot = name=>page.screenshot({path:'build/takes-'+name+'.png'});
    await wait(1);
    assert.ok(await page.evaluate(()=>fixture.keys.some(k=>k.keyCode===38)));
    await shot('normal');
    await page.click('[data-id="3"] .choose');
    await wait(3);
    await page.click('#swap'); await wait(1);
    await page.keyboard.press('ArrowUp'); await wait(5);
    await page.keyboard.press('ArrowDown'); await wait(1);
    await page.keyboard.press('KeyA'); await wait(5);
    await page.click('#off'); await page.waitForSelector('.active',{state:'detached'});
    await page.keyboard.press('KeyF');
    assert.equal(await page.evaluate(()=>document.activeElement.id),'query');
    await page.keyboard.type('muse'); assert.equal(await page.locator('article').count(),1);
    await page.keyboard.press('NumpadEnter'); await wait(5);
    await page.click('#clear');
    await page.dblclick('[data-id="2"] .choose');
    await page.waitForSelector('[data-id="2"] .picked');
    await page.click('[data-id="3"] .top');
    await page.waitForSelector('[data-id="3"] .picked');
    await page.click('#settings');
    await shot('settings');
    await page.click('#audio');
    await page.click('#compact');
    await page.selectOption('#interval','400');
    await page.reload(); await wait(1);
    await page.click('#settings');
    assert.equal(await page.isChecked('#audio'),false);
    assert.equal(await page.isChecked('#compact'),true);
    await page.click('#reset');
    assert.ok(await page.isChecked('#audio'));
    await page.click('#close');
    await page.evaluate(()=>{ fixture.name='<b>Montage & Кадр | 02</b>'; fixture.token++; fixture.count=18; fixture.solo=8; });
    await wait(8);
    assert.equal(await page.locator('#comp').textContent(),'<b>Montage & Кадр | 02</b>');
    assert.ok(await page.isDisabled('#swap'));
    await page.evaluate(()=>{ fixture.delay=150; });
    await page.evaluate(()=>{ for (let i=0;i<8;i++) document.getElementById('next').click(); });
    await wait(16);
    assert.equal(await page.evaluate(()=>fixture.max),1);
    const calls = await page.evaluate(()=>{fixture.hidden=true;return fixture.calls.length;});
    await page.waitForTimeout(900);
    assert.equal(await page.evaluate(()=>fixture.calls.length),calls);
    await page.evaluate(()=>{fixture.hidden=false;});
    for (const [width,height] of [[220,170],[240,530],[302,350],[320,270],[580,225],[790,400]]) {
      await page.setViewportSize({width,height});
      const overflow = await page.evaluate(()=> Array.from(document.querySelectorAll('main,header,nav,footer,article,.meta,.top,nav button,footer button')).filter(el=>el.clientWidth && el.scrollWidth>el.clientWidth+1).map(el=>el.className || el.id || el.tagName));
      assert.deepEqual(overflow,[],width+'px '+overflow);
      assert.ok(await page.locator('#list').evaluate(el=>el.clientHeight>=34));
      await page.waitForFunction(()=>{
        const row=document.querySelector('.active').getBoundingClientRect();
        const list=document.querySelector('#list').getBoundingClientRect();
        return row.top>=list.top-1 && row.bottom<=list.bottom+1;
      },null,{timeout:1500});
      await shot(width);
    }
    await page.setViewportSize({width:220,height:170});
    await page.locator('#list').focus();
    await page.keyboard.press('KeyF');
    assert.equal(await page.locator('nav').isVisible(),false);
    await page.click('[data-id="1"] .choose');
    await wait(1);
    assert.equal(await page.locator('nav').isVisible(),true);
    await page.evaluate(()=>{ fixture.count=0;fixture.token++; });
    await page.waitForSelector('#empty');
    assert.ok(await page.isDisabled('#prev'));
    assert.deepEqual(errors,[]);
    console.log('CEP UI passed: sync, search, A/B, promote, settings, rapid navigation and 7 sizes.');
  } finally { await browser.close(); }
}
test().catch(e=>{ console.error(e);process.exitCode=1; });
