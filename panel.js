const $ = id => document.getElementById(id);
const rows = new Map(), history = [];
const NAMES = 'bonustracker.names';
let state = BT.load(), msgTimer;

function say(text) {
  $('msg').textContent = text;
  clearTimeout(msgTimer);
  msgTimer = setTimeout(() => ($('msg').textContent = ''), 6000);
}

// Every edit goes through here: reload, change, save, redraw.
function change(fn) {
  const before = BT.load(), next = structuredClone(before);
  state = BT.normalize(fn(next) || next);
  if (JSON.stringify(state) !== JSON.stringify(before)) {
    try { BT.save(state); } catch { state = before; render(); return say('Could not save. Browser storage is full or blocked.'); }
    history.push(before);
    if (history.length > 50) history.shift();
  }
  render();
}

const put = (el, value) => { if (document.activeElement !== el) el.value = value; };
const field = (g, key) => (key === 'name' ? g.name : g[key] == null ? '' : g[key].toFixed(2));

function makeRow(id) {
  const tr = document.createElement('tr');
  tr.innerHTML = `<td></td><td><input data-k="name" maxlength="80"></td><td><input data-k="bet" inputmode="decimal"></td>
    <td><input data-k="win" inputmode="decimal" placeholder="–"></td><td></td>
    <td><button class="star" data-a="super" title="Super bonus">S</button><button data-a="go" title="Open this one now">▶</button><button class="move" data-a="up" title="Move up">↑</button><button class="move" data-a="down" title="Move down">↓</button><button data-a="del" title="Delete">✕</button></td>`;
  tr.addEventListener('change', e => {
    const key = e.target.dataset.k, text = e.target.value.trim();
    const value = key === 'name' ? text : BT.parse(text);
    const clearWin = key === 'win' && text === '';
    const valid = clearWin || (key === 'name' ? text : value != null && (key !== 'bet' || value > 0));
    if (!valid) {
      e.target.value = field(state.games.find(g => g.id === id), key);
      return say(key === 'name' ? 'The game needs a name.' : 'Enter an amount, for example 0.80.');
    }
    change(s => {
      const g = s.games.find(g => g.id === id);
      if (!g) return;
      g[key] = clearWin ? null : value;
      if (key === 'win' && s.phase === 'open' && (s.current === id || !s.current)) s.current = BT.nextUnopened(s, id);
    });
    const now = state.games.find(g => g.id === id);
    if (now) e.target.value = field(now, key);
  });
  tr.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.dataset.k) e.target.blur(); });
  tr.addEventListener('click', e => {
    const a = e.target.dataset.a;
    if (!a) return;
    change(s => {
      const i = s.games.findIndex(g => g.id === id), g = s.games[i];
      if (!g) return;
      if (a === 'super') g.super = !g.super;
      if (a === 'go') { s.phase = 'open'; s.current = id; }
      if (a === 'del') { if (s.current === id) { const n = BT.nextUnopened(s, id); s.current = n === id ? null : n; } s.games.splice(i, 1); }
      const j = a === 'up' ? i - 1 : a === 'down' ? i + 1 : -1;
      if (j >= 0 && j < s.games.length) [s.games[i], s.games[j]] = [s.games[j], g];
    });
    if (a === 'del') say('Bonus deleted. Undo brings it back.');
    if (a === 'go') $('win').focus();
  });
  return tr;
}

function render() {
  const st = BT.stats(state), opening = state.phase === 'open', body = $('games');
  put($('title'), state.title);
  put($('start'), state.start ? state.start.toFixed(2) : '');
  $('won').textContent = BT.money(st.won, state);
  $('percent').textContent = BT.pct(st.percent);
  $('percent').className = st.percent == null ? '' : st.percent >= 0 ? 'up' : 'down';
  $('avg').textContent = BT.mult(st.avgX);
  $('need').textContent = BT.mult(st.needX);
  $('p-collect').setAttribute('aria-pressed', !opening);
  $('p-open').setAttribute('aria-pressed', opening);
  $('p-open').disabled = !st.count;
  $('add').hidden = opening;
  $('open').hidden = !opening;
  $('empty').hidden = st.count > 0;
  $('table').hidden = !st.count;
  $('undo').disabled = !history.length;
  $('results').hidden = !st.opened;
  $('aside-title').textContent = st.count ? 'Overlay preview' : 'Overlay preview, sample data';
  drawHunts();

  const now = state.games.find(g => g.id === state.current);
  $('now-name').textContent = now ? `${now.name}, ${BT.money(now.bet, state)}` : `All opened: ${BT.signed(st.profit, state)}`;
  for (const el of $('open').querySelectorAll('label, button')) el.hidden = !now;
  $('skip').disabled = st.left < 2;

  const ids = new Set(state.games.map(g => g.id));
  for (const [id, el] of rows) if (!ids.has(id)) { el.remove(); rows.delete(id); }
  state.games.forEach((g, i) => {
    let tr = rows.get(g.id);
    if (!tr) rows.set(g.id, tr = makeRow(g.id));
    if (body.children[i] !== tr) body.insertBefore(tr, body.children[i] || null);
    tr.className = opening && g.id === state.current ? 'now' : '';
    tr.cells[0].textContent = i + 1;
    for (const input of tr.querySelectorAll('input')) {
      put(input, field(g, input.dataset.k));
      input.setAttribute('aria-label', `${input.dataset.k}, bonus ${i + 1}`);
    }
    tr.cells[4].textContent = g.win == null ? '' : BT.mult(BT.gameX(g));
    tr.querySelector('.star').setAttribute('aria-pressed', g.super);
    for (const b of tr.querySelectorAll('button')) b.setAttribute('aria-label', `${b.title}: ${g.name}`);
  });

  const s = state.settings;
  for (const b of $('styles').children) b.setAttribute('aria-pressed', b.dataset.style === s.style);
  for (const k of ['accent', 'bg', 'opacity', 'currency', 'bigX', 'scroll', 'speed']) put($('s-' + k), s[k]);
  $('s-reveal').checked = s.reveal;
}

