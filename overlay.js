const $ = id => document.getElementById(id);
const rows = new Map(), shown = {};
let state, revealTimer, scrollTimer, scrollKey = '', placed = false;

const channels = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
const isLight = h => { const [r, g, b] = channels(h); return r * .299 + g * .587 + b * .114 > 150; };

// Rolls a number from its previous value to the new one.
function roll(el, to, format, ms = 900) {
  const from = shown[el.id] ?? to;
  const token = (el.rollId = (el.rollId || 0) + 1);
  shown[el.id] = to;
  const t0 = performance.now();
  // The timeout guarantees the final value even if the source is hidden and frames stop.
  setTimeout(() => { if (el.rollId === token) el.textContent = format(to); }, ms + 50);
  if (from === to) { el.textContent = format(to); return; }
  (function step(t) {
    if (el.rollId !== token) return;
    const p = Math.min(1, Math.max(0, (t - t0) / ms));
    el.textContent = format(from + (to - from) * (1 - (1 - p) ** 3));
    if (p < 1) requestAnimationFrame(step);
  })(t0);
}

function sync(map, parent, games, create) {
  const ids = new Set(games.map(g => g.id));
  for (const [id, el] of map) if (!ids.has(id)) { el.remove(); map.delete(id); }
  games.forEach((g, i) => {
    let el = map.get(g.id);
    if (!el) map.set(g.id, el = create());
    if (parent.children[i] !== el) parent.insertBefore(el, parent.children[i] || null);
  });
}

function makeRow() {
  const li = document.createElement('li');
  li.innerHTML = '<div class="name"><small></small><span></span><em>Super</em></div><div class="bet"></div><div class="win"></div><div class="x"></div>';
  return li;
}

const rgba = ([r, g, b], a) => `rgba(${r},${g},${b},${a})`;
const mix = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t));
// Second neon colour: the accent turned a third of the way round the colour wheel.
function turn([r, g, b]) {
  const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min || 1;
  const h = (max === r ? (g - b) / d + 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4) * 60 - 115;
  return [0, 8, 4].map(n => { const k = (n + h / 30 + 24) % 12; return Math.round(255 * (.66 - .34 * Math.max(-1, Math.min(k - 3, 9 - k, 1)))); });
}

function theme(s) {
  const root = document.documentElement, set = (k, v) => root.style.setProperty('--' + k, v);
  const pale = isLight(s.bg), bg = channels(s.bg), accent = channels(s.accent), second = turn(accent);
  const ink = pale ? [18, 22, 29] : [255, 255, 255], op = s.opacity / 100;
  root.dataset.style = s.style;
  root.classList.toggle('light', pale);
  set('accent', s.accent); set('accent2', rgba(second, 1)); set('bg', s.bg);
  set('on-accent', isLight(s.accent) ? '#0b1118' : '#ffffff');
  set('card-a', rgba(mix(bg, accent, pale ? .07 : .17), op)); set('card-b', rgba(bg, op)); set('card-c', rgba(mix(bg, [22, 128, 92], .5), op));
  set('solid-a', rgba(mix(bg, accent, pale ? .1 : .2), 1)); set('bg-72', rgba(bg, .72));
  for (const n of [6, 10, 16, 28, 68, 88]) set('ink-' + String(n).padStart(2, '0'), rgba(ink, n / 100));
  for (const n of [16, 28, 45, 65]) { set('accent-' + n, rgba(accent, n / 100)); set('accent2-' + n, rgba(second, n / 100)); }
}

// Until the start amount is back: the average still needed. After that: the profit.
function needCell(st) {
  const ahead = st.count > 0 && state.start > 0 && st.won >= state.start;
  $('need-label').textContent = ahead ? 'Profit' : 'Break-even';
  $('need').textContent = ahead ? BT.money(st.profit, state) : BT.mult(st.needX);
}

