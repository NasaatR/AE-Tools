(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const cep = window.__adobe_cep__;
  if (cep && cep.registerKeyEventsInterest) {
    // Windows virtual keys in the focused CEP panel. Leave modified shortcuts to AE.
    cep.registerKeyEventsInterest(JSON.stringify([38,40,65,70,27].map(keyCode =>
      ({keyCode, ctrlKey:false, shiftKey:false, altKey:false}))));
  }
  const main = document.querySelector('main');
  const defaults = {keepExtras:true, jump:false, audio:true, compact:false, interval:750};
  const key = 'com.nasaat.mosaic.takes.v1';
  const prefs = {...defaults};
  let ticket = 0, comp = 0, rows = [], last = 0, current = 0;
  let timer, pending, flightId = 0, busy = false, toast, ready = false, missed = false;
  function glyph(el, name) {
    // All icons are bundled and the names below are constants. Project data is plain text.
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
  function reflect() {
    for (const k of ['keepExtras','audio','jump','compact']) $(k).checked = prefs[k];
    $('interval').value = prefs.interval;
    document.body.classList.toggle('compact', prefs.compact);
    $('sound').setAttribute('aria-pressed', prefs.audio);
    $('sound').querySelector('span').textContent = prefs.audio ? 'Audio on' : 'Manual';
    glyph($('sound').querySelector('i'), prefs.audio ? 'volume-2' : 'volume-x');
    $('refresh').classList.toggle('live', ready && !!prefs.interval);
    $('refresh').title = ready && prefs.interval ? 'Auto-sync on · Refresh now' : 'Refresh composition';
  }
  function filtered() {
    const term = $('query').value.toLowerCase().trim();
    return rows.filter(r => (r.name+' '+r.engine).toLowerCase().includes(term));
  }
  function rowElement(r) {
    const el = $('row').content.firstElementChild.cloneNode(true);
    icons(el);
    el.dataset.id = r.id;
    const pick = el.querySelector('.choose'), top = el.querySelector('.top');
    pick.onclick = () => send(1, r.id);
    pick.ondblclick = () => send(2, r.id);
    top.onclick = () => send(2, r.id);
    return el;
  }
  function updateRow(el,r) {
    const pick = el.querySelector('.choose'), top = el.querySelector('.top');
    el.classList.toggle('active',r.solo);
    pick.setAttribute('aria-pressed',r.solo);
    pick.title = r.name + '\n' + r.width + ' × ' + r.height + ' · ' + r.duration +
      (r.eye ? '' : ' · Video disabled') + (r.audio === 0 ? ' · Audio muted' : r.audio === 2 ? ' · No audio' : '');
    pick.setAttribute('aria-label','Solo '+r.name);
    top.title = 'Promote '+r.name+' to layer 1';
    top.setAttribute('aria-label',top.title);
    top.classList.toggle('picked',r.top);
    el.querySelector('.num').textContent = String(r.index).padStart(2,'0');
    el.querySelector('strong').textContent = r.name;
    el.querySelector('.model').textContent = r.engine === '—' ? 'Video' : r.engine;
    el.querySelector('.resolution').textContent = Math.min(r.width,r.height)+'p';
    el.querySelector('.duration').textContent = r.duration;
    const speaker = el.querySelector('.speaker');
    speaker.hidden = r.audio === 2;
    glyph(speaker,r.audio === 1 ? 'volume-2' : 'volume-x');
  }
  function draw(scroll) {
    const shown = filtered(), list = $('list');
    const old = new Map(Array.from(list.querySelectorAll('article'), n => [+n.dataset.id,n]));
    let anchor = $('empty');
    for (const row of shown) {
      const node = old.get(row.id) || rowElement(row);
      old.delete(row.id);
      updateRow(node,row);
      if (anchor.nextElementSibling !== node) anchor.after(node);
      anchor = node;
    }
    old.forEach(node => node.remove());
    $('empty').hidden = !!shown.length;
    $('empty').textContent = !comp ? 'Open a composition in After Effects.' :
      rows.length ? 'No matching takes.' : 'No moving footage in this composition.';
    $('count').textContent = shown.length === rows.length ?
      rows.length + (rows.length === 1 ? ' take' : ' takes') : shown.length + ' / ' + rows.length;
    $('prev').disabled = $('next').disabled = !shown.length;
    $('off').disabled = !comp;
    $('render').disabled = !ticket;
    $('clear').hidden = !$('query').value;
    const other = rows.find(r => r.id === last);
    $('swap').disabled = !other;
    $('swap').title = other ? 'Compare with '+other.name+' (A)' : 'Solo two takes to compare them (A)';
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
    if (fields.length !== 5 || !/^\d+$/.test(fields[0])) throw Error('After Effects did not return a composition. Refresh to reconnect.');
    const [token,id,name,items,note] = fields;
    const fresh = items ? items.split(';').map(line => {
      const a = line.split(',');
      if (a.length !== 11) throw Error('Incomplete take list. Refresh to reconnect.');
      return {id:+a[0],index:+a[1],name:decodeURIComponent(a[2]),engine:decodeURIComponent(a[3]),
        duration:a[4],solo:a[5]==='1',audio:+a[6],width:+a[7],height:+a[8],eye:a[9]==='1',top:a[10]==='1'};
    }) : [];
    const switched = ticket !== +token;
    if (switched) {
      current = last = 0;
      $('query').value = '';
      main.classList.remove('finding');
      $('list').querySelectorAll('article').forEach(el=>el.remove());
    }
    ticket = +token;
    comp = +id;
    const active = fresh.find(r => r.solo);
    const next = active ? active.id : 0;
    const moved = next !== current;
    if (moved && current) last = current;
    if (!fresh.some(r=>r.id===last) || last===next) last=0;
    current = next;
    rows = fresh;
    $('comp').title = $('comp').textContent = comp ? decodeURIComponent(name) : 'No active comp';
    draw(switched || moved);
    if (note) say(decodeURIComponent(note));
  }

  // At most one AE operation in flight. Coalesce rapid navigation to the last intent.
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
    if (!cep) { $('empty').textContent = 'Open Mosaic Take Switcher in After Effects.'; return; }
    if (busy) {
      if (op === 0) missed = true;
      else if (op !== 6) {
        if (pending && pending.op !== 1) { say('Wait for After Effects to finish.'); return; }
        pending = {op,id,ticket,options};
      }
      return;
    }
    const args = [op,ticket,id,options];
    if (!args.every(n => Number.isSafeInteger(n) && n >= 0)) return;
    clearTimeout(timer);
    busy = true;
    flightId = op === 1 ? id : 0;
    const slow = setTimeout(() => {
      pending = null;
      say('Waiting for After Effects…');
    },5000);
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
      if (p && p.ticket === ticket) send(p.op,p.id,p.options);
      else if (missed) { missed = false; send(0); }
      else schedule();
    }
    try { cep.evalScript('MosaicTakes.run('+args.join(',')+')',done); }
    catch (e) { done('!'+encodeURIComponent(e.message)); }
  }
  function step(delta) {
    const items = filtered();
    if (!items.length) return;
    const idx = items.findIndex(r=>r.id===(pending && pending.op===1 ? pending.id : flightId || current));
    const i = idx < 0 ? (delta>0 ? 0 : items.length-1) : (idx+delta+items.length)%items.length;
    send(1,items[i].id);
  }
  function clearSearch() {
    $('query').value = '';
    main.classList.remove('finding');
    $('query').blur();
    draw(true);
  }
  function change(update) {
    const before = {...prefs};
    Object.assign(prefs,update);
    try { localStorage.setItem(key,JSON.stringify(prefs)); }
    catch (_) { say('Settings are available for this session only.'); }
    reflect();
    schedule();
    if (prefs.interval && prefs.interval !== before.interval) send(0);
    if (current && before.keepExtras !== prefs.keepExtras) send(1,current,flags() & ~2);
    else if (comp && prefs.audio && !before.audio) send(4);
  }
  function settings(open) {
    $('options').hidden = !open;
    main.hidden = open;
    say('');
    $('snapshot').hidden = true;
    $('settings').setAttribute('aria-expanded',open);
    if (open) $('close').focus();
    else { $('settings').focus(); draw(true); }
  }
  $('prev').onclick = () => step(-1);
  $('next').onclick = () => step(1);
  $('swap').onclick = () => { if (last) { clearSearch(); send(1,last); } };
  $('off').onclick = () => send(3);
  $('refresh').onclick = () => send(0);
  $('render').onclick = () => send(5);
  $('sound').onclick = () => change({audio:!prefs.audio});
  $('settings').onclick = () => settings(true);
  $('close').onclick = () => settings(false);
  $('query').oninput = () => draw(false);
  $('query').onblur = () => { if (!$('query').value) main.classList.remove('finding'); };
  $('clear').onclick = clearSearch;
  for (const k of ['keepExtras','audio','jump','compact']) $(k).onchange = () => change({[k]:$(k).checked});
  $('interval').onchange = () => change({interval:+$('interval').value});
  $('reset').onclick = () => { change(defaults); $('snapshot').hidden = true; say('Settings reset'); };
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
    if (! $('options').hidden) { if (e.code==='Escape') settings(false); return; }
    if (e.target===$('query')) {
      if (e.code==='Escape') { e.preventDefault(); clearSearch(); }
      else if ((e.code==='Enter' || e.code==='NumpadEnter') && filtered().length) { e.preventDefault(); send(1,filtered()[0].id); $('query').blur(); }
      return;
    }
    if (e.code==='ArrowUp' || e.code==='ArrowDown') step(e.code==='ArrowUp' ? -1 : 1);
    else if (e.code==='KeyF') { main.classList.add('finding'); $('query').select(); }
    else if (e.code==='KeyA' && !e.repeat) $('swap').click();
    else if (e.code==='Escape' && !e.repeat) {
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
    const active = $('list').querySelector('.active');
    if (active) active.scrollIntoView({block:'nearest'});
  }).observe($('list'));
  window.addEventListener('focus',wake);
  document.addEventListener('visibilitychange',wake);
  let saved;
  try { saved = JSON.parse(localStorage.getItem(key)); } catch (_) {}
  if (saved) {
    for (const k of Object.keys(defaults)) {
      if (typeof saved[k]==='boolean' && k!=='interval') prefs[k]=saved[k];
    }
    if ([0,400,750,1600].includes(saved.interval)) prefs.interval = saved.interval;
  }
  reflect();
  send(saved ? 0 : 7);
})();
