/* Results as an image, as text and as a Discord post. Only sendDiscord() uses the network. */
const Share = (() => {
  const HOOK = 'bonustracker.webhook';
  const HOOK_RE = /^https:\/\/(?:(?:ptb|canary)\.)?discord(?:app)?\.com\/api\/(?:v\d+\/)?webhooks\/\d+\/[\w-]+$/;
  const FONT = '"Barlow Condensed", Bahnschrift, "Arial Narrow", Arial, sans-serif';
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

  async function image(s) {
    await Promise.all([500, 600, 700].map(w => document.fonts.load(`${w} 20px "Barlow Condensed"`))).catch(() => {});
    const W = 1000, P = 56, ROW = 48, top = 330, max = 40;
    const games = s.games.slice(0, max), more = s.games.length - games.length;
    const st = BT.stats(s), c = document.createElement('canvas');
    c.width = W; c.height = top + (games.length + (more ? 1 : 0)) * ROW + 44;
    const x = c.getContext('2d'), { accent, bg, bigX } = s.settings, pale = light(bg);
    const ink = pale ? '#12161d' : '#ffffff', soft = .68;
    const money = ['classic', 'emerald'].includes(s.settings.style) ? accent : ink;
    const put = (t, px, py, size, { color = ink, align = 'left', weight = 500, alpha = 1, width } = {}) => {
      x.font = `${weight} ${size}px ${FONT}`; x.fillStyle = color; x.textAlign = align; x.globalAlpha = alpha;
      if (width) { let cut = t; while (cut && x.measureText(t).width > width) { cut = cut.slice(0, -1); t = cut + '…'; } }
      x.fillText(t, px, py); x.globalAlpha = 1;
      return x.measureText(t).width;
    };
    const hexMix = (p, q, t) => '#' + [1, 3, 5].map(i => Math.round(parseInt(p.slice(i, i + 2), 16) * (1 - t) + parseInt(q.slice(i, i + 2), 16) * t).toString(16).padStart(2, '0')).join('');
    const style = s.settings.style, fill = x.createLinearGradient(0, 0, W * .35, 620);
    fill.addColorStop(0, style === 'mono' ? bg : hexMix(bg, style === 'classic' ? '#a01526' : style === 'emerald' ? '#16805c' : accent, pale ? .07 : style === 'classic' || style === 'emerald' ? .42 : .17));
    fill.addColorStop(1, bg);
    x.fillStyle = fill; x.fillRect(0, 0, W, c.height);
    const frame = { classic: '#b81d2b', neon: accent, emerald: accent }[style];
    if (frame) { const lw = style === 'emerald' ? 2 : 6, o = style === 'emerald' ? 14 : 3; x.strokeStyle = frame; x.lineWidth = lw; x.strokeRect(o, o, W - 2 * o, c.height - 2 * o); }
    put(s.title, P, 74, 34, { weight: 600, width: 620 });
    put(new Date(s.created).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }), W - P, 74, 26, { align: 'right', alpha: soft });
    put('Winnings', P, 128, 24, { alpha: soft });
    const w = put(BT.money(st.won, s), P, 200, 80, { weight: 700, color: money });
    if (st.percent != null) put(BT.pct(st.percent), P + w + 28, 200, 42, { weight: 600, color: st.percent < 0 ? (pale ? '#b3261e' : '#ff8579') : (pale ? '#0b7a42' : '#63dba0') });
    [['Start', BT.money(s.start, s), 130], ['Average', BT.mult(st.avgX), 0]].forEach(([k, v, dx]) => {
      put(k, W - P - dx, 160, 24, { align: 'right', alpha: soft }); put(v, W - P - dx, 200, 36, { align: 'right', weight: 600 });
    });
    x.globalAlpha = .14; x.fillStyle = ink; x.fillRect(P, 248, W - 2 * P, 1); x.globalAlpha = 1;
    put('Game', P, 294, 24, { alpha: soft });
    [['Bet', 640], ['Win', 820], ['X', W - P]].forEach(([t, px]) => put(t, px, 294, 24, { align: 'right', alpha: soft }));
    games.forEach((g, i) => {
      const y = top + i * ROW + 20, gx = BT.gameX(g);
      put(String(i + 1), P, y, 24, { alpha: soft });
      const n = put(g.name, P + 42, y, 31, { weight: 600, width: 340 });
      const tag = [st.best?.id === g.id && 'Best win', g.super && 'Super'].filter(Boolean).join(', ');
      if (tag) put(tag, P + 42 + n + 14, y, 23, { color: accent });
      put(BT.money(g.bet, s), 640, y, 29, { align: 'right', alpha: soft });
      put(g.win == null ? '—' : BT.money(g.win, s), 820, y, 31, { align: 'right', weight: 600, color: money });
      put(BT.mult(gx), W - P, y, 29, gx != null && gx >= bigX ? { align: 'right', weight: 600, color: accent } : { align: 'right', alpha: soft });
    });
    if (more) put(`and ${more} more`, P + 42, top + games.length * ROW + 20, 26, { alpha: soft });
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
