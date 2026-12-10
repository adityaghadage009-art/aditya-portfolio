/* Make a ripple — an illustrated koi pond. Tap the water: a pebble drops, nearby koi dart off,
   the rest swim over to see what happened. Pure canvas 2D; pauses when off-screen. */
(() => {
const wrap = document.querySelector('.pond-wrap'); if (!wrap) return;
const cv = wrap.querySelector('canvas'), g = cv.getContext('2d');
const hint = wrap.querySelector('.pond-hint'), note = document.querySelector('.pond-note');
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
const TAU = Math.PI * 2, rnd = (a = 0, b = 1) => a + Math.random() * (b - a);
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const wrapA = a => { while (a > Math.PI) a -= TAU; while (a < -Math.PI) a += TAU; return a; };
const INK = '#231e1a';

let W = 0, H = 0, DPR = 1, rimPath = null, rimLayer = null, floorLayer = null, cx = 0, cy = 0, rx = 0, ry = 0, unit = 1;
const fish = [], pads = [], rings = [], drops = [], pebbles = [], lights = [];
let pointer = { x: 0, y: 0, in: false, still: 0 }, taps = 0, running = false, last = 0, t = 0, rainAcc = 0;

/* ---------- pond shape: a soft, slightly irregular oval ---------- */
const P = 2.7, edge = a => 1 + .022 * Math.sin(2 * a + .6) + .016 * Math.sin(5 * a + 2.1) + .01 * Math.sin(9 * a + .3);
const se = a => { const c = Math.cos(a), s = Math.sin(a); return [Math.sign(c) * Math.pow(Math.abs(c), 2 / P), Math.sign(s) * Math.pow(Math.abs(s), 2 / P)]; };
const inside = (x, y, m = 0) => { const dx = (x - cx) / (rx - m), dy = (y - cy) / (ry - m), a = Math.atan2(dy, dx); return Math.pow(Math.pow(Math.abs(dx), P) + Math.pow(Math.abs(dy), P), 1 / P) < edge(a); };
function shape(ctx, grow = 0) {
  ctx.beginPath();
  for (let i = 0; i <= 200; i++) { const a = i / 200 * TAU, e = edge(a), [ux, uy] = se(a); const x = cx + ux * (rx * e + grow), y = cy + uy * (ry * e + grow); i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); }
  ctx.closePath();
}

/* ---------- layers drawn once per resize ---------- */
function buildLayers() {
  // pond floor: dark water, soft pebbles and silt
  floorLayer = document.createElement('canvas'); floorLayer.width = W * DPR; floorLayer.height = H * DPR;
  const f = floorLayer.getContext('2d'); f.scale(DPR, DPR);
  const gr = f.createRadialGradient(cx, cy * .9, 0, cx, cy, Math.max(rx, ry));
  gr.addColorStop(0, '#3e8a80'); gr.addColorStop(.55, '#2f746c'); gr.addColorStop(1, '#1d4c47');
  f.fillStyle = gr; f.fillRect(0, 0, W, H);
  for (let i = 0; i < 260; i++) {
    const x = rnd(cx - rx, cx + rx), y = rnd(cy - ry, cy + ry), r = rnd(2, 9) * unit;
    f.fillStyle = `rgba(${Math.random() < .5 ? '20,52,48' : '120,170,150'},${rnd(.05, .16)})`;
    f.beginPath(); f.ellipse(x, y, r, r * rnd(.6, 1), rnd(0, 3), 0, TAU); f.fill();
  }
  for (let i = 0; i < 1600; i++) { f.fillStyle = `rgba(255,255,255,${rnd(0, .035)})`; f.fillRect(rnd(0, W), rnd(0, H), 1.2, 1.2); }
  // rim: paper-coloured stones with an ink line, olive grass tufts
  rimLayer = document.createElement('canvas'); rimLayer.width = W * DPR; rimLayer.height = H * DPR;
  const r = rimLayer.getContext('2d'); r.scale(DPR, DPR);
  r.save(); shape(r, 0); r.clip();                             // shaded inner bank
  r.lineWidth = 34 * unit; r.strokeStyle = 'rgba(10,30,28,.35)'; r.filter = `blur(${10 * unit}px)`; shape(r, 6 * unit); r.stroke(); r.restore(); r.filter = 'none';
  const N = Math.round((rx + ry) * .2 / unit), cols = ['#e3d6c1', '#d4c3a6', '#ebe1cf', '#c7b391', '#dccfb8', '#bfae92'];
  for (let row = 0; row < 2; row++) for (let i = 0; i < N; i++) {
    const a = (i + row * .5) / N * TAU + rnd(-.03, .03), e = edge(a), [ux, uy] = se(a), s = rnd(row ? 6 : 9, row ? 12 : 19) * unit;
    const off = row ? s * 1.7 + 6 * unit : s * .5;
    const x = cx + ux * (rx * e + off), y = cy + uy * (ry * e + off), rot = Math.atan2(uy, ux) + rnd(-.6, .6);
    r.fillStyle = 'rgba(60,45,30,.16)'; r.beginPath(); r.ellipse(x + 2 * unit, y + 3 * unit, s, s * .7, rot, 0, TAU); r.fill();
    r.fillStyle = cols[(i * 7 + row * 3) % cols.length]; r.strokeStyle = 'rgba(35,30,26,.85)'; r.lineWidth = 1.1;
    r.beginPath(); r.ellipse(x, y, s, s * rnd(.58, .82), rot, 0, TAU); r.fill(); r.stroke();
    r.fillStyle = 'rgba(255,255,255,.32)'; r.beginPath(); r.ellipse(x - s * .25, y - s * .28, s * .38, s * .16, rot, 0, TAU); r.fill();
    if (!row && Math.random() < .16) {
      r.strokeStyle = '#6f6b34'; r.lineWidth = 1.6; r.lineCap = 'round'; const ga0 = Math.atan2(uy, ux);
      for (let k = 0; k < 6; k++) { const ox = x + ux * s, oy = y + uy * s, ga = ga0 + rnd(-.9, .9), L = rnd(10, 18) * unit;
        r.beginPath(); r.moveTo(ox, oy); r.quadraticCurveTo(ox + Math.cos(ga) * L * .5, oy + Math.sin(ga) * L * .5 - 5 * unit, ox + Math.cos(ga) * L, oy + Math.sin(ga) * L - 8 * unit); r.stroke(); }
    }
  }
}

/* ---------- koi ---------- */
const SKINS = [
  { base: '#f6f0e6', spots: [['#de4a2c', .16, .6], ['#de4a2c', .5, .45]], fin: 'rgba(250,244,236,.75)' },         // kohaku
  { base: '#e3a21a', spots: [], fin: 'rgba(240,190,90,.7)', shine: 1 },                                            // ogon
  { base: '#f6f0e6', spots: [['#de4a2c', .08, .32]], fin: 'rgba(250,244,236,.75)' },                                // tancho
  { base: '#231e1a', spots: [['#f6f0e6', .22, .5], ['#de4a2c', .45, .45], ['#f6f0e6', .7, .4]], fin: 'rgba(60,52,46,.65)' }, // showa
  { base: '#f6f0e6', spots: [['#f26b4f', .3, .62], ['#231e1a', .55, .18], ['#231e1a', .68, .14]], fin: 'rgba(250,244,236,.75)' }, // sanke
  { base: '#9b6b3f', spots: [], fin: 'rgba(170,125,80,.7)' },                                                       // chagoi
  { base: '#f6f0e6', spots: [['#f26b4f', .35, .7]], fin: 'rgba(250,244,236,.75)' },
];
function makeFish(i) {
  let x, y; do { x = rnd(cx - rx, cx + rx); y = rnd(cy - ry, cy + ry); } while (!inside(x, y, 60 * unit));
  return { x, y, a: rnd(-Math.PI, Math.PI), v: 0, base: rnd(26, 40), len: rnd(78, 112) * unit * (i === 0 ? 1.2 : 1), skin: SKINS[i % SKINS.length],
    ph: rnd(0, TAU), turn: 0, seed: rnd(0, 99), flee: 0, fleeA: 0, goal: null, goalFrom: 0, goalTo: 0, burst: 0 };
}
const bodyW = s => (s < .12 ? Math.sin(s / .12 * Math.PI / 2) * .9 + .1 : 1 - Math.pow((s - .12) / .88, 1.25) * .82) * .21;
function spine(k, n = 14) {
  const pts = [], amp = (.05 + .05 * clamp(k.v / 60, 0, 1.4)) * k.len, ca = Math.cos(k.a), sa = Math.sin(k.a);
  for (let i = 0; i <= n; i++) {
    const s = i / n, back = s * k.len, sw = Math.sin(k.ph - s * 5.2) * amp * Math.pow(s, 1.4) - k.turn * .55 * k.len * s * s;
    pts.push([k.x - ca * back - sa * sw, k.y - sa * back + ca * sw, s]);
  }
  return pts;
}
function outline(pts, scale = 1) {
  const L = [], R = [];
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i], q = pts[Math.min(i + 1, pts.length - 1)], o = pts[Math.max(i - 1, 0)];
    const dx = q[0] - o[0], dy = q[1] - o[1], d = Math.hypot(dx, dy) || 1, nx = -dy / d, ny = dx / d, w = bodyW(p[2]) * scale;
    L.push([p[0] + nx * w, p[1] + ny * w]); R.push([p[0] - nx * w, p[1] - ny * w]);
  }
  return { L, R };
}
function trace(ctx, L, R, head, tail) {
  ctx.beginPath(); ctx.moveTo(L[0][0], L[0][1]);
  for (let i = 1; i < L.length; i++) { const m = [(L[i - 1][0] + L[i][0]) / 2, (L[i - 1][1] + L[i][1]) / 2]; ctx.quadraticCurveTo(L[i - 1][0], L[i - 1][1], m[0], m[1]); }
  ctx.lineTo(tail[0], tail[1]);
  for (let i = R.length - 1; i > 0; i--) { const m = [(R[i - 1][0] + R[i][0]) / 2, (R[i - 1][1] + R[i][1]) / 2]; ctx.quadraticCurveTo(R[i][0], R[i][1], m[0], m[1]); }
  ctx.quadraticCurveTo(head[0], head[1], L[0][0], L[0][1]);
  ctx.closePath();
}
function drawFish(k, shadow) {
  const pts = spine(k), len = k.len;
  const ow = outline(pts.map(p => [p[0], p[1], p[2]]), len);
  const ca = Math.cos(k.a), sa = Math.sin(k.a), head = [k.x + ca * len * .05, k.y + sa * len * .05], tl = pts[pts.length - 1];
  if (shadow) {
    g.save(); g.translate(10 * unit, 14 * unit); g.fillStyle = 'rgba(8,28,26,.28)'; g.filter = `blur(${5 * unit}px)`;
    trace(g, ow.L, ow.R, head, tl); g.fill(); g.restore(); g.filter = 'none'; return;
  }
  const fl = Math.sin(k.ph * 1.3), tw = Math.sin(k.ph - 5.2);
  // tail: a soft fan that trails and sways
  const tp = pts[pts.length - 3], dir = Math.atan2(tl[1] - tp[1], tl[0] - tp[0]);
  g.fillStyle = k.skin.fin; g.strokeStyle = 'rgba(35,30,26,.6)'; g.lineWidth = 1.1;
  const L2 = len * .36, sw = .5 + .1 * tw, bend = tw * .35;
  const tip = s => [tl[0] + Math.cos(dir + bend + s * sw) * L2, tl[1] + Math.sin(dir + bend + s * sw) * L2];
  const [ax, ay] = tip(1), [bx2, by2] = tip(-1), mid = [tl[0] + Math.cos(dir + bend) * L2 * .62, tl[1] + Math.sin(dir + bend) * L2 * .62];
  g.beginPath(); g.moveTo(tl[0] + Math.cos(dir + 1.57) * len * .035, tl[1] + Math.sin(dir + 1.57) * len * .035);
  g.quadraticCurveTo(tl[0] + Math.cos(dir + bend + sw * .6) * L2 * .6, tl[1] + Math.sin(dir + bend + sw * .6) * L2 * .6, ax, ay);
  g.quadraticCurveTo(mid[0], mid[1], bx2, by2);
  g.quadraticCurveTo(tl[0] + Math.cos(dir + bend - sw * .6) * L2 * .6, tl[1] + Math.sin(dir + bend - sw * .6) * L2 * .6, tl[0] + Math.cos(dir - 1.57) * len * .035, tl[1] + Math.sin(dir - 1.57) * len * .035);
  g.closePath(); g.fill(); g.stroke();
  g.strokeStyle = 'rgba(35,30,26,.18)'; g.lineWidth = .9;
  for (const f of [-.6, -.2, .2, .6]) { const [ex, ey] = tip(f); g.beginPath(); g.moveTo(tl[0], tl[1]); g.lineTo(tl[0] + (ex - tl[0]) * .8, tl[1] + (ey - tl[1]) * .8); g.stroke(); }
  g.strokeStyle = 'rgba(35,30,26,.6)'; g.lineWidth = 1.1;
  // pectoral fins
  const pp = pts[3];
  for (const side of [1, -1]) {
    const base = k.a + Math.PI + side * (1.0 + .3 * fl * side), L2 = len * .27;
    const bx = pp[0] - Math.sin(k.a) * side * len * .17, by = pp[1] + Math.cos(k.a) * side * len * .17;
    g.beginPath(); g.moveTo(bx, by);
    g.quadraticCurveTo(bx + Math.cos(base - side * .5) * L2, by + Math.sin(base - side * .5) * L2, bx + Math.cos(base) * L2, by + Math.sin(base) * L2);
    g.quadraticCurveTo(bx + Math.cos(base + side * .4) * L2 * .5, by + Math.sin(base + side * .4) * L2 * .5, bx, by); g.fill(); g.stroke();
  }
  // body + patches
  g.save(); trace(g, ow.L, ow.R, head, tl); g.fillStyle = k.skin.base; g.fill(); g.clip();
  for (const [c, s, size] of k.skin.spots) {
    const i = Math.round(s * (pts.length - 1)), p = pts[i];
    g.fillStyle = c; g.beginPath(); g.ellipse(p[0], p[1], len * size * .32, len * .17, k.a, 0, TAU); g.fill();
  }
  if (k.skin.shine) { g.fillStyle = 'rgba(255,240,200,.35)'; g.beginPath(); g.ellipse(pts[4][0], pts[4][1], len * .3, len * .05, k.a, 0, TAU); g.fill(); }
  g.fillStyle = 'rgba(0,0,0,.08)'; g.beginPath(); g.ellipse(pts[5][0] - Math.sin(k.a) * len * .06, pts[5][1] + Math.cos(k.a) * len * .06, len * .4, len * .06, k.a, 0, TAU); g.fill();
  g.restore();
  g.strokeStyle = 'rgba(35,30,26,.8)'; g.lineWidth = 1.4; trace(g, ow.L, ow.R, head, tl); g.stroke();
  // eyes
  g.fillStyle = INK;
  for (const side of [1, -1]) { const e = pts[1]; g.beginPath(); g.arc(e[0] - Math.sin(k.a) * side * len * .1, e[1] + Math.cos(k.a) * side * len * .1, 1.7 * unit, 0, TAU); g.fill(); }
}

