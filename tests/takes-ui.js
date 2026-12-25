'use strict';
const assert = require('node:assert/strict');
const path = require('node:path');
const {pathToFileURL} = require('node:url');
const {chromium} = require('playwright-core');
const root = process.argv[2] || require('../tools/build-takes')();

async function test() {
  const browser = await chromium.launch(process.env.CHROME_PATH ? {executablePath:process.env.CHROME_PATH} : {channel:'chrome'});
  try {
    const page = await browser.newPage({viewport:{width:360,height:480}});
    const errors = [];
    page.on('pageerror', e => errors.push(String(e)));
    page.on('console', m => { if (m.type()==='error') errors.push(m.text()); });
    await page.addInitScript(() => {
      const fixture = window.fixture = {
        mode: 'single',
        token: 10, count: 5, delay: 10, solo: 1, top: 0, running: 0, max: 0, calls: [],
        name: '02_Kot_Kontrol_9x16', compTime: 3, compDur: 15, fps: 24,
        // Multi-shot 7x2 fixture mirroring 02_Kot_Kontrol_24Dec_Full_36s
        multi: {
          name: '02_Kot_Kontrol_24Dec_Full_36s',
          compTime: 3 + 20 / 24, compDur: 36, fps: 24, anySolo: false,
          slots: [
            {start:0, end:5, name:'F1_Pullback', takes:[
              {id:1, eng:'HappyWan', tag:'HW_1080p rwy-126', w:1080, h:1920, eye:false, solo:false, label:9, top:false},
              {id:2, eng:'Seedance', tag:'SD25_480 rwy-119', w:480, h:854, eye:true, solo:false, label:11, top:false}
            ]},
            {start:5, end:10, name:'F2_PresentCard', takes:[
              {id:3, eng:'HappyWan', tag:'HW_1080p rwy-127', w:1080, h:1920, eye:false, solo:false, label:9, top:false},
              {id:4, eng:'Seedance', tag:'SD25_480 rwy-120', w:480, h:854, eye:true, solo:false, label:11, top:false}
            ]},
            {start:10, end:15, name:'F3_CardShimmer', takes:[
              {id:5, eng:'HappyWan', tag:'HW_1080p rwy-128', w:1080, h:1920, eye:true, solo:false, label:9, top:false},
              {id:6, eng:'Seedance', tag:'SD25_480 rwy-121', w:480, h:854, eye:true, solo:false, label:11, top:false}
            ]},
            {start:15, end:20, name:'F4_GuardGaze', takes:[
              {id:7, eng:'HappyWan', tag:'HW_1080p rwy-129', w:1080, h:1920, eye:true, solo:false, label:9, top:false},
              {id:8, eng:'Seedance', tag:'SD25_480 rwy-122', w:480, h:854, eye:true, solo:false, label:11, top:false}
            ]},
            {start:20, end:26, name:'F5_StickerToLive', takes:[
              {id:9, eng:'HappyWan', tag:'HW_1080p rwy-130', w:1080, h:1920, eye:false, solo:false, label:9, top:false},
              {id:10, eng:'Seedance', tag:'SD25_480 rwy-123', w:480, h:854, eye:true, solo:false, label:11, top:false}
            ]},
            {start:26, end:31, name:'F6_StepsAside', takes:[
              {id:11, eng:'HappyWan', tag:'HW_1080p rwy-131', w:1080, h:1920, eye:true, solo:false, label:9, top:false},
              {id:12, eng:'Seedance', tag:'SD25_480 rwy-124', w:480, h:854, eye:true, solo:false, label:11, top:false}
            ]},
            {start:31, end:36, name:'F7_GiantBag', takes:[
              {id:13, eng:'HappyWan', tag:'HW_1080p rwy-132', w:1080, h:1920, eye:true, solo:false, label:9, top:false},
              {id:14, eng:'Seedance', tag:'SD25_480 rwy-125', w:480, h:854, eye:true, solo:false, label:11, top:false}
            ]}
          ]
        }
      };
      window.__adobe_cep__ = {
        registerKeyEventsInterest(keys) { fixture.keys = JSON.parse(keys); },
        invokeSync() { return !fixture.hidden; },
        evalScript(code, cb) {
          const match = /^TakeSwitcher\.run\((\d+),(\d+),(\d+),(\d+)\)$/.exec(code);
          if (!match) throw Error(code);
          const [, op, ticket, id, flags] = match.map(Number);
          fixture.calls.push({op, ticket, id, flags});
          fixture.max = Math.max(fixture.max, ++fixture.running);
          setTimeout(() => {
            fixture.running--;
            if (op === 7) return cb('5');
            if (fixture.mode === 'multi') {
              const m = fixture.multi;
              let note = '';
              if (ticket === fixture.token) {
                if (op === 8) {
                  m.compTime = Math.min(m.compDur - 1 / m.fps, id / 1000);
                } else if (op === 3) {
                  m.anySolo = false;
                  m.slots.forEach(s => s.takes.forEach(t => t.solo = false));
                } else if (op === 1 || op === 2) {
                  const targetSlot = m.slots.find(s => s.takes.some(t => t.id === id));
                  if (targetSlot) {
                    m.anySolo = true;
                    m.slots.forEach(s => {
                      if (s === targetSlot) {
                        s.takes.forEach(t => {
                          t.solo = t.id === id;
                          if (t.solo) t.eye = true;
                        });
                        if (op === 2) {
                          const idx = s.takes.findIndex(t => t.id === id);
                          const [picked] = s.takes.splice(idx, 1);
                          picked.label = 9;
                          s.takes.unshift(picked);
                          note = 'Promoted to top of shot';
                        }
                      } else {
                        const already = s.takes.some(t => t.solo && t.eye);
                        if (!already) {
                          const win = s.takes.find(t => t.eye);
                          s.takes.forEach(t => t.solo = !!win && t.id === win.id);
                        }
                      }
                    });
                    if (flags & 2) m.compTime = targetSlot.start;
                  }
                }
              }
              let layerIndex = 1;
              const rows = [];
              m.slots.forEach((s, si) => {
                let picked = false;
                s.takes.forEach((t, ti) => {
                  const active = m.anySolo ? (t.solo && t.eye) : (!picked && t.eye);
                  if (!m.anySolo && active) picked = true;
                  const top = t.label === 9 && ti === 0;
                  rows.push([
                    t.id, layerIndex++, encodeURIComponent('24Dec S02 ' + s.name + ' ' + t.tag),
                    encodeURIComponent(t.eng), (s.end - s.start) + 's', +t.solo, 1, t.w, t.h, +t.eye, +top,
                    s.start, s.end, t.label, si, +active
                  ].join(','));
                });
              });
              return cb([fixture.token, 55, encodeURIComponent(m.name), rows.join(';'),
                Math.round(m.compTime * 1000) / 1000, m.compDur, m.fps, encodeURIComponent(note)].join('|'));
            }
            if (ticket === fixture.token) {
              if (op === 1 || op === 2) fixture.solo = id;
              if (op === 2) fixture.top = id;
              if (op === 3) fixture.solo = 0;
              if (op === 8) fixture.compTime = id / 1000;
            }
            const names = ['Kling40_V2_A','Kling40_V2_B','Seedance26','HappyWan','Muse2'];
            const labels = [8, 8, 11, 9, 5];
            const rows = Array.from({length: fixture.count}, (_, i) => {
              const n = i % 5;
              const isSolo = +(fixture.solo === i + 1);
              return [i + 1, i + 1, encodeURIComponent('S02_15s_' + names[n] + '_' + (n === 4 ? '720p' : '1080p')),
                ['Kling','Kling','Seedance','HappyWan','Muse 2'][n], '15s', isSolo, 1,
                n === 4 ? 720 : 1080, 1920, 1, +(fixture.top === i + 1), 0, 15, labels[n], 0, isSolo].join(',');
            });
            cb([fixture.token, fixture.count ? 22 : 0, encodeURIComponent(fixture.name), rows.join(';'),
              fixture.compTime, fixture.compDur, fixture.fps, op === 5 ? 'Opened' : ''].join('|'));
          }, fixture.delay);
        }
      };
    });

    await page.goto(pathToFileURL(path.resolve(root, 'index.html')).href);
    const wait = id => page.waitForSelector('article.active[data-id="' + id + '"]');
    const shot = name => page.screenshot({path: 'build/takes-' + name + '.png'});
    await wait(1);
    assert.equal(await page.title(), 'Take Switcher');
    assert.ok(await page.evaluate(() => fixture.keys.some(k => k.keyCode === 38) && fixture.keys.some(k => k.keyCode === 37)));
    assert.equal(await page.locator('#timeline').isVisible(), false);
    await shot('normal');
    await page.click('[data-id="3"] .choose');
    await wait(3);
    await page.click('#swap'); await wait(1);
    await page.keyboard.press('ArrowUp'); await wait(5);
    await page.keyboard.press('ArrowDown'); await wait(1);
    await page.keyboard.press('KeyA'); await wait(5);
    await page.click('#off'); await page.waitForSelector('article.active', {state: 'detached'});
    await page.keyboard.press('KeyF');
    assert.equal(await page.evaluate(() => document.activeElement.id), 'query');
    await page.keyboard.type('muse'); assert.equal(await page.locator('article').count(), 1);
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
    await page.selectOption('#interval', '300');
    await page.reload(); await wait(1);
    await page.click('#settings');
    assert.equal(await page.isChecked('#audio'), false);
    assert.equal(await page.isChecked('#compact'), true);
    await page.click('#reset');
    assert.ok(await page.isChecked('#audio'));
    await page.click('#close');

    // === MULTI-SHOT TIMELINE MODE (02_Kot_Kontrol_24Dec_Full_36s) ===
    await page.evaluate(() => { fixture.mode = 'multi'; fixture.token++; });
    await page.waitForSelector('#timeline:not([hidden])');
    await wait(2); // Initial active take in Shot 1 is Layer 2 (SD25_480)
    // Only the 2 takes of Shot 1 are shown in the list!
    assert.equal(await page.locator('article').count(), 2);
    assert.equal(await page.locator('.tl-clip').count(), 14);
    assert.equal(await page.locator('.tl-clip.is-active').count(), 7);
    assert.equal(await page.isDisabled('#swap'), false); // Instant A/B enabled on 2-take shot!

    // TS-2: Toggling keepExtras in a non-solo multi-shot comp MUST NOT invoke op 1 or enable solo!
    const callsBeforeKeepExtras = await page.evaluate(() => fixture.calls.length);
    await page.click('#settings');
    await page.click('#keepExtras');
    await page.waitForTimeout(40);
    assert.equal(await page.evaluate(() => fixture.multi.anySolo), false);
    assert.equal(
      await page.evaluate(n => fixture.calls.slice(n).some(c => c.op === 1), callsBeforeKeepExtras),
      false
    );
    await page.click('#keepExtras');
    await page.click('#close');
    await shot('multi-360');

    // Press A -> flips Shot 1 from L2 to L1 while keeping Shots 2..7 ON (still 7 active bars on mini-timeline!)
    await page.keyboard.press('KeyA');
    await wait(1);
    assert.equal(await page.locator('.tl-clip.is-active').count(), 7);
    assert.equal(await page.locator('.tl-clip.is-active[data-id="4"]').count(), 1);

    // Click Shot 2's HW bar (id=3) on the mini-timeline -> switches Shot 2 AND jumps playhead to Shot 2!
    await page.click('.tl-clip[data-id="3"]');
    await wait(3);
    assert.equal(await page.locator('article').count(), 2);
    assert.equal(await page.locator('article[data-id="3"]').count(), 1);
    assert.equal(await page.locator('article[data-id="4"]').count(), 1);
    assert.equal(await page.locator('.tl-clip.is-active[data-id="1"]').count(), 1); // Shot 1 stayed ON!
    assert.equal(await page.locator('.tl-clip.is-active').count(), 7);

    // Shift+Click Shot 5's HW bar (id=9) -> switches Shot 5 WITHOUT moving playhead from Shot 2!
    await page.click('.tl-clip[data-id="9"]', {modifiers: ['Shift']});
    await page.waitForSelector('.tl-clip.is-active[data-id="9"]');
    assert.equal(await page.locator('article[data-id="3"]').count(), 1); // Still focused on Shot 2!

    // ArrowRight jumps to Shot 3!
    await page.keyboard.press('ArrowRight');
    await wait(5);
    assert.equal(await page.locator('article[data-id="5"]').count(), 1);
    assert.equal(await page.locator('article[data-id="6"]').count(), 1);

    // Toggle "All 14" scope and back to "Shot"
    await page.click('#scope');
    assert.equal(await page.locator('article').count(), 14);
    await page.click('#scope');
    assert.equal(await page.locator('article').count(), 2);

    // Global Search finds Shot 7 even while playhead is in Shot 3!
    await page.keyboard.press('KeyF');
    await page.keyboard.type('GiantBag');
    assert.equal(await page.locator('article').count(), 2);
    await page.click('#clear');
    assert.equal(await page.locator('article').count(), 2);

    // Click ruler near 33s -> seeks to Shot 7!
    const box = await page.locator('#tlRuler').boundingBox();
    await page.mouse.click(box.x + box.width * 0.92, box.y + box.height * 0.5);
    await wait(13);
    assert.equal(await page.locator('article[data-id="13"]').count(), 1);

    // Responsive overflow checks in MULTI-SHOT mode across all 7 sizes
    for (const [width, height] of [[220,170],[240,530],[302,350],[320,270],[580,225],[790,400]]) {
      await page.setViewportSize({width, height});
      await page.waitForTimeout(40);
      const overflow = await page.evaluate(() =>
        Array.from(document.querySelectorAll('main,header,nav,footer,#timeline,.tl-bar,article,.meta,.top,nav button,footer button'))
          .filter(el => el.clientWidth && el.scrollWidth > el.clientWidth + 1)
          .map(el => el.className || el.id || el.tagName));
      assert.deepEqual(overflow, [], width + 'x' + height + ' ' + overflow);
      assert.ok(await page.locator('#list').evaluate(el => el.clientHeight >= 34), width + 'x' + height + ' list too short');
      if (width === 580 || width === 790 || width === 240) await shot('multi-' + width);
    }

    // Back to single-slot stress checks (18 takes, rapid clicks, hidden poll pause, empty comp)
    await page.setViewportSize({width: 350, height: 440});
    await page.evaluate(() => {
      fixture.mode = 'single';
      fixture.name = '<b>Montage & Кадр | 02</b>';
      fixture.token++;
      fixture.count = 18;
      fixture.solo = 8;
    });
    await wait(8);
    assert.equal(await page.locator('#comp').textContent(), '<b>Montage & Кадр | 02</b>');
    assert.ok(await page.isDisabled('#swap'));
    await page.evaluate(() => { fixture.delay = 150; });
    await page.evaluate(() => { for (let i = 0; i < 8; i++) document.getElementById('next').click(); });
    await wait(16);
    assert.equal(await page.evaluate(() => fixture.max), 1);
    const calls = await page.evaluate(() => { fixture.hidden = true; return fixture.calls.length; });
    await page.waitForTimeout(700);
    assert.equal(await page.evaluate(() => fixture.calls.length), calls);
    await page.evaluate(() => { fixture.hidden = false; });

    await page.setViewportSize({width: 220, height: 170});
    await page.locator('#list').focus();
    await page.keyboard.press('KeyF');
    assert.equal(await page.locator('nav').isVisible(), false);
    await page.click('[data-id="1"] .choose');
    await wait(1);
    assert.equal(await page.locator('nav').isVisible(), true);
    await page.evaluate(() => { fixture.count = 0; fixture.token++; });
    await page.waitForSelector('#empty');
    assert.ok(await page.isDisabled('#prev'));
    assert.deepEqual(errors, []);
    console.log('CEP UI passed: single-slot + multi-shot mini-timeline, per-slot A/B, Shift+Click, ruler scrub, search, settings, rapid nav & 7 sizes.');
  } finally { await browser.close(); }
}
test().catch(e => { console.error(e); process.exitCode = 1; });
