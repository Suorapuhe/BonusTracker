const $ = id => document.getElementById(id);
const bars = new Map(), rows = new Map(), shown = {};
let state, revealTimer, scrollTimer, scrollKey = '';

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
  li.innerHTML = '<div class="name"><small></small><span></span><em>S</em></div><div class="bet"></div><div class="win"></div><div class="x"></div>';
  return li;
}

function theme(s) {
  const root = document.documentElement;
  const [r, g, b] = channels(s.bg);
  root.style.setProperty('--accent', s.accent);
  root.style.setProperty('--bg', s.bg);
  root.style.setProperty('--card', `rgba(${r},${g},${b},${s.opacity / 100})`);
  root.style.setProperty('--on-accent', isLight(s.accent) ? '#17131f' : '#ffffff');
  root.classList.toggle('light', isLight(s.bg));
}

function needLine(st) {
  const el = $('need');
  el.textContent = '';
  const add = (text, tag) => { const n = document.createElement(tag || 'span'); n.textContent = text; el.append(n); };
  if (!st.count) add('Waiting for the first bonus');
  else if (st.done) add('All bonuses opened');
  else if (st.needX === 0) { add('In profit: '); add(BT.signed(st.profit, state), 'b'); }
  else if (st.needX != null) { add('Break-even needs '); add(BT.mult(st.needX), 'b'); add(' average'); }
}

function render(next) {
  const prev = state;
  state = next;
  const st = BT.stats(state), games = state.games;
  const opening = state.phase === 'open';
  theme(state.settings);

  $('title').textContent = state.title;
  $('progress').textContent = opening ? `${st.opened} / ${st.count} opened` : `${st.count} ${st.count === 1 ? 'bonus' : 'bonuses'}`;
  roll($('start'), state.start, n => BT.money(n, state));
  roll($('won'), st.won, n => BT.money(n, state));
  $('percent').textContent = BT.pct(st.percent);
  $('percent').className = st.percent == null ? '' : st.percent >= 0 ? 'up' : 'down';
  $('avg').textContent = BT.mult(st.avgX);
  needLine(st);

  const isNow = g => opening && g.id === state.current;
  sync(bars, $('chart'), games, () => document.createElement('i'));
  const peak = Math.max(100, ...games.map(g => BT.gameX(g) || 0));
  sync(rows, $('list'), games, makeRow);
  games.forEach((g, i) => {
    const x = BT.gameX(g), bar = bars.get(g.id), row = rows.get(g.id);
    bar.className = [g.win != null && 'opened', st.best?.id === g.id && 'best', isNow(g) && 'now'].filter(Boolean).join(' ');
    bar.style.height = x == null ? '' : 12 + 88 * Math.log1p(x) / Math.log1p(peak) + '%';
    row.className = isNow(g) ? 'now' : '';
    row.querySelector('small').textContent = i + 1;
    row.querySelector('.name span').textContent = g.name;
    row.querySelector('em').hidden = !g.super;
    row.querySelector('em').style.display = g.super ? '' : 'none';
    row.querySelector('.bet').textContent = BT.money(g.bet, state);
    row.querySelector('.win').textContent = g.win == null ? '' : BT.money(g.win, state);
    row.querySelector('.x').textContent = x == null ? '' : BT.mult(x);
  });

  const best = $('best');
  best.textContent = '';
  if (st.best) {
    const a = document.createElement('span'), b = document.createElement('b');
    a.textContent = 'Best win: ' + st.best.name;
    b.textContent = `${BT.money(st.best.win, state)}  ${BT.mult(BT.gameX(st.best))}`;
    best.append(a, b);
  }

  // Only celebrate a single freshly entered win, never a page load or an import.
  if (prev && state.settings.reveal) {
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
  if (!drift) return go(row ? Math.min(max, Math.max(0, row.offsetTop - list.offsetTop - view / 2 + row.offsetHeight / 2)) : 0);
  const pxPerSecond = speed * 0.4 * parseFloat(getComputedStyle(document.documentElement).fontSize);
  const loop = down => {
    const to = down ? max : 0, ms = Math.abs(to - at()) / pxPerSecond * 1000;
    go(to, ms); scrollTimer = setTimeout(() => loop(!down), ms + 2000);
  };
  go(Math.min(max, Math.max(0, at())), 1);
  scrollTimer = setTimeout(() => loop(true), 1500);
}

if (new URLSearchParams(location.search).has('demo')) {
  // Sample hunt for the front page. Never reads or writes the saved hunt.
  const wins = [88, 412, 36, 12.5, 121.6];
  const play = () => {
    let s = BT.demo(), i = 0;
    state = undefined;
    render(s);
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
  render(BT.load());
  BT.subscribe(render);
}
addEventListener('resize', scroll);