/* ---------- lily pads ---------- */
function makePads() {
  pads.length = 0;
  const spots = [[-.72, -.42, 1.1, 1], [-.52, -.6, .7, 0], [.66, .46, 1.2, 1], [.82, .2, .75, 0], [.45, .66, .6, 0], [-.78, .4, .8, 0], [.2, -.7, .62, 1]];
  for (const [u, v, s, fl] of spots) {
    const r = 42 * s * unit, x = cx + u * rx, y = cy + v * ry;
    if (!inside(x, y, r * .2)) continue;
    pads.push({ x, y, r, rot: rnd(0, TAU), notch: rnd(.18, .3), flower: fl, ph: rnd(0, TAU), bob: 0 });
  }
}
function drawPad(p) {
  const bob = p.bob, x = p.x + Math.sin(t * .4 + p.ph) * 1.5, y = p.y + Math.cos(t * .33 + p.ph) * 1.5, r = p.r * (1 + bob * .03), rot = p.rot + Math.sin(t * .2 + p.ph) * .04;
  g.fillStyle = 'rgba(8,30,28,.28)'; g.beginPath(); g.ellipse(x + 5 * unit, y + 7 * unit, r, r * .96, 0, 0, TAU); g.fill();
  g.save(); g.translate(x, y); g.rotate(rot);
  g.beginPath(); g.moveTo(0, 0); g.arc(0, 0, r, p.notch, TAU - p.notch * .2); g.closePath();
  const pg = g.createRadialGradient(-r * .3, -r * .3, 0, 0, 0, r); pg.addColorStop(0, '#8e8a46'); pg.addColorStop(1, '#5f5b2b');
  g.fillStyle = pg; g.fill(); g.strokeStyle = INK; g.lineWidth = 1.4; g.stroke();
  g.strokeStyle = 'rgba(230,226,170,.35)'; g.lineWidth = 1;
  for (let i = 1; i < 9; i++) { const a = p.notch + i / 9 * (TAU - p.notch * 1.2); g.beginPath(); g.moveTo(0, 0); g.lineTo(Math.cos(a) * r * .86, Math.sin(a) * r * .86); g.stroke(); }
  g.restore();
  if (p.flower) {
    const fx = x - r * .15, fy = y - r * .2, s = r * .42;
    for (let ring = 0; ring < 2; ring++) for (let i = 0; i < 7; i++) {
      const a = i / 7 * TAU + ring * .45 + t * .03, d = s * (ring ? .28 : .5), sz = s * (ring ? .38 : .5);
      g.fillStyle = ring ? '#f6b7c6' : '#ec8aa3'; g.strokeStyle = 'rgba(35,30,26,.6)'; g.lineWidth = 1;
      g.beginPath(); g.ellipse(fx + Math.cos(a) * d, fy + Math.sin(a) * d, sz, sz * .48, a, 0, TAU); g.fill(); g.stroke();
    }
    g.fillStyle = '#e3a21a'; g.beginPath(); g.arc(fx, fy, s * .2, 0, TAU); g.fill(); g.stroke();
  }
}
const padAt = (x, y) => pads.find(p => Math.hypot(p.x - x, p.y - y) < p.r * .9);

