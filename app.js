/* Ljuda ihop — fonemisk medvetenhet för barn 4–7 år.
   Nivå 1: hör ordet (första ljudet förlängt) och tryck på rätt bokstav.
   Nivå 2: hör ordet först med första ljudet, sedan med sista — lägg båda bokstäverna i ramen
           i rätt ordning.
*/
'use strict';

/* Skolappars kodsnutt: rapportera omgångar */
function skolStart() { try { window.skolappar?.event('round_start'); } catch (e) {} }
function skolKlar(pct) { try { window.skolappar?.event('round_done', Math.max(0, Math.min(100, Math.round(pct)))); } catch (e) {} }
function skolNiva(n) { try { window.skolappar?.event('level', Math.max(1, Math.min(50, Math.round(n)))); } catch (e) {} }

const c = document.getElementById('c');
const ctx = c.getContext('2d');
const FONT = '"Trebuchet MS", ui-rounded, system-ui, sans-serif';

let W = 0, H = 0, DPR = 1, L = {}, hits = [];
const ERRS = [];
window.__errs = ERRS;

/* ---------------------------------------------------------------- data */

const ORD = [
  { id: 'sol', w: 'sol', f: 's', l: 'l' },
  { id: 'mane', w: 'måne', f: 'm', l: 'e' },
  { id: 'boll', w: 'boll', f: 'b', l: 'l' },
  { id: 'fisk', w: 'fisk', f: 'f', l: 'k' },
  { id: 'hund', w: 'hund', f: 'h', l: 'd' },
  { id: 'katt', w: 'katt', f: 'k', l: 't' },
  { id: 'tag', w: 'tåg', f: 't', l: 'g' },
  { id: 'bok', w: 'bok', f: 'b', l: 'k' },
  { id: 'lov', w: 'löv', f: 'l', l: 'v' },
  { id: 'bil', w: 'bil', f: 'b', l: 'l' },
  { id: 'ko', w: 'ko', f: 'k', l: 'o' },
  { id: 'hatt', w: 'hatt', f: 'h', l: 't' }
];
/* ord som funkar i nivå 2 (första och sista ljudet olika, båda ritbara) */
const BYGG = ['sol', 'hund', 'fisk', 'tag', 'bok', 'hatt'];
const BOKSTAVER = ['s', 'm', 'b', 'f', 'h', 'k', 't', 'l', 'd', 'g', 'v', 'o', 'e'];
const RUNDOR = 6;

const C = {
  bak1: '#eaf3e2', bak2: '#cfe4bd',
  kort: '#fffaf3', kortKant: '#c9a97c',
  trad: '#4a6b3a', tradMork: '#2f4a24',
  gul: '#ffc93c', gulMork: '#e9a72a',
  rod: '#e2685f', bla: '#5b9bd5', vit: '#ffffff',
  textMork: '#3f3a34', dim: '#7d7568',
  brick: '#fff4e2', brickKant: '#d9b284', brickTryck: '#ffe6bd'
};

/* ---------------------------------------------------------------- ljud */

let actx = null;
function audio() {
  if (!actx) { try { actx = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { actx = null; } }
  if (actx && actx.state === 'suspended') actx.resume();
  return actx;
}
function tone(f, dur, vol, type, slide) {
  const a = audio(); if (!a) return;
  try {
    const o = a.createOscillator(), g = a.createGain();
    o.type = type || 'sine';
    o.frequency.setValueAtTime(f, a.currentTime);
    if (slide) o.frequency.linearRampToValueAtTime(slide, a.currentTime + dur);
    g.gain.setValueAtTime(0.0001, a.currentTime);
    g.gain.linearRampToValueAtTime(vol || 0.18, a.currentTime + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, a.currentTime + dur);
    o.connect(g); g.connect(a.destination);
    o.start(); o.stop(a.currentTime + dur + 0.02);
  } catch (e) { }
}
function pling() { tone(880, 0.16, 0.16, 'sine'); setTimeout(() => tone(1320, 0.22, 0.14, 'sine'), 90); }
function brum() { tone(220, 0.22, 0.11, 'triangle', 160); }
function klick() { tone(520, 0.07, 0.10, 'square'); }

let voice = null, svRöst = true;

function speak(text, opt) {
  /* rösten är en inspelad mp3-fil (Shipholm TTS) – saknas den är appen tyst */
  if (!text) return;
  if (window.__rost && window.__rost(text)) return;
}
/* "sssol" — första ljudet hörs som en kant i ordet. "solll" för sista. */
function tung(w, sist) {
  return sist ? w + w[w.length - 1] + w[w.length - 1] + w[w.length - 1]
              : w[0] + w[0] + w[0] + w.slice(1);
}

/* ---------------------------------------------------------------- läge */

let G = {
  läge: 'intro',      // intro | ett | två | klar
  niva: 1,
  ord: null,
  val: [],            // brickor
  rätta: [],          // rätt svar i ordning (nivå 2: [f, l])
  ordning: [],        // nivå 2: ordningen på orden
  placerade: [],      // nivå 2: bokstäver i ramen
  runda: 0,
  stjärnor: 0,
  t: 0,
  klarade: 0,
  anim: null,         // {typ:'ratt'|'fel', t}
  rättT: 0,
  klarT: 0,
  talat: 0,
  sedan: 0,
  felT: 0             // efter ett fel: tryck väntar tills "Nästan" hunnit sägas
};
let igenTimer = null;  // "lyssna igen" efter ett fel – avbryts när rundan är avgjord
function ingetIgen() { if (igenTimer) { clearTimeout(igenTimer); igenTimer = null; } }

function blanda(a) {
  const b = a.slice();
  for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); const t = b[i]; b[i] = b[j]; b[j] = t; }
  return b;
}
function hitta(id) { return ORD.filter(o => o.id === id)[0]; }

