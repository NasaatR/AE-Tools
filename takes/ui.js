(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const cep = window.__adobe_cep__;
  if (cep && cep.registerKeyEventsInterest) {
    // Windows virtual keys in the focused CEP panel (Left/Up/Right/Down, A, F, Esc). Leave modified shortcuts to AE.
    cep.registerKeyEventsInterest(JSON.stringify([37,38,39,40,65,70,27].map(keyCode =>
      ({keyCode, ctrlKey:false, shiftKey:false, altKey:false}))));
  }
  const main = document.querySelector('main');
  const defaults = {keepExtras:true, jump:false, audio:true, compact:false, timeline:true, followPlayhead:true, interval:500};
  const key = 'com.nasaat.takes.v2';
  const legacyKey = 'com.nasaat.mosaic.takes.v1';
  const prefs = {...defaults};
  const aeLabels = [
    ['#555555','#f2f2f2'],['#a83b3b','#ffffff'],['#c4ae47','#181818'],['#589e9e','#141414'],
    ['#bd7393','#181818'],['#857cb0','#ffffff'],['#c49166','#181818'],['#74a892','#141414'],
    ['#4b75ba','#ffffff'],['#488a4e','#ffffff'],['#834aad','#ffffff'],['#b87327','#ffffff'],
    ['#855939','#ffffff'],['#ad4b88','#ffffff'],['#489db8','#141414'],['#9e8765','#181818'],
    ['#34693d','#ffffff']
  ];
  const shortEngine = {HappyWan:'HW', Seedance:'SD', Kling:'KL', 'Muse 2':'M2', Draft:'DR', Topaz:'TZ', Magnific:'MG'};
  let ticket = 0, comp = 0, rows = [], slots = [], compTime = 0, compDur = 0, compFps = 24;
  let currentSlot = -1, viewAll = false;
  const activeBySlot = new Map(), lastBySlot = new Map();
  let timer, pending, flightId = 0, busy = false, toast, ready = false, missed = false, scrubbing = false;

  function glyph(el, name) {
    if (el.dataset.loaded === name) return;
    el.innerHTML = window.takeIcons[name] || '';
    el.dataset.loaded = name;
  }
  function icons(root) {
    root.querySelectorAll('[data-icon]').forEach(el => glyph(el, el.dataset.icon));
  }
  icons(document);
  function say(text) {
    clearTimeout(toast);
    $('notice').textContent = text;
    $('notice').hidden = !text;
    toast = setTimeout(() => { $('notice').hidden = true; }, 2800);
  }
  const flags = () => +prefs.keepExtras + 2 * +prefs.jump + 4 * +prefs.audio;
  const labelColor = idx => aeLabels[idx >= 0 && idx < aeLabels.length ? idx : 0];
  function fmtSec(s) {
    const r = Math.round(s * 10) / 10;
    return (Number.isInteger(r) ? String(r) : r.toFixed(1)) + 's';
  }
  function fmtTC(sec, fps) {
    const f = Math.max(1, Math.round(fps || 24));
    const total = Math.max(0, Math.round(sec * f));
    const fr = total % f;
    const allSec = Math.floor(total / f);
    const s = allSec % 60;
    const m = Math.floor(allSec / 60);
    return String(m).padStart(2,'0') + ':' + String(s).padStart(2,'0') + ':' + String(fr).padStart(2,'0');
  }
  function fmtTick(sec) {
    if (sec >= 60) {
      const m = Math.floor(sec / 60), s = Math.round(sec % 60);
      return m + ':' + String(s).padStart(2,'0');
    }
    return fmtSec(sec);
  }
  function buildSlotIndex(list) {
    const map = new Map();
    for (const r of list) {
      let s = map.get(r.slot);
      if (!s) { s = {index:r.slot, start:r.inPt, end:r.outPt, rows:[]}; map.set(r.slot, s); }
      s.rows.push(r);
      if (r.inPt < s.start) s.start = r.inPt;
      if (r.outPt > s.end) s.end = r.outPt;
    }
    const out = Array.from(map.values()).sort((a,b) => a.index - b.index);
    for (const s of out) s.rows.sort((a,b) => a.index - b.index);
    return out;
  }
  function findPlayheadSlot(slotList, t, dur, fps) {
    if (!slotList.length) return -1;
    if (slotList.length === 1) return slotList[0].index;
    const fd = fps > 0 ? 1 / fps : 1 / 24;
    const eps = fd * 0.25;
    const atEnd = dur > 0 && t >= dur - fd - eps;
    let best = -1, bestMulti = false, bestDur = 1e12, bestDist = 1e12;
    for (const s of slotList) {
      const s0 = dur > 0 ? Math.max(0, Math.min(dur, s.start)) : s.start;
      const e0 = dur > 0 ? Math.max(0, Math.min(dur, s.end)) : s.end;
      const a = e0 - s0 >= eps ? s0 : s.start;
      const b = e0 - s0 >= eps ? e0 : s.end;
      if (t >= a - eps && (t < b - eps || (atEnd && t <= b + eps))) {
        const multi = s.rows.length > 1;
        const d = b - a;
        const dist = Math.abs(t - (a + b) * 0.5);
        if (best < 0 ||
            (multi && !bestMulti) ||
            (multi === bestMulti && d < bestDur - fd) ||
            (multi === bestMulti && Math.abs(d - bestDur) <= fd && dist < bestDist)) {
          best = s.index; bestMulti = multi; bestDur = d; bestDist = dist;
        }
      }
    }
    return best;
  }
  function activeSlotObj() {
    return slots.find(s => s.index === currentSlot) || null;
  }
  function isMultiSlot() {
    return slots.length > 1;
  }
  function isSlotFocused() {
    return isMultiSlot() && prefs.followPlayhead && !viewAll && !$('query').value.trim();
  }
  function reflect() {
    for (const k of ['keepExtras','audio','jump','compact','followPlayhead']) $(k).checked = prefs[k];
    $('timelinePref').checked = prefs.timeline;
    $('interval').value = String(prefs.interval);
    document.body.classList.toggle('compact', prefs.compact);
    $('sound').setAttribute('aria-pressed', prefs.audio);
    $('sound').querySelector('span').textContent = prefs.audio ? 'Audio on' : 'Manual';
    glyph($('sound').querySelector('i'), prefs.audio ? 'volume-2' : 'volume-x');
    $('refresh').classList.toggle('live', ready && !!prefs.interval);
    $('refresh').title = ready && prefs.interval ? 'Auto-sync on · Refresh now' : 'Refresh composition';
  }
  function filtered() {
    const term = $('query').value.toLowerCase().trim();
    if (term) return rows.filter(r => (r.name + ' ' + r.engine).toLowerCase().includes(term));
    if (isSlotFocused()) {
      const slot = activeSlotObj();
      return slot ? slot.rows : [];
    }
    return rows;
  }
  function swapTarget() {
    const multi = isMultiSlot();
    const slot = multi ? activeSlotObj() : slots[0];
    if (!slot || slot.rows.length < 2) return null;
    const cur = activeBySlot.get(slot.index) || 0;
    const prevId = lastBySlot.get(slot.index) || 0;
    const prev = prevId && prevId !== cur ? slot.rows.find(r => r.id === prevId) : null;
    if (prev) return prev;
    if (slot.rows.length === 2 && cur) return slot.rows.find(r => r.id !== cur) || null;
    return null;
  }
  function setMiddleName(el, text) {
    if (el.dataset.full === text) return;
    el.dataset.full = text;
    el.textContent = '';
    if (text.length <= 24) {
      el.textContent = text;
      return;
    }
    let cut = text.length - 12;
    const engMatch = /(?:^|[\s_-])(?:HW|SD2?\d|Seedance|HappyWan|Kling|Muse|Draft|Topaz|Magnific)/i.exec(text.slice(6));
    if (engMatch && text.length - (6 + engMatch.index) <= 18 && text.length - (6 + engMatch.index) >= 6) {
      cut = 6 + engMatch.index + (text[6 + engMatch.index] === ' ' ? 1 : 0);
    } else {
      for (let i = text.length - 8; i >= Math.max(8, text.length - 16); i--) {
        const ch = text[i];
        if (ch === ' ' || ch === '_' || ch === '-') { cut = i + (ch === ' ' ? 1 : 0); break; }
      }
    }
    const a = document.createElement('span');
    a.className = 'name-a';
    a.textContent = text.slice(0, cut);
    const b = document.createElement('span');
    b.className = 'name-b';
    b.textContent = text.slice(cut);
    el.append(a, b);
  }
  function chooseTake(r, op, keepTime) {
    const remote = isMultiSlot() && r.slot !== currentSlot;
    let opt = flags();
    if (remote) opt = keepTime ? (opt & ~2) : (opt | 2);
    send(op, r.id, opt);
  }
  function rowElement(r) {
    const el = $('row').content.firstElementChild.cloneNode(true);
    icons(el);
    el.dataset.id = r.id;
    const pick = el.querySelector('.choose'), top = el.querySelector('.top');
    pick.onclick = e => chooseTake(el._row, 1, e.shiftKey);
    pick.ondblclick = e => chooseTake(el._row, 2, e.shiftKey);
    top.onclick = e => chooseTake(el._row, 2, e.shiftKey);
    return el;
  }
  function updateRow(el, r) {
    el._row = r;
    const pick = el.querySelector('.choose'), top = el.querySelector('.top');
    const multi = isMultiSlot();
    el.classList.toggle('active', r.active);
    el.classList.toggle('is-solo', r.solo);
    pick.setAttribute('aria-pressed', r.active);
    pick.title = r.name + '\n' + r.width + ' × ' + r.height + ' · ' + r.duration +
      (multi ? ' (' + fmtSec(r.inPt) + '–' + fmtSec(r.outPt) + ')' : '') +
      (r.eye ? '' : ' · Video disabled') + (r.audio === 0 ? ' · Audio muted' : r.audio === 2 ? ' · No audio' : '');
    pick.setAttribute('aria-label', 'Switch to ' + r.name);
    top.title = multi ? 'Promote ' + r.name + ' to top of shot' : 'Promote ' + r.name + ' to layer 1';
    top.setAttribute('aria-label', top.title);
    top.classList.toggle('picked', r.top);
    el.querySelector('.num').textContent = String(r.index).padStart(2,'0');
    setMiddleName(el.querySelector('.name'), r.name);
    el.querySelector('.swatch').style.setProperty('--dot-bg', labelColor(r.label)[0]);
    el.querySelector('.model').textContent = r.engine === '—' ? 'Video' : r.engine;
    el.querySelector('.resolution').textContent = Math.min(r.width,r.height) + 'p';
    el.querySelector('.duration').textContent = r.duration;
    const range = el.querySelector('.range');
    const showRange = multi && !isSlotFocused();
    range.hidden = !showRange;
    if (showRange) range.textContent = fmtSec(r.inPt) + '–' + fmtSec(r.outPt);
    const speaker = el.querySelector('.speaker');
    speaker.hidden = r.audio === 2;
    glyph(speaker, r.audio === 1 ? 'volume-2' : 'volume-x');
  }

  // Pack multi-slot takes into compact horizontal lanes without overlapping bars.
  function packLanes(slotList, dur) {
    const lanes = [];
    const placed = [];
    const eps = compFps > 0 ? 0.25 / compFps : 0.01;
    // Pack regular shots first; full-comp/very long single tracks pack neatly underneath.
    const sorted = slotList.slice().sort((a,b) => {
      const aFull = dur > 0 && (a.end - a.start) >= dur * 0.75 && a.rows.length === 1;
      const bFull = dur > 0 && (b.end - b.start) >= dur * 0.75 && b.rows.length === 1;
      if (aFull !== bFull) return aFull ? 1 : -1;
      return (a.start - b.start) || (a.index - b.index);
    });
    for (const s of sorted) {
      const s0 = dur > 0 ? Math.max(0, Math.min(dur, s.start)) : s.start;
      const e0 = dur > 0 ? Math.max(0, Math.min(dur, s.end)) : s.end;
      if (dur > 0 && e0 <= s0 + eps) continue;
      const count = s.rows.length;
      let base = 0;
      while (true) {
        let fits = true;
        for (let k = 0; k < count; k++) {
          const lane = lanes[base + k];
          if (lane && lane.some(seg => seg.start < e0 - eps && seg.end > s0 + eps)) { fits = false; break; }
        }
        if (fits) break;
        base++;
      }
      for (let k = 0; k < count; k++) {
        const r = s.rows[k];
        const rs = dur > 0 ? Math.max(0, Math.min(dur, r.inPt)) : r.inPt;
        const re = dur > 0 ? Math.max(0, Math.min(dur, r.outPt)) : r.outPt;
        const cs = re > rs + eps ? rs : s0;
        const ce = re > rs + eps ? re : e0;
        if (!lanes[base + k]) lanes[base + k] = [];
        lanes[base + k].push({start:cs, end:ce});
        placed.push({row:r, lane:base + k, start:cs, end:ce});
      }
    }
    return {laneCount:Math.max(1, lanes.length), placed};
  }

  function updatePlayheadUI(t) {
    const dur = Math.max(compDur, 0.001);
    const pct = Math.max(0, Math.min(100, (t / dur) * 100));
    $('tlHead').style.left = pct + '%';
    const ruler = $('tlRuler');
    ruler.setAttribute('aria-valuemax', String(Math.round(compDur * 100) / 100));
    ruler.setAttribute('aria-valuenow', String(Math.round(t * 100) / 100));
    ruler.setAttribute('aria-valuetext', fmtTC(t, compFps));
  }

  function drawTimeline() {
    const multi = isMultiSlot();
    $('timeline').hidden = !multi;
    if (!multi) return;
    const slot = activeSlotObj();
    const slotPos = slot ? slots.indexOf(slot) : -1;
    const tc = fmtTC(compTime, compFps);
    $('shotInfo').textContent = slot ?
      tc + ' · Shot ' + (slotPos + 1) + '/' + slots.length + ' (' + fmtSec(slot.start) + '–' + fmtSec(slot.end) + ')' :
      tc + ' · Gap (' + slots.length + ' shots)';
    $('shotInfo').title = $('shotInfo').textContent;
    $('prevShot').disabled = $('nextShot').disabled = slots.length < 2;
    const showingAll = !prefs.followPlayhead || viewAll;
    $('scope').textContent = showingAll ? 'All ' + rows.length : 'Shot';
    $('scope').setAttribute('aria-pressed', showingAll);
    $('scope').title = showingAll ? 'Showing all takes · Click to focus on current playhead shot' :
      'Showing current playhead shot · Click to show all ' + rows.length + ' takes';
    $('tlCanvas').hidden = !prefs.timeline;
    if (!prefs.timeline || compDur <= 0) return;

    // Ruler ticks
    const ruler = $('tlRuler');
    const stageW = Math.max(160, $('tlStage').clientWidth || 320);
    const maxTicks = Math.max(3, Math.floor(stageW / 46));
    const steps = [1, 2, 5, 10, 15, 30, 60, 120, 300];
    const stepSec = steps.find(st => compDur / st <= maxTicks) || Math.ceil(compDur / maxTicks);
    const rulerKey = compDur + '|' + stepSec;
    if (ruler.dataset.key !== rulerKey) {
      ruler.dataset.key = rulerKey;
      ruler.textContent = '';
      for (let t = 0; t <= compDur - stepSec * 0.25; t += stepSec) {
        const tick = document.createElement('span');
        tick.className = 'tl-tick';
        tick.style.left = (t / compDur * 100) + '%';
        tick.textContent = fmtTick(t);
        ruler.appendChild(tick);
      }
    }

    // Active slot highlight band
    const hl = $('tlSlotHl');
    if (slot) {
      const s0 = Math.max(0, Math.min(compDur, slot.start));
      const e0 = Math.max(0, Math.min(compDur, slot.end));
      hl.hidden = false;
      hl.style.left = (s0 / compDur * 100) + '%';
      hl.style.width = Math.max(0.5, (e0 - s0) / compDur * 100) + '%';
    } else {
      hl.hidden = true;
    }

    // Packed clip lanes
    const {laneCount, placed} = packLanes(slots, compDur);
    const shortH = window.innerHeight <= 255;
    const compactH = document.body.classList.contains('compact') || window.innerHeight <= 300;
    const laneH = shortH ? 16 : compactH ? 18 : 22;
    const padY = shortH ? 2 : 3;
    const lanesEl = $('tlLanes');
    lanesEl.style.height = (laneCount * laneH + padY * 2) + 'px';
    const existing = new Map(Array.from(lanesEl.querySelectorAll('.tl-clip'), n => [+n.dataset.id, n]));
    for (const item of placed) {
      const r = item.row;
      let btn = existing.get(r.id);
      if (btn) existing.delete(r.id);
      else {
        btn = document.createElement('button');
        btn.className = 'tl-clip';
        btn.dataset.id = r.id;
        btn.appendChild(document.createElement('span'));
        btn.onclick = e => chooseTake(btn._row, 1, e.shiftKey);
        btn.ondblclick = e => chooseTake(btn._row, 2, e.shiftKey);
        lanesEl.appendChild(btn);
      }
      btn._row = r;
      const [bg, fg] = labelColor(r.label);
      const leftPct = (item.start / compDur) * 100;
      const widthPct = ((item.end - item.start) / compDur) * 100;
      const pxW = (widthPct / 100) * stageW;
      btn.style.setProperty('--clip-bg', bg);
      btn.style.background = bg;
      btn.style.color = fg;
      btn.style.left = 'calc(' + leftPct.toFixed(3) + '% + 1px)';
      btn.style.width = 'calc(' + widthPct.toFixed(3) + '% - 2px)';
      btn.style.minWidth = '5px';
      btn.style.top = (padY + item.lane * laneH) + 'px';
      btn.classList.toggle('is-active', r.active);
      btn.classList.toggle('in-slot', r.slot === currentSlot);
      btn.classList.toggle('narrow', pxW < 24);
      btn.setAttribute('aria-pressed', r.active);
      const tag = shortEngine[r.engine] || '';
      btn.firstChild.textContent = pxW >= 36 && tag ? (r.index + ' ' + tag) : (tag || String(r.index));
      btn.title = '#' + r.index + ' ' + r.name + '\n' +
        (r.engine === '—' ? 'Video' : r.engine) + ' · ' + Math.min(r.width,r.height) + 'p · ' +
        fmtSec(r.inPt) + '–' + fmtSec(r.outPt) + (r.active ? ' · Active' : '') +
        (r.slot !== currentSlot ? '\nClick to pick & jump · Shift+Click to pick without seeking' : '\nClick to pick · Double-click to promote');
      btn.setAttribute('aria-label', 'Shot ' + (r.slot + 1) + ' take ' + r.index + ': ' + r.name);
    }
    existing.forEach(n => n.remove());
    if (!scrubbing) updatePlayheadUI(compTime);
  }

  function draw(scroll) {
    drawTimeline();
    const shown = filtered(), list = $('list');
    const old = new Map(Array.from(list.querySelectorAll('article'), n => [+n.dataset.id, n]));
    let anchor = $('empty');
    for (const row of shown) {
      const node = old.get(row.id) || rowElement(row);
      old.delete(row.id);
      updateRow(node, row);
      if (anchor.nextElementSibling !== node) anchor.after(node);
      anchor = node;
    }
    old.forEach(node => node.remove());
    $('empty').hidden = !!shown.length;
    if (!comp) $('empty').textContent = 'Open a composition in After Effects.';
    else if (!rows.length) $('empty').textContent = 'No moving footage in this composition.';
    else if ($('query').value.trim()) $('empty').textContent = 'No matching takes.';
    else if (isSlotFocused() && currentSlot < 0) $('empty').textContent = 'No takes at ' + fmtTC(compTime, compFps) + '. Click a shot on the timeline above.';
    else $('empty').textContent = 'No matching takes.';

    $('count').textContent = shown.length === rows.length ?
      rows.length + (rows.length === 1 ? ' take' : ' takes') : shown.length + ' / ' + rows.length;
    $('prev').disabled = $('next').disabled = !shown.length;
    $('off').disabled = !comp;
    $('render').disabled = !ticket;
    $('clear').hidden = !$('query').value;
    const other = swapTarget();
    $('swap').disabled = !other;
    $('swap').title = other ? 'Compare with ' + other.name + ' (A)' : 'Solo two takes to compare them (A)';
    if (scroll) {
      const active = list.querySelector('.active');
      if (active) active.scrollIntoView({block:'nearest'});
      else list.scrollTop = 0;
    }
  }

  function receive(raw) {
    if (raw === '=') return;
    if (raw[0] === '!') throw Error(decodeURIComponent(raw.slice(1)));
    const fields = raw.split('|');
    if (fields.length !== 8 || !/^\d+$/.test(fields[0])) throw Error('After Effects did not return a composition. Refresh to reconnect.');
    const [token, id, name, items, cTime, cDur, cFps, note] = fields;
    const fresh = items ? items.split(';').map(line => {
      const a = line.split(',');
      if (a.length !== 16) throw Error('Incomplete take list. Refresh to reconnect.');
      return {
        id:+a[0], index:+a[1], name:decodeURIComponent(a[2]), engine:decodeURIComponent(a[3]),
        duration:a[4], solo:a[5]==='1', audio:+a[6], width:+a[7], height:+a[8], eye:a[9]==='1',
        top:a[10]==='1', inPt:+a[11], outPt:+a[12], label:+a[13], slot:+a[14], active:a[15]==='1'
      };
    }) : [];
    const switched = ticket !== +token;
    if (switched) {
      activeBySlot.clear();
      lastBySlot.clear();
      viewAll = false;
      $('query').value = '';
      main.classList.remove('finding');
      $('list').querySelectorAll('article').forEach(el => el.remove());
      $('tlLanes').textContent = '';
    }
    ticket = +token;
    comp = +id;
    compTime = +cTime || 0;
    compDur = +cDur || 0;
    compFps = +cFps || 24;
    rows = fresh;
    slots = buildSlotIndex(fresh);
    const prevSlot = currentSlot;
    currentSlot = findPlayheadSlot(slots, compTime, compDur, compFps);

    // Track A/B recall history independently per slot!
    const validSlots = new Set(slots.map(s => s.index));
    for (const k of Array.from(activeBySlot.keys())) { if (!validSlots.has(k)) { activeBySlot.delete(k); lastBySlot.delete(k); } }
    let activeMoved = false;
    for (const s of slots) {
      const act = s.rows.find(r => r.active);
      const nextId = act ? act.id : 0;
      const oldId = activeBySlot.get(s.index) || 0;
      if (nextId !== oldId) {
        if (oldId && s.rows.some(r => r.id === oldId)) lastBySlot.set(s.index, oldId);
        if (s.index === currentSlot) activeMoved = true;
      }
      const prevId = lastBySlot.get(s.index) || 0;
      if (!s.rows.some(r => r.id === prevId) || prevId === nextId) lastBySlot.delete(s.index);
      activeBySlot.set(s.index, nextId);
    }

    $('comp').title = $('comp').textContent = comp ? decodeURIComponent(name) : 'No active comp';
    draw(switched || activeMoved || prevSlot !== currentSlot);
    if (note) say(decodeURIComponent(note));
  }

  // At most one AE operation in flight. Coalesce rapid navigation/scrubbing to the last intent.
  function schedule() {
    clearTimeout(timer);
    if (prefs.interval && !document.hidden && cep && !busy) {
      timer = setTimeout(() => {
        if (document.hidden) return;
        if (cep.invokeSync) {
          const visible = cep.invokeSync('isWindowVisible','');
          if (visible === false || visible === 'false') { schedule(); return; }
        }
        send(ready ? 6 : 0);
      }, ready ? prefs.interval : 3000);
    }
  }
  function send(op, id = 0, options = flags()) {
    if (!cep) { $('empty').textContent = 'Open Take Switcher in After Effects.'; return; }
    if (busy) {
      if (op === 0) missed = true;
      else if (op !== 6) {
        if (pending && pending.op !== 1 && pending.op !== 8) { say('Wait for After Effects to finish.'); return; }
        pending = {op, id, ticket, options};
      }
      return;
    }
    const args = [op, ticket, id, options];
    if (!args.every(n => Number.isSafeInteger(n) && n >= 0)) return;
    clearTimeout(timer);
    busy = true;
    flightId = op === 1 ? id : 0;
    const slow = setTimeout(() => {
      pending = null;
      say('Waiting for After Effects…');
    }, 5000);
    function done(raw) {
      clearTimeout(slow);
      try {
        if (op === 7) {
          if (/^[0-7]$/.test(raw)) {
            prefs.keepExtras = !!(+raw & 1);
            prefs.jump = !!(+raw & 2);
            prefs.audio = !!(+raw & 4);
          }
          missed = true;
        } else {
          receive(String(raw));
          ready = true;
        }
      } catch (e) {
        pending = null;
        ready = false;
        say(e.message);
        if (!ticket) $('empty').textContent = 'Waiting for After Effects. Refresh to retry.';
      }
      busy = false;
      flightId = 0;
      reflect();
      const p = pending;
      pending = null;
      if (p && p.ticket === ticket) send(p.op, p.id, p.options);
      else if (missed) { missed = false; send(0); }
      else schedule();
    }
    try { cep.evalScript('TakeSwitcher.run(' + args.join(',') + ')', done); }
    catch (e) { done('!' + encodeURIComponent(e.message)); }
  }
  function seekTo(sec) {
    if (!comp || compDur <= 0) return;
    const fd = compFps > 0 ? 1 / compFps : 1 / 24;
    const clamped = Math.max(0, Math.min(sec, Math.max(0, compDur - fd)));
    updatePlayheadUI(clamped);
    send(8, Math.round(clamped * 1000), 0);
  }
  function step(delta) {
    const items = filtered();
    if (!items.length) return;
    const slot = isMultiSlot() ? activeSlotObj() : slots[0];
    const curId = slot ? (activeBySlot.get(slot.index) || 0) : 0;
    const refId = (pending && pending.op === 1) ? pending.id : (flightId || curId);
    const idx = items.findIndex(r => r.id === refId);
    const i = idx < 0 ? (delta > 0 ? 0 : items.length - 1) : (idx + delta + items.length) % items.length;
    chooseTake(items[i], 1, false);
  }
  function slotSeekTime(slot) {
    const fd = compFps > 0 ? 1 / compFps : 1 / 24;
    const maxT = compDur > 0 ? Math.max(0, compDur - fd) : Math.max(0, slot.end - fd);
    const start = Math.max(0, Math.min(slot.start, maxT));
    const end = Math.max(start, Math.min(slot.end, maxT + fd));
    const cand = [start];
    const span = Math.max(0, end - start);
    if (span > fd) {
      cand.push(Math.max(start, Math.min(maxT, start + fd)));
      cand.push(Math.max(start, Math.min(maxT, start + span * 0.5)));
      const stepCount = Math.min(200, Math.floor(span / fd));
      for (let i = 1; i <= stepCount; i++) {
        cand.push(Math.max(start, Math.min(maxT, Math.round((start + i * fd) / fd) * fd)));
      }
      if (span / fd > 200) {
        const stride = span / 200;
        for (let i = 1; i < 200; i++) {
          cand.push(Math.max(start, Math.min(maxT, Math.round((start + i * stride) / fd) * fd)));
        }
        cand.push(Math.max(start, Math.min(maxT, end - fd)));
      }
    }
    for (const t of cand) {
      if (findPlayheadSlot(slots, t, compDur, compFps) === slot.index) return t;
    }
    return null;
  }
  function stepShot(delta) {
    if (slots.length < 2) return;
    const pos = slots.findIndex(s => s.index === currentSlot);
    const order = [];
    if (pos >= 0) {
      for (let k = 1; k < slots.length; k++) {
        order.push(slots[(pos + delta * k + slots.length * k) % slots.length]);
      }
    } else {
      const forward = delta > 0
        ? [...slots.filter(s => s.start > compTime), ...slots.filter(s => s.start <= compTime)]
        : [...slots.filter(s => s.start < compTime).reverse(), ...slots.filter(s => s.start >= compTime).reverse()];
      order.push(...forward);
    }
    for (const target of order) {
      const t = slotSeekTime(target);
      if (t !== null) {
        seekTo(t);
        return;
      }
    }
  }
  function clearSearch() {
    $('query').value = '';
    main.classList.remove('finding');
    $('query').blur();
    draw(true);
  }
  function change(update) {
    const before = {...prefs};
    Object.assign(prefs, update);
    if (update.followPlayhead !== undefined) viewAll = !prefs.followPlayhead;
    try { localStorage.setItem(key, JSON.stringify(prefs)); }
    catch (_) { say('Settings are available for this session only.'); }
    reflect();
    draw(false);
    schedule();
    if (prefs.interval && prefs.interval !== before.interval) send(0);
    const hasSolo = rows.some(r => r.solo);
    const needExtras = before.keepExtras !== prefs.keepExtras && hasSolo;
    const needAudio = comp && prefs.audio && !before.audio;
    if (needExtras) {
      send(9, 0, flags() & ~2);
      if (needAudio) send(4, 0, flags() & ~2);
    } else if (needAudio) {
      send(4);
    }
  }
  function settings(open) {
    $('options').hidden = !open;
    main.hidden = open;
    say('');
    $('snapshot').hidden = true;
    $('settings').setAttribute('aria-expanded', open);
    if (open) $('close').focus();
    else { $('settings').focus(); draw(true); }
  }

  // Interactive ruler scrubbing
  function timeFromPointer(e) {
    const rect = $('tlRuler').getBoundingClientRect();
    const ratio = rect.width > 0 ? Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width)) : 0;
    return ratio * compDur;
  }
  $('tlRuler').addEventListener('pointerdown', e => {
    if (e.button !== 0 || compDur <= 0) return;
    scrubbing = true;
    if ($('tlRuler').setPointerCapture) $('tlRuler').setPointerCapture(e.pointerId);
    seekTo(timeFromPointer(e));
  });
  $('tlRuler').addEventListener('pointermove', e => {
    if (!scrubbing) return;
    seekTo(timeFromPointer(e));
  });
  function stopScrub(e) {
    if (!scrubbing) return;
    scrubbing = false;
    if (e && $('tlRuler').releasePointerCapture) {
      try { $('tlRuler').releasePointerCapture(e.pointerId); } catch (_) {}
    }
  }
  $('tlRuler').addEventListener('pointerup', stopScrub);
  $('tlRuler').addEventListener('pointercancel', stopScrub);
  $('tlRuler').addEventListener('keydown', e => {
    if (e.code === 'ArrowLeft') { e.preventDefault(); stepShot(-1); }
    else if (e.code === 'ArrowRight') { e.preventDefault(); stepShot(1); }
    else if (e.code === 'Home') { e.preventDefault(); seekTo(0); }
    else if (e.code === 'End') { e.preventDefault(); seekTo(compDur); }
  });

  $('prev').onclick = () => step(-1);
  $('next').onclick = () => step(1);
  $('prevShot').onclick = () => stepShot(-1);
  $('nextShot').onclick = () => stepShot(1);
  $('scope').onclick = () => {
    if (!prefs.followPlayhead) change({followPlayhead:true});
    else { viewAll = !viewAll; draw(true); }
  };
  $('swap').onclick = () => {
    const other = swapTarget();
    if (other) { clearSearch(); chooseTake(other, 1, false); }
  };
  $('off').onclick = () => send(3);
  $('refresh').onclick = () => send(0);
  $('render').onclick = () => send(5);
  $('sound').onclick = () => change({audio:!prefs.audio});
  $('settings').onclick = () => settings(true);
  $('close').onclick = () => settings(false);
  $('query').oninput = () => draw(false);
  $('query').onblur = () => { if (!$('query').value) main.classList.remove('finding'); };
  $('clear').onclick = clearSearch;
  for (const k of ['keepExtras','audio','jump','compact','followPlayhead']) {
    $(k).onchange = () => change({[k]:$(k).checked});
  }
  $('timelinePref').onchange = () => change({timeline:$('timelinePref').checked});
  $('interval').onchange = () => change({interval:+$('interval').value});
  $('reset').onclick = () => { viewAll = false; change(defaults); $('snapshot').hidden = true; say('Settings reset'); };
  $('copy').onclick = () => {
    const box = $('snapshot');
    box.value = JSON.stringify(prefs);
    box.hidden = false;
    box.select();
    try { if (document.execCommand('copy')) { box.hidden = true; say('Settings copied'); return; } } catch (_) {}
    box.focus(); box.select(); say('Press Ctrl+C to copy settings');
  };
  window.addEventListener('keydown', e => {
    if (e.ctrlKey || e.metaKey || e.altKey || e.isComposing) return;
    if (!$('options').hidden) { if (e.code === 'Escape') settings(false); return; }
    if (e.target === $('query')) {
      if (e.code === 'Escape') { e.preventDefault(); clearSearch(); }
      else if ((e.code === 'Enter' || e.code === 'NumpadEnter') && filtered().length) {
        e.preventDefault(); chooseTake(filtered()[0], 1, false); $('query').blur();
      }
      return;
    }
    if (e.code === 'ArrowUp' || e.code === 'ArrowDown') step(e.code === 'ArrowUp' ? -1 : 1);
    else if ((e.code === 'ArrowLeft' || e.code === 'ArrowRight') && isMultiSlot() && e.target !== $('tlRuler')) {
      stepShot(e.code === 'ArrowLeft' ? -1 : 1);
    }
    else if (e.code === 'KeyF') { main.classList.add('finding'); $('query').select(); }
    else if (e.code === 'KeyA' && !e.repeat) $('swap').click();
    else if (e.code === 'Escape' && !e.repeat) {
      if ($('query').value || main.classList.contains('finding')) clearSearch();
      else $('off').click();
    } else return;
    e.preventDefault();
  });
  function wake() {
    clearTimeout(timer);
    if (!document.hidden && prefs.interval) send(0);
  }
  new ResizeObserver(() => {
    if (main.hidden) return;
    if (isMultiSlot()) drawTimeline();
    const active = $('list').querySelector('.active');
    if (active) active.scrollIntoView({block:'nearest'});
  }).observe(main);
  window.addEventListener('focus', wake);
  document.addEventListener('visibilitychange', wake);
  let saved;
  try { saved = JSON.parse(localStorage.getItem(key) || localStorage.getItem(legacyKey)); } catch (_) {}
  if (saved) {
    for (const k of ['keepExtras','audio','jump','compact','timeline','followPlayhead']) {
      if (typeof saved[k] === 'boolean') prefs[k] = saved[k];
    }
    if ([0,300,500,1500].includes(saved.interval)) prefs.interval = saved.interval;
    else if (saved.interval === 400) prefs.interval = 300;
    else if (saved.interval === 750) prefs.interval = 500;
    else if (saved.interval === 1600) prefs.interval = 1500;
  }
  reflect();
  send(saved ? 0 : 7);
})();
