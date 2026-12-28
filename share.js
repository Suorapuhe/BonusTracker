/* Results as an image, as text and as a Discord post. Only sendDiscord() uses the network. */
const Share = (() => {
  const HOOK = 'bonustracker.webhook';
  const HOOK_RE = /^https:\/\/(?:(?:ptb|canary)\.)?discord(?:app)?\.com\/api\/(?:v\d+\/)?webhooks\/\d+\/[\w-]+$/;
  const FONT = 'Bahnschrift, "Roboto Condensed", "Arial Narrow", Arial, sans-serif';
  const light = h => { const [r, g, b] = [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)); return r * .299 + g * .587 + b * .114 > 150; };

  const summary = s => {
    const st = BT.stats(s);
    return [['Start', BT.money(s.start, s)], ['Winnings', BT.money(st.won, s)], ['Percent', BT.pct(st.percent)], ['Average', BT.mult(st.avgX)]];
  };
  const line = (g, i, s) => `${i + 1}. ${g.name}${g.super ? ' (super)' : ''}: ${BT.money(g.bet, s)} → ${g.win == null ? 'not opened' : `${BT.money(g.win, s)} (${BT.mult(BT.gameX(g))})`}`;
  const bestLine = s => { const b = BT.stats(s).best; return b && `${b.name}, ${BT.money(b.win, s)} (${BT.mult(BT.gameX(b))})`; };

  function text(s) {
    const best = bestLine(s);
    return [s.title, '', ...summary(s).map(([k, v]) => `${k}: ${v}`), ...(best ? [`Best win: ${best}`] : []), '', ...s.games.map((g, i) => line(g, i, s))].join('\n');
  }

  function image(s) {
    const W = 1000, P = 48, ROW = 46, top = 258, max = 40;
    const games = s.games.slice(0, max), more = s.games.length - games.length;
    const c = document.createElement('canvas');
    c.width = W; c.height = top + games.length * ROW + (more ? ROW : 0) + 40;
    const x = c.getContext('2d'), { accent, bg } = s.settings, st = BT.stats(s);
    const ink = light(bg) ? '#17131f' : '#ffffff';
    const put = (t, px, py, size, color = ink, align = 'left', weight = 400, alpha = 1, width) => {
      x.font = `${weight} ${size}px ${FONT}`; x.fillStyle = color; x.textAlign = align; x.globalAlpha = alpha;
      if (width) { let cut = t; while (cut && x.measureText(t).width > width) { cut = cut.slice(0, -1); t = cut + '…'; } }
      x.fillText(t, px, py); x.globalAlpha = 1;
    };
    x.fillStyle = bg; x.fillRect(0, 0, W, c.height);
    x.fillStyle = accent; x.fillRect(0, 0, W, 10);
    put(s.title, P, 72, 40, ink, 'left', 700, 1, 650);
    put(new Date(s.created).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }), W - P, 72, 24, ink, 'right', 400, .75);
    summary(s).forEach(([k, v], i) => {
      const color = k === 'Percent' && st.percent != null ? (st.percent < 0 ? (light(bg) ? '#b3261e' : '#ff7a70') : (light(bg) ? '#0b7a42' : '#5fe39a')) : k === 'Start' ? ink : accent;
      put(k, P + i * 236, 126, 22, ink, 'left', 400, .75); put(v, P + i * 236, 166, 36, color, 'left', 700, 1, 222);
    });
    put('Game', P, top - 20, 20, ink, 'left', 400, .75);
    [['Bet', 640], ['Win', 830], ['X', W - P]].forEach(([t, px]) => put(t, px, top - 20, 20, ink, 'right', 400, .75));
    games.forEach((g, i) => {
      const y = top + i * ROW, isBest = st.best?.id === g.id, col = isBest ? (light(accent) ? '#17131f' : '#ffffff') : ink;
      if (isBest) { x.fillStyle = accent; x.fillRect(P - 14, y, W - 2 * P + 28, ROW); }
      else { x.globalAlpha = .12; x.fillStyle = ink; x.fillRect(P, y, W - 2 * P, 1); x.globalAlpha = 1; }
      put(`${i + 1}. ${g.name}${g.super ? ' (super)' : ''}`, P, y + 32, 25, col, 'left', 600, 1, 470);
      put(BT.money(g.bet, s), 640, y + 32, 25, col, 'right');
      put(g.win == null ? '—' : BT.money(g.win, s), 830, y + 32, 25, isBest ? col : accent, 'right', 700);
      put(BT.mult(BT.gameX(g)), W - P, y + 32, 25, col, 'right');
    });
    if (more) put(`and ${more} more`, P, top + games.length * ROW + 32, 22, ink, 'left', 400, .75);
    return new Promise((ok, no) => c.toBlob(b => (b ? ok(b) : no(new Error('No image'))), 'image/png'));
  }

  const getHook = () => localStorage.getItem(HOOK) || '';
  function setHook(url) {
    url = url.trim();
    if (url && !HOOK_RE.test(url)) return false;
    if (url) localStorage.setItem(HOOK, url); else localStorage.removeItem(HOOK);
    return true;
  }

  async function sendDiscord(s) {
    const url = getHook();
    if (!HOOK_RE.test(url)) throw new Error('Add your Discord webhook address first.');
    const best = bestLine(s);
    const embed = {
      title: s.title || 'Bonus hunt', color: parseInt(s.settings.accent.slice(1), 16),
      fields: [...summary(s).map(([name, value]) => ({ name, value, inline: true })), ...(best ? [{ name: 'Best win', value: best }] : [])],
      image: { url: 'attachment://hunt.png' }
    };
    const body = new FormData();
    body.append('payload_json', JSON.stringify({ embeds: [embed], allowed_mentions: { parse: [] } }));
    body.append('files[0]', await image(s), 'hunt.png');
    let res;
    try { res = await fetch(url, { method: 'POST', body }); } catch { throw new Error('Could not reach Discord. Check your connection.'); }
    if (res.status === 401 || res.status === 404) throw new Error('Discord did not accept the webhook. It may have been deleted.');
    if (res.status === 429) throw new Error('Discord is limiting posts. Try again in a moment.');
    if (!res.ok) throw new Error(`Discord returned an error (${res.status}).`);
  }
  return { text, image, getHook, setHook, sendDiscord };
})();