/* ---------------------------------------------------------------- spel */

function starta(niva) {
  skolStart();
  skolNiva(niva);
  G.niva = niva;
  G.runda = 0; G.stjärnor = 0;
  G.ordning = blanda(BYGG);
  G.läge = niva === 1 ? 'ett' : 'två';
  nästaRunda();
}
function nästaRunda() {
  ingetIgen();
  G.anim = null; G.rättT = 0; G.felT = 0; G.placerade = []; G.sedan = G.t;
  if (G.runda >= RUNDOR) {
    G.läge = 'klar'; G.klarT = 0;
    try {
      const n = parseInt(localStorage.getItem('ljudaihop-klarade') || '0', 10) || 0;
      localStorage.setItem('ljudaihop-klarade', String(n + 1));
      G.klarade = n + 1;
    } catch (e) { }
    speak('Bra jobbat!', { now: true });
    pling();
    skolKlar(G.stjärnor / RUNDOR * 100);
    return;
  }
  G.runda++;
  if (G.niva === 1) {
    const pool = blanda(ORD), valda = [], sedda = {};
    for (let i = 0; i < pool.length && valda.length < 3; i++) {
      const o = pool[i];
      if (!sedda[o.f]) { sedda[o.f] = 1; valda.push(o.f); }
    }
    G.ord = pool.filter(o => o.f === valda[0])[0];
    G.rätta = [G.ord.f];
    G.val = blanda(valda);
  } else {
    const o = hitta(G.ordning[(G.runda - 1) % G.ordning.length]);
    G.ord = o;
    G.rätta = [o.f, o.l];
    const extra = blanda(BOKSTAVER.filter(b => b !== o.f && b !== o.l)).slice(0, 2);
    G.val = blanda([o.f, o.l].concat(extra));
  }
  sägUppdrag();
}
function sägUppdrag() {
  G.talat = G.t;
  if (G.niva === 1) {
    speak(tung(G.ord.w, false), { now: true });
  } else {
    speak(tung(G.ord.w, false), { now: true });
    speak(tung(G.ord.w, true));
  }
}

function rätt() {
  ingetIgen();
  pling();
  G.stjärnor++;
  G.anim = { typ: 'ratt', t: 0 };
  G.rättT = 1.7;
  if (G.niva === 1) speak('Rätt!', { now: true });
  else { speak(G.ord.w + '!', { now: true, rate: 0.95 }); }
}
function fel(tryckt) {
  brum();
  G.anim = { typ: 'fel', t: 0 };
  G.felT = 1.6;   // nivå 2: de lagda bokstäverna syns tills dess, sedan töms ramen
  speak('Nästan. Lyssna igen.', { now: true });
  ingetIgen();
  igenTimer = setTimeout(() => { igenTimer = null; if (G.läge === 'ett' || G.läge === 'två') sägUppdrag(); }, 1600);
}

function tryck(id) {
  if (G.läge === 'intro') {
    ingetIgen();
    if (id === 'n1') { audio(); klick(); starta(1); }
    else if (id === 'n2') { audio(); klick(); starta(2); }
    return;
  }
  if (G.läge === 'klar') {
    if (id === 'igen') { audio(); klick(); starta(G.niva); }
    else if (id === 'meny') { audio(); klick(); G.läge = 'intro'; }
    return;
  }
  if (G.rättT > 0) return;                       // vänta ut berömmet
  if (G.felT > 0) return;                        // låt "Nästan. Lyssna igen." höras först
  if (id === 'har') { audio(); klick(); sägUppdrag(); return; }

  if (G.läge === 'ett') {
    const bok = G.val[parseInt(id.slice(1), 10)];
    if (bok === G.ord.f) rätt(); else fel(bok);
    return;
  }
  /* nivå 2 */
  if (id.indexOf('t') === 0) {
    const bok = G.val[parseInt(id.slice(1), 10)];
    klick();
    /* varje bricka säger sitt eget ljud – samma vilken ruta den hamnar i,
       så ljudet aldrig avslöjar om valet var rätt */
    speak(bok + bok + bok, { rate: 0.9 });
    G.placerade.push(bok);
    if (G.placerade.length === 2) {
      if (G.placerade[0] === G.rätta[0] && G.placerade[1] === G.rätta[1]) rätt();
      else fel(bok);   // ramen töms när felT är slut (update)
    }
    return;
  }
  if (id === 'slot0' || id === 'slot1') {
    G.placerade = [];
    klick();
  }
}

/* ---------------------------------------------------------------- layout */

function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }

