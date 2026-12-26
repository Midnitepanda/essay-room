// Essay room: your essay on the left, your friend's on the right.
// Your essays are saved in this browser. link.js (from Law of the Wild) carries what your friend sees.
(function () {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const VERSION = 'essay-1', now = () => Date.now();
  const make = (tag, text, name) => { const e = document.createElement(tag); if (text !== undefined) e.textContent = text; if (name) e.className = name; return e; };
  const short = (text, n) => String(text == null ? '' : text).slice(0, n);
  const number = (n) => Math.max(0, Math.min(99999, Math.round(Number(n)) || 0));
  const keep = {
    get(store, key) { try { return store.getItem(key); } catch (e) { return null; } },
    set(store, key, value) { try { if (value === null) store.removeItem(key); else store.setItem(key, value); return true; } catch (e) { return false; } },
  };

  // ---- Clean text: only these tags, never any attributes. Used for pasted, saved and received writing. ----
  const TAGS = { B: 'b', STRONG: 'b', I: 'i', EM: 'i', U: 'u', P: 'p', DIV: 'p', H1: 'h2', H2: 'h2', H3: 'h2', UL: 'ul', OL: 'ol', LI: 'li', BR: 'br' };
  const SKIP = new Set(['SCRIPT', 'STYLE', 'HEAD', 'TITLE', 'TEMPLATE', 'NOSCRIPT', 'IFRAME', 'OBJECT', 'SVG', 'MATH']);
  function clean(html) {
    const out = document.createDocumentFragment();
    const doc = new DOMParser().parseFromString(short(html, 400000), 'text/html');
    (function walk(from, to, depth) {
      for (const n of from.childNodes) {
        if (n.nodeType === 3) { to.append(n.nodeValue); continue; }
        if (n.nodeType !== 1 || SKIP.has(n.nodeName.toUpperCase())) continue;
        const s = n.style || {}, plain = /^(normal|[1-4]00)$/.test(s.fontWeight || '');
        let tag = TAGS[n.nodeName], at = to;
        if (tag === 'b' && plain) tag = null; // Google Docs wraps everything in a <b> that isn't bold
        if (tag === 'p' && n.querySelector('p,div,ul,ol,h1,h2,h3')) tag = null;
        if (tag) { at = document.createElement(tag); to.append(at); }
        if (n.nodeName === 'SPAN') {
          for (const [yes, t] of [[/^(bold|[6-9]00)$/.test(s.fontWeight), 'b'], [s.fontStyle === 'italic', 'i'], [/underline/.test(s.textDecoration), 'u']]) if (yes) { const e = document.createElement(t); at.append(e); at = e; }
        }
        if (depth < 40) walk(n, at, depth + 1);
      }
    })(doc.body, out, 0);
    return out;
  }
  const count = (text) => (text.match(/[^\s]*[\p{L}\p{N}][^\s]*/gu) || []).length;
  // Text with a space between blocks, so "end" and "Start" on two lines stay two words.
  const textOf = (el) => { let t = ''; (function walk(n) { for (const c of n.childNodes) { if (c.nodeType === 3) t += c.nodeValue; else { walk(c); if (/^(P|DIV|H2|LI|BR)$/.test(c.nodeName)) t += '\n'; } } })(el); return t; };

  // ---- Your essays ----
  const page = $('page');
  const newId = () => Math.random().toString(36).slice(2, 10);
  const fresh = () => ({ id: newId(), title: '', limit: 650, html: '', notes: [], review: false });
  let essays = [], open = null;
  function load() {
    let saved = null;
    try { saved = JSON.parse(keep.get(localStorage, 'essay-room')); } catch (e) { /* start fresh */ }
    essays = saved && Array.isArray(saved.essays) && saved.essays.length ? saved.essays.map((e) => ({ ...fresh(), ...e })) : [fresh()];
    open = essays.find((e) => e.id === (saved && saved.open)) || essays[0];
  }
  let saveTimer = 0, warned = false;
  function save() {
    clearTimeout(saveTimer); saveTimer = 0;
    if (!keep.set(localStorage, 'essay-room', JSON.stringify({ essays, open: open.id })) && !warned) { warned = true; toast('This browser isn’t saving your work. Copy your essay somewhere safe.', 9000); }
  }
  const saveSoon = () => { if (!saveTimer) saveTimer = setTimeout(save, 300); };
  addEventListener('pagehide', () => { if (saveTimer) save(); });
  addEventListener('storage', (e) => { if (e.key === 'essay-room' && document.hidden) { load(); show(); } });

  let words = 0;
  function show() {
    page.replaceChildren(clean(open.html));
    $('title').value = open.title; $('limit').value = open.limit || '';
    list(); measure(); notes(); reviewing(); docDirty = true;
  }
  function list() {
    $('pick').replaceChildren(...essays.map((e) => new Option(e.title || 'Untitled essay', e.id)), new Option('+ New essay', 'new'));
    $('pick').value = open.id;
  }
  function measure() {
    const text = textOf(page);
    words = count(text);
    page.classList.toggle('empty', !text.trim() && !page.querySelector('li'));
    const over = open.limit > 0 && words > open.limit;
    $('words').textContent = words;
    $('words').parentNode.classList.toggle('over', over); $('bar').classList.toggle('over', over);
    $('bar').firstChild.style.width = open.limit ? Math.min(100, words / open.limit * 100) + '%' : '0';
  }
  function noteRow(n, done) {
    const row = make('div', undefined, 'note'), body = make('div');
    if (n.quote) body.append(make('q', n.quote));
    body.append(n.text); row.append(body);
    if (done) { const b = make('button', 'Done'); b.onclick = done; row.append(b); }
    return row;
  }
  function notes() {
    $('notes').hidden = !open.notes.length;
    $('notes').lastElementChild.replaceChildren(...open.notes.map((n) => noteRow(n, () => { open.notes = open.notes.filter((m) => m !== n); docDirty = true; save(); notes(); })));
  }
  function reviewing() { $('review').setAttribute('aria-pressed', open.review); $('review').textContent = open.review ? 'Review asked' : 'Review'; }

  try { document.execCommand('defaultParagraphSeparator', false, 'p'); } catch (e) { /* older browser */ }
  const typed = []; // [time, letters], for your typing speed
  let lastKey = 0, lastSeen = now();
  page.addEventListener('beforeinput', (e) => { if (/^insert(Text|CompositionText|Paragraph)$/.test(e.inputType)) { lastKey = now(); typed.push([lastKey, e.inputType === 'insertCompositionText' ? 1 : (e.data || ' ').length]); } });
  function changed() { open.html = page.innerHTML; docDirty = true; measure(); saveSoon(); }
  page.addEventListener('input', changed);
  page.addEventListener('paste', (e) => {
    e.preventDefault();
    const html = e.clipboardData.getData('text/html'), text = e.clipboardData.getData('text/plain'), box = make('div');
    if (html) box.append(clean(html)); else box.append(...text.split(/\r?\n+/).map((t, i, all) => (all.length > 1 ? make('p', t) : t)));
    document.execCommand('insertHTML', false, box.innerHTML);
  });
  page.addEventListener('drop', (e) => { if (e.dataTransfer && !e.dataTransfer.types.includes('text/plain')) e.preventDefault(); });
  function speed() {
    const t = now();
    while (typed.length && t - typed[0][0] > 20000) typed.shift();
    if (!typed.length || t - lastKey > 8000) return 0;
    return Math.round(typed.reduce((n, k) => n + k[1], 0) / 5 / (Math.max(5000, t - typed[0][0]) / 60000));
  }
  for (const b of document.querySelectorAll('[data-cmd]')) {
    b.addEventListener('pointerdown', (e) => e.preventDefault()); // keep the cursor in the essay
    b.addEventListener('click', () => {
      page.focus();
      const c = b.dataset.cmd;
      if (c === 'h2') document.execCommand('formatBlock', false, document.queryCommandValue('formatBlock').toLowerCase() === 'h2' ? 'p' : 'h2');
      else document.execCommand(c);
      changed(); marks();
    });
  }
  function marks() {
    if (!page.contains(getSelection().anchorNode)) return;
    for (const b of document.querySelectorAll('[data-cmd]')) {
      const c = b.dataset.cmd; let on = false;
      try { on = c === 'h2' ? document.queryCommandValue('formatBlock').toLowerCase() === 'h2' : !/do$/.test(c) && document.queryCommandState(c); } catch (e) { /* not known here */ }
      b.classList.toggle('on', on);
    }
  }
  $('title').addEventListener('input', () => { open.title = $('title').value; list(); saveSoon(); });
  $('title').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); page.focus(); } });
  $('limit').addEventListener('input', () => { open.limit = number($('limit').value); measure(); saveSoon(); });
  function turnTo(e) { open = e; typed.length = 0; save(); show(); }
  $('pick').addEventListener('change', () => {
    if ($('pick').value === 'new') { const e = fresh(); essays.push(e); turnTo(e); $('title').focus(); } else turnTo(essays.find((e) => e.id === $('pick').value));
  });
  $('review').addEventListener('click', () => {
    open.review = !open.review; reviewing(); save(); share(true);
    if (open.review) toast(active() ? `${friend()} has been asked to review this` : 'Your friend will see this when you link up');
  });

  // ---- The menu ----
  const menu = (on) => { $('menu').hidden = !on; $('more').setAttribute('aria-expanded', on); $('del').textContent = 'Delete this essay'; $('alerts').hidden = !('Notification' in window) || Notification.permission !== 'default'; };
  $('more').addEventListener('click', () => menu($('menu').hidden));
  document.addEventListener('pointerdown', (e) => { if (!$('menu').hidden && !e.target.closest('#menu,#more')) menu(false); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !$('menu').hidden) { menu(false); $('more').focus(); } });
  async function copy(text, said) { try { await navigator.clipboard.writeText(text); toast(said); } catch (e) { toast('Copying is blocked in this browser'); } }
  $('copyClaude').addEventListener('click', () => {
    menu(false);
    copy(`Review my college application essay. Point out what works, what is unclear or weak, and any grammar mistakes, most important first. Quote the exact spot for each. Don't rewrite it for me.\n\nTitle: ${open.title || 'Untitled'}\nWords: ${words}${open.limit ? ` of ${open.limit}` : ''}\n\n${textOf(page).trim()}`, 'Copied. Paste it into Claude.');
  });
  $('alerts').addEventListener('click', async () => { const said = await Notification.requestPermission(); menu(false); toast(said === 'granted' ? 'Pop-up alerts are on while this page is open' : 'Pop-up alerts are off'); });
  $('del').addEventListener('click', () => {
    if (!/again/.test($('del').textContent)) { $('del').textContent = 'Press again to delete for good'; return; }
    essays = essays.filter((e) => e !== open); if (!essays.length) essays.push(fresh());
    menu(false); turnTo(essays[0]);
  });

  // ---- Alerts and sounds ----
  let toastTimer = 0;
  function toast(text, ms) { $('toast').textContent = text; $('toast').classList.add('on'); clearTimeout(toastTimer); toastTimer = setTimeout(() => $('toast').classList.remove('on'), ms || 3800); }
  let sound = null;
  function wake() { try { sound = sound || new (window.AudioContext || window.webkitAudioContext)(); if (sound.state === 'suspended') sound.resume(); } catch (e) { /* no sound here */ } }
  for (const type of ['pointerdown', 'keydown']) addEventListener(type, () => { lastSeen = now(); wake(); }, true);
  addEventListener('pointermove', () => { lastSeen = now(); }, { passive: true });
  function chime() {
    if (!sound || sound.state !== 'running') return;
    [660, 880].forEach((hz, i) => { const o = sound.createOscillator(), g = sound.createGain(), t = sound.currentTime + i * 0.14; o.frequency.value = hz; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.14, t + 0.02); g.gain.exponentialRampToValueAtTime(0.001, t + 0.5); o.connect(g).connect(sound.destination); o.start(t); o.stop(t + 0.5); });
  }
  function noise(at, long, hz, loud, rise) {
    const n = Math.floor(sound.sampleRate * long), b = sound.createBuffer(1, n, sound.sampleRate), d = b.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (rise ? (i / n) ** 2 : (1 - i / n) ** 6);
    const s = sound.createBufferSource(), f = sound.createBiquadFilter(), g = sound.createGain();
    s.buffer = b; f.type = rise ? 'bandpass' : 'highpass'; f.frequency.value = hz; g.gain.value = loud;
    s.connect(f).connect(g).connect(sound.destination); s.start(sound.currentTime + at);
  }
  let pinged = 0;
  function ping(text) { // for when this page is behind another window
    if (!document.hidden) return;
    pinged++; heading();
    try { if ('Notification' in window && Notification.permission === 'granted') { const n = new Notification('Essay room', { body: text }); n.onclick = () => { focus(); n.close(); }; } } catch (e) { /* phones don't allow this */ }
  }
  const heading = () => { document.title = (pinged ? `(${pinged}) ` : '') + 'Essay room'; };
  document.addEventListener('visibilitychange', () => { if (!document.hidden) { pinged = 0; heading(); lastSeen = now(); } });

  // ---- The whip ----
  const REST = 8000;
  let whipped = -REST, cracking = false;
  function crack(who) {
    if (cracking) return;
    cracking = true;
    const box = $('crack'), canvas = box.firstElementChild, w = canvas.width = innerWidth, h = canvas.height = innerHeight, g = canvas.getContext('2d');
    const still = matchMedia('(prefers-reduced-motion:reduce)').matches, SWING = still ? 1 : 340, from = performance.now();
    let hit = false;
    box.hidden = false; box.classList.remove('hit');
    if (sound && sound.state === 'running') { noise(0, SWING / 1000, 900, 0.5, true); noise(SWING / 1000, 0.22, 1400, 1, false); }
    (function frame(t) {
      const age = t - from, p = Math.min(1, Math.max(0, age / SWING)) ** 2.2, back = Math.min(1, Math.max(0, (age - SWING - 90) / 260));
      g.clearRect(0, 0, w, h);
      if (back < 1) {
        const k = p * (1 - back), mix = (a, b) => a + (b - a) * k;
        const A = [w * 1.03, h * 0.96], B = [mix(w * 1.05, w * 0.62), mix(-h * 0.5, h * 0.02)], C = [mix(w * 1.3, w * 0.42), mix(h * 0.1, h * 0.5)];
        const at = (s, i) => (1 - s) ** 2 * A[i] + 2 * s * (1 - s) * B[i] + s * s * C[i], wave = (s) => Math.sin(s * 9 - age / 45) * 26 * s * (1 - p);
        g.lineCap = 'round';
        for (const [colour, extra] of [['#2b160a', 5], ['#8a4f26', 0]]) {
          g.strokeStyle = colour;
          for (let i = 0; i < 44; i++) { const a = i / 44, b = (i + 1) / 44; g.lineWidth = 3 + 17 * (1 - a) + extra; g.beginPath(); g.moveTo(at(a, 0), at(a, 1) + wave(a)); g.lineTo(at(b, 0), at(b, 1) + wave(b)); g.stroke(); }
        }
      }
      if (age >= SWING && !hit) {
        hit = true; box.classList.add('hit'); $('room').classList.add('shake');
        try { if (navigator.vibrate) navigator.vibrate([60, 40, 120]); } catch (e) { /* no buzz */ }
        toast(`${who} whipped you. Back to writing!`);
      }
      if (age < SWING + 1500) requestAnimationFrame(frame); else end();
    })(from);
    const late = setTimeout(end, 4000); // a hidden page draws no frames
    function end() { clearTimeout(late); box.hidden = true; box.classList.remove('hit'); $('room').classList.remove('shake'); cracking = false; }
  }
  $('whip').addEventListener('click', () => {
    if (!tell({ t: 'whip' })) return;
    if (sound && sound.state === 'running') noise(0, 0.2, 1400, 0.5, false);
    toast(`You whipped ${friend()}`);
    $('whip').disabled = true; setTimeout(() => { $('whip').disabled = false; }, REST);
  });

  // ---- Linking ----
  // Your own room is always open under your code. Entering your friend's code also joins theirs.
  const WHY = { blocked: 'Can’t reach the relays. Try another Wi-Fi or your phone’s internet.', offline: 'You’re offline. Connect to the internet and try again.', noroom: 'Nobody has that code open. Check it, and ask your friend to keep their page open.', full: 'Someone is already linked with that code. If that was you, wait 20 seconds and try again.', old: 'You two have different versions. Both refresh the page and try again.' };
  const ends = { host: null, guest: null };
  let docDirty = true, sentState = '', sentDoc = 0, them = null, was = null, tries = 0, retry = 0, parts = [];
  const active = () => [ends.host, ends.guest].filter((e) => e && e.peer).sort((a, b) => (a.code < b.code ? -1 : 1))[0] || null;
  const friend = () => (them && them.name) || 'Your friend';
  function tell(msg) { const e = active(); if (!e) return false; e.link.say(e.peer, msg); return true; }
  const pretty = (code) => code.slice(0, 4) + '-' + code.slice(4);
  let code = keep.get(sessionStorage, 'essay-code');
  if (!code || !Link.isCode(code)) code = Link.newCode();
  const tellMe = (text) => { $('say').textContent = text || ''; };

  function shut(kind) { const e = ends[kind]; ends[kind] = null; if (e) e.link.close(); }
  function connect(kind, with_, quiet) {
    shut(kind);
    const end = ends[kind] = { code: with_, peer: null, link: null }, mine = () => ends[kind] === end;
    end.link = Link.open({
      host: kind === 'host', code: with_, version: VERSION,
      on: {
        ready() { if (mine() && kind === 'host' && !ends.guest) tellMe(''); },
        joined(id) { if (!mine()) return; end.peer = id; tries = 0; if (kind === 'guest') keep.set(sessionStorage, 'essay-friend', with_); linked(); },
        say(id, msg) { if (mine() && id === end.peer && msg && typeof msg === 'object') heard(msg, end); },
        fast() {},
        left() { if (!mine()) return; end.peer = null; if (kind === 'guest') again(with_); linked(); },
        failed(why) {
          if (!mine()) return;
          if (kind === 'guest') { if (quiet && why !== 'old') again(with_); else { shut('guest'); keep.set(sessionStorage, 'essay-friend', null); tellMe(WHY[why] || WHY.noroom); } } else if (!ends.guest) tellMe(WHY[why] || '');
        },
      },
    });
  }
  function again(with_) {
    shut('guest'); clearTimeout(retry);
    if (++tries > 80) { keep.set(sessionStorage, 'essay-friend', null); tellMe('Lost your friend. Enter their code again when they’re back.'); return; }
    tellMe('Reconnecting…'); retry = setTimeout(() => connect('guest', with_, true), 2500);
  }
  function unlink(said) {
    clearTimeout(retry); tries = 0;
    keep.set(sessionStorage, 'essay-friend', null);
    shut('guest'); shut('host');
    code = Link.newCode(); keep.set(sessionStorage, 'essay-code', code); connect('host', code);
    them = null; drawn = null; $('tPage').replaceChildren(); $('tNotes').lastElementChild.replaceChildren(); setQuote(''); linked(); tellMe(said);
  }
  function linked() {
    const e = active(), on = !!e;
    if (e !== was || (e && e.peer !== was.id)) { was = e ? Object.assign(e, { id: e.peer }) : null; if (on) { sentState = ''; docDirty = true; sentDoc = 0; parts = []; share(true); toast('You’re linked'); chime(); } else if (them) { toast(`${friend()} isn’t linked right now`); } }
    if (on) tellMe(''); else if (them) them.live = '';
    $('code').textContent = pretty(code);
    drawThem();
  }
  $('join').addEventListener('submit', (e) => {
    e.preventDefault();
    const c = Link.cleanCode($('their').value);
    if (!Link.isCode(c)) { tellMe('A code has 8 letters, like the one above.'); return; }
    if (c === code) { tellMe('That’s your own code. Enter your friend’s.'); return; }
    clearTimeout(retry); tries = 0; tellMe('Linking…'); connect('guest', c);
  });
  $('copyCode').addEventListener('click', () => copy(pretty(code), 'Code copied'));
  $('copyLink').addEventListener('click', () => copy(location.href.split('#')[0] + '#' + code, 'Link copied. Send it to your friend.'));
  $('unlink').addEventListener('click', () => { $('unlink').disabled = true; tell({ t: 'bye' }); setTimeout(() => { $('unlink').disabled = false; unlink('Unlinked. Here’s a new code for next time.'); }, 350); });
  $('me').value = keep.get(localStorage, 'essay-name') || '';
  $('me').addEventListener('input', () => { keep.set(localStorage, 'essay-name', $('me').value.trim()); });

  // What your friend gets: a small state whenever it changes, and your writing at most about twice a second.
  const mood = () => (now() - lastKey < 5000 ? 'typing' : !document.hidden && now() - lastSeen < 120000 ? 'here' : 'away');
  function share(rush) {
    const e = active();
    if (!e || (!rush && !e.link.info(e.peer))) return; // no road to them this second: wait, so old copies don't pile up
    const state = { t: 'state', name: short($('me').value.trim(), 20), title: short(open.title, 80), words, limit: open.limit, wpm: Math.round(speed() / 3) * 3, live: mood(), review: open.review };
    const text = JSON.stringify(state);
    if (text !== sentState) { sentState = text; tell(state); }
    if (docDirty && now() - sentDoc > 500) {
      docDirty = false; sentDoc = now();
      const doc = JSON.stringify({ id: open.id, html: open.html, notes: open.notes }), SIZE = 8000, n = Math.ceil(doc.length / SIZE);
      for (let i = 0; i < n; i++) tell({ t: 'doc', i, n, part: doc.slice(i * SIZE, (i + 1) * SIZE) });
    }
  }
  function heard(msg, end) {
    if (msg.t === 'state') {
      const before = them;
      them = { doc: before && before.doc, name: short(msg.name, 20), title: short(msg.title, 80), words: number(msg.words), limit: number(msg.limit), wpm: number(msg.wpm), live: ['typing', 'here', 'away'].includes(msg.live) ? msg.live : 'here', review: msg.review === true };
      if (them.review && !(before && before.review)) { const text = `${friend()} wants you to review ${them.title || 'their essay'}`; toast(text, 6000); chime(); ping(text); }
      drawThem();
    } else if (msg.t === 'doc') {
      const i = number(msg.i), n = number(msg.n);
      if (i === 0) parts = [];
      if (n > 60 || i !== parts.length || typeof msg.part !== 'string') return;
      parts.push(msg.part);
      if (parts.length === n) { try { const doc = JSON.parse(parts.join('')); if (doc && typeof doc === 'object') { them = them || { live: 'here', title: '', words: 0, limit: 0, wpm: 0 }; them.doc = doc; drawDoc(); } } catch (e) { /* half a copy; the next one is whole */ } parts = []; }
    } else if (msg.t === 'whip') {
      if (now() - whipped < REST - 1500) return;
      whipped = now(); crack(friend()); ping(`${friend()} whipped you. Lock in!`);
    } else if (msg.t === 'note') {
      const e = essays.find((x) => x.id === msg.id), text = short(msg.text, 1000).trim();
      if (!e || !text || e.notes.length >= 100) return;
      e.notes.push({ quote: short(msg.quote, 200), text }); save(); docDirty = true; if (e === open) notes();
      toast(`${friend()} left a comment`); chime(); ping(`${friend()} left a comment: ${text}`);
    } else if (msg.t === 'reviewed') {
      const e = essays.find((x) => x.id === msg.id);
      if (!e || !e.review) return;
      e.review = false; save(); reviewing(); toast(`${friend()} finished reviewing ${e.title || 'your essay'}`, 6000); chime(); ping(`${friend()} finished reviewing your essay`);
    } else if (msg.t === 'bye' && end === active()) { const name = friend(); unlink(`${name} unlinked. Here’s a new code for next time.`); }
  }

  // ---- Your friend's side ----
  const LIVE = { typing: 'Typing', here: 'Active', away: 'Away' };
  function drawThem() {
    const on = !!active(), t = on && them;
    $('room').dataset.live = t ? them.live : '';
    $('liveName').textContent = (them && them.name) || 'Friend';
    $('live').textContent = on ? (t ? LIVE[them.live] || 'Linked' : 'Linked') : 'Not linked';
    $('tTitle').textContent = them ? them.title || 'Untitled essay' : on ? 'Linked' : 'Not linked yet';
    $('tCount').textContent = them ? `${on && them.review ? 'Wants a review, ' : them.name ? them.name + ', ' : ''}${them.words}${them.limit ? ` of ${them.limit}` : ''} words${on ? `, ${them.wpm} WPM` : ', not linked'}` : on ? 'Waiting for their essay' : 'Use a code to link up';
    const asks = !!t && them.review;
    $('tReview').hidden = $('sBell').hidden = !asks; $('tReview').textContent = 'Mark reviewed';
    $('whip').hidden = !on; $('comment').hidden = !on;
    $('linkUp').hidden = on; $('tPage').hidden = !on;
    if (!on) $('tNotes').hidden = true; else drawDoc();
  }
  let drawn = null, held = false;
  function drawDoc() {
    const doc = them && them.doc;
    if (!doc || !active()) { if (!doc) { $('tPage').replaceChildren(); drawn = null; } return; }
    if (doc === drawn) { $('tNotes').hidden = !$('tNotes').lastElementChild.children.length; return; }
    const s = getSelection();
    if (!s.isCollapsed && $('tPage').contains(s.anchorNode)) { held = true; return; } // don't take away what you're selecting
    held = false; drawn = doc;
    $('tPage').replaceChildren(clean(doc.html));
    $('tPage').classList.toggle('empty', !$('tPage').textContent.trim());
    const list_ = (Array.isArray(doc.notes) ? doc.notes : []).filter((n) => n && n.text).slice(0, 100);
    $('tNotes').hidden = !list_.length;
    $('tNotes').lastElementChild.replaceChildren(...list_.map((n) => noteRow({ quote: short(n.quote, 200), text: short(n.text, 1000) })));
  }
  let quote = '';
  const setQuote = (text) => { quote = text; $('quote').hidden = !text; $('quote').firstElementChild.textContent = text; };
  document.addEventListener('selectionchange', () => {
    marks();
    const s = getSelection();
    if (!s.isCollapsed && $('tPage').contains(s.anchorNode) && $('tPage').contains(s.focusNode)) setQuote(short(s.toString().trim(), 200)); else if (held) drawDoc();
  });
  $('quote').lastElementChild.addEventListener('click', () => setQuote(''));
  $('comment').addEventListener('submit', (e) => {
    e.preventDefault();
    const text = $('cText').value.trim();
    if (!text || !them || !them.doc) return;
    if (tell({ t: 'note', id: them.doc.id, quote, text })) { $('cText').value = ''; setQuote(''); }
  });
  $('tReview').addEventListener('click', () => { if (them && them.doc && tell({ t: 'reviewed', id: them.doc.id })) toast(`${friend()} will see that you’re done`); });

  // ---- The arrow ----
  function fold(on) { $('room').classList.toggle('folded', on); $('fold').setAttribute('aria-expanded', !on); $('fold').setAttribute('aria-label', on ? 'Show your friend’s side' : 'Hide your friend’s side'); keep.set(localStorage, 'essay-fold', on ? '1' : null); }
  $('fold').addEventListener('click', () => fold(!$('room').classList.contains('folded')));

  // ---- Start ----
  load(); show(); fold(keep.get(localStorage, 'essay-fold') === '1');
  keep.set(sessionStorage, 'essay-code', code);
  connect('host', code); linked();
  const invited = Link.cleanCode(location.hash), before = keep.get(sessionStorage, 'essay-friend');
  if (location.hash) history.replaceState(null, '', location.pathname + location.search);
  if (Link.isCode(invited) && invited !== code) { fold(false); tellMe('Linking…'); connect('guest', invited); } else if (before && Link.isCode(before)) { tellMe('Reconnecting…'); connect('guest', before, true); }
  setInterval(() => { $('wpm').textContent = speed(); share(); }, 500);
})();