/* ---------- water life: ripples, splashes, light ---------- */
function ripple(x, y, big) {
  rings.push({ x, y, r: 2, max: (big ? 200 : 60) * unit, w: big ? 2.8 : 1.4, life: 1, v: (big ? 120 : 70) * unit });
  if (big) setTimeout(() => rings.push({ x, y, r: 2, max: 120 * unit, w: 1.6, life: 1, v: 95 * unit }), 220);
}
function splash(x, y, n, p) { for (let i = 0; i < n; i++) { const a = rnd(0, TAU), s = rnd(30, 110) * p * unit; drops.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s * .6 - rnd(20, 60) * p * unit, z: 0, vz: rnd(60, 140) * p * unit, life: 1 }); } }
function initLights() { lights.length = 0; for (let i = 0; i < 6; i++) lights.push({ u: rnd(-.7, .7), v: rnd(-.6, .6), s: rnd(.25, .45), su: rnd(-.02, .02), sv: rnd(-.015, .015) }); }

/* ---------- simulation ---------- */
function steer(k, dt) {
  let want = k.base * (.55 + .45 * Math.pow(.5 + .5 * Math.sin(t * .35 + k.seed), 2)) * unit, turn = Math.sin(t * .27 + k.seed) * .5 + Math.sin(t * .71 + k.seed * 2) * .25;
  // keep inside the bank: look ahead and turn toward the centre
  const look = k.len * 1.1, lx = k.x + Math.cos(k.a) * look, ly = k.y + Math.sin(k.a) * look;
  if (!inside(lx, ly, 34 * unit)) turn += clamp(wrapA(Math.atan2(cy - k.y, cx - k.x) - k.a) * 3.2, -3, 3);
  // personal space
  for (const o of fish) if (o !== k) { const dx = o.x - k.x, dy = o.y - k.y, d = Math.hypot(dx, dy), sp = (k.len + o.len) * .5; if (d < sp) turn -= clamp(wrapA(Math.atan2(dy, dx) - k.a), -1, 1) * (sp - d) / sp * 2.2; }
  // curiosity: a still cursor over the water
  if (pointer.in && pointer.still > .7) { const dx = pointer.x - k.x, dy = pointer.y - k.y, d = Math.hypot(dx, dy); if (d < 260 * unit && d > 50 * unit) { turn += clamp(wrapA(Math.atan2(dy, dx) - k.a) * 1.4, -1.4, 1.4); want *= .8; } else if (d <= 50 * unit) want *= .25; }
  // a pebble landed: come and look
  if (k.goal && t > k.goalFrom && t < k.goalTo) { const dx = k.goal[0] - k.x, dy = k.goal[1] - k.y, d = Math.hypot(dx, dy); if (d > k.len * .7) { turn += clamp(wrapA(Math.atan2(dy, dx) - k.a) * 2.6, -2.6, 2.6); want = k.base * 1.9 * unit; } else want = k.base * .3 * unit; }
  let max = 1.6 + .02 * k.v / unit;
  if (t < k.flee) { turn = clamp(wrapA(k.fleeA - k.a) * 8, -8, 8); max = 8; want = k.base * 4 * unit; }
  want += k.burst; k.burst *= Math.exp(-3 * dt);
  k.turn += (clamp(turn, -max, max) - k.turn) * Math.min(1, dt * (t < k.flee ? 12 : 3));
  k.a = wrapA(k.a + k.turn * dt);
  k.v += (want - k.v) * Math.min(1, dt * (want > k.v ? 2.5 : .7));
  k.x += Math.cos(k.a) * k.v * dt; k.y += Math.sin(k.a) * k.v * dt;
  if (!inside(k.x, k.y, 10 * unit)) { k.x += (cx - k.x) * .02; k.y += (cy - k.y) * .02; }
  k.ph += dt * (3 + k.v / unit * .09);
}
function update(dt) {
  t += dt;
  pointer.still += dt;
  for (const k of fish) steer(k, dt);
  for (const r of rings) { r.r += r.v * dt; r.v *= Math.exp(-.9 * dt); r.life = 1 - r.r / r.max; }
  for (let i = rings.length - 1; i >= 0; i--) if (rings[i].life <= 0) rings.splice(i, 1);
  for (const d of drops) { d.x += d.vx * dt; d.y += d.vy * dt; d.vy += 220 * unit * dt; d.life -= dt * 2.2; }
  for (let i = drops.length - 1; i >= 0; i--) if (drops[i].life <= 0) drops.splice(i, 1);
  for (const p of pads) { let b = 0; for (const r of rings) { const d = Math.abs(Math.hypot(p.x - r.x, p.y - r.y) - r.r); if (d < 30 * unit) b += (1 - d / (30 * unit)) * r.life; } p.bob += (b - p.bob) * Math.min(1, dt * 6); }
  for (const l of lights) { l.u += l.su * dt; l.v += l.sv * dt; if (Math.abs(l.u) > .8) l.su *= -1; if (Math.abs(l.v) > .7) l.sv *= -1; }
  // light drizzle: a few soft drops now and then
  rainAcc += dt * (.5 + .4 * Math.sin(t * .1)); if (rainAcc > 1) { rainAcc = 0; let x, y, n = 0; do { x = rnd(cx - rx, cx + rx); y = rnd(cy - ry, cy + ry); } while ((!inside(x, y, 20) || padAt(x, y)) && n++ < 20); ripple(x, y, false); }
  for (const p of pebbles) {
    p.h -= dt * 2.6;
    if (p.h <= 0 && !p.done) {
      p.done = true; ripple(p.x, p.y, true); splash(p.x, p.y, 22, 1);
      for (const k of fish) {
        const d = Math.hypot(k.x - p.x, k.y - p.y);
        if (d < 150 * unit) { k.flee = t + rnd(.5, .9); k.fleeA = Math.atan2(k.y - p.y, k.x - p.x) + rnd(-.4, .4); k.goal = [p.x + rnd(-40, 40) * unit, p.y + rnd(-30, 30) * unit]; k.goalFrom = t + rnd(2.2, 3.4); k.goalTo = t + rnd(6.5, 8.5); }
        else { k.goal = [p.x + rnd(-50, 50) * unit, p.y + rnd(-35, 35) * unit]; k.goalFrom = t + rnd(.2, 1.1); k.goalTo = t + rnd(4.5, 6.5); }
      }
    }
  }
  for (let i = pebbles.length - 1; i >= 0; i--) if (pebbles[i].done) pebbles.splice(i, 1);
}