function layout() {
  const land = W > H;
  const s = clamp(Math.min(W, H) / 780, 0.78, 1.25);
  L = { land: land, s: s, läge: G.läge, starsY: Math.max(26, 30 * s), starR: 13 * s };
  L.har = { x: W - 52 * s, y: Math.max(26, 30 * s), r: 26 * s };

  if (G.läge === 'två') {
    if (land) {
      L.kort = { x: W * 0.26, y: H * 0.50, w: Math.min(W * 0.40, H * 0.66) };
      L.slotR = Math.min(W * 0.085, H * 0.18, 96 * s);
      const sr = L.slotR;
      const cy = H * 0.30;
      L.slots = [{ x: W * 0.70 - sr * 1.15, y: cy, r: sr }, { x: W * 0.70 + sr * 1.15, y: cy, r: sr }];
      const ts = Math.min(W * 0.115, H * 0.26, 132 * s);
      const gap = ts * 1.16;
      L.ts = ts;
      L.brickor = [0, 1, 2, 3].map(i => ({ x: W * 0.70 + (i - 1.5) * gap, y: H * 0.74, r: ts }));
      L.kotten = { x: W * 0.11, y: H * 0.97, size: Math.min(W * 0.12, 150) };
    } else {
      L.kort = { x: W / 2, y: H * 0.19, w: Math.min(W * 0.52, H * 0.24) };
      L.slotR = Math.min(W * 0.20, 104 * s);
      const sr = L.slotR, cy = H * 0.40;
      L.slots = [{ x: W / 2 - sr * 1.15, y: cy, r: sr }, { x: W / 2 + sr * 1.15, y: cy, r: sr }];
      const ts = Math.min(W * 0.20, 132 * s);
      const gap = ts * 1.16;
      L.ts = ts;
      L.brickor = [0, 1, 2, 3].map(i => ({ x: W / 2 + (i - 1.5) * gap, y: H * 0.74, r: ts }));
      L.kotten = { x: W * 0.14, y: H * 0.55, size: Math.min(W * 0.20, 150) };
    }
  } else {
    if (land) {
      L.kort = { x: W * 0.26, y: H * 0.48, w: Math.min(W * 0.42, H * 0.70) };
      const ts = Math.min(W * 0.15, H * 0.30, 168 * s);
      const gap = ts * 1.16;
      L.ts = ts;
      L.brickor = [0, 1, 2].map(i => ({ x: W * 0.70 + (i - 1) * gap, y: H * 0.56, r: ts }));
      L.kotten = { x: W * 0.10, y: H * 0.97, size: Math.min(W * 0.13, 160) };
    } else {
      L.kort = { x: W / 2, y: H * 0.27, w: Math.min(W * 0.64, H * 0.30) };
      const ts = Math.min(W * 0.24, 150 * s);
      const gap = ts * 1.16;
      L.ts = ts;
      L.brickor = [0, 1, 2].map(i => ({ x: W / 2 + (i - 1) * gap, y: H * 0.76, r: ts }));
      L.kotten = { x: W * 0.17, y: H * 0.58, size: Math.min(W * 0.26, 170) };
    }
  }
  /* startsidan */
  L.meny = [];
  const bw = L.land ? Math.min(W * 0.56, 600) : Math.min(W * 0.78, 640);
  const bh = clamp(Math.min(W, H) * 0.155, 92, 150);
  const cx = L.land ? W * 0.42 : W / 2;
  const y0 = L.land ? H * 0.42 : H * 0.46;
  L.meny.push({ id: 'n1', x: cx - bw / 2, y: y0, w: bw, h: bh, titel: 'Första ljudet', ikon: 'lys' });
  L.meny.push({ id: 'n2', x: cx - bw / 2, y: y0 + bh * 1.28, w: bw, h: bh, titel: 'Första och sista', ikon: 'tva' });
}

function resize() {
  DPR = Math.min(window.devicePixelRatio || 1, 2);
  W = Math.max(300, window.innerWidth); H = Math.max(300, window.innerHeight);
  c.width = Math.round(W * DPR); c.height = Math.round(H * DPR);
  c.style.width = W + 'px'; c.style.height = H + 'px';
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  layout();
}

/* ---------------------------------------------------------------- bilder */

function ruta(p, f, kant, lw) {
  ctx.beginPath(); ctx.moveTo(p[0][0], p[0][1]); for (let i = 1; i < p.length; i++) ctx.lineTo(p[i][0], p[i][1]); ctx.closePath();
  if (f) { ctx.fillStyle = f; ctx.fill(); }
  if (kant) { ctx.strokeStyle = kant; ctx.lineWidth = lw || 2.4; ctx.stroke(); }
}
function ell(x, y, rx, ry, f, kant, lw) {
  ctx.beginPath(); ctx.ellipse(x, y, rx, ry, 0, 0, 7);
  if (f) { ctx.fillStyle = f; ctx.fill(); }
  if (kant) { ctx.strokeStyle = kant; ctx.lineWidth = lw || 2.4; ctx.stroke(); }
}
function cir(x, y, r, f, kant, lw) {
  ctx.beginPath(); ctx.arc(x, y, r, 0, 7);
  if (f) { ctx.fillStyle = f; ctx.fill(); }
  if (kant) { ctx.strokeStyle = kant; ctx.lineWidth = lw || 2.4; ctx.stroke(); }
}
function rr(x, y, w, h, r, f, kant, lw) {
  ctx.beginPath();
  const k = Math.min(r, w / 2, h / 2);
  ctx.moveTo(x + k, y); ctx.lineTo(x + w - k, y); ctx.quadraticCurveTo(x + w, y, x + w, y + k);
  ctx.lineTo(x + w, y + h - k); ctx.quadraticCurveTo(x + w, y + h, x + w - k, y + h);
  ctx.lineTo(x + k, y + h); ctx.quadraticCurveTo(x, y + h, x, y + h - k);
  ctx.lineTo(x, y + k); ctx.quadraticCurveTo(x, y, x + k, y); ctx.closePath();
  if (f) { ctx.fillStyle = f; ctx.fill(); }
  if (kant) { ctx.strokeStyle = kant; ctx.lineWidth = lw || 2.4; ctx.stroke(); }
}
function ogon(x, y, r) {
  cir(x, y, r, '#fff', '#8a6a4a', 1.6); cir(x, y + r * 0.1, r * 0.45, '#241a10');
}