function render(next) {
  const prev = state;
  state = next;
  const st = BT.stats(state), games = state.games;
  const opening = state.phase === 'open';
  theme(state.settings);

  $('title').textContent = state.title;
  $('progress').textContent = st.done ? 'All opened' : opening ? `${st.opened} of ${st.count} opened` : `${st.count} ${st.count === 1 ? 'bonus' : 'bonuses'}`;
  roll($('start'), state.start, n => BT.money(n, state));
  roll($('won'), st.won, n => BT.money(n, state));
  $('percent').textContent = BT.pct(st.percent);
  $('percent').className = st.percent == null ? '' : st.percent >= 0 ? 'up' : 'down';
  $('avg').textContent = BT.mult(st.avgX);
  needCell(st);

  const isNow = g => opening && g.id === state.current;
  sync(rows, $('list'), games, makeRow);
  games.forEach((g, i) => {
    const x = BT.gameX(g), row = rows.get(g.id);
    row.className = isNow(g) ? 'now' : g.win == null ? 'wait' : x >= state.settings.bigX ? 'high' : '';
    row.querySelector('small').textContent = i + 1;
    row.querySelector('.name span').textContent = g.name;
    row.querySelector('em').style.display = g.super ? '' : 'none';
    row.querySelector('.bet').textContent = BT.money(g.bet, state);
    row.querySelector('.win').textContent = g.win != null ? BT.money(g.win, state) : isNow(g) ? 'Opening' : '';
    row.querySelector('.x').textContent = x == null ? '' : BT.mult(x);
  });

  const best = $('best');
  best.textContent = '';
  if (st.best) {
    const a = document.createElement('span'), b = document.createElement('b');
    a.textContent = 'Best: ' + st.best.name;
    b.textContent = `${BT.money(st.best.win, state)}  ${BT.mult(BT.gameX(st.best))}`;
    best.append(a, b);
  }

  // Only celebrate a single freshly entered win, never a page load or an import.
  if (prev?.id === state.id && state.settings.reveal) {
    const before = new Map(prev.games.map(g => [g.id, g.win]));
    const fresh = games.filter(g => g.win != null && before.has(g.id) && before.get(g.id) == null);
    if (fresh.length === 1) reveal(fresh[0]);
  }
  scroll();
}

function reveal(g) {
  const x = BT.gameX(g), box = $('reveal');
  clearTimeout(revealTimer);
  box.className = 'on' + (x != null && x >= state.settings.bigX ? ' big' : '');
  $('r-name').textContent = g.name;
  $('r-x').textContent = BT.mult(x);
  shown['r-win'] = 0;
  roll($('r-win'), g.win, n => BT.money(n, state), 1400);
  revealTimer = setTimeout(() => box.classList.remove('on'), 4200);
}

// auto: follow the current bonus while opening, otherwise scroll a long list.
// always: keep scrolling in both phases. follow: never scroll by itself.
function scroll() {
  const list = $('list'), view = $('viewport').clientHeight, { scroll: mode, speed } = state.settings;
  const max = Math.max(0, list.offsetHeight - view);
  const row = state.phase === 'open' && rows.get(state.current);
  const drift = max > 0 && (mode === 'always' || (mode === 'auto' && !row));
  const key = drift ? `${max}|${speed}` : '';
  if (drift && key === scrollKey) return;   // already moving, do not restart on every edit
  scrollKey = key;
  clearTimeout(scrollTimer);
  const at = () => -new DOMMatrix(getComputedStyle(list).transform).m42;
  const go = (y, ms) => { list.style.transition = ms ? `transform ${ms}ms linear` : ''; list.style.transform = `translateY(${-y}px)`; };
  if (!drift) {
    if (!row) return go(0);
    // Centre the current bonus, but always start on a whole row.
    const h = row.offsetHeight, above = Math.max(0, Math.floor((view / h - 1) / 2));
    const y = Math.max(0, state.games.findIndex(g => g.id === state.current) - above) * h;
    const lastWhole = Math.ceil(max / h) * h;
    go(Math.min(y, lastWhole));
    if (!placed) { list.style.transition = 'none'; list.offsetHeight; requestAnimationFrame(() => { list.style.transition = ''; }); placed = true; }
    return;
  }
  const pxPerSecond = speed * 0.4 * parseFloat(getComputedStyle(document.documentElement).fontSize);
  const loop = down => {
    const to = down ? max : 0, ms = Math.abs(to - at()) / pxPerSecond * 1000;
    go(to, ms); scrollTimer = setTimeout(() => loop(!down), ms + 2000);
  };
  go(Math.min(max, Math.max(0, at())), 1);
  scrollTimer = setTimeout(() => loop(true), 1500);
}

const params = new URLSearchParams(location.search);
if (params.has('demo')) {
  // Sample hunt for the front page. Never reads or writes the saved hunt.
  const wins = [88, 412, 36, 12.5, 121.6];
  const play = () => {
    let s = BT.demo(), i = 0;
    const style = params.get('style');
    if (Object.hasOwn(BT.STYLES, style)) s = BT.normalize({ ...s, settings: { ...s.settings, ...BT.pick(style) } });
    state = undefined;
    render(s);
    if (params.has('still')) return;
    const step = () => {
      if (!s.current) return setTimeout(play, 8000);
      const next = structuredClone(s), g = next.games.find(g => g.id === next.current);
      g.win = wins[i++ % wins.length];
      next.current = BT.nextUnopened(next, g.id);
      render(s = next);
      setTimeout(step, 7500);
    };
    setTimeout(step, 4000);
  };
  play();
} else {
  // The tracker's preview shows a sample hunt until there is a real one.
  const sample = BT.demo();
  const show = s => render(params.has('preview') && !s.games.length ? { ...sample, settings: s.settings } : s);
  show(BT.load());
  BT.subscribe(show);
}
addEventListener('resize', scroll);