/* ---------- draw ---------- */
function draw() {
  g.setTransform(DPR, 0, 0, DPR, 0, 0); g.clearRect(0, 0, W, H);
  g.save(); shape(g); g.clip();
  g.drawImage(floorLayer, 0, 0, W, H);
  g.globalCompositeOperation = 'screen';
  for (const l of lights) { const x = cx + l.u * rx, y = cy + l.v * ry, r = l.s * Math.min(rx, ry) * 1.4, lg = g.createRadialGradient(x, y, 0, x, y, r); lg.addColorStop(0, 'rgba(190,235,210,.14)'); lg.addColorStop(1, 'rgba(190,235,210,0)'); g.fillStyle = lg; g.fillRect(x - r, y - r, 2 * r, 2 * r); }
  g.globalCompositeOperation = 'source-over';
  for (const k of fish) drawFish(k, true);
  for (const k of fish) drawFish(k, false);
  // water surface tint over the fish, so they sit under the water
  g.fillStyle = 'rgba(46,120,110,.16)'; g.fillRect(0, 0, W, H);
  for (const r of rings) {
    g.strokeStyle = `rgba(246,240,226,${.8 * r.life})`; g.lineWidth = r.w * unit * (.8 + r.life * .9);
    g.beginPath(); g.ellipse(r.x, r.y, r.r, r.r * .9, 0, 0, TAU); g.stroke();
    if (r.r > 14 * unit) { g.strokeStyle = `rgba(10,40,36,${.25 * r.life})`; g.beginPath(); g.ellipse(r.x, r.y + 2, r.r - 5 * unit, (r.r - 5 * unit) * .9, 0, 0, TAU); g.stroke(); }
  }
  for (const p of pads) drawPad(p);
  // sky sheen sliding across the surface
  const sx = cx - rx + ((t * 18 * unit) % (rx * 4)) - rx, sh = g.createLinearGradient(sx, cy - ry, sx + rx * .9, cy + ry);
  sh.addColorStop(0, 'rgba(255,255,255,0)'); sh.addColorStop(.5, 'rgba(255,255,255,.05)'); sh.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = sh; g.fillRect(0, 0, W, H);
  g.restore();
  g.drawImage(rimLayer, 0, 0, W, H);
  // pebbles in flight: a stone and a shadow that meet as it lands
  for (const p of pebbles) {
    const h = Math.max(0, p.h), s = (7 + h * 10) * unit;
    g.fillStyle = `rgba(8,28,26,${.35 * (1 - h)})`; g.beginPath(); g.ellipse(p.x, p.y, 6 * unit, 4 * unit, 0, 0, TAU); g.fill();
    g.fillStyle = '#d9ccb7'; g.strokeStyle = INK; g.lineWidth = 1.3; g.beginPath(); g.ellipse(p.x - h * 14 * unit, p.y - h * 120 * unit, s, s * .75, .4, 0, TAU); g.fill(); g.stroke();
  }
  for (const d of drops) { g.fillStyle = `rgba(246,240,226,${d.life})`; g.beginPath(); g.arc(d.x, d.y, 2 * unit * d.life + .5, 0, TAU); g.fill(); }
}