const BILDER = {
  sol: () => {
    ctx.strokeStyle = '#e9a72a'; ctx.lineWidth = 7; ctx.lineCap = 'round';
    for (let i = 0; i < 8; i++) {
      const a = i * Math.PI / 4;
      ctx.beginPath();
      ctx.moveTo(50 + Math.cos(a) * 30, 50 + Math.sin(a) * 30);
      ctx.lineTo(50 + Math.cos(a) * 45, 50 + Math.sin(a) * 45);
      ctx.stroke();
    }
    cir(50, 50, 26, '#ffc93c', '#e9a72a', 3);
    cir(41, 42, 6, 'rgba(255,255,255,.55)');
  },
  mane: () => {
    cir(48, 48, 30, '#f2d98a', '#d9b968', 3);
    cir(64, 38, 27, C.kort);
    cir(23, 66, 7, '#f2d98a'); cir(84, 22, 5, '#f2d98a');
  },
  boll: () => {
    ctx.save();
    ctx.beginPath(); ctx.arc(50, 52, 30, 0, 7); ctx.clip();
    ctx.fillStyle = '#e2685f'; ctx.fillRect(0, 0, 100, 100);
    rr(16, 63, 68, 15, 7, '#f4f0e6', null, 0);
    rr(16, 30, 68, 9, 4, '#f0a49e', null, 0);
    ctx.restore();
    cir(50, 52, 30, null, '#bc4a44', 3.4);
    cir(40, 38, 8, 'rgba(255,255,255,.5)');
  },
  fisk: () => {
    ctx.fillStyle = '#4f8fc8';
    ruta([[16, 50], [38, 28], [38, 72]], '#4f8fc8'); ctx.fill();
    ctx.strokeStyle = '#3c6f9c'; ctx.lineWidth = 2.6; ctx.stroke();
    ell(52, 52, 29, 21, '#5b9bd5', '#3c6f9c', 3.2);
    ruta([[50, 34], [62, 16], [68, 40]], '#4f8fc8'); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.arc(38, 52, 8, -1.1, 1.1);
    ctx.strokeStyle = '#3c6f9c'; ctx.lineWidth = 2.4; ctx.stroke();
    ctx.beginPath(); ctx.moveTo(78, 50); ctx.quadraticCurveTo(84, 54, 78, 58);
    ctx.strokeStyle = '#cfe6f5'; ctx.lineWidth = 2.4; ctx.stroke();
    ogon(70, 44, 6);
  },
  hund: () => {
    ruta([[20, 34], [30, 18], [44, 30]], '#8a5a2b');
    ruta([[80, 34], [70, 18], [56, 30]], '#8a5a2b');
    rr(26, 30, 48, 46, 18, '#b07a3f', '#7d5228', 3);
    rr(34, 54, 32, 24, 10, '#e8d0ac', '#b89a70', 2.4);
    ell(50, 60, 8, 6, '#3f3a34');
    ogon(40, 46, 6.5); ogon(60, 46, 6.5);
    ctx.strokeStyle = '#7d5228'; ctx.lineWidth = 2.4;
    ctx.beginPath(); ctx.moveTo(50, 66); ctx.lineTo(50, 74); ctx.stroke();
  },
  katt: () => {
    ruta([[22, 36], [26, 12], [48, 30]], '#9aa0a6');
    ruta([[78, 36], [74, 12], [52, 30]], '#9aa0a6');
    ruta([[30, 32], [32, 20], [44, 30]], '#d9a3a3');
    ruta([[70, 32], [68, 20], [56, 30]], '#d9a3a3');
    cir(50, 50, 27, '#b9bec3', '#82888d', 3);
    ogon(41, 46, 6.5); ogon(59, 46, 6.5);
    ruta([[47, 56], [53, 56], [50, 61]], '#d9657a');
    ctx.strokeStyle = '#5f6469'; ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(30, 58); ctx.lineTo(12, 54); ctx.moveTo(30, 62); ctx.lineTo(12, 64);
    ctx.moveTo(70, 58); ctx.lineTo(88, 54); ctx.moveTo(70, 62); ctx.lineTo(88, 64);
    ctx.stroke();
  },
  tag: () => {
    cir(30, 74, 10, '#5f6469', '#3f4449', 3);
    cir(52, 74, 10, '#5f6469', '#3f4449', 3);
    rr(24, 44, 52, 26, 8, '#e2685f', '#bc4a44', 3);
    rr(28, 40, 22, 12, 4, '#c94f47');
    rr(58, 26, 16, 20, 6, '#e2685f', '#bc4a44', 3);
    rr(61, 31, 10, 10, 3, '#cfe9f7');
    rr(32, 20, 13, 24, 5, '#5f6469', '#3f4449', 3);
    cir(38, 18, 7, '#dfe6ea', '#c3ccd2', 2);
    cir(46, 13, 5, '#dfe6ea', '#c3ccd2', 2);
  },
  bok: () => {
    rr(20, 24, 60, 56, 6, '#a56a3c', '#7d4d28', 3);
    rr(26, 30, 48, 44, 4, '#fff4e2', '#d9c3a2', 2.4);
    ctx.strokeStyle = '#cbb391'; ctx.lineWidth = 2;
    for (let i = 0; i < 4; i++) { ctx.beginPath(); ctx.moveTo(32, 40 + i * 9); ctx.lineTo(68, 40 + i * 9); ctx.stroke(); }
    rr(20, 24, 12, 56, 4, '#c98a52', '#7d4d28', 3);
  },
  lov: () => {
    ctx.beginPath();
    ctx.moveTo(50, 12);
    ctx.bezierCurveTo(88, 30, 88, 78, 50, 90);
    ctx.bezierCurveTo(12, 78, 12, 30, 50, 12);
    ctx.closePath();
    ctx.fillStyle = '#7bbf52'; ctx.fill();
    ctx.strokeStyle = '#4d8a2f'; ctx.lineWidth = 3; ctx.stroke();
    ctx.beginPath(); ctx.moveTo(50, 16); ctx.lineTo(50, 88);
    ctx.strokeStyle = '#4d8a2f'; ctx.lineWidth = 2.6; ctx.stroke();
    ctx.lineWidth = 1.8;
    for (let i = 0; i < 4; i++) {
      const y = 30 + i * 14;
      ctx.beginPath(); ctx.moveTo(50, y); ctx.lineTo(34, y + 8); ctx.moveTo(50, y); ctx.lineTo(66, y + 8); ctx.stroke();
    }
    rr(47, 88, 6, 10, 2, '#8a5a2b', null, 0);
  },
  bil: () => {
    rr(20, 50, 60, 20, 8, '#e2685f', '#bc4a44', 3);
    rr(32, 32, 34, 22, 8, '#e2685f', '#bc4a44', 3);
    rr(36, 36, 26, 16, 5, '#cfe9f7', '#9fc9dd', 2);
    cir(32, 72, 9, '#3f3a34', '#22201c', 2);
    cir(68, 72, 9, '#3f3a34', '#22201c', 2);
    cir(32, 72, 3.4, '#cfcfcf'); cir(68, 72, 3.4, '#cfcfcf');
  },
  ko: () => {
    ruta([[24, 30], [30, 10], [42, 28]], '#e8d0ac');
    ruta([[76, 30], [70, 10], [58, 28]], '#e8d0ac');
    ell(30, 36, 12, 8, '#c98a52'); ell(70, 36, 12, 8, '#c98a52');
    rr(28, 28, 44, 46, 20, '#fffaf3', '#b8a894', 3);
    cir(40, 42, 8, '#3f3a34'); cir(64, 56, 6, '#3f3a34');
    ell(50, 64, 15, 11, '#e8b6bd', '#c98f98', 2.4);
    cir(45, 64, 2.2, '#8a5a6a'); cir(55, 64, 2.2, '#8a5a6a');
    ogon(40, 50, 5.5); ogon(60, 50, 5.5);
  },
  hatt: () => {
    ell(50, 74, 40, 11, '#4a6b8a', '#334d66', 3);
    rr(30, 22, 40, 52, 12, '#4a6b8a', '#334d66', 3);
    rr(30, 52, 40, 12, 3, '#e2685f', null, 0);
    rr(38, 14, 24, 10, 5, '#5f80a0', null, 0);
  }
};

