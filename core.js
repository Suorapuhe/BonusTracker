/* Shared state + maths for the control panel and the overlay.
   Everything lives in this browser's localStorage. Nothing is sent anywhere. */
const BT = (() => {
  const KEY = 'bonustracker.v1';
  const channel = 'BroadcastChannel' in window ? new BroadcastChannel(KEY) : null;
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

  // Overlay styles. Picking one also sets its colours, which can then be changed.
  const STYLES = {
    clean: { name: 'Clean', accent: '#8ecbff', bg: '#0f141c', opacity: 95 },
    mono: { name: 'Mono', accent: '#ffffff', bg: '#000000', opacity: 92 },
    neon: { name: 'Neon', accent: '#ff5fd2', bg: '#0a0714', opacity: 92 },
    classic: { name: 'Classic', accent: '#f4cf5c', bg: '#0b0708', opacity: 97 },
    emerald: { name: 'Emerald', accent: '#e6c67c', bg: '#052019', opacity: 98 },
    broadcast: { name: 'Broadcast', accent: '#35d6ff', bg: '#0a1a33', opacity: 100 },
    light: { name: 'Light', accent: '#0a5bd6', bg: '#fbfcfe', opacity: 98 },
    floating: { name: 'Floating', accent: '#7df0c0', bg: '#05070a', opacity: 0 }
  };

  const pick = style => { const { accent, bg, opacity } = STYLES[style]; return { style, accent, bg, opacity }; };

  const defaults = () => ({
    id: uid(), created: Date.now(), title: 'Bonus hunt', start: 0, phase: 'collect', current: null, games: [],
    settings: { currency: '€', ...pick('clean'), bigX: 100, reveal: true, scroll: 'auto', speed: 4 }
  });

  const num = (v, fallback = 0) => (typeof v === 'number' && isFinite(v) && v >= 0 ? v : fallback);
  const hex = (v, fallback) => (/^#[0-9a-f]{6}$/i.test(v) ? v : fallback);

  // Accepts anything (old data, imported files) and returns a valid state.
  function normalize(raw) {
    const d = defaults();
    if (!raw || typeof raw !== 'object') return d;
    const s = { ...(raw.settings || {}) };
    if (!Object.hasOwn(STYLES, s.style)) { Object.assign(s, pick('clean')); }
    const seen = new Set();
    const games = (Array.isArray(raw.games) ? raw.games : []).filter(g => g && typeof g === 'object').map(g => {
      let id = String(g.id || uid());
      if (seen.has(id)) id = uid();
      seen.add(id);
      return {
        id, name: String(g.name || 'Unnamed').slice(0, 80), bet: num(g.bet),
        win: g.win == null ? null : num(g.win, null), super: !!g.super
      };
    });
    return {
      id: String(raw.id || d.id), created: num(raw.created, d.created),
      title: String(raw.title ?? d.title).slice(0, 60), start: num(raw.start),
      phase: raw.phase === 'open' ? 'open' : 'collect',
      current: games.some(g => g.id === raw.current) ? raw.current : null,
      games,
      settings: {
        currency: String(s.currency || d.settings.currency).slice(0, 4),
        style: s.style, accent: hex(s.accent, d.settings.accent), bg: hex(s.bg, d.settings.bg),
        opacity: Math.min(100, num(s.opacity, d.settings.opacity)),
        bigX: num(s.bigX, d.settings.bigX), reveal: s.reveal !== false,
        scroll: ['auto', 'always', 'follow'].includes(s.scroll) ? s.scroll : d.settings.scroll,
        speed: Math.min(10, Math.max(1, num(s.speed, d.settings.speed)))
      }
    };
  }

  function load() {
    try { return normalize(JSON.parse(localStorage.getItem(KEY))); } catch { return defaults(); }
  }
  function save(state) {
    localStorage.setItem(KEY, JSON.stringify(state));
    if (channel) channel.postMessage('changed');
  }
  // Saved hunts, newest first. The hunt in progress is copied here when another one opens.
  const HUNTS = 'bonustracker.hunts';
  function hunts() {
    try { const list = JSON.parse(localStorage.getItem(HUNTS)); return Array.isArray(list) ? list.map(normalize) : []; } catch { return []; }
  }
  const setHunts = list => localStorage.setItem(HUNTS, JSON.stringify(list.sort((a, b) => b.created - a.created)));
  function archive(state) {
    if (state.games.length) setHunts([state, ...hunts().filter(h => h.id !== state.id)]);
  }
  const forget = id => setHunts(hunts().filter(h => h.id !== id));

  // Three routes (channel, storage event, slow poll) so OBS never misses a change.
  function subscribe(fn) {
    let last = localStorage.getItem(KEY);
    const check = () => {
      const now = localStorage.getItem(KEY);
      if (now !== last) { last = now; fn(load()); }
    };
    if (channel) channel.addEventListener('message', check);
    window.addEventListener('storage', check);
    setInterval(check, 1000);
  }

  // "1 234,50 €", "1,234.50" and "0.8" all work. Returns null when not a number.
  function parse(text) {
    let t = String(text).replace(/[^\d.,-]/g, '');
    if (!/\d/.test(t)) return null;
    const dec = Math.max(t.lastIndexOf(','), t.lastIndexOf('.'));
    if (dec >= 0) {
      const sep = t[dec];
      const other = sep === ',' ? '.' : ',';
      const repeated = t.split(sep).length > 2;
      const thousands = repeated || (sep === ',' && !t.includes(other) && /^[1-9]\d{0,2},\d{3}$/.test(t));
      t = thousands ? t.replace(/[.,]/g, '')
        : t.slice(0, dec).replace(/[.,]/g, '') + '.' + t.slice(dec + 1);
    }
    const n = Number(t);
    return isFinite(n) && n >= 0 ? Math.round(n * 100) / 100 : null;
  }

  function stats(state) {
    const { games, start } = state;
    const opened = games.filter(g => g.win != null);
    const left = games.filter(g => g.win == null);
    const sum = (list, f) => list.reduce((a, g) => a + f(g), 0);
    const x = g => (g.bet > 0 ? g.win / g.bet : 0);
    const won = sum(opened, g => g.win);
    const leftBets = sum(left, g => g.bet);
    const rated = opened.filter(g => g.bet > 0);
    return {
      count: games.length, opened: opened.length, left: left.length, won,
      profit: won - start,
      percent: start > 0 && opened.length ? (won / start - 1) * 100 : null,
      avgX: rated.length ? sum(rated, x) / rated.length : null,
      needX: leftBets > 0 && start > 0 ? Math.max(0, start - won) / leftBets : null,
      best: opened.reduce((b, g) => (g.win > 0 && (!b || g.win > b.win) ? g : b), null),
      done: games.length > 0 && !left.length
    };
  }

  const nf = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const money = (n, s) => nf.format(n) + ' ' + s.settings.currency;
  const signed = (n, s) => (n < 0 ? '−' : '+') + money(Math.abs(n), s);
  const mult = n => (n == null ? '—' : (n >= 100 ? Math.round(n).toLocaleString('en-US') : n.toFixed(1)) + 'x');
  const pct = n => (n == null ? '—' : (n < 0 ? '−' : '+') + nf.format(Math.abs(n)) + '%');
  const gameX = g => (g.win != null && g.bet > 0 ? g.win / g.bet : null);

  function nextUnopened(state, afterId) {
    const i = state.games.findIndex(g => g.id === afterId);
    const order = [...state.games.slice(i + 1), ...state.games.slice(0, i + 1)];
    return order.find(g => g.win == null)?.id ?? null;
  }

  function demo() {
    const g = (name, bet, win, sup) => ({ id: uid(), name, bet, win, super: !!sup });
    const games = [
      g('Sweet Bonanza 1000', .8, 61.2), g('Dog House MW 1000', .8, 104.4), g('Throne of Gold', .8, 50.24),
      g('Book of Power', .8, 45.6, 1), g('Wanted', .8, 292.72), g('Gates of Olympus', 1, null),
      g('Le Bandit', .8, null, 1), g('Mental', .6, null), g('Big Bass Splash', 1, null), g('Razor Shark', .8, null)
    ];
    return normalize({ ...defaults(), title: 'Friday bonus hunt', start: 950, phase: 'open', games, current: games[5].id });
  }

  return { STYLES, pick, hunts, archive, forget, load, save, subscribe, normalize, defaults, parse, stats, money, signed, mult, pct, gameX, nextUnopened, demo, uid };
})();
