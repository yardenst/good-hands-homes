// flixbnb.com/payasyougo: the pay-as-you-go co-host in 45 seconds, a hand-drawn paper-collage film.
// Built on the main site's film engine (../film.js): same paper, ink, music instruments and player.
// Everything is drawn live on a canvas, and the soundtrack is synthesized in the browser,
// scheduled a fraction of a second ahead of the drawing so the two stay in sync.
(function () {
  'use strict';

  const root = document.querySelector('.film');
  if (!root) return;
  const canvas = root.querySelector('canvas');
  const ctx = canvas.getContext('2d');
  const W = 1280, H = 720, DUR = 46, MUSIC_END = 44;

  /* ───────────── Small helpers ───────────── */
  function rng(seed) {
    let a = seed >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function hash() {
    let h = 2166136261;
    for (let i = 0; i < arguments.length; i++) { h ^= (arguments[i] * 2654435761) | 0; h = Math.imul(h, 16777619); }
    return h >>> 0;
  }
  function strHash(s) {
    let h = 2166136261;
    for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
    return h >>> 0;
  }
  const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
  const lerp = (a, b, x) => a + (b - a) * x;
  const P = (t, start, dur) => clamp((t - start) / dur);
  const easeOut = x => 1 - Math.pow(1 - x, 3);
  const easeIn = x => x * x * x;
  const easeInOut = x => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
  const easeOutBack = x => { const c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2); };
  const pop = (t, start, dur = 0.32) => (t < start ? 0 : easeOutBack(clamp((t - start) / dur)));

  const HAND = (w, s) => `${w} ${s}px Kalam, "Comic Sans MS", cursive`;
  const SANS = (w, s) => `${w} ${s}px "Schibsted Grotesk", system-ui, sans-serif`;

  const tr = k => (window.FLX_T && window.FLX_T[k]) || k;
  const C = {
    paper: '#F6F5F2', navy: '#1D2124', ink: '#1D2124', soft: '#5B6166',
    aegean: '#9E2B1E', aegeanPale: '#F6DDD7',
    green: '#9E2B1E', greenLight: '#F0782F', greenPale: '#F7E4DF',
    pink: '#E2571B', pinkPale: '#FCE3D3',
    yellow: '#FCF1A0', yellowDark: '#E6D27A',
    kraft: '#D9C29B', kraftDark: '#BFA67C',
    white: '#FFFFFF', skin: '#FFF4E6', orange: '#F4A259'
  };

  /* ───────────── The timeline (shared by the drawing and the soundtrack) ───────────── */
  // 1. Quiet times cost nothing   2. Improve the place, pay less   3. Big trouble: as many people as it
  // takes, never more than €15   4. The end card
  const NOTIFS = []; // the building's windows stay dark: an empty low season
  const T = {
    cal: 0.6, nob: 1.7, bill: 3.0, tear: 5.2, rcIn: 5.9, q: [6.5, 6.9], qTotal: 7.2, zero: 7.7,
    cover1: 10.0,
    m1: [10.9, 11.3, 11.7, 12.1, 12.5], m1Total: 12.9, fixIn: 13.2, fix: [13.7, 14.4, 15.1],
    m2In: 15.6, m2: [16.1, 16.5], m2Total: 16.9, arrow: 17.4, smaller: 17.6,
    cover2: 20.4,
    clock: 20.9, trouble: [21.2, 21.7, 22.2], many: 23.0, crew: [23.6, 24.2, 24.8, 25.4], back: [25.9, 26.05, 26.2],
    fixed: 26.8, thanks: 27.2,
    cover3: 28.4, capIn: 28.6, capLines: [29.3, 29.9, 30.5], cap: 31.3,
    cover4: 35.0,
    tags: [35.5, 35.9, 36.3], human: 36.6,
    pay: Array.from({ length: 13 }, (_, i) => 37.3 + i * 0.09),
    end: 38.7, logo: 39.2, url: 39.6, button: 40.1, circle: 40.7
  };
  const SHAKES = [T.zero, T.cap, T.end];

  const QUIET = [
    { text: 'No reservations', amt: 0 },
    { text: 'Co-host on standby', amt: 0 }
  ].map((l, i) => Object.assign(l, { t: T.q[i] }));
  const MONTH1 = [
    { text: '“What\'s the Wi-Fi password?”', kind: 'Question', amt: 0.5 },
    { text: '“Can I get new towels?”', kind: 'Request', amt: 1 },
    { text: '“How does the heater work?”', kind: 'Question', amt: 0.5 },
    { text: '“The Wi-Fi is down again.”', kind: 'Complaint', amt: 3 },
    { text: '“Can we get more towels?”', kind: 'Request', amt: 1 }
  ].map((l, i) => Object.assign(l, { t: T.m1[i] }));
  const FIXES = ['New Wi-Fi router', 'Towels in every room', 'A house guide'];
  const MONTH2 = [
    { text: '“What time is check-out?”', kind: 'Question', amt: 0.5 },
    { text: '“Can we check in late?”', kind: 'Request', amt: 1 }
  ].map((l, i) => Object.assign(l, { t: T.m2[i] }));
  const TROUBLE = [
    { t: T.trouble[0], x: 340, y: 178, rot: -0.05, text: 'Water everywhere!!', c: 'pink' },
    { t: T.trouble[1], x: 560, y: 262, rot: 0.05, text: 'Fix it NOW!', c: 'pink' },
    { t: T.trouble[2], x: 420, y: 340, rot: -0.03, text: "I'm leaving 1 star!", c: 'pink' }
  ];
  const CREW = [
    { x: 600, label: 'Calls the plumber' },
    { x: 770, label: 'Calms the guest' },
    { x: 940, label: 'Talks to Airbnb' },
    { x: 1110, label: 'Finds a backup flat' }
  ];
  const CAPL = [
    { text: '“Water everywhere!”', kind: 'Complaint', amt: 10 },
    { text: '“Where do we sleep tonight?”', kind: 'Complaint', amt: 6 },
    { text: '“The floor is still wet.”', kind: 'Complaint', amt: 4 }
  ].map((l, i) => Object.assign(l, { t: T.capLines[i] }));
  const eur = v => '€' + (Number.isInteger(v) ? v : v.toFixed(2));
  const sumAt = (lines, t) => lines.reduce((s, l) => s + (t >= l.t + 0.12 ? l.amt : 0), 0);

  /* ───────────── Paper ───────────── */
  let PAPER, NAVY, grainPat, BOIL = 0;

  function makePaper(base, seed, o) {
    const c = document.createElement('canvas');
    c.width = W; c.height = H;
    const g = c.getContext('2d');
    g.fillStyle = base; g.fillRect(0, 0, W, H);
    const img = g.getImageData(0, 0, W, H), d = img.data, r = rng(seed);
    for (let i = 0; i < d.length; i += 4) { const n = (r() - 0.5) * o.grain; d[i] += n; d[i + 1] += n; d[i + 2] += n; }
    g.putImageData(img, 0, 0);
    g.lineWidth = 1; g.strokeStyle = o.fibre || 'rgba(0,0,0,0.05)';
    for (let i = 0; i < 260; i++) {
      const x = r() * W, y = r() * H, a = r() * Math.PI * 2, l = 6 + r() * 18;
      g.beginPath(); g.moveTo(x, y);
      g.quadraticCurveTo(x + Math.cos(a) * l * 0.5 + (r() - 0.5) * 6, y + Math.sin(a) * l * 0.5 + (r() - 0.5) * 6, x + Math.cos(a) * l, y + Math.sin(a) * l);
      g.stroke();
    }
    if (o.grid) {
      g.strokeStyle = o.grid;
      for (let x = 40; x < W; x += 40) { g.beginPath(); g.moveTo(x + 0.5, 0); g.lineTo(x + 0.5, H); g.stroke(); }
      for (let y = 40; y < H; y += 40) { g.beginPath(); g.moveTo(0, y + 0.5); g.lineTo(W, y + 0.5); g.stroke(); }
    }
    const v = g.createRadialGradient(W / 2, H / 2, H * 0.35, W / 2, H / 2, H * 0.95);
    v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, o.vignette || 'rgba(20,20,30,0.14)');
    g.fillStyle = v; g.fillRect(0, 0, W, H);
    return c;
  }

  function makeTextures() {
    PAPER = makePaper(C.paper, 11, { grid: 'rgba(29,33,36,0.06)', grain: 12 });
    NAVY = makePaper(C.navy, 12, { grain: 10, fibre: 'rgba(255,255,255,0.035)', vignette: 'rgba(0,0,0,0.32)' });
    const grain = document.createElement('canvas');
    grain.width = grain.height = 160;
    const g = grain.getContext('2d'), img = g.createImageData(160, 160), r = rng(9);
    for (let i = 0; i < img.data.length; i += 4) {
      const v = r() < 0.5 ? 0 : 255;
      img.data[i] = img.data[i + 1] = img.data[i + 2] = v;
      img.data[i + 3] = Math.floor(r() * 26);
    }
    g.putImageData(img, 0, 0);
    grainPat = ctx.createPattern(grain, 'repeat');
  }

  /* ───────────── Shapes ───────────── */
  const rect = (w, h) => [[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]];
  function roundPoly(w, h, rad, n = 5) {
    const pts = [];
    const corners = [[w / 2 - rad, -h / 2 + rad, -Math.PI / 2], [w / 2 - rad, h / 2 - rad, 0], [-w / 2 + rad, h / 2 - rad, Math.PI / 2], [-w / 2 + rad, -h / 2 + rad, Math.PI]];
    for (const [cx, cy, a0] of corners) for (let i = 0; i <= n; i++) { const a = a0 + (i / n) * Math.PI / 2; pts.push([cx + Math.cos(a) * rad, cy + Math.sin(a) * rad]); }
    return pts;
  }
  function ellPoly(rx, ry, n = 44) {
    const pts = [];
    for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2; pts.push([Math.cos(a) * rx, Math.sin(a) * ry]); }
    return pts;
  }
  // A hand-drawn loop: starts anywhere and overshoots a little, like a pen circling something
  function ellPts(cx, cy, rx, ry, seed, over = 0.12, n = 40) {
    const r = rng(seed), a0 = r() * Math.PI * 2, pts = [];
    for (let i = 0; i <= n * (1 + over); i++) {
      const a = a0 + (i / n) * Math.PI * 2, k = 1 + (r() - 0.5) * 0.06;
      pts.push([cx + Math.cos(a) * rx * k, cy + Math.sin(a) * ry * k]);
    }
    return pts;
  }
  function arcPts(cx, cy, r, a1, a2, n = 16) {
    const pts = [];
    for (let i = 0; i <= n; i++) { const a = lerp(a1, a2, i / n); pts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]); }
    return pts;
  }
  // Torn paper: every edge gets small random nicks
  function tornPoly(base, seed, rough = 1.6, step = 12) {
    const r = rng(seed), pts = [], n = base.length;
    for (let i = 0; i < n; i++) {
      const a = base[i], b = base[(i + 1) % n];
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, k = Math.max(2, Math.round(len / step));
      const nx = -(b[1] - a[1]) / len, ny = (b[0] - a[0]) / len;
      for (let j = 0; j < k; j++) { const u = j / k, off = (r() - 0.5) * rough * 2; pts.push([lerp(a[0], b[0], u) + nx * off, lerp(a[1], b[1], u) + ny * off]); }
    }
    return pts;
  }
  const grow = (pts, d) => pts.map(([x, y]) => { const l = Math.hypot(x, y) || 1; return [x + (x / l) * d, y + (y / l) * d]; });
  const memoMap = new Map();
  function memo(key, make) { let v = memoMap.get(key); if (!v) { v = make(); memoMap.set(key, v); } return v; }
  const shapeOf = (key, base, rough, step) => memo(key, () => tornPoly(base(), strHash(key), rough, step));
  function poly(pts) {
    ctx.beginPath(); ctx.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
    ctx.closePath();
  }
  function roundRectPath(x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
  }

  /* ───────────── Drawing materials ───────────── */
  // A pen line that "boils" (redraws with a new wobble 8 times a second), drawn up to p (0..1)
  function ink(pts, o = {}) {
    const p = o.p === undefined ? 1 : o.p;
    if (p <= 0 || pts.length < 2) return;
    const r = rng(hash(o.seed || 1, BOIL)), j = o.jitter === undefined ? 1.1 : o.jitter, step = o.step || 9;
    const dense = [], n = pts.length, segs = o.closed ? n : n - 1;
    for (let i = 0; i < segs; i++) {
      const a = pts[i], b = pts[(i + 1) % n], k = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / step));
      for (let s = 0; s < k; s++) dense.push([lerp(a[0], b[0], s / k) + (r() - 0.5) * j * 2, lerp(a[1], b[1], s / k) + (r() - 0.5) * j * 2]);
    }
    const last = o.closed ? pts[0] : pts[n - 1];
    dense.push([last[0] + (r() - 0.5) * j * 2, last[1] + (r() - 0.5) * j * 2]);
    let total = 0; const L = [0];
    for (let i = 1; i < dense.length; i++) { total += Math.hypot(dense[i][0] - dense[i - 1][0], dense[i][1] - dense[i - 1][1]); L.push(total); }
    const lim = total * clamp(p);
    ctx.save();
    if (o.alpha !== undefined) ctx.globalAlpha *= o.alpha;
    ctx.strokeStyle = o.color || C.ink; ctx.lineWidth = o.width || 3; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.beginPath(); ctx.moveTo(dense[0][0], dense[0][1]);
    for (let i = 1; i < dense.length; i++) {
      if (L[i] <= lim) ctx.lineTo(dense[i][0], dense[i][1]);
      else { const u = (lim - L[i - 1]) / ((L[i] - L[i - 1]) || 1); ctx.lineTo(lerp(dense[i - 1][0], dense[i][0], u), lerp(dense[i - 1][1], dense[i][1], u)); break; }
    }
    ctx.stroke(); ctx.restore();
  }
  // A cut-out piece of paper, centred on the current origin, with a cast shadow and paper grain
  function piece(key, base, fill, o = {}) {
    const rough = o.rough === undefined ? 1.6 : o.rough;
    const inner = shapeOf(key, base, rough, o.step || 12);
    const outer = o.edge ? memo(key + '|edge', () => tornPoly(grow(base(), o.edgeW || 4), strHash(key) + 7, rough + 1.2, 10)) : null;
    const jr = rng(hash(strHash(key), BOIL)), jit = o.still ? 0 : 1.1;
    ctx.save();
    ctx.translate((jr() - 0.5) * jit, (jr() - 0.5) * jit);
    if (o.shadow !== false) {
      ctx.save(); ctx.translate(o.sx === undefined ? 3 : o.sx, o.sy === undefined ? 5 : o.sy);
      poly(outer || inner); ctx.fillStyle = `rgba(10,18,34,${o.shadowA === undefined ? 0.2 : o.shadowA})`; ctx.fill();
      ctx.restore();
    }
    if (outer) { poly(outer); ctx.fillStyle = o.edge; ctx.fill(); }
    poly(inner); ctx.fillStyle = fill; ctx.fill();
    if (o.grain !== false) { ctx.fillStyle = grainPat; ctx.fill(); }
    ctx.restore();
  }
  function tape(x, y, w, rot, seed) {
    const r = rng(seed), h = 26;
    ctx.save(); ctx.translate(x, y); ctx.rotate(rot);
    ctx.beginPath(); ctx.moveTo(-w / 2, -h / 2); ctx.lineTo(w / 2, -h / 2);
    for (let i = 1; i <= 5; i++) ctx.lineTo(w / 2 - (i % 2 ? 4 : 0) - r() * 2, -h / 2 + (h * i) / 5);
    ctx.lineTo(-w / 2, h / 2);
    for (let i = 4; i >= 0; i--) ctx.lineTo(-w / 2 + (i % 2 ? 4 : 0) + r() * 2, -h / 2 + (h * i) / 5);
    ctx.closePath();
    ctx.fillStyle = 'rgba(250,244,218,0.72)'; ctx.fill();
    ctx.strokeStyle = 'rgba(120,100,60,0.12)'; ctx.lineWidth = 1; ctx.stroke();
    ctx.restore();
  }
  // Sets a sans font at `size`, or smaller if `text` would be wider than `max` (translations run longer)
  function fitFont(text, weight, size, max) {
    ctx.font = SANS(weight, size);
    const w = ctx.measureText(text).width;
    if (w > max) ctx.font = SANS(weight, Math.floor(size * max / w));
  }
  // Handwriting that writes itself on from left to right as p goes 0 → 1.
  // Shrinks to fit: centred text within 1180px, left-aligned text up to the right edge (or o.max).
  function hand(text, x, y, size, color, o = {}) {
    const p = o.p === undefined ? 1 : o.p;
    if (p <= 0) return 0;
    ctx.save();
    const FONT = o.font || HAND;
    ctx.font = FONT(o.weight || 700, size);
    const max = o.max || (o.align === 'center' ? Math.min(1180, 2 * Math.min(x, W - x) - 40) : W - x - 40);
    const mw = ctx.measureText(text).width;
    if (mw > max) { size = Math.floor(size * max / mw); ctx.font = FONT(o.weight || 700, size); } ctx.fillStyle = color; ctx.textBaseline = 'alphabetic'; ctx.textAlign = 'left';
    const w = ctx.measureText(text).width, x0 = o.align === 'center' ? x - w / 2 : o.align === 'right' ? x - w : x;
    if (p < 1) { ctx.beginPath(); ctx.rect(x0 - 12, y - size * 1.3, (w + 24) * p, size * 2); ctx.clip(); }
    ctx.fillText(text, x0, y);
    ctx.restore();
    return w;
  }
  function wrapLines(text, maxW) {
    const words = text.split(' '), lines = [];
    let line = '';
    for (const word of words) {
      const test = line ? line + ' ' + word : word;
      if (ctx.measureText(test).width > maxW && line) { lines.push(line); line = word; } else line = test;
    }
    if (line) lines.push(line);
    return lines;
  }
  function dot(x, y, r, fill) { ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fillStyle = fill; ctx.fill(); }
  function star(x, y, r, seed, color) {
    ink([[x - r, y], [x + r, y]], { color, width: 3, seed });
    ink([[x, y - r], [x, y + r]], { color, width: 3, seed: seed + 1 });
  }
  // Ink specks around a stamp: they fly out on impact and stay put
  function splats(x, y, t, t0, seed, color, count = 16, near = 90) {
    if (t < t0) return;
    const r = rng(seed), e = easeOut(P(t, t0, 0.25));
    for (let i = 0; i < count; i++) {
      const a = r() * Math.PI * 2, d = near + r() * 170, rad = 2 + r() * 6;
      dot(x + Math.cos(a) * d * e, y + Math.sin(a) * d * 0.6 * e, rad, color);
    }
  }
  // Ransom-note letters: each one cut from a different scrap, popping in one by one
  function ransom(word, cx, cy, size, times, t, seed) {
    const r = rng(seed);
    const fonts = [SANS(800, size), `700 ${size}px Georgia, serif`, HAND(700, size * 1.05), SANS(800, size * 0.95)];
    const scraps = [[C.white, C.ink], [C.aegean, C.white], [C.yellow, C.ink], [C.pink, C.white], [C.greenPale, C.green], [C.white, C.aegean]];
    const letters = word.split('').map((ch, i) => {
      const font = fonts[Math.floor(r() * fonts.length)], sc = scraps[(i + Math.floor(r() * 3)) % scraps.length];
      ctx.font = font;
      return { ch, font, bg: sc[0], fg: sc[1], w: ch === ' ' ? size * 0.22 : ctx.measureText(ch).width + size * 0.34, rot: (r() - 0.5) * 0.22, dy: (r() - 0.5) * size * 0.12 };
    });
    const gap = size * 0.06, total = letters.reduce((s, l) => s + l.w, 0) + gap * (letters.length - 1);
    let x = cx - total / 2;
    letters.forEach((l, i) => {
      const s = l.ch === ' ' ? 0 : pop(t, times[i], 0.3);
      if (s > 0) {
        ctx.save(); ctx.translate(x + l.w / 2, cy + l.dy); ctx.rotate(l.rot); ctx.scale(s, s);
        piece('rn' + seed + i + word, () => rect(l.w, size * 1.18), l.bg, { rough: 2.2, shadowA: 0.26 });
        ctx.font = l.font; ctx.fillStyle = l.fg; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText(l.ch, 0, size * 0.06);
        ctx.restore();
      }
      x += l.w + gap;
    });
  }

  /* ───────────── Characters and props ───────────── */
  const SLEEVE_DEFAULT = '#7E2016';
  function host(x, y, s, mood, t, o = {}) {
    if (s <= 0) return;
    ctx.save(); ctx.translate(x, y); ctx.scale(s, s);
    ctx.translate(0, Math.sin(t * 2.2) * 2);

    piece('host-body', () => [[-60, 0], [60, 0], [96, 200], [-96, 200]], o.body || C.aegean, { rough: 2 });
    const SLEEVE = o.sleeve || SLEEVE_DEFAULT;
    ink([[-24, 4], [0, 24], [24, 4]], { color: C.white, width: 4, seed: 62 });

    // left arm (a shade darker than the sweater so it reads): down at the side, or holding a coffee
    if (o.coffee) ink([[-58, 26], [-92, 92], [-48, 106]], { color: SLEEVE, width: 22, seed: 61, jitter: 0.5 });
    else ink([[-58, 26], [-104, 120]], { color: SLEEVE, width: 22, seed: 61, jitter: 0.5 });

    if (o.coffee) {
      ctx.save(); ctx.translate(-30, 96); ctx.rotate(-0.06);
      ink(arcPts(26, 0, 13, -Math.PI / 2, Math.PI / 2), { color: C.white, width: 6, seed: 63 });
      piece('mug', () => [[-24, -26], [24, -26], [20, 26], [-20, 26]], C.white, { rough: 1 });
      ink([[-12, -6], [12, -6]], { color: C.pink, width: 4, seed: 64 });
      for (let i = 0; i < 2; i++) {
        const ph = (t * 0.7 + i * 0.5) % 1;
        const pts = [];
        for (let k = 0; k <= 8; k++) pts.push([-8 + i * 14 + Math.sin(k * 0.9 + t * 3 + i) * 5, -34 - k * 6 - ph * 18]);
        ink(pts, { color: C.soft, width: 2.5, seed: 65 + i, alpha: 0.7 * (1 - ph) });
      }
      ctx.restore();
      dot(-44, 106, 12, C.skin);
    } else dot(-106, 126, 12, C.skin);

    // the head
    ctx.save(); ctx.translate(0, -68);
    piece('host-head', () => ellPoly(58, 60), C.skin, { rough: 1.2 });
    piece('host-hair', () => {
      const pts = [];
      for (let i = 0; i <= 14; i++) { const a = Math.PI + 0.1 + (i / 14) * (Math.PI - 0.2); pts.push([Math.cos(a) * 63, Math.sin(a) * 65 - 2]); }
      for (let i = 0; i <= 8; i++) pts.push([58 - i * (116 / 8), -22 - (i % 2) * 14]);
      return pts;
    }, C.navy, { rough: 2.2, shadow: false });

    const ey = 2, ex = 21;
    if (mood === 'stressed') {
      [-ex, ex].forEach((dx, i) => {
        ctx.beginPath(); ctx.ellipse(dx, ey, 11, 12, 0, 0, Math.PI * 2); ctx.fillStyle = C.white; ctx.fill();
        ink(ellPts(dx, ey, 11, 12, 70 + i, 0.05, 20), { width: 2.5, seed: 72 + i });
        const jr = rng(hash(BOIL, i + 3));
        dot(dx + (jr() - 0.5) * 5, ey + (jr() - 0.5) * 5, 3.6, C.ink);
      });
      ink([[-36, -14], [-11, -24]], { width: 3.5, seed: 74 });
      ink([[36, -14], [11, -24]], { width: 3.5, seed: 75 });
      ink([[-18, 34], [-10, 27], [-2, 34], [6, 27], [14, 34], [20, 28]], { width: 3.5, seed: 76 });
      for (let i = 0; i < 2; i++) {
        const ph = (t * 1.4 + i * 0.5) % 1, sx = i ? -64 : 66, sy = -18 + ph * 40;
        ctx.save(); ctx.globalAlpha = 1 - ph; ctx.translate(sx, sy);
        ctx.beginPath(); ctx.moveTo(0, -12); ctx.quadraticCurveTo(9, 2, 0, 8); ctx.quadraticCurveTo(-9, 2, 0, -12);
        ctx.fillStyle = C.aegeanPale; ctx.fill(); ctx.strokeStyle = C.aegean; ctx.lineWidth = 2; ctx.stroke();
        ctx.restore();
      }
    } else if (mood === 'calm' || mood === 'happy') {
      [-ex, ex].forEach((dx, i) => {
        if (mood === 'calm') ink(arcPts(dx, ey - 4, 9, 0.15 * Math.PI, 0.85 * Math.PI, 8), { width: 3.5, seed: 80 + i });
        else ink(arcPts(dx, ey + 4, 9, 1.15 * Math.PI, 1.85 * Math.PI, 8), { width: 3.5, seed: 80 + i });
      });
      ctx.save(); ctx.globalAlpha = 0.35;
      dot(-34, 22, 9, C.pink); dot(34, 22, 9, C.pink);
      ctx.restore();
      if (mood === 'happy') {
        ctx.beginPath(); ctx.moveTo(-18, 24); ctx.quadraticCurveTo(0, 50, 18, 24); ctx.closePath();
        ctx.fillStyle = C.ink; ctx.fill();
      } else ink(arcPts(0, 16, 16, 0.2 * Math.PI, 0.8 * Math.PI, 10), { width: 3.5, seed: 83 });
    } else {
      dot(-ex, ey, 4, C.ink); dot(ex, ey, 4, C.ink);
      ink([[-10, 28], [10, 28]], { width: 3.5, seed: 85 });
    }
    // a headset: band over the head, ear cups and a little mic
    if (o.headset) {
      ink(arcPts(0, 0, 68, Math.PI * 1.06, Math.PI * 1.94, 16), { color: C.ink, width: 8, seed: 86, jitter: 0.6 });
      ctx.save(); ctx.translate(-64, 6); piece('cup-l', () => ellPoly(13, 21), C.ink, { rough: 0.8, shadow: false }); ctx.restore();
      ctx.save(); ctx.translate(64, 6); piece('cup-r', () => ellPoly(13, 21), C.ink, { rough: 0.8, shadow: false }); ctx.restore();
      ink([[-62, 22], [-50, 44], [-24, 50]], { color: C.ink, width: 4.5, seed: 87 });
      dot(-20, 50, 7, C.ink);
    }
    ctx.restore();

    // right arm, holding the phone up
    if (o.phone) {
      const bz = o.buzz || 0, jr = rng(hash(BOIL * 3 + 1, 9));
      ink([[58, 26], [96, 74], [100, 6]], { color: SLEEVE, width: 22, seed: 66, jitter: 0.5 });
      ctx.save(); ctx.translate(104 + (jr() - 0.5) * 9 * bz, -28 + (jr() - 0.5) * 9 * bz); ctx.rotate(0.14);
      piece('host-phone', () => roundPoly(36, 62, 8), C.navy, { rough: 0.8 });
      roundRectPath(-13, -24, 26, 42, 4); ctx.fillStyle = bz > 0.05 ? '#E9F2FF' : '#BFD6F2'; ctx.fill();
      if (bz > 0.05) {
        ink(arcPts(0, 0, 44, -0.5, 0.5, 8), { color: C.pink, width: 3, seed: 67, alpha: bz });
        ink(arcPts(0, 0, 44, Math.PI - 0.5, Math.PI + 0.5, 8), { color: C.pink, width: 3, seed: 68, alpha: bz });
      }
      ctx.restore();
      dot(98, 8, 12, C.skin);
    } else if (!o.coffee) {
      ink([[58, 26], [104, 120]], { color: SLEEVE, width: 22, seed: 66, jitter: 0.5 });
      dot(106, 126, 12, C.skin);
    } else {
      ink([[58, 26], [104, 120]], { color: SLEEVE, width: 22, seed: 66, jitter: 0.5 });
      dot(106, 126, 12, C.skin);
    }

    // a tangle of worry above the head
    if (o.scribble) {
      const r = rng(hash(BOIL, 99)), pts = [];
      let a = 0;
      for (let i = 0; i < 26; i++) { a += 0.9 + r() * 0.6; const rad = 14 + r() * 14; pts.push([-70 + Math.cos(a) * rad * 1.4, -190 + Math.sin(a) * rad]); }
      ink(pts, { width: 2.5, seed: 90, jitter: 0.4 });
    }
    ctx.restore();
  }

  function building(x, y, s, t) {
    if (s <= 0) return;
    ctx.save(); ctx.translate(x, y); ctx.scale(s, s);
    ctx.save(); ctx.translate(0, -200); piece('bldg', () => rect(220, 400), C.kraft, { rough: 2, edge: C.white }); ctx.restore();
    ctx.save(); ctx.translate(0, -404); piece('roof', () => [[-128, -12], [128, -12], [112, 14], [-112, 14]], C.kraftDark, { rough: 1.6 }); ctx.restore();
    for (let r = 0; r < 4; r++) for (let c = 0; c < 2; c++) {
      const k = r * 2 + c, lit = NOTIFS[k] && t > NOTIFS[k].t;
      ctx.save(); ctx.translate(-50 + c * 100, -350 + r * 78);
      piece('win' + k, () => rect(56, 50), lit ? C.yellow : C.navy, { rough: 1, shadow: false });
      ctx.restore();
    }
    ctx.save(); ctx.translate(0, -42); piece('door', () => rect(56, 84), C.aegean, { rough: 1, shadow: false }); ctx.restore();
    ctx.restore();
  }

  function moonAndStars(t) {
    const s = pop(t, 0.4, 0.4);
    if (s <= 0) return;
    ctx.save(); ctx.translate(1180, 92); ctx.scale(s, s);
    piece('moon', () => ellPoly(38, 38), '#FFF3B8', { rough: 1.6 });
    dot(-10, -8, 6, 'rgba(200,170,90,0.35)'); dot(12, 10, 4, 'rgba(200,170,90,0.35)');
    ctx.restore();
    [[1060, 52, 9], [1236, 168, 7], [1004, 120, 6]].forEach(([sx, sy, sr], i) => {
      const tw = 0.75 + 0.25 * Math.sin(t * 5 + i * 2);
      if (t > 0.6 + i * 0.15) star(sx, sy, sr * tw, 140 + i * 2, C.soft);
    });
  }

  function notif(n, i, t) {
    const s = pop(t, n.t, 0.3);
    if (s <= 0) return;
    ctx.save(); ctx.translate(n.x, n.y); ctx.rotate(n.rot + Math.sin(t * 3 + i) * 0.01); ctx.scale(s, s);
    ctx.font = HAND(700, 25);
    const w = Math.round(ctx.measureText(n.text).width + 76), h = 60;
    piece('nf' + i, () => roundPoly(w, h, 16), C.white, { rough: 1.3, shadowA: 0.22 });
    piece('nft' + i, () => [[-w / 2 + 26, h / 2 - 6], [-w / 2 + 52, h / 2 - 6], [-w / 2 + 20, h / 2 + 20]], C.white, { rough: 0.6, shadow: false });
    dot(-w / 2 + 29, 0, 11, C[n.c]);
    ctx.fillStyle = C.ink; ctx.textBaseline = 'middle'; ctx.textAlign = 'left';
    ctx.fillText(n.text, -w / 2 + 52, 3);
    if (i % 3 === 0) tape(w / 2 - 16, -h / 2 + 2, 56, 0.5, i + 3);
    ctx.restore();
  }
  function buzzAt(t) {
    let b = 0;
    for (const n of NOTIFS) { const d = t - n.t; if (d >= 0 && d < 0.35) b = Math.max(b, 1 - d / 0.35); }
    return b;
  }

  function sticky(key, label, w, h, color, size) {
    piece(key, () => rect(w, h), color, { rough: 0.9, shadowA: 0.17 });
    ctx.fillStyle = 'rgba(0,0,0,0.05)'; ctx.fillRect(-w / 2 + 2, -h / 2 + 2, w - 4, 16);
    ctx.fillStyle = C.ink; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    let lines, lh;
    for (;;) { // shrink until every line fits the note
      ctx.font = HAND(700, size);
      lines = wrapLines(label, w - 30); lh = size * 1.15;
      if (size <= 12 || (lines.every(l => ctx.measureText(l).width <= w - 20) && lines.length * lh <= h - 30)) break;
      size -= 1;
    }
    lines.forEach((l, i) => ctx.fillText(l, 0, 8 + (i - (lines.length - 1) / 2) * lh));
  }

  function logo(x, y, s, o = {}) {
    if (s <= 0) return;
    ctx.save(); ctx.translate(x, y); ctx.scale(s, s); if (o.rot) ctx.rotate(o.rot);
    ctx.font = SANS(700, 96);
    const ww = ctx.measureText('Flixbnb').width, total = 116 + 26 + ww, x0 = -total / 2;
    ctx.save(); ctx.translate(x0 + 58, 0);
    // The mark: a house with a double tick (handled, perfectly), same geometry as favicon.svg
    const k = 2.9, P = (px, py) => [(px - 24) * k, (py - 24) * k];
    piece('logo-mark', () => [P(24, 2), P(46, 19.5), P(46, 46), P(2, 46), P(2, 19.5)], C.aegean, { rough: 1, edge: C.white, shadowA: 0.35 });
    ctx.lineWidth = 4.6 * k; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    [[8.5, C.white], [19.5, '#F0782F']].forEach(([x0, col]) => {
      ctx.strokeStyle = col; ctx.beginPath();
      ctx.moveTo(...P(x0, 31)); ctx.lineTo(...P(x0 + 6, 37)); ctx.lineTo(...P(x0 + 18, 23.5)); ctx.stroke();
    });
    ctx.restore();
    ctx.fillStyle = o.color || C.white; ctx.font = SANS(700, 96); ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    ctx.fillText('Flixbnb', x0 + 142, 8);
    ctx.restore();
  }

  function iconGuests() {
    ink(roundPoly(64, 46, 8, 3), { closed: true, width: 3.5, seed: 201 });
    ink(arcPts(0, -23, 13, Math.PI, Math.PI * 2, 8), { width: 3.5, seed: 202 });
    ink([[-14, -21], [-14, 21]], { width: 3, seed: 203 });
    ink([[14, -21], [14, 21]], { width: 3, seed: 204 });
    ink(ellPts(-20, 30, 4, 4, 205, 0.05, 10), { width: 2.5, seed: 206 });
    ink(ellPts(20, 30, 4, 4, 207, 0.05, 10), { width: 2.5, seed: 208 });
  }
  function iconTeam() {
    ink(ellPts(-16, -14, 12, 12, 211, 0.08, 18), { width: 3.5, seed: 212 });
    ink(arcPts(-16, 30, 24, Math.PI * 1.05, Math.PI * 1.95, 10), { width: 3.5, seed: 213 });
    ink(ellPts(20, -8, 10, 10, 214, 0.08, 18), { width: 3.5, seed: 215 });
    ink(arcPts(20, 30, 19, Math.PI * 1.05, Math.PI * 1.95, 10), { width: 3.5, seed: 216 });
  }
  function iconPMS() {
    ink(rect(66, 58).map(([px, py]) => [px, py + 4]), { closed: true, width: 3.5, seed: 221 });
    ink([[-33, -12], [33, -12]], { width: 3, seed: 222 });
    ink([[-16, -32], [-16, -18]], { width: 3.5, seed: 223 });
    ink([[16, -32], [16, -18]], { width: 3.5, seed: 224 });
    for (let r = 0; r < 2; r++) for (let c = 0; c < 3; c++) dot(-18 + c * 18, 6 + r * 14, 2.6, C.ink);
    ink([[6, 16], [12, 22], [24, 6]], { color: C.green, width: 3.5, seed: 225 });
  }

  function sun(x, y, s, t) {
    if (s <= 0) return;
    ctx.save(); ctx.translate(x, y); ctx.scale(s, s);
    ctx.save(); ctx.rotate(t * 0.3);
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      ink([[Math.cos(a) * 66, Math.sin(a) * 66], [Math.cos(a) * 92, Math.sin(a) * 92]], { color: C.orange, width: 5, seed: 300 + i });
    }
    ctx.restore();
    piece('sun', () => ellPoly(54, 54), C.yellow, { rough: 2 });
    ink(arcPts(-17, -4, 7, 0.15 * Math.PI, 0.85 * Math.PI, 6), { width: 3, seed: 311 });
    ink(arcPts(17, -4, 7, 0.15 * Math.PI, 0.85 * Math.PI, 6), { width: 3, seed: 312 });
    ink(arcPts(0, 8, 14, 0.2 * Math.PI, 0.8 * Math.PI, 8), { width: 3, seed: 313 });
    ctx.restore();
  }

  const CONFETTI = (function () {
    const r = rng(808), colors = [C.pink, C.aegean, C.greenLight, C.yellow, C.orange, C.white];
    return Array.from({ length: 70 }, () => ({ a: -Math.PI * (0.1 + r() * 0.8) + (r() - 0.5) * 1.2, v: 320 + r() * 560, spin: (r() - 0.5) * 14, w: 8 + r() * 12, h: 5 + r() * 8, c: colors[Math.floor(r() * colors.length)] }));
  })();
  function confetti(t, t0, x0, y0) {
    const dt = t - t0;
    if (dt < 0 || dt > 3.2) return;
    const k = 2.2, d = (1 - Math.exp(-k * dt)) / k;
    CONFETTI.forEach(p => {
      ctx.save();
      ctx.globalAlpha = clamp(1.8 - dt * 0.6);
      ctx.translate(x0 + Math.cos(p.a) * p.v * d, y0 + Math.sin(p.a) * p.v * d + 240 * dt * dt);
      ctx.rotate(p.spin * dt);
      ctx.fillStyle = p.c; ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
      ctx.restore();
    });
  }

  /* ───────────── Shared bits ───────────── */
  function caption(key, text, cx, cy, size, color, bg, t0, t) {
    const s = pop(t, t0, 0.3);
    if (s <= 0) return;
    ctx.font = HAND(700, size);
    const tw0 = ctx.measureText(text).width;
    if (tw0 > 1100) { size = Math.floor(size * 1100 / tw0); ctx.font = HAND(700, size); }
    const w = ctx.measureText(text).width + 64, h = size * 1.5;
    ctx.save(); ctx.translate(cx, cy - size * 0.32); ctx.rotate(-0.015); ctx.scale(s, s);
    piece(key, () => rect(w, h), bg, { rough: 2.4, shadowA: 0.18 });
    tape(-w / 2 + 6, -h / 2 + 8, 70, -0.6, 7);
    ctx.restore();
    hand(text, cx, cy, size, color, { align: 'center', p: easeOut(P(t, t0 + 0.12, 0.25 + text.length * 0.025)) });
  }
  // a caption that fades out when the next one arrives
  function captionUntil(key, text, cx, cy, size, color, bg, t0, tOut, t) {
    const out = tOut ? P(t, tOut - 0.25, 0.25) : 0;
    if (out >= 1) return;
    ctx.save(); ctx.globalAlpha = 1 - out;
    caption(key, text, cx, cy, size, color, bg, t0, t);
    ctx.restore();
  }
  // draw a receipt scaled down around its own centre
  function smallReceipt(key, cx, cy, k, sub, lines, t, o) {
    ctx.save(); ctx.translate(cx, cy); ctx.scale(k, k);
    receipt(key, 0, 0, sub, lines, t, o);
    ctx.restore();
  }
  function pill(key, text, x, y, s, bg, fg, size = 20, tick = true) {
    if (s <= 0) return;
    ctx.font = SANS(700, size);
    const w = ctx.measureText(text).width + (tick ? 58 : 34), h = size * 2.1;
    ctx.save(); ctx.translate(x, y); ctx.rotate(-0.03); ctx.scale(s, s);
    piece(key, () => roundPoly(w, h, h / 2), bg, { rough: 0.8, shadowA: 0.25 });
    if (tick) ink([[-w / 2 + 16, 0], [-w / 2 + 22, 7], [-w / 2 + 34, -7]], { color: fg, width: 3.5, seed: strHash(key) % 90 });
    ctx.font = SANS(700, size); ctx.fillStyle = fg; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(text, tick ? 12 : 0, 1);
    ctx.restore();
  }
  function snow(t, alpha = 1) {
    const r = rng(515);
    ctx.save(); ctx.globalAlpha = alpha;
    for (let i = 0; i < 70; i++) {
      const x0 = r() * W, sp = 26 + r() * 40, ph = r() * H, sz = 2 + r() * 4;
      const y = (ph + t * sp) % (H + 20) - 10, x = x0 + Math.sin(t * 0.8 + i) * 14;
      dot(x, y, sz, 'rgba(255,255,255,0.95)');
      ctx.beginPath(); ctx.arc(x, y, sz, 0, Math.PI * 2); ctx.strokeStyle = 'rgba(29,33,36,0.12)'; ctx.lineWidth = 1; ctx.stroke();
    }
    ctx.restore();
  }

  /* ───────────── The receipt ───────────── */
  function receipt(key, cx, cy, sub, lines, t, o = {}) {
    const w = 480, lh = 50, top = 112, h = top + lines.length * lh + 116;
    ctx.save(); ctx.translate(cx, cy); ctx.rotate(o.rot || -0.02);
    piece(key, () => {
      const pts = [[-w / 2, -h / 2], [w / 2, -h / 2]];
      for (let k = 0, x = w / 2; x >= -w / 2 - 0.1; k++, x -= 16) pts.push([x, h / 2 - (k % 2 ? 11 : 0)]);
      return pts;
    }, C.white, { rough: 0.5, step: 16, shadowA: 0.28 });
    const y0 = -h / 2;
    ctx.textBaseline = 'alphabetic';
    ctx.font = SANS(800, 17); ctx.fillStyle = C.ink; ctx.textAlign = 'center';
    if ('letterSpacing' in ctx) ctx.letterSpacing = '3px';
    ctx.fillText('FLIXBNB CO-HOST', 0, y0 + 44);
    if ('letterSpacing' in ctx) ctx.letterSpacing = '0px';
    ctx.font = SANS(500, 16); ctx.fillStyle = C.soft; ctx.fillText(sub, 0, y0 + 72);
    const dash = y => { ctx.save(); ctx.setLineDash([6, 6]); ctx.strokeStyle = 'rgba(29,33,36,0.28)'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(-w / 2 + 26, y); ctx.lineTo(w / 2 - 26, y); ctx.stroke(); ctx.restore(); };
    dash(y0 + 94);
    lines.forEach((l, i) => {
      const a = clamp((t - l.t) * 6);
      if (a <= 0) return;
      const y = y0 + top + i * lh + 20 - (1 - a) * 8;
      ctx.save(); ctx.globalAlpha *= a;
      ctx.textAlign = 'left'; ctx.fillStyle = C.ink; fitFont(l.text, 500, 19, l.kind ? 236 : 340);
      ctx.fillText(l.text, -w / 2 + 28, y);
      if (l.kind) {
        ctx.textAlign = 'right'; ctx.font = SANS(700, 12); ctx.fillStyle = l.kind === 'Complaint' ? C.pink : C.soft;
        if ('letterSpacing' in ctx) ctx.letterSpacing = '1px';
        ctx.fillText(l.kind.toUpperCase(), w / 2 - 100, y - 2);
        if ('letterSpacing' in ctx) ctx.letterSpacing = '0px';
      }
      ctx.textAlign = 'right'; ctx.font = SANS(700, 21);
      ctx.fillStyle = l.amt === 0 ? C.soft : l.kind === 'Complaint' ? C.pink : C.ink;
      ctx.fillText(eur(l.amt), w / 2 - 28, y);
      ctx.restore();
    });
    const ty = y0 + top + lines.length * lh + 6;
    dash(ty);
    if (t >= (o.totalAt || 0)) {
      ctx.textAlign = 'left'; ctx.font = SANS(800, 30); ctx.fillStyle = C.ink;
      ctx.fillText('You pay', -w / 2 + 28, ty + 58);
      ctx.textAlign = 'right'; ctx.font = SANS(800, 38); ctx.fillStyle = o.totalColor || C.ink;
      ctx.fillText(o.total, w / 2 - 28, ty + 60);
    }
    if (o.after) o.after(w, h, ty);
    ctx.restore();
  }
  // A rubber stamp that slams down, inks the paper and leaves specks around it
  function rubber(text, cx, cy, t, t0, color, size, rot, seed, o = {}) {
    const f = P(t, t0 - 0.18, 0.18);
    if (f <= 0) return;
    const k = f < 1 ? lerp(2.3, 1, easeIn(f)) : 1;
    ctx.save(); ctx.translate(cx, cy); ctx.rotate(rot); ctx.scale(k, k);
    ctx.globalAlpha = clamp(f * 3) * (o.alpha || 0.92);
    ctx.font = SANS(800, size); ctx.fillStyle = color; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    const tw = ctx.measureText(text).width;
    ctx.fillText(text, 0, size * 0.06);
    if (o.small) { ctx.font = SANS(800, size * 0.36); ctx.fillText(o.small, 0, size * 0.72); }
    const bw = tw + size * 0.6, bh = o.small ? size * 1.9 : size * 1.3;
    ink(o.round ? ellPts(0, o.small ? size * 0.25 : 0, bw / 2 + 10, bh / 2 + 18, seed, 0.08) : rect(bw, bh).map(([x, y]) => [x, y + (o.small ? size * 0.3 : 0)]), { closed: !o.round, color, width: size * 0.07, seed: seed + 1, jitter: 2 });
    const r = rng(seed + 2);
    for (let i = 0; i < 50; i++) dot((r() - 0.5) * bw, (r() - 0.5) * bh, 1 + r() * 2.4, 'rgba(255,255,255,0.55)');
    ctx.restore();
    if (f >= 1 && o.splats !== false) splats(cx, cy, t, t0, seed + 3, o.splat || 'rgba(158,43,30,0.4)', 14, size * 1.4);
  }

  /* ───────────── Scene 1: low season, empty calendar, you pay nothing ───────────── */
  function calendar(x, y, s, t) {
    if (s <= 0) return;
    const w = 380, h = 340;
    ctx.save(); ctx.translate(x, y); ctx.rotate(-0.03); ctx.scale(s, s);
    piece('cal', () => rect(w, h), C.white, { rough: 1, shadowA: 0.25 });
    ctx.save(); ctx.translate(0, -h / 2 + 32); piece('cal-top', () => rect(w, 64), C.aegean, { rough: 1, shadow: false }); ctx.restore();
    ctx.font = SANS(800, 26); ctx.fillStyle = C.white; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    if ('letterSpacing' in ctx) ctx.letterSpacing = '4px';
    ctx.fillText('JANUARY', 0, -h / 2 + 34);
    if ('letterSpacing' in ctx) ctx.letterSpacing = '0px';
    [-120, 120].forEach((rx, i) => ink([[rx, -h / 2 - 14], [rx, -h / 2 + 14]], { color: C.ink, width: 6, seed: 500 + i }));
    const gx = -w / 2 + 22, gy = -h / 2 + 82, cw = (w - 44) / 7, rh = 46;
    ctx.save(); ctx.strokeStyle = 'rgba(29,33,36,0.16)'; ctx.lineWidth = 1.5;
    for (let r = 0; r <= 5; r++) { ctx.beginPath(); ctx.moveTo(gx, gy + r * rh); ctx.lineTo(gx + cw * 7, gy + r * rh); ctx.stroke(); }
    for (let c = 0; c <= 7; c++) { ctx.beginPath(); ctx.moveTo(gx + c * cw, gy); ctx.lineTo(gx + c * cw, gy + 5 * rh); ctx.stroke(); }
    ctx.restore();
    ctx.font = SANS(600, 13); ctx.fillStyle = C.soft; ctx.textAlign = 'left'; ctx.textBaseline = 'top';
    for (let d = 1; d <= 31; d++) { const k = d + 2; ctx.fillText(String(d), gx + (k % 7) * cw + 5, gy + Math.floor(k / 7) * rh + 4); }
    // "No bookings" scrawled across the empty month
    hand('No bookings', 0, 60, 52, C.pink, { align: 'center', p: easeOut(P(t, T.nob, 0.6)) });
    ink([[-150, 80], [-50, 86], [60, 78], [150, 84]], { color: C.pink, width: 5, seed: 510, p: easeOut(P(t, T.nob + 0.5, 0.3)) });
    ctx.restore();
  }
  // The monthly bill drops in, then tears in two and falls away
  function bill(t) {
    if (t < T.bill) return;
    const w = 400, h = 250;
    const drop = easeOutBack(P(t, T.bill, 0.5));
    const cx = 610, cy = lerp(-240, 380, drop);
    const face = () => {
      piece('bill', () => rect(w, h), C.pinkPale, { rough: 1.2, shadowA: 0.3 });
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = C.ink;
      ctx.font = SANS(800, 21);
      if ('letterSpacing' in ctx) ctx.letterSpacing = '2px';
      ctx.fillText('MONTHLY CO-HOST FEE', 0, -h / 2 + 44);
      if ('letterSpacing' in ctx) ctx.letterSpacing = '0px';
      ctx.font = HAND(700, 34); ctx.fillText('Due every month.', 0, -10);
      ctx.fillStyle = C.pink; ctx.fillText('Busy or not.', 0, 40);
      ctx.font = SANS(800, 30); ctx.fillStyle = C.pink; ctx.save(); ctx.translate(120, 92); ctx.rotate(-0.18);
      ctx.strokeStyle = C.pink; ctx.lineWidth = 4; ctx.strokeRect(-48, -22, 96, 44); ctx.fillText('DUE', 0, 2); ctx.restore();
    };
    if (t < T.tear) {
      ctx.save(); ctx.translate(cx, cy); ctx.rotate(0.05); face(); ctx.restore();
      return;
    }
    const e = easeIn(P(t, T.tear, 0.85));
    if (e >= 1) return;
    [-1, 1].forEach(dir => {
      ctx.save();
      ctx.translate(cx + dir * e * 260, cy + e * 520); ctx.rotate(0.05 + dir * e * 0.7);
      ctx.beginPath();
      const r = rng(520), zz = [];
      for (let y = -h / 2 - 10; y <= h / 2 + 10; y += 18) zz.push([(r() - 0.5) * 22, y]);
      if (dir < 0) { ctx.moveTo(-w, -h); zz.forEach(p => ctx.lineTo(p[0], p[1])); ctx.lineTo(-w, h); }
      else { ctx.moveTo(w, -h); zz.forEach(p => ctx.lineTo(p[0], p[1])); ctx.lineTo(w, h); }
      ctx.closePath(); ctx.clip();
      face();
      ctx.restore();
    });
  }
  function drawQuiet(t) {
    ctx.drawImage(PAPER, 0, 0, W, H);
    building(150, 735, pop(t, 0.3, 0.4), t);
    // snow on the roof
    if (t > 0.5) { ctx.save(); ctx.translate(150, 311); piece('roof-snow', () => [[-134, 4], [-110, -14], [-40, -20], [40, -16], [112, -18], [136, 4], [100, 10], [-100, 12]], C.white, { rough: 2, shadowA: 0.12 }); ctx.restore(); }
    calendar(610, 400, pop(t, T.cal, 0.45), t);
    bill(t);
    const mood = t < T.bill + 0.2 ? 'calm' : t < T.tear + 0.3 ? 'stressed' : 'happy';
    host(1090, 470, pop(t, 0.8, 0.4), mood, t, { coffee: true });
    // our receipt drops onto the empty month, and gets stamped €0
    if (t > T.rcIn) {
      const ry = lerp(-300, 420, easeOutBack(P(t, T.rcIn, 0.55)));
      receipt('rc-quiet', 640, ry, 'January · Sea View Apartment', QUIET, t, { total: '€0', totalColor: C.green, totalAt: T.qTotal, rot: 0.02 });
      tape(640 - 170, ry - 160, 90, -0.5, 44); tape(640 + 170, ry - 160, 90, 0.45, 45);
    }
    rubber('€0', 850, 520, t, T.zero, C.green, 120, -0.15, 731, { round: true, splat: 'rgba(158,43,30,0.35)' });
    if (t > T.zero + 0.1) confetti(t, T.zero + 0.05, 850, 520);
    snow(t);
    captionUntil('c1a', 'Low season. Empty calendar.', 640, 92, 50, C.ink, C.white, 0.2, T.bill, t);
    captionUntil('c1b', 'Still paying every month?', 640, 92, 50, C.pink, C.white, T.bill, T.rcIn + 0.1, t);
    if (t > T.rcIn + 0.1) caption('c1c', 'With us, you pay nothing.', 640, 92, 52, C.green, C.white, T.rcIn + 0.1, t);
  }

  /* ───────────── Scene 2: make the place better, pay less ───────────── */
  function fixList(x, y, s, t) {
    if (s <= 0) return;
    const w = 300, h = 290;
    ctx.save(); ctx.translate(x, y); ctx.rotate(0.03); ctx.scale(s, s);
    piece('fixlist', () => rect(w, h), C.yellow, { rough: 1, shadowA: 0.22 });
    ctx.fillStyle = 'rgba(0,0,0,0.05)'; ctx.fillRect(-w / 2 + 2, -h / 2 + 2, w - 4, 18);
    tape(0, -h / 2 + 2, 90, -0.04, 46);
    hand('Fix list', 0, -h / 2 + 64, 38, C.ink, { align: 'center' });
    FIXES.forEach((f, i) => {
      const yy = -h / 2 + 128 + i * 58;
      ink(rect(26, 26).map(([px, py]) => [px - w / 2 + 40, py + yy - 8]), { closed: true, width: 3, seed: 530 + i });
      ctx.font = HAND(700, 25); ctx.fillStyle = C.ink; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
      ctx.fillText(f, -w / 2 + 66, yy - 6);
      const p = easeOut(P(t, T.fix[i], 0.3));
      if (p > 0) ink([[-w / 2 + 28, yy - 10], [-w / 2 + 38, yy], [-w / 2 + 58, yy - 28]], { color: C.green, width: 6, seed: 540 + i, p });
    });
    ctx.restore();
  }
  function drawBetter(t) {
    ctx.drawImage(PAPER, 0, 0, W, H);
    const k = 0.84;
    const lx = lerp(-300, 250, easeOutBack(P(t, T.cover1 + 0.4, 0.6)));
    const n1 = sumAt(MONTH1, t);
    smallReceipt('rc-m1', lx, 390, k, 'March · Sea View Apartment', MONTH1, t, { total: eur(n1), totalAt: T.m1[0], rot: -0.025 });
    tape(lx - 140, 390 - 206, 80, -0.5, 47);
    fixList(640, 370, pop(t, T.fixIn, 0.4), t);
    if (t > T.m2In) {
      const rx = lerp(1600, 1040, easeOutBack(P(t, T.m2In, 0.55)));
      const n2 = sumAt(MONTH2, t);
      smallReceipt('rc-m2', rx, 330, k, 'April · Sea View Apartment', MONTH2, t, { total: eur(n2), totalColor: C.green, totalAt: T.m2[0], rot: 0.02 });
      tape(rx + 140, 330 - 140, 80, 0.5, 48);
    }
    // a swooping arrow from the old bill to the new one: €9 → €2
    const ap = easeOut(P(t, T.arrow, 0.6));
    if (ap > 0) {
      const pts = [];
      for (let i = 0; i <= 20; i++) { const u = i / 20; pts.push([lerp(300, 1000, u), 640 + Math.sin(u * Math.PI) * 50 - u * 130]); }
      ink(pts, { color: C.green, width: 6, seed: 550, p: ap });
      if (ap >= 1) ink([[968, 488], [1002, 510], [972, 540]], { color: C.green, width: 6, seed: 551 });
      if (t > T.arrow + 0.4) {
        const s = pop(t, T.arrow + 0.4, 0.35);
        ctx.save(); ctx.translate(640, 620); ctx.rotate(-0.06); ctx.scale(s, s);
        piece('drop', () => roundPoly(360, 76, 20), C.white, { rough: 1, shadowA: 0.25 });
        ctx.font = SANS(800, 44); ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = C.green;
        ctx.fillText('€6  →  €1.50', 0, 0);
        ctx.restore();
      }
    }
    captionUntil('c2a', 'Make it better…', 640, 92, 52, C.ink, C.white, T.cover1 + 0.3, T.smaller, t);
    if (t > T.smaller) caption('c2b', 'A better place. A smaller bill.', 640, 92, 52, C.green, C.white, T.smaller, t);
  }

  /* ───────────── Scene 3: trouble at 2am, as many people as it takes ───────────── */
  function waterSpray(t, on) {
    // a pipe along the wall, cracked, spraying water
    ink([[0, 236], [150, 236]], { color: '#9AA3AA', width: 22, seed: 560 });
    ink([[150, 236], [150, 120]], { color: '#9AA3AA', width: 22, seed: 561 });
    if (!on) { ctx.save(); ctx.translate(120, 236); piece('patch', () => rect(36, 34), C.kraft, { rough: 1 }); ctx.restore(); return; }
    const r = rng(570);
    for (let i = 0; i < 26; i++) {
      const a = -0.9 + r() * 1.1, v = 200 + r() * 260, ph = (t * (0.9 + r() * 0.5) + r()) % 1;
      const x = 120 + Math.cos(a) * v * ph, y = 230 + Math.sin(a) * v * ph + 300 * ph * ph;
      dot(x, y, 4 + r() * 4, 'rgba(126,182,224,' + (0.9 - ph * 0.6).toFixed(2) + ')');
    }
  }
  function drawTrouble(t) {
    ctx.drawImage(NAVY, 0, 0, W, H);
    [[1220, 60], [980, 120], [60, 640], [560, 690]].forEach(([sx, sy], i) => star(sx, sy, 6 + 2 * Math.sin(t * 4 + i), 180 + i * 2, 'rgba(255,255,255,0.3)'));
    const fixed = t >= T.fixed;
    // the puddle grows until the plumber is on it
    const pw = 140 + 160 * clamp((Math.min(t, T.fixed) - 20.6) / 6);
    ctx.save(); ctx.globalAlpha = 0.55; ctx.beginPath(); ctx.ellipse(240, 680, pw, 34, 0, 0, Math.PI * 2); ctx.fillStyle = '#7EB6E0'; ctx.fill(); ctx.restore();
    waterSpray(t, !fixed);
    const tb = TROUBLE.reduce((b, n) => { const d = t - n.t; return d >= 0 && d < 0.35 ? Math.max(b, 1 - d / 0.35) : b; }, 0);
    host(250, 480, 0.9 * pop(t, 20.7, 0.4), fixed ? 'happy' : 'stressed', t, { phone: true, buzz: fixed ? 0 : tb, body: C.greenLight, sleeve: '#C2571F', scribble: !fixed && t > 22.4 });
    const fade = P(t, T.fixed, 0.3);
    if (fade < 1) { ctx.save(); ctx.globalAlpha = 1 - fade; TROUBLE.forEach((n, i) => notif(n, i, t)); ctx.restore(); }
    if (t > T.thanks) notif({ t: T.thanks, x: 360, y: 220, rot: -0.04, text: 'Thank you so much!', c: 'greenLight' }, 7, t);
    hand('2:00 am', 60, 92, 50, C.yellow, { p: easeOut(P(t, T.clock, 0.4)) });
    // the back row: more co-hosts keep arriving
    T.back.forEach((bt, i) => host(690 + i * 170, 318, 0.36 * pop(t, bt, 0.35), 'calm', t + i, { headset: true, body: C.yellow, sleeve: C.yellowDark }));
    if (t > T.back[2] + 0.2) hand('+ more', 1150, 300, 30, C.white, { align: 'center', p: easeOut(P(t, T.back[2] + 0.2, 0.4)) });
    CREW.forEach((c, i) => {
      host(c.x, 500, 0.52 * pop(t, T.crew[i], 0.35), 'happy', t + i * 0.7, { headset: true, body: C.yellow, sleeve: C.yellowDark });
      pill('crew' + i, c.label, c.x, i % 2 ? 694 : 650, pop(t, T.crew[i] + 0.25, 0.3), C.greenPale, C.green, 17);
    });
    if (t > T.many) caption('c3', 'As many people as it takes.', 760, 100, 44, C.ink, C.white, T.many, t);
  }

  /* ───────────── Scene 3b: and never more than €15 ───────────── */
  function drawCap(t) {
    ctx.drawImage(PAPER, 0, 0, W, H);
    const n = sumAt(CAPL, t), capped = t >= T.cap;
    const rx = lerp(-440, 360, easeOutBack(P(t, T.capIn, 0.6)));
    receipt('rc-cap', rx, 360, 'Old Town Loft · 2am emergency', CAPL, t, {
      rot: 0.015, total: '€' + (capped ? 15 : n), totalColor: capped ? C.green : C.ink, totalAt: T.capLines[0],
      after: (w, h, ty) => rubber('MAX €15', 0, ty - 90, t, T.cap, C.green, 54, -0.14, 761, { splat: 'rgba(158,43,30,0.3)' })
    });
    tape(rx - 170, 360 - 200, 90, -0.45, 49);

    const x0 = 760, x1 = 1140, by = 360, bw = x1 - x0;
    const lastAdd = CAPL.reduce((m, l) => (t >= l.t + 0.12 ? l.t + 0.12 : m), -9);
    const bump = 1 + 0.14 * (1 - clamp((t - lastAdd) * 4));
    ctx.save(); ctx.translate(950, 236); ctx.scale(bump, bump);
    ctx.font = SANS(800, 128); ctx.fillStyle = capped ? C.green : n > 15 ? C.pink : C.ink; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('€' + (capped ? 15 : n), 0, 0);
    ctx.restore();
    if (capped) {
      ctx.save(); ctx.globalAlpha = clamp((t - T.cap) * 3);
      ctx.font = SANS(700, 34); ctx.fillStyle = C.soft; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
      ctx.fillText('€20', 1078, 168);
      ink([[1072, 172], [1146, 162]], { color: C.green, width: 4, seed: 771 });
      ctx.restore();
    }
    if (t > T.capIn + 0.2) {
      const grow = easeOut(P(t, T.capIn + 0.2, 0.5));
      const over = Math.min(n, 18) / 15;
      const wob = !capped && n > 15 ? Math.sin(t * 30) * 4 : 0;
      const fw = capped ? lerp(bw * over, bw, easeOutBack(P(t, T.cap, 0.35))) : bw * over + wob;
      ctx.save(); ctx.globalAlpha = grow;
      roundRectPath(x0, by - 18, bw, 36, 18); ctx.fillStyle = 'rgba(29,33,36,0.07)'; ctx.fill();
      if (fw > 2) { roundRectPath(x0, by - 18, Math.max(36, fw), 36, 18); ctx.fillStyle = n > 15 && !capped ? C.pink : C.orange; ctx.fill(); ctx.fillStyle = grainPat; ctx.fill(); }
      ink(roundPoly(bw, 36, 18, 4).map(([x, y]) => [x + x0 + bw / 2, y + by]), { closed: true, width: 3, seed: 782 });
      ink([[x1, by - 40], [x1, by + 40]], { color: C.green, width: 6, seed: 783 });
      ctx.restore();
      hand('€0', x0, by + 62, 28, C.soft, { align: 'center', weight: 400, p: grow });
      hand('€15 max', x1, by - 54, 24, C.green, { font: SANS, weight: 800, align: 'center', p: grow });
    }
    if (t > T.capIn + 0.6) pill('crew-n', '4 co-hosts on it', 950, 486, pop(t, T.capIn + 0.6, 0.35), C.yellow, C.ink, 22, false);
    hand('Never more than €15 a reservation.', 950, 620, 36, C.green, { font: SANS, weight: 800, align: 'center', p: easeOut(P(t, T.cap + 0.3, 0.8)) });
  }

  /* ───────────── Scene 4: the end card ───────────── */
  function drawEnd(t) {
    ctx.drawImage(NAVY, 0, 0, W, H);
    [[110, 90], [1170, 620], [1160, 260], [80, 600], [540, 690]].forEach(([sx, sy], i) => {
      if (t > 35.2 + i * 0.1) star(sx, sy, 6 + 2 * Math.sin(t * 4 + i), 170 + i * 2, 'rgba(255,255,255,0.35)');
    });
    pill('t1', 'Quiet times: €0', 285, 110, pop(t, T.tags[0], 0.35), C.greenPale, C.green, 26);
    pill('t2', 'Better place: pay less', 640, 104, pop(t, T.tags[1], 0.35), C.yellow, C.ink, 26);
    pill('t3', 'Big trouble: max €15', 1000, 112, pop(t, T.tags[2], 0.35), C.pinkPale, C.pink, 26);
    hand('A real human co-host.', 640, 236, 54, C.white, { align: 'center', p: easeOut(P(t, T.human, 0.9)) });
    ransom('PAY AS YOU GO', 640, 342, 84, T.pay, t, 21);
    confetti(t, T.end, 640, 342);
    logo(640, 462, 0.42 * pop(t, T.logo, 0.4));
    if (t > T.url) hand('flixbnb.com/payasyougo', 640, 548, 36, C.white, { align: 'center', p: easeOut(P(t, T.url, 0.7)) });
    const bp = pop(t, T.button, 0.35);
    if (bp > 0) {
      ctx.save(); ctx.translate(640, 632); ctx.rotate(-0.02); ctx.scale(bp, bp);
      piece('btn', () => roundPoly(320, 66, 14), C.white, { rough: 1, shadowA: 0.35 });
      ctx.font = SANS(700, 27); ctx.fillStyle = C.navy; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText('Get your co-host', 0, 2);
      ctx.restore();
    }
    ink(ellPts(640, 632, 204, 54, 51, 0.15), { color: C.greenLight, width: 4, seed: 52, p: easeOut(P(t, T.circle, 0.5)) });
  }

  /* ───────────── Transitions ───────────── */
  function tornEdgeSheet(seed, bottom) {
    return memo('sheet' + seed, () => {
      const r = rng(seed), pts = [];
      if (!bottom) {
        for (let x = -30; x <= W + 30; x += 20) pts.push([x, (r() - 0.5) * 14]);
        pts.push([W + 30, H + 60], [-30, H + 60]);
      } else {
        pts.push([-30, -60], [W + 30, -60]);
        for (let x = W + 30; x >= -30; x -= 20) pts.push([x, H + (r() - 0.5) * 14]);
      }
      return pts;
    });
  }
  // A new sheet of paper slides over the old scene (up from the bottom, or down from the top)
  function cover(t, start, dur, fromTop, drawUnder, drawOver) {
    const e = easeOut(P(t, start, dur));
    if (e < 1) drawUnder();
    const sheet = tornEdgeSheet(fromTop ? 902 : 901, fromTop);
    ctx.save(); ctx.translate(0, fromTop ? -(H + 40) * (1 - e) : (H + 40) * (1 - e));
    ctx.save(); ctx.translate(0, fromTop ? 12 : -12); poly(sheet); ctx.fillStyle = 'rgba(0,0,0,0.3)'; ctx.fill(); ctx.restore();
    poly(sheet); ctx.clip();
    drawOver();
    ctx.restore();
  }

  /* ───────────── Rendering a frame ───────────── */
  let scale = 1, offX = 0, offY = 0;
  function fit() {
    // clientWidth/Height ignore CSS rotation (the phone full-screen view turns the film sideways)
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const cw = Math.max(1, Math.round(canvas.clientWidth * dpr)), ch = Math.max(1, Math.round(canvas.clientHeight * dpr));
    if (canvas.width !== cw || canvas.height !== ch) { canvas.width = cw; canvas.height = ch; }
    scale = Math.min(cw / W, ch / H); offX = (cw - W * scale) / 2; offY = (ch - H * scale) / 2;
  }
  function shakeAt(t) {
    for (const s of SHAKES) {
      const d = t - s;
      if (d >= 0 && d < 0.35) { const a = 9 * (1 - d / 0.35), r = rng(hash(Math.floor(t * 60), 5)); return [(r() - 0.5) * 2 * a, (r() - 0.5) * 2 * a]; }
    }
    return [0, 0];
  }
  function render(t) {
    t = clamp(t, 0, DUR);
    BOIL = Math.floor(t * 8);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = (t >= T.cover2 + 0.3 && t < T.cover3 + 0.4) || t >= T.cover4 + 0.3 ? C.navy : C.paper;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.setTransform(scale, 0, 0, scale, offX, offY);
    const sh = shakeAt(t);
    ctx.translate(sh[0], sh[1]);

    if (t < T.cover1) drawQuiet(t);
    else if (t < T.cover1 + 0.75) cover(t, T.cover1, 0.75, false, () => drawQuiet(t), () => drawBetter(t));
    else if (t < T.cover2) drawBetter(t);
    else if (t < T.cover2 + 0.7) cover(t, T.cover2, 0.7, true, () => drawBetter(t), () => drawTrouble(t));
    else if (t < T.cover3) drawTrouble(t);
    else if (t < T.cover3 + 0.7) cover(t, T.cover3, 0.7, false, () => drawTrouble(t), () => drawCap(t));
    else if (t < T.cover4) drawCap(t);
    else if (t < T.cover4 + 0.6) cover(t, T.cover4, 0.6, true, () => drawCap(t), () => drawEnd(t));
    else drawEnd(t);

    // a whisper of film grain over everything
    ctx.setTransform(scale, 0, 0, scale, offX, offY);
    ctx.save(); ctx.globalAlpha = 0.45;
    const g = rng(BOIL + 3);
    ctx.translate(-g() * 160, -g() * 160);
    ctx.fillStyle = grainPat; ctx.fillRect(0, 0, W + 160, H + 160);
    ctx.restore();
  }

  /* ───────────── The soundtrack ───────────── */
  // The score is one function that walks the whole film. Every note checks whether it falls inside the
  // slice of song time being scheduled right now, so only the next fraction of a second ever exists as
  // audio nodes. Pausing or seeking simply throws the session away and starts a fresh one.
  let A = null, R = null;
  const mtof = m => 440 * Math.pow(2, (m - 69) / 12);
  const inWin = t => t >= A.winA && t < A.winB;
  const at = t => A.ctxStart + (t - A.songStart);
  const pluckCaches = new WeakMap();

  function newSession(ac, dest, songStart, ctxStart) {
    const s = { ac, songStart, ctxStart, winA: songStart, winB: songStart };
    const map = t => ctxStart + (t - songStart);
    const out = ac.createGain();
    out.gain.value = 0.8;
    // The music ends at MUSIC_END; the last seconds hold the end card while the narrator finishes
    if (songStart < MUSIC_END) { out.gain.setValueAtTime(0.8, map(Math.max(MUSIC_END - 1.4, songStart))); out.gain.linearRampToValueAtTime(0.0001, map(MUSIC_END + 0.4)); }
    const comp = ac.createDynamicsCompressor();
    comp.threshold.value = -16; comp.knee.value = 10; comp.ratio.value = 3.5; comp.attack.value = 0.004; comp.release.value = 0.18;
    const limit = ac.createDynamicsCompressor();
    limit.threshold.value = -3; limit.knee.value = 0; limit.ratio.value = 20; limit.attack.value = 0.001; limit.release.value = 0.1;
    // duck: turns the music down while the narrator speaks (see attachVoice)
    const duck = ac.createGain();
    out.connect(comp); comp.connect(limit); limit.connect(duck); duck.connect(dest);
    s.tail = limit; s.duck = duck; s.map = map;

    const sr = ac.sampleRate, r = rng(4243);
    const verb = ac.createConvolver();
    const ir = ac.createBuffer(2, Math.floor(sr * 1.8), sr);
    for (let c = 0; c < 2; c++) { const d = ir.getChannelData(c); for (let i = 0; i < d.length; i++) d[i] = (r() * 2 - 1) * Math.pow(1 - i / d.length, 3); }
    verb.buffer = ir;
    const verbOut = ac.createGain(); verbOut.gain.value = 0.22;
    verb.connect(verbOut); verbOut.connect(out);
    function bus(gain, wet, pan) {
      const g = ac.createGain(); g.gain.value = gain;
      let node = g;
      if (pan && ac.createStereoPanner) { const p = ac.createStereoPanner(); p.pan.value = pan; g.connect(p); node = p; }
      node.connect(out);
      if (wet) { const w = ac.createGain(); w.gain.value = wet; node.connect(w); w.connect(verb); }
      return g;
    }
    Object.assign(s, {
      chaos: bus(0.8, 0.15, 0), bassBus: bus(0.75, 0.04, 0), mel: bus(0.55, 0.25, 0.15), strumBus: bus(0.5, 0.2, -0.2),
      drums: bus(0.7, 0.06, 0), padBus: bus(0.6, 0.3, 0), sfx: bus(0.9, 0.18, 0), dry: bus(0.9, 0.04, 0)
    });
    s.noiseBuf = ac.createBuffer(1, sr * 2, sr);
    const nd = s.noiseBuf.getChannelData(0), nr = rng(77);
    for (let i = 0; i < nd.length; i++) nd[i] = nr() * 2 - 1;
    if (!pluckCaches.has(ac)) pluckCaches.set(ac, new Map());
    s.plucks = pluckCaches.get(ac);
    return s;
  }

  /* Instruments: each one takes song time, and does nothing outside the current window */
  function osc(dest, type, freq, t, dur, peak, o = {}) {
    if (!inWin(t) || freq > A.ac.sampleRate / 2 - 200) return;
    const ac = A.ac, w = at(t), a = o.a || 0.005, n = ac.createOscillator();
    n.type = type; n.frequency.setValueAtTime(freq, w);
    if (o.glide) n.frequency.exponentialRampToValueAtTime(o.glide, w + (o.glideT || dur));
    const g = ac.createGain();
    g.gain.setValueAtTime(0.0001, w); g.gain.exponentialRampToValueAtTime(peak, w + a); g.gain.exponentialRampToValueAtTime(0.0001, w + a + dur);
    let node = n;
    if (o.lp) { const f = ac.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = o.lp; n.connect(f); node = f; }
    node.connect(g); g.connect(dest);
    n.start(w); n.stop(w + a + dur + 0.05);
  }
  function noise(dest, t, d, o = {}) {
    if (!inWin(t)) return;
    const ac = A.ac, w = at(t), s = ac.createBufferSource();
    s.buffer = A.noiseBuf;
    const f = ac.createBiquadFilter(); f.type = o.type || 'highpass'; f.frequency.setValueAtTime(o.f || 7000, w);
    if (o.f2) f.frequency.exponentialRampToValueAtTime(o.f2, w + d);
    f.Q.value = o.q || 0.8;
    const a = o.a || 0.002, g = ac.createGain();
    g.gain.setValueAtTime(0.0001, w); g.gain.exponentialRampToValueAtTime(o.v || 0.1, w + a); g.gain.exponentialRampToValueAtTime(0.0001, w + a + d);
    s.connect(f); f.connect(g); g.connect(dest);
    s.start(w, (t * 7.31) % 1.4); s.stop(w + a + d + 0.05);
  }
  // A plucked string (Karplus-Strong), cached per note
  function pluckBuf(m) {
    const cache = A.plucks;
    if (cache.has(m)) return cache.get(m);
    const sr = A.ac.sampleRate, N = Math.max(2, Math.round(sr / mtof(m))), len = Math.floor(sr * 1.6);
    const b = A.ac.createBuffer(1, len, sr), d = b.getChannelData(0), r = rng(m * 131 + 7);
    let prev = 0;
    for (let i = 0; i < N; i++) { prev = prev * 0.5 + (r() * 2 - 1) * 0.5; d[i] = prev; }
    for (let i = N; i < len; i++) d[i] = 0.4985 * (d[i - N] + d[i - N + 1]);
    cache.set(m, b);
    return b;
  }
  function pluck(dest, t, m, v = 0.3, d = 0.6) {
    if (!inWin(t)) return;
    const ac = A.ac, w = at(t), s = ac.createBufferSource();
    s.buffer = pluckBuf(m);
    const g = ac.createGain(); g.gain.setValueAtTime(v, w); g.gain.setTargetAtTime(0, w + d, 0.05);
    s.connect(g); g.connect(dest); s.start(w); s.stop(w + d + 0.4);
  }
  function pad(dest, t, ms, d, v = 0.15) {
    if (!inWin(t)) return;
    const ac = A.ac, w = at(t);
    ms.forEach(m => [-7, 7].forEach(det => {
      const n = ac.createOscillator(); n.type = 'sawtooth'; n.frequency.value = mtof(m); n.detune.value = det;
      const f = ac.createBiquadFilter(); f.type = 'lowpass';
      f.frequency.setValueAtTime(500, w); f.frequency.linearRampToValueAtTime(2200, w + d * 0.4); f.frequency.linearRampToValueAtTime(900, w + d);
      const g = ac.createGain();
      g.gain.setValueAtTime(0.0001, w); g.gain.linearRampToValueAtTime(v / ms.length, w + Math.min(0.6, d * 0.3)); g.gain.setTargetAtTime(0.0001, w + d * 0.6, d * 0.15);
      n.connect(f); f.connect(g); g.connect(dest); n.start(w); n.stop(w + d + 1.5);
    }));
  }
  function buzz(dest, t, d = 0.3, v = 0.06) {
    if (!inWin(t)) return;
    const ac = A.ac, w = at(t), n = ac.createOscillator();
    n.type = 'square'; n.frequency.value = 170;
    const f = ac.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 600;
    const am = ac.createGain(); am.gain.value = 0.5;
    const lfo = ac.createOscillator(); lfo.frequency.value = 28;
    const lfoG = ac.createGain(); lfoG.gain.value = 0.5; lfo.connect(lfoG); lfoG.connect(am.gain);
    const g = ac.createGain(); g.gain.setValueAtTime(0.0001, w); g.gain.exponentialRampToValueAtTime(v, w + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, w + d);
    n.connect(f); f.connect(am); am.connect(g); g.connect(dest);
    n.start(w); lfo.start(w); n.stop(w + d + 0.05); lfo.stop(w + d + 0.05);
  }
  function riser(dest, t, d) {
    if (!inWin(t)) return;
    const ac = A.ac, w = at(t), n = ac.createOscillator();
    n.type = 'sawtooth'; n.frequency.setValueAtTime(110, w); n.frequency.exponentialRampToValueAtTime(660, w + d);
    const f = ac.createBiquadFilter(); f.type = 'lowpass'; f.frequency.setValueAtTime(300, w); f.frequency.exponentialRampToValueAtTime(4500, w + d);
    const g = ac.createGain(); g.gain.setValueAtTime(0.0001, w); g.gain.exponentialRampToValueAtTime(0.06, w + d);
    n.connect(f); f.connect(g); g.connect(dest); n.start(w); n.stop(w + d + 0.02);
  }
  const marimba = (dest, t, m, v = 0.3, d = 0.55) => { const f = mtof(m); osc(dest, 'sine', f, t, d, v); osc(dest, 'sine', f * 4, t, d * 0.25, v * 0.22); osc(dest, 'sine', f * 10.1, t, d * 0.08, v * 0.05); };
  const glock = (dest, t, m, v = 0.18, d = 1.4) => { const f = mtof(m); osc(dest, 'sine', f, t, d, v); osc(dest, 'sine', f * 2.76, t, d * 0.4, v * 0.35); osc(dest, 'sine', f * 5.4, t, d * 0.15, v * 0.12); };
  const bass = (dest, t, m, d = 0.4, v = 0.4) => { osc(dest, 'triangle', mtof(m), t, d, v, { lp: 900, a: 0.008 }); osc(dest, 'sine', mtof(m), t, d * 1.1, v * 0.8, { a: 0.008 }); };
  const strum = (dest, t, ms, v = 0.12, d = 0.3) => ms.forEach((m, i) => pluck(dest, t + i * 0.014, m, v, d));
  const kick = (dest, t, v = 0.7) => { osc(dest, 'sine', 150, t, 0.32, v, { glide: 45, glideT: 0.12, a: 0.002 }); noise(dest, t, 0.02, { type: 'lowpass', f: 2000, v: v * 0.15 }); };
  const hat = (dest, t, v = 0.05) => noise(dest, t, 0.04, { f: 8500, v });
  const shaker = (dest, t, v = 0.05) => noise(dest, t, 0.07, { type: 'bandpass', f: 6000, q: 1.2, v, a: 0.025 });
  const clap = (dest, t, v = 0.18) => { [0, 0.011, 0.022].forEach(dt => noise(dest, t + dt, 0.03, { type: 'bandpass', f: 1600, q: 1.5, v })); noise(dest, t + 0.03, 0.18, { type: 'bandpass', f: 1400, q: 1, v: v * 0.6 }); };
  const wood = (dest, t, f = 1800, v = 0.12) => { osc(dest, 'sine', f, t, 0.06, v, { a: 0.001 }); noise(dest, t, 0.015, { type: 'bandpass', f: f * 1.5, q: 4, v: v * 0.5 }); };
  const ding = (dest, t, m1, m2, v = 0.12) => { glock(dest, t, m1, v, 0.5); glock(dest, t + 0.09, m2, v, 0.7); };
  const whoosh = (dest, t, d = 0.45, v = 0.16, up = true) => noise(dest, t, d, { type: 'bandpass', f: up ? 350 : 3200, f2: up ? 3200 : 300, q: 0.9, v, a: d * 0.45 });
  const popS = (dest, t, f = 520, v = 0.14) => osc(dest, 'sine', f, t, 0.12, v, { glide: f * 1.8, glideT: 0.05, a: 0.002 });
  const tap = (dest, t, v = 0.05) => noise(dest, t, 0.05, { type: 'lowpass', f: 1400, v });
  const stamp = (dest, t, v = 0.9) => { osc(dest, 'sine', 110, t, 0.45, v, { glide: 38, glideT: 0.2, a: 0.002 }); noise(dest, t, 0.12, { type: 'lowpass', f: 900, v: v * 0.5 }); noise(dest, t + 0.001, 0.03, { f: 3000, v: v * 0.2 }); };
  const bloop = (dest, t, v = 0.15) => osc(dest, 'sine', 520, t, 0.16, v, { glide: 1040, glideT: 0.07, a: 0.003 });
  const crash = (dest, t, v = 0.12) => noise(dest, t, 1.6, { f: 5000, v, a: 0.004 });
  function scratch(dest, t, d, v = 0.035) {
    const n = Math.max(1, Math.floor(d / 0.06));
    for (let i = 0; i < n; i++) { const j = R(), f = R(), k = R(); noise(dest, t + i * 0.06 + j * 0.02, 0.05, { type: 'bandpass', f: 3000 + f * 1500, q: 2, v: v * (0.6 + k * 0.6), a: 0.01 }); }
  }
  function rip(dest, t, d = 0.8) {
    let x = t;
    while (x < t + d) { const dd = 0.012 + R() * 0.03, f = R(), v = R(); noise(dest, x, dd, { type: 'bandpass', f: 1800 + f * 2500, q: 0.8, v: 0.08 + v * 0.16 }); x += dd * (0.4 + R() * 0.6); }
    noise(dest, t + 0.001, d, { type: 'bandpass', f: 2500, q: 0.5, v: 0.05, a: d * 0.3 });
  }

  // A receipt printer: a short burst of dot-matrix chatter
  const printer = (dest, t, v = 0.05) => { for (let k = 0; k < 7; k++) noise(dest, t + k * 0.028, 0.022, { type: 'bandpass', f: 2600 + (k % 2) * 700, q: 2.5, v }); };
  // A phone ringing: two short trills
  const ring = (dest, t) => { for (let b = 0; b < 2; b++) for (let j = 0; j < 8; j++) osc(dest, 'sine', j % 2 ? 1400 : 1750, t + b * 0.42 + j * 0.045, 0.045, 0.028); };

  // The whole score, in song time. R is reset on every pass so random details land the same way each time.
  function score() {
    R = rng(4242);
    const { chaos, bassBus, mel, strumBus, drums, padBus, sfx, dry } = A;

    // 1. Low season (0–10s): a quiet wintry music box over a soft pad, a ticking clock
    const winter = [[57, 60, 64], [53, 57, 60], [48, 52, 55], [55, 59, 62]];
    for (let bar = 0; bar < 5; bar++) {
      const t0 = bar * 2, ch = winter[bar % 4];
      if (t0 >= T.cover1) break;
      pad(padBus, t0, ch.map(m => m + 12), 2.2, 0.1);
      [0, 0.5, 1.0, 1.5].forEach((dt, i) => { if (t0 + dt < T.cover1) glock(mel, t0 + dt, ch[[2, 1, 0, 1][i]] + 24, 0.05, 1.2); });
      for (let b = 0; b < 4; b++) if (t0 + b * 0.5 < T.cover1) wood(dry, t0 + b * 0.5, b % 2 ? 1500 : 1900, 0.035);
    }
    popS(dry, T.cal, 520, 0.1);
    scratch(dry, T.nob, 0.8, 0.03);
    // the bill lands: a heavy thud and a sour chord
    whoosh(sfx, T.bill - 0.25, 0.3, 0.1, false);
    kick(dry, T.bill + 0.2, 0.8); bass(bassBus, T.bill + 0.2, 34, 0.9, 0.5);
    [[46, 49, 53], [45, 48, 52]].forEach((c, i) => strum(chaos, T.bill + 0.3 + i * 0.8, c.map(m => m + 12), 0.12, 0.6));
    buzz(dry, T.bill + 0.9); buzz(dry, T.bill + 1.6);
    rip(dry, T.tear, 0.8);
    whoosh(sfx, T.rcIn - 0.2, 0.4, 0.1, false);
    QUIET.forEach(l => printer(dry, l.t));
    printer(dry, T.qTotal, 0.06);
    stamp(dry, T.zero, 0.95); crash(sfx, T.zero + 0.001, 0.1);
    [84, 88, 91, 96].forEach((m, i) => glock(sfx, T.zero + 0.1 + i * 0.08, m, 0.09, 1.0));
    strum(strumBus, T.zero + 0.02, [60, 64, 67, 72], 0.1, 0.8);

    // The song, in C major, from the improvement scene to the end card
    const G0 = T.cover1, END = T.end;
    const prog = [[48, 52, 55], [43, 47, 50], [45, 48, 52], [41, 45, 48]];
    const MEL = [
      [[0, 76, 1], [2, 79, 1], [3, 81, 1], [4, 79, 2], [6, 76, 2]],
      [[0, 74, 1], [2, 71, 1], [3, 74, 1], [4, 79, 2], [6, 74, 2]],
      [[0, 72, 1], [2, 76, 1], [3, 81, 1], [4, 79, 2], [6, 76, 2]],
      [[0, 77, 1], [2, 81, 1], [3, 79, 1], [4, 77, 1], [5, 76, 1], [6, 74, 2]]
    ];
    for (let b = 0; ; b++) {
      const t0 = G0 + b * 2;
      if (t0 >= END) break;
      if (t0 + 2 < A.winA || t0 > A.winB) continue; // nothing in this bar falls in the window
      // the trouble scene drops out of the song until the co-hosts arrive
      if (t0 >= T.cover2 - 0.4 && t0 < T.many - 0.4) continue;
      const ch = prog[b % 4];
      const sec = t0 < T.cover2 ? 'chat' : t0 < T.cover3 ? 'knows' : t0 < T.cover4 ? 'team' : 'build';
      [[0, 0, 0.42, 0.42], [0.75, 7, 0.2, 0.3], [1.0, 12, 0.36, 0.36], [1.5, 7, 0.2, 0.28], [1.75, 0, 0.2, 0.3]].forEach(([dt, iv, d, v]) => {
        if (t0 + dt < END) bass(bassBus, t0 + dt, ch[0] - 12 + iv, d, v);
      });
      if (sec !== 'build') MEL[b % 4].forEach(([e, m, l]) => {
        const tt = t0 + e * 0.25;
        if (tt < END) marimba(mel, tt, m + (sec === 'team' && b % 2 ? 12 : 0), sec === 'chat' ? 0.17 : 0.24, 0.25 * l + 0.25);
      });
      for (let k = 0; k < 4; k++) {
        const tt = t0 + k * 0.5 + 0.25;
        if (tt < END) strum(strumBus, tt, ch.map(x => x + 12), sec === 'chat' ? 0.06 : 0.09, 0.18);
      }
      for (let k = 0; k < 8; k++) { const tt = t0 + k * 0.25; if (tt < END) shaker(drums, tt, k % 2 ? 0.035 : 0.05); }
      if (sec === 'knows' || sec === 'team') { kick(drums, t0); kick(drums, t0 + 1); clap(drums, t0 + 0.5, 0.12); clap(drums, t0 + 1.5, 0.12); }
      if (sec === 'chat') kick(drums, t0, 0.5);
      if (sec === 'team') for (let k = 0; k < 16; k++) hat(drums, t0 + k * 0.125, k % 2 ? 0.02 : 0.035);
    }

    // 2. Make it better: a long bill prints, the fixes get ticked, a short bill prints, and the price drops
    whoosh(sfx, T.cover1, 0.5, 0.14);
    MONTH1.forEach(l => { printer(dry, l.t); glock(sfx, l.t + 0.12, l.amt > 1 ? 88 : 91, 0.07, 0.5); });
    popS(dry, T.fixIn, 600, 0.12);
    T.fix.forEach((ft, i) => { scratch(dry, ft, 0.25, 0.04); glock(sfx, ft + 0.15, [84, 88, 91][i], 0.1, 0.9); });
    whoosh(sfx, T.m2In - 0.1, 0.4, 0.1, false);
    MONTH2.forEach(l => { printer(dry, l.t); glock(sfx, l.t + 0.12, 91, 0.06, 0.5); });
    // the price slides down: a falling slide whistle, then a happy chime
    osc(sfx, 'sine', 1400, T.arrow, 0.6, 0.06, { glide: 500, glideT: 0.55, a: 0.02 });
    [96, 91, 88, 84].forEach((m, i) => glock(sfx, T.arrow + 0.45 + i * 0.07, m, 0.08, 0.8));

    // 3. Trouble at 2am: anxious pizzicato, buzzing phone, then the co-hosts pop in one by one
    whoosh(sfx, T.cover2, 0.55, 0.15, false);
    const tense = [[57, 60, 64], [56, 59, 64]];
    for (let x = T.cover2 + 0.2, i = 0; x < T.many - 0.4; x += 0.25, i++) {
      const ch = tense[Math.floor(i / 8) % 2];
      pluck(chaos, x, ch[[0, 1, 2, 1][i % 4]] + 12, 0.18, 0.2);
      if (i % 4 === 0) bass(chaos, x, ch[0] - 12, 0.3, 0.4);
      if (i % 2 === 0) wood(chaos, x, i % 4 ? 1500 : 1900, 0.06);
    }
    riser(chaos, T.many - 2.2, 2.0);
    for (let x = T.cover2 + 0.6; x < T.fixed; x += 0.6) noise(dry, x, 0.25, { type: 'bandpass', f: 900, q: 0.7, v: 0.012 }); // dripping water hiss
    TROUBLE.forEach((n, i) => { ding(sfx, n.t, 88, 84, 0.08); buzz(dry, n.t); });
    ring(sfx, T.trouble[2] + 0.4);
    pad(padBus, T.many, [60, 64, 67, 72], 3.0, 0.18);
    T.crew.forEach((ct, i) => { popS(dry, ct, 420 + i * 120, 0.14); glock(sfx, ct + 0.25, [84, 86, 88, 91][i], 0.1, 0.9); });
    T.back.forEach((bt, i) => popS(dry, bt, 900 + i * 90, 0.08));
    [96, 100, 103].forEach((m, i) => glock(sfx, T.thanks + i * 0.08, m, 0.07, 0.8));

    // 3b. The bill climbs past €15 and the cap stamp lands
    whoosh(sfx, T.cover3, 0.55, 0.15);
    CAPL.forEach(l => {
      printer(dry, l.t);
      const at0 = l.t + 0.12;
      [84, 88, 91, 96].slice(0, l.amt >= 10 ? 4 : 3).forEach((m, i) => glock(sfx, at0 + i * 0.06, m, 0.1, 0.7));
      popS(dry, at0, 520, 0.1);
    });
    for (let x = T.capLines[2] + 0.2; x < T.cap - 0.05; x += 0.07) noise(drums, x, 0.04, { type: 'bandpass', f: 1700, q: 0.9, v: 0.03 + (x - T.capLines[2]) * 0.04 });
    stamp(dry, T.cap, 0.9); crash(sfx, T.cap + 0.001, 0.12); strum(strumBus, T.cap + 0.002, [60, 64, 67, 72], 0.14, 0.8);
    [96, 100, 103, 108].forEach((m, i) => glock(sfx, T.cap + 0.1 + i * 0.07, m, 0.06, 0.8));

    // 4. The end card: three tags pop, a snare roll under the ransom letters, then the final chord
    whoosh(sfx, T.cover4, 0.55, 0.15, false);
    T.tags.forEach((tt, i) => { popS(dry, tt, 600 + i * 140, 0.12); glock(sfx, tt + 0.05, [84, 88, 91][i], 0.08, 0.8); });
    scratch(dry, T.human, 1.2, 0.025);
    T.pay.forEach((t, i) => { if (i !== 3 && i !== 6 && i !== 10) popS(dry, t, 420 + i * 45, 0.1); });
    for (let x = T.pay[0]; x < END - 0.02; x += lerp(0.12, 0.04, (x - T.pay[0]) / 1.4)) noise(drums, x, 0.05, { type: 'bandpass', f: 1800, q: 0.9, v: 0.04 + (x - T.pay[0]) * 0.08 });
    stamp(dry, END, 1); crash(sfx, END + 0.001, 0.14);
    pad(padBus, END, [48, 55, 60, 64, 67], 4.0, 0.22);
    bass(bassBus, END, 36, 2.8, 0.5);
    strum(strumBus, END + 0.02, [60, 64, 67, 72, 76], 0.16, 2.0);
    [84, 88, 91, 96].forEach((m, i) => glock(mel, END + 0.25 + i * 0.11, m, 0.12, 1.6));
    popS(dry, T.logo, 700, 0.1); popS(dry, T.button, 880, 0.1); scratch(dry, T.circle, 0.5, 0.03);
  }

  /* ───────────── The player ───────────── */
  const playBtn = root.querySelector('.film-play');
  const toggleBtn = root.querySelector('.film-toggle');
  const muteBtn = root.querySelector('.film-mute');
  const fullBtn = root.querySelector('.film-full');
  const seek = root.querySelector('.film-seek');
  const POSTER = 32.2, AHEAD = 0.3;

  let state = 'idle', offset = POSTER, startAt = 0, clockStart = 0, muted = false, seeking = false, ready = false;
  let actx = null, master = null, session = null, timer = 0;

  // The narrator: one pre-recorded track per language (voice/<lang>.m4a, made with narration/ in the
  // outreach folder). WINDOWS are the seconds where the narrator speaks, used to duck the music.
  // English only for now: voice/payg-en.m4a, made with narration_payg/ in the outreach folder.
  // If the file isn't there, the film simply plays with music only.
  const VOICE_LANG = 'en';
  const WINDOWS = [[0.4, 9.6], [10.4, 20.0], [20.9, 28.2], [28.8, 34.6], [36.4, 44.5]];
  const DUCK = 0.4;
  let voiceBytes = null, voiceBuf = null, voiceDecoding = null;
  // Fetch the file early (no sound needed for that), decode it once the audio context exists
  function fetchVoice() {
    if (!voiceBytes) voiceBytes = fetch('/voice/payg-' + VOICE_LANG + '.m4a?v=20261206a').then(r => (r.ok ? r.arrayBuffer() : null)).catch(() => null);
    return voiceBytes;
  }
  function decodeVoice() {
    if (!voiceDecoding) voiceDecoding = fetchVoice().then(bytes => bytes && new Promise((res, rej) => {
      const p = actx.decodeAudioData(bytes, res, rej);
      if (p && p.then) p.then(res, rej);
    })).then(buf => {
      voiceBuf = buf || null;
      if (voiceBuf && state === 'playing' && session) attachVoice(session);
    }).catch(() => null);
    return voiceDecoding;
  }
  // Start the narrator in a sound session from the current film time, and duck the music around each line
  function attachVoice(s) {
    if (!voiceBuf || s.voice || s.ac !== actx) return;
    const from = Math.max(s.songStart, s.songStart + (actx.currentTime - s.ctxStart) + 0.05);
    if (from >= voiceBuf.duration) return;
    const src = actx.createBufferSource();
    src.buffer = voiceBuf; src.connect(master);
    src.start(s.map(from), from);
    s.voice = src;
    const g = s.duck.gain;
    WINDOWS.forEach(([a, b]) => {
      if (b + 0.1 <= from) return;
      g.setTargetAtTime(DUCK, s.map(Math.max(a - 0.2, from)), 0.06);
      g.setTargetAtTime(1, s.map(Math.max(b + 0.1, from)), 0.25);
    });
  }

  function setState(s) {
    state = s; root.dataset.state = s;
    toggleBtn.setAttribute('aria-label', tr(s === 'playing' ? 'Pause' : 'Play'));
    playBtn.setAttribute('aria-label', tr(s === 'ended' ? 'Play the film again' : 'Play the film, with sound'));
  }
  function now() {
    if (state !== 'playing') return offset;
    if (session) return Math.max(offset, actx.currentTime - startAt);
    return Math.max(offset, (performance.now() - clockStart) / 1000);
  }
  // Keep the next AHEAD seconds of the score scheduled
  function fill() {
    if (!session) return;
    A = session;
    const until = Math.min(actx.currentTime - startAt + AHEAD, DUR + 1);
    if (until <= A.winB) return;
    A.winA = A.winB; A.winB = until;
    score();
  }
  function startSound() {
    if (actx && actx.state === 'running') {
      const ctxStart = actx.currentTime + 0.05;
      session = newSession(actx, master, offset, ctxStart);
      startAt = ctxStart - offset;
      attachVoice(session);
      fill();
      timer = setInterval(fill, 40);
    } else clockStart = performance.now() - offset * 1000;
  }
  function stopSound() {
    clearInterval(timer);
    if (session) {
      session.tail.disconnect();
      if (session.voice) { try { session.voice.stop(); } catch (e) { /* already stopped */ } session.voice.disconnect(); }
      session = null;
    }
  }
  async function play() {
    if (state === 'playing' || state === 'loading') return;
    if (state === 'idle' || state === 'ended') offset = 0;
    // The audio context has to start inside the click
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!actx && AC) {
      actx = new AC();
      master = actx.createGain(); master.gain.value = muted ? 0 : 1; master.connect(actx.destination);
    }
    if (actx && actx.state !== 'running') {
      // If the browser won't start the sound, the film still plays, silently
      setState('loading');
      try { await Promise.race([actx.resume(), new Promise(r => setTimeout(r, 400))]); } catch (e) { /* stays silent */ }
    }
    // Give the narrator up to 1.5s to be ready, so the first line isn't cut; if it's late it joins mid-film
    if (actx && actx.state === 'running' && !voiceBuf) {
      setState('loading');
      await Promise.race([decodeVoice(), new Promise(r => setTimeout(r, 1500))]);
      if (state !== 'loading') return;
    }
    startSound();
    setState('playing');
    requestAnimationFrame(loop);
  }
  function pause() {
    if (state !== 'playing') return;
    offset = now(); stopSound(); setState('paused'); render(offset);
  }
  function seekTo(x) {
    const was = state === 'playing';
    if (was) stopSound();
    offset = clamp(x, 0, DUR - 0.05);
    if (state === 'ended') setState('paused');
    if (was) startSound(); else render(offset);
  }
  function loop() {
    if (state !== 'playing') return;
    const t = now();
    if (t >= DUR) { offset = DUR; render(DUR); setState('ended'); seek.value = DUR; setTimeout(stopSound, 600); return; }
    render(t);
    if (!seeking) seek.value = t.toFixed(2);
    requestAnimationFrame(loop);
  }

  playBtn.addEventListener('click', play);
  toggleBtn.addEventListener('click', () => (state === 'playing' ? pause() : play()));
  canvas.addEventListener('click', () => (state === 'playing' ? pause() : play()));
  muteBtn.addEventListener('click', () => {
    muted = !muted;
    muteBtn.setAttribute('aria-pressed', String(muted));
    muteBtn.setAttribute('aria-label', tr(muted ? 'Unmute' : 'Mute'));
    if (master) master.gain.value = muted ? 0 : 1;
  });
  // Full screen. iPhones only allow it for their own video player, so there the film fills the
  // screen itself (turned sideways when the phone is upright), with a close button.
  function fakeFull(on) {
    root.classList.toggle('is-full', on);
    document.documentElement.classList.toggle('film-locked', on);
    fullBtn.setAttribute('aria-label', tr(on ? 'Exit full screen' : 'Full screen'));
    fit(); if (ready && state !== 'playing') render(offset);
  }
  fullBtn.addEventListener('click', () => {
    if (root.classList.contains('is-full')) return fakeFull(false);
    if (document.fullscreenElement || document.webkitFullscreenElement) {
      (document.exitFullscreen || document.webkitExitFullscreen).call(document);
      return;
    }
    const req = root.requestFullscreen || root.webkitRequestFullscreen;
    if (!req) return fakeFull(true);
    try {
      const p = req.call(root);
      if (p && p.catch) p.catch(() => fakeFull(true));
    } catch (e) { fakeFull(true); }
  });
  const closeBtn = root.querySelector('.film-close');
  if (closeBtn) closeBtn.addEventListener('click', () => fakeFull(false));
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && root.classList.contains('is-full')) fakeFull(false); });
  seek.max = DUR;
  seek.addEventListener('pointerdown', () => { seeking = true; });
  seek.addEventListener('pointerup', () => { seeking = false; });
  seek.addEventListener('input', () => seekTo(parseFloat(seek.value)));
  document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });

  // Pause when the film scrolls out of view
  if ('IntersectionObserver' in window) new IntersectionObserver(entries => { if (!entries[0].isIntersecting) pause(); }, { threshold: 0.2 }).observe(root);
  if ('ResizeObserver' in window) new ResizeObserver(() => { fit(); if (ready && state !== 'playing') render(offset); }).observe(canvas);
  document.addEventListener('fullscreenchange', () => { fit(); if (ready && state !== 'playing') render(offset); });

  const fonts = [HAND(700, 40), HAND(400, 40), SANS(500, 20), SANS(600, 20), SANS(700, 40), SANS(800, 40)];
  Promise.all(fonts.map(f => (document.fonts ? document.fonts.load(f, 'AaĄąĘęŁłŻżŹźŚśĆćŃńÓóÀàÉéÈèÇçÑñ¿¡€') : null))).catch(() => {}).then(() => {
    makeTextures(); fit(); ready = true; setState('idle'); render(POSTER);
    setTimeout(fetchVoice, 1500); // download the narrator quietly once the page has settled
  });

  // For checking by hand: .film.show(27) draws a frame; .film.renderSound(46, 50) renders that slice offline
  root.film = {
    show: x => { offset = x; render(x); },
    renderSound(a, b) {
      const OAC = window.OfflineAudioContext || window.webkitOfflineAudioContext, sr = 44100;
      const ac = new OAC(2, Math.ceil(sr * (b - a + 0.5)), sr);
      A = newSession(ac, ac.destination, a, 0);
      A.winA = a; A.winB = b;
      score();
      return ac.startRendering();
    },
    duration: DUR
  };
})();