function drawBild(id, cx, cy, size) {
  const f = BILDER[id]; if (!f) return;
  ctx.save();
  ctx.translate(cx - size / 2, cy - size / 2);
  ctx.scale(size / 100, size / 100);
  f();
  ctx.restore();
}

/* ---------------------------------------------------------------- ritning */

function text(s, x, y, size, f, align, bas, vikt) {
  ctx.font = (vikt ? vikt + ' ' : '') + size + 'px ' + FONT;
  ctx.fillStyle = f || C.textMork;
  ctx.textAlign = align || 'center';
  ctx.textBaseline = bas || 'middle';
  ctx.fillText(s, x, y);
}
function krymp(s, size, maxw, vikt) {
  let fs = size;
  do { ctx.font = (vikt ? vikt + ' ' : '') + fs + 'px ' + FONT; fs -= 1; }
  while (ctx.measureText(s).width > maxw && fs > 12);
  return fs;
}
function stjärna(cx, cy, r, fylld) {
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + i * Math.PI / 5;
    const rr2 = i % 2 ? r * 0.45 : r;
    const x = cx + Math.cos(a) * rr2, y = cy + Math.sin(a) * rr2;
    if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  }
  ctx.closePath();
  if (fylld) { ctx.fillStyle = C.gul; ctx.fill(); ctx.strokeStyle = C.gulMork; ctx.lineWidth = 2; ctx.stroke(); }
  else { ctx.strokeStyle = 'rgba(120,110,95,.45)'; ctx.lineWidth = 2.4; ctx.stroke(); }
}
function högtalare(cx, cy, r, col) {
  ctx.fillStyle = col || C.textMork;
  ruta([[cx - r * 0.5, cy - r * 0.22], [cx - r * 0.16, cy - r * 0.22], [cx + r * 0.16, cy - r * 0.55], [cx + r * 0.16, cy + r * 0.55], [cx - r * 0.16, cy + r * 0.22], [cx - r * 0.5, cy + r * 0.22]], col || C.textMork);
  ctx.strokeStyle = col || C.textMork; ctx.lineWidth = r * 0.16; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.arc(cx + r * 0.2, cy, r * 0.44, -0.9, 0.9); ctx.stroke();
  ctx.beginPath(); ctx.arc(cx + r * 0.2, cy, r * 0.74, -0.85, 0.85); ctx.stroke();
}
function drawBakgrund() {
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, '#dfefd0'); g.addColorStop(0.55, C.bak1); g.addColorStop(1, C.bak2);
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  /* grantsilhuetter i bakkanten – håll Kottens hörn (80×80 uppe till vänster) tomt */
  ctx.save();
  ctx.beginPath(); ctx.rect(84, 0, Math.max(0, W - 84), H); ctx.clip();
  ctx.fillStyle = 'rgba(120,165,100,.35)';
  for (let i = 0; i < 9; i++) {
    const x = (i + 0.5) * W / 9 + Math.sin(i * 2.1) * 14;
    const h = H * (0.13 + 0.05 * Math.abs(Math.sin(i * 1.7)));
    ctx.beginPath();
    ctx.moveTo(x, H * 0.02); ctx.lineTo(x + h * 0.34, H * 0.02 + h); ctx.lineTo(x - h * 0.34, H * 0.02 + h);
    ctx.closePath(); ctx.fill();
  }
  ctx.restore();
  /* mark */
  ctx.fillStyle = 'rgba(106,150,84,.5)';
  ctx.beginPath();
  ctx.moveTo(0, H);
  ctx.quadraticCurveTo(W * 0.5, H - H * 0.09, W, H);
  ctx.lineTo(W, H); ctx.closePath(); ctx.fill();
}
function drawHud() {
  /* stjärnrad */
  const n = RUNDOR, r = L.starR, gap = r * 2.5;
  const x0 = W / 2 - (n - 1) * gap / 2;
  for (let i = 0; i < n; i++) stjärna(x0 + i * gap, L.starsY, r, i < G.stjärnor);
  /* hör igen-knappen */
  if (G.läge === 'ett' || G.läge === 'två') {
    const b = L.har;
    cir(b.x, b.y, b.r, 'rgba(255,250,243,.92)', '#c9a97c', 3);
    högtalare(b.x, b.y, b.r * 0.8, '#4a6b3a');
    hits.push({ id: 'har', x: b.x, y: b.y, w: b.r * 2.3, h: b.r * 2.3 });
  }
}
function drawKort() {
  const k = L.kort, w = k.w, h = w * 0.68;
  ctx.save();
  ctx.shadowColor = 'rgba(70,50,25,.28)'; ctx.shadowBlur = 16; ctx.shadowOffsetY = 6;
  rr(k.x - w / 2, k.y - h / 2, w, h, 18, C.kort, C.kortKant, 3.4);
  ctx.restore();
  const puls = (G.anim && G.anim.typ === 'fel') ? 1 : 1 + 0.03 * Math.sin(G.t * 3);
  ctx.save();
  ctx.translate(k.x, k.y);
  ctx.scale(puls, puls);
  ctx.translate(-k.x, -k.y);
  if (G.ord) drawBild(G.ord.id, k.x, k.y - h * 0.02, Math.min(w * 0.78, h * 0.88));
  ctx.restore();
  if (!svRöst && G.ord) text(G.ord.w, k.x, k.y + h * 0.44, Math.min(18, h * 0.14), C.dim);
  if (G.anim && G.anim.typ === 'ratt') {
    ctx.save();
    ctx.globalAlpha = Math.max(0, 1 - G.anim.t / 0.9) * 0.9;
    ctx.strokeStyle = C.gul; ctx.lineWidth = 6;
    rr(k.x - w / 2 - 5, k.y - h / 2 - 5, w + 10, h + 10, 22, null);
    ctx.restore();
  }
}
function drawBricka(id, b, lab, extra) {
  const r = b.r;
  let ox = 0, oy = 0;
  if (G.anim && G.anim.typ === 'fel' && extra && extra.skaka) {
    ox = Math.sin(G.anim.t * 40) * 7 * Math.max(0, 1 - G.anim.t);
  }
  const tryckt = extra && extra.tryckt;
  ctx.save();
  ctx.shadowColor = 'rgba(70,50,25,.25)'; ctx.shadowBlur = 12; ctx.shadowOffsetY = 5;
  rr(b.x - r / 2 + ox, b.y - r / 2 + oy, r, r, r * 0.22, tryckt ? C.brickTryck : C.brick, C.brickKant, 3.2);
  ctx.restore();
  const fs = krymp(lab, r * 0.62, r - 20, 'bold');
  text(lab, b.x + ox, b.y + oy + r * 0.02, fs, C.tradMork, 'center', 'middle', 'bold');
  hits.push({ id: id, x: b.x + ox, y: b.y + oy, w: r, h: r, skaka: extra && extra.skaka });
  return { x: b.x + ox, y: b.y + oy, r: r };
}
function drawSlot(i, b, bok, aktiv) {
  const r = b.r;
  ctx.save();
  ctx.setLineDash([9, 8]);
  ctx.lineWidth = 3.4;
  ctx.strokeStyle = bok ? C.trad : 'rgba(74,107,58,.45)';
  ctx.fillStyle = bok ? 'rgba(255,244,226,.95)' : 'rgba(255,255,255,.35)';
  rr(b.x - r / 2, b.y - r / 2, r, r, r * 0.22, ctx.fillStyle, null);
  ctx.beginPath();
  rr(b.x - r / 2, b.y - r / 2, r, r, r * 0.22, null);
  ctx.stroke();
  ctx.restore();
  if (bok) {
    const fs = krymp(bok, r * 0.62, r - 20, 'bold');
    text(bok, b.x, b.y + r * 0.02, fs, C.tradMork, 'center', 'middle', 'bold');
  } else {
    text(i === 0 ? 'först' : 'sist', b.x, b.y + r * 0.02, 15 * L.s, 'rgba(74,107,58,.7)', 'center', 'middle');
  }
  hits.push({ id: 'slot' + i, x: b.x, y: b.y, w: r * 1.3, h: r * 1.3 });
}
function drawSpel() {
  drawBakgrund();
  if (G.läge === 'två') { drawKort(); drawSlot(0, L.slots[0], G.placerade[0], !G.placerade[0]); drawSlot(1, L.slots[1], G.placerade[1], false); }
  else drawKort();
  const placerad = G.placerade.slice();
  for (let i = 0; i < L.brickor.length; i++) {
    const lab = G.val[i] === G.ord.f ? G.val[i] : G.val[i];
    const skaka = !!(G.anim && G.anim.typ === 'fel' && G.anim.bok === G.val[i]);
    drawBricka('t' + i, L.brickor[i], lab, { skaka: skaka });
  }
  drawHud();
  /* Kotten */
  const k = L.kotten;
  const bob = Math.sin(G.t * 2.2) * k.size * 0.012;
  ctx.save();
  ctx.fillStyle = 'rgba(60,80,45,.22)';
  ctx.beginPath(); ctx.ellipse(k.x, k.y, k.size * 0.26, k.size * 0.07, 0, 0, 7); ctx.fill();
  ctx.restore();
  if (window.KOTTEN) KOTTEN.drawAtFeet(ctx, k.x, k.y + bob, k.size, { wave: G.anim && G.anim.typ === 'ratt' ? 0.7 : 0.35 });
  if (G.anim && G.anim.typ === 'ratt') drawKonfetti();
}
function drawKonfetti() {
  const p = Math.min(1, G.anim.t / 0.9), k = L.kort;
  for (let i = 0; i < 12; i++) {
    const a = i / 12 * Math.PI * 2;
    const d = 20 + p * (k.w * 0.5 + 40);
    cir(k.x + Math.cos(a) * d, k.y + Math.sin(a) * d * 0.7, 4.5 * (1 - p * 0.7), ['#ffc93c', '#e2685f', '#7bbf52', '#5b9bd5'][i % 4]);
  }
}
function drawMeny() {
  drawBakgrund();
  const titelY = L.land ? H * 0.16 : H * 0.13;
  const fs = krymp('Ljuda ihop', Math.min(W * 0.10, 68), W * 0.86, 'bold');
  text('Ljuda ihop', W / 2, titelY, fs, C.tradMork, 'center', 'middle', 'bold');
  text('Kotten låter ett ord — lyssna efter ljudet', W / 2, titelY + fs * 0.95, Math.min(W * 0.036, 19), C.dim, 'center', 'middle');
  for (let i = 0; i < L.meny.length; i++) {
    const b = L.meny[i];
    ctx.save();
    ctx.shadowColor = 'rgba(70,50,25,.3)'; ctx.shadowBlur = 16; ctx.shadowOffsetY = 6;
    rr(b.x, b.y, b.w, b.h, b.h * 0.30, C.kort, C.kortKant, 3.6);
    ctx.restore();
    /* ikon */
    const icx = b.x + b.h * 0.72, icy = b.y + b.h / 2, ir = b.h * 0.27;
    cir(icx, icy, ir, 'rgba(123,191,82,.28)', null, 0);
    högtalare(icx - ir * 0.1, icy, ir * 0.95, C.trad);
    if (b.ikon === 'tva') { text('+', icx + ir * 0.72, icy + ir * 0.62, 26 * L.s, C.trad, 'center', 'middle', 'bold'); }
    const tf = krymp(b.titel, b.h * 0.40, b.w - b.h * 1.5, 'bold');
    text(b.titel, b.x + b.h * 1.15 + (b.w - b.h * 1.15) / 2, b.y + b.h / 2, tf, C.tradMork, 'center', 'middle', 'bold');
    hits.push({ id: b.id, x: b.x + b.w / 2, y: b.y + b.h / 2, w: b.w, h: b.h });   /* träff() wants the centre */
  }
  const k = { x: W * (L.land ? 0.86 : 0.5), y: H * (L.land ? 0.93 : 0.90), size: Math.min(W * 0.12, H * 0.22, 150) };
  if (!L.land) k.size = Math.min(W * 0.30, 150);
  if (G.klarade > 0) {
    text('Klarat: ' + G.klarade + (G.klarade === 1 ? ' bana' : ' banor'), W / 2, H * (L.land ? 0.10 : 0.20), 13 * L.s, C.dim);
  }
  const bob = Math.sin(G.t * 2.2) * k.size * 0.014;
  ctx.save();
  ctx.fillStyle = 'rgba(60,80,45,.2)';
  ctx.beginPath(); ctx.ellipse(k.x, k.y, k.size * 0.28, k.size * 0.07, 0, 0, 7); ctx.fill();
  ctx.restore();
  if (window.KOTTEN) KOTTEN.drawAtFeet(ctx, k.x, k.y + bob, k.size, { wave: 0.4 });
}
function drawVidare(cx, cy, r, typ, t) {
  const pul = 1 + 0.035 * Math.sin(t * 6.2);
  ctx.save();
  ctx.shadowColor = 'rgba(70,50,25,.3)'; ctx.shadowBlur = 14; ctx.shadowOffsetY = 5;
  cir(cx, cy, r * pul, C.trad, '#2f4a24', 3);
  ctx.restore();
  ctx.fillStyle = '#fffaf3';
  if (typ === 'again') {
    ctx.strokeStyle = '#fffaf3'; ctx.lineWidth = r * 0.16; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.arc(cx, cy, r * 0.42, 0.6, Math.PI * 1.6); ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(cx - r * 0.42, cy - r * 0.5); ctx.lineTo(cx - r * 0.42, cy + r * 0.05); ctx.lineTo(cx + r * 0.1, cy - r * 0.2);
    ctx.closePath(); ctx.fill();
  } else {
    ctx.beginPath();
    ctx.moveTo(cx - r * 0.26, cy - r * 0.42); ctx.lineTo(cx + r * 0.44, cy); ctx.lineTo(cx - r * 0.26, cy + r * 0.42);
    ctx.closePath(); ctx.fill();
  }
}
function drawKlar() {
  drawBakgrund();
  const fs = krymp('Alla sex!', Math.min(W * 0.10, 62), W * 0.8, 'bold');
  text('Alla sex!', W / 2, H * (L.land ? 0.15 : 0.13), fs, C.tradMork, 'center', 'middle', 'bold');
  const n = RUNDOR, gap = 34 * L.s, x0 = W / 2 - (n - 1) * gap / 2;
  for (let i = 0; i < n; i++) stjärna(x0 + i * gap, H * (L.land ? 0.27 : 0.21), 14 * L.s, true);
  const r = clamp(Math.min(W, H) * 0.085, 40, 62);
  const by = H * (L.land ? 0.60 : 0.66);
  drawVidare(W * 0.5, by, r, 'again', G.t);
  text('En gång till', W * 0.5, by + r + 22 * L.s, 14 * L.s, C.dim);
  hits.push({ id: 'igen', x: W * 0.5, y: by, w: r * 2.4, h: r * 2.4 });
  const k = { x: W * (L.land ? 0.82 : 0.5), y: H * (L.land ? 0.85 : 0.90), size: Math.min(W * 0.22, H * 0.24, 160) };
  if (!L.land) k.size = Math.min(W * 0.28, 140);
  const bob = Math.sin(G.t * 2.4) * k.size * 0.02;
  if (window.KOTTEN) KOTTEN.drawAtFeet(ctx, k.x, k.y + bob, k.size, { wave: 0.85 });
}