function knownNames() { try { const n = JSON.parse(localStorage.getItem(NAMES)); return Array.isArray(n) ? n : []; } catch { return []; } }
function drawNames() { $('known').replaceChildren(...knownNames().map(n => new Option(n, n))); }

$('add').addEventListener('submit', e => {
  e.preventDefault();
  const name = $('name').value.trim(), bet = BT.parse($('bet').value);
  if (!name) return say('Enter the game name.');
  if (!bet) { $('bet').focus(); return say('Enter a bet, for example 0.80.'); }
  change(s => { s.games.push({ id: BT.uid(), name, bet, win: null, super: $('super').checked }); });
  try { localStorage.setItem(NAMES, JSON.stringify([name, ...knownNames().filter(n => n.toLowerCase() !== name.toLowerCase())].slice(0, 300))); } catch {}
  drawNames();
  $('name').value = ''; $('super').checked = false; $('name').focus();   // the bet stays for the next one
});

$('open').addEventListener('submit', e => {
  e.preventDefault();
  const win = BT.parse($('win').value);
  if (win == null) return say('Enter the win. Use 0 if it paid nothing.');
  change(s => {
    const g = s.games.find(g => g.id === s.current);
    if (g) { g.win = win; s.current = BT.nextUnopened(s, g.id); }
  });
  $('win').value = ''; $('win').focus();
});
$('skip').onclick = () => { change(s => { s.current = BT.nextUnopened(s, s.current); }); $('win').focus(); };

$('p-collect').onclick = () => change(s => { s.phase = 'collect'; });
$('p-open').onclick = () => {
  change(s => { s.phase = 'open'; if (s.games.find(g => g.id === s.current)?.win !== null) s.current = BT.nextUnopened(s, null); });
  $('win').focus();
};
$('title').onchange = e => change(s => { s.title = e.target.value.trim(); });
$('start').onchange = e => {
  const v = e.target.value.trim() ? BT.parse(e.target.value) : 0;
  if (v == null) say('Enter the start amount as a number.'); else change(s => { s.start = v; });
  e.target.value = state.start ? state.start.toFixed(2) : '';
};
$('undo').onclick = () => { state = history.pop(); BT.save(state); render(); };
$('new').onclick = () => {
  if (!switchTo(s => ({ ...BT.defaults(), title: s.title, settings: s.settings }))) return;
  say('New hunt started. The previous one is under Saved hunts.');
  $('start').focus();
};
// Saves the hunt in progress before another one takes its place.
function switchTo(fn) {
  try { BT.archive(BT.load()); } catch { say('Could not save the current hunt, so nothing was changed.'); return false; }
  change(fn);
  return true;
}

function drawHunts() {
  const list = BT.hunts().filter(h => h.id !== state.id);
  $('no-hunts').hidden = list.length > 0;
  $('hunts').replaceChildren(...list.map(h => {
    const st = BT.stats(h), li = document.createElement('li');
    li.innerHTML = '<div><strong></strong><span></span></div><b></b><button>Open</button><button>Delete</button>';
    const [open, del] = li.querySelectorAll('button');
    li.querySelector('strong').textContent = h.title;
    li.querySelector('span').textContent = `${new Date(h.created).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}, ${st.count} ${st.count === 1 ? 'bonus' : 'bonuses'}, ${BT.money(st.won, h)}`;
    li.querySelector('b').textContent = BT.pct(st.percent);
    li.querySelector('b').className = st.percent == null ? '' : st.percent >= 0 ? 'up' : 'down';
    open.onclick = () => { if (switchTo(s => ({ ...h, settings: s.settings }))) say(`Opened ${h.title}.`); };
    del.onclick = () => {
      if (!del.dataset.sure) { del.dataset.sure = 1; del.textContent = 'Delete for good?'; return; }
      BT.forget(h.id); drawHunts();
    };
    return li;
  }));
}