/* ---------- loop, sizing, input ---------- */
function frame(now) {
  if (!running) return;
  const dt = Math.min((now - last) / 1000 || 0, .05); last = now;
  update(dt); draw(); requestAnimationFrame(frame);
}
function resize() {
  const r = wrap.getBoundingClientRect(); W = r.width; H = r.height; DPR = Math.min(devicePixelRatio || 1, 2);
  cv.width = W * DPR; cv.height = H * DPR; cv.style.width = W + 'px'; cv.style.height = H + 'px';
  unit = clamp(Math.min(W / 1100, H / 560), .55, 1.15);
  cx = W / 2; cy = H / 2; rx = W / 2 - 46 * unit; ry = H / 2 - 44 * unit;
  buildLayers(); makePads(); initLights();
  const n = W < 700 ? 5 : 7;
  fish.length = 0; for (let i = 0; i < n; i++) fish.push(makeFish(i));
  if (reduce) { for (let i = 0; i < 40; i++) update(1 / 30); draw(); }
}
function local(e) { const r = cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; }
cv.addEventListener('pointermove', e => { const [x, y] = local(e); pointer.in = inside(x, y); if (Math.hypot(x - pointer.x, y - pointer.y) > 6) pointer.still = 0; pointer.x = x; pointer.y = y; });
cv.addEventListener('pointerleave', () => pointer.in = false);
cv.addEventListener('click', e => {
  const [x, y] = local(e); if (!inside(x, y, 6)) return;
  if (padAt(x, y)) { const p = padAt(x, y); p.bob = 1.4; ripple(p.x, p.y, false); return; }
  pebbles.push({ x, y, h: 1, done: false }); taps++;
  if (hint) hint.classList.add('gone');
  if (taps === 1 && note) setTimeout(() => note.classList.add('on'), 1400);
  if (reduce) { update(.6); draw(); }
});
new ResizeObserver(() => { resize(); if (!running) draw(); }).observe(wrap);
new IntersectionObserver(es => es.forEach(e => {
  if (reduce) return;
  if (e.isIntersecting && !running) { running = true; last = performance.now(); requestAnimationFrame(frame); }
  else if (!e.isIntersecting) running = false;
}), { rootMargin: '120px' }).observe(wrap);
document.addEventListener('visibilitychange', () => { if (document.hidden) running = false; else if (!reduce && wrap.getBoundingClientRect().top < innerHeight) { running = true; last = performance.now(); requestAnimationFrame(frame); } });
})();