/* ---------------------------------------------------------------- loop */

function update(dt) {
  G.t += dt;
  if (G.anim) {
    G.anim.t += dt;
    if (G.anim.t > 1.1) G.anim = null;
  }
  if (G.felT > 0) {
    G.felT -= dt;
    if (G.felT <= 0) { G.felT = 0; G.placerade = []; }
  }
  if (G.rättT > 0) {
    G.rättT -= dt;
    if (G.rättT <= 0) { G.rättT = 0; nästaRunda(); }
  } else if (G.läge === 'ett' || G.läge === 'två') {
    /* hjälp om barnet tvekar: säg uppdraget igen efter 11 s */
    if (G.t - G.talat > 11) sägUppdrag();
  }
}

function draw() {
  try {
    if (Math.abs(W - window.innerWidth) > 1 || Math.abs(H - window.innerHeight) > 1 || L.läge !== G.läge) resize();
    hits = [];
    if (G.läge === 'intro') drawMeny();
    else if (G.läge === 'klar') drawKlar();
    else drawSpel();
    if (ERRS.length && ERRS.length !== window.__errsSet) {
      window.__errsSet = ERRS.length;
      text('fel: ' + ERRS[0], W / 2, H - 12, 11, '#b33');
    }
  } catch (e) {
    ERRS.push(String(e && e.message || e));
  }
}