$('send').onclick = async () => {
  if (!Share.getHook()) { $('hook-box').open = true; $('hook').focus(); return say('Add your Discord webhook address first.'); }
  $('send').disabled = true; $('send').textContent = 'Sending…';
  try { await Share.sendDiscord(state); say('Results sent to Discord.'); } catch (e) { say(e.message); }
  $('send').disabled = false; $('send').textContent = 'Send to Discord';
};
$('hook').value = Share.getHook();
$('hook-save').onclick = () => {
  if (!Share.setHook($('hook').value)) return say('That is not a Discord webhook address.');
  say($('hook').value.trim() ? 'Webhook saved in this browser.' : 'Webhook removed.');
};
$('save-img').onclick = async () => { try { download(await Share.image(state), 'bonus-hunt.png'); } catch { say('Could not create the image.'); } };
$('copy-text').onclick = async () => {
  try { await navigator.clipboard.writeText(Share.text(state)); say('Results copied.'); }
  catch { say('The browser blocked copying. Use Save image instead.'); }
};

$('demo').onclick = () => change(s => ({ ...BT.demo(), settings: s.settings }));

// Style cards are real overlays with sample data. They load when the Overlay tab opens.
for (const [style, { name }] of Object.entries(BT.STYLES)) {
  const b = document.createElement('button'), f = document.createElement('iframe'), label = document.createElement('span');
  f.loading = 'lazy'; f.tabIndex = -1; f.setAttribute('aria-hidden', 'true');
  f.src = `overlay.html?demo&still&style=${style}`;
  label.textContent = name;
  b.dataset.style = style;
  b.append(f, label);
  b.onclick = () => change(s => { Object.assign(s.settings, BT.pick(style)); });
  $('styles').append(b);
}

const SHAPES = { list: ['List', 480, 640], box: ['Box', 960, 400], bar: ['Bar', 1920, 160] };
function setShape(key) {
  const [name, w, h] = SHAPES[key];
  for (const b of $('shapes').children) b.setAttribute('aria-pressed', b.dataset.shape === key);
  $('stage').className = key;
  $('size-note').textContent = `${name}: set the OBS Browser source to ${w} × ${h}. Other sizes work too, and the overlay picks the closest shape.`;
}
for (const [key, [name]] of Object.entries(SHAPES)) {
  const b = document.createElement('button');
  b.dataset.shape = key; b.textContent = name; b.onclick = () => setShape(key);
  $('shapes').append(b);
}
setShape('list');
$('try-win').onclick = () => $('stage-frame').contentWindow.reveal({ name: 'Gates of Olympus', bet: 1, win: 412.5 });

function showTab() {
  const overlay = location.hash === '#overlay';
  $('v-hunt').hidden = overlay; $('v-overlay').hidden = !overlay;
  $('t-hunt').setAttribute('aria-selected', !overlay); $('t-overlay').setAttribute('aria-selected', overlay);
}
const go = tab => {
  window.history.replaceState(null, '', tab === 'overlay' ? '#overlay' : location.pathname);
  showTab(); scrollTo(0, 0);
};
$('t-hunt').onclick = () => go('hunt');
for (const b of [$('t-overlay'), document.querySelector('[data-go]')]) b.onclick = () => go('overlay');
addEventListener('hashchange', showTab);
showTab();

for (const k of ['accent', 'bg', 'currency', 'scroll']) $('s-' + k).onchange = e => change(s => { s.settings[k] = e.target.value; });
for (const k of ['opacity', 'speed']) $('s-' + k).onchange = e => change(s => { s.settings[k] = Number(e.target.value); });
$('s-bigX').onchange = e => { const v = BT.parse(e.target.value); if (v != null) change(s => { s.settings.bigX = v; }); e.target.value = state.settings.bigX; };
$('s-reveal').onchange = e => change(s => { s.settings.reveal = e.target.checked; });

function download(blob, name) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
$('export').onclick = () => download(new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' }), 'bonus-hunt.json');
$('import').onclick = () => $('file').click();
$('file').onchange = async e => {
  const file = e.target.files[0];
  e.target.value = '';
  if (!file) return;
  try {
    const data = JSON.parse(await file.text());
    if (!Array.isArray(data?.games)) throw 0;
    if (switchTo(() => BT.normalize(data))) say('Hunt imported.');
  } catch { say('That file is not a Bonus Tracker export.'); }
};

$('u-panel').textContent = new URL('tracker.html', location.href).href;
$('u-overlay').textContent = new URL('overlay.html', location.href).href;
for (const b of document.querySelectorAll('[data-copy]')) b.onclick = async () => {
  const code = $(b.dataset.copy);
  try { await navigator.clipboard.writeText(code.textContent); say('Address copied.'); }
  catch { getSelection().selectAllChildren(code); say('Press Ctrl+C to copy the selected address.'); }
};

drawNames();
render();
BT.subscribe(s => { state = s; render(); });