let sist = 0;
function frame(now) {
  const dt = sist ? Math.min(0.05, (now - sist) / 1000) : 0.016;
  sist = now;
  update(dt);
  draw();
  requestAnimationFrame(frame);
}

/* ---------------------------------------------------------------- input */

function punkt(ev) {
  const r = c.getBoundingClientRect();
  return { x: (ev.clientX - r.left), y: (ev.clientY - r.top) };
}
function träff(p) {
  for (let i = hits.length - 1; i >= 0; i--) {
    const h = hits[i];
    if (p.x > h.x - h.w / 2 && p.x < h.x + h.w / 2 && p.y > h.y - h.h / 2 && p.y < h.y + h.h / 2) return h.id;
  }
  return null;
}
let nere = false;
c.addEventListener('pointerdown', function (ev) {
  ev.preventDefault();
  audio();
  nere = true;
  const p = punkt(ev);
  const id = träff(p);
  if (id) {
    if (id.indexOf('t') === 0 && G.anim && G.anim.typ === 'fel') G.anim.bok = G.val[parseInt(id.slice(1), 10)];
    tryck(id);
  }
}, { passive: false });
c.addEventListener('pointerup', function () { nere = false; });
c.addEventListener('contextmenu', e => e.preventDefault());
window.addEventListener('resize', resize);
window.addEventListener('orientationchange', () => setTimeout(resize, 250));

/* ---------------------------------------------------------------- testkrok */

window.__lh = {
  state: () => ({
    läge: G.läge, niva: G.niva, runda: G.runda, stjärnor: G.stjärnor,
    ord: G.ord && G.ord.id, rätt: G.rätta.slice(), val: G.val.slice(),
    placerade: G.placerade.slice(), rättT: G.rättT, errs: ERRS.slice()
  }),
  tap: (id) => { tryck(id); return window.__lh.state(); },
  svar: () => { if (!G.ord) return null; return G.niva === 1 ? G.ord.f : G.ord.f + '+' + G.ord.l; },
  tal: () => (G.ord ? [tung(G.ord.w, false), tung(G.ord.w, true)] : []),
  meny: () => { G.läge = 'intro'; },
  starta: (n) => starta(n),
  hits: () => hits.map(h => ({ id: h.id, x: h.x, y: h.y })),
  seek: (ms) => { G.rättT = 0; G.t += ms / 1000; }
};

resize();
requestAnimationFrame(frame);
