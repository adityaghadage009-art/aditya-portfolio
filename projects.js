/* Recent projects: six motion cards in three rows, one large and one smaller per row.
   - each motion cover plays only while on screen
   - gentle parallax: the film drifts inside its frame as the card scrolls by
   - moving over a card sends a water ripple through the film from the cursor (WebGL, only while it ripples) */
(() => {
const sec = document.getElementById('projects'); if (!sec || !sec.classList.contains('rp')) return;
const cards = [...sec.querySelectorAll('.rp-card')];
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
const fine = matchMedia('(hover: hover) and (pointer: fine)').matches;

/* reveal once, words first, cards after */
new IntersectionObserver((es, io) => es.forEach(e => { if (e.isIntersecting) { sec.classList.add('in'); io.disconnect(); } }), { threshold: 0.12 }).observe(sec);
const rio = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { e.target.classList.add('in'); rio.unobserve(e.target); } }), { threshold: 0.15 });
sec.querySelectorAll('.rp-row').forEach(r => rio.observe(r));

/* play each film only while it is on screen */
const vio = new IntersectionObserver(es => es.forEach(e => {
  const v = e.target.querySelector('video'); if (!v) return;
  if (e.isIntersecting && !reduce) { if (!v.src) v.src = v.dataset.src; v.play().catch(() => {}); } else v.pause();
}), { rootMargin: '200px 0px' });
cards.forEach(c => vio.observe(c));

/* parallax */
let secOn = false, ticking = false;
new IntersectionObserver(es => es.forEach(e => { secOn = e.isIntersecting; if (secOn) req(); }), { rootMargin: '100px 0px' }).observe(sec);
function req() { if (!ticking) { ticking = true; requestAnimationFrame(parallax); } }
function parallax() {
  ticking = false; if (!secOn || reduce) return;
  const vh = innerHeight, wide = innerWidth > 900;
  cards.forEach((c, i) => {
    const r = c.getBoundingClientRect(), p = (r.top + r.height / 2 - vh / 2) / vh;          // -1 … 1 across the viewport
    c.querySelector('.rp-film').style.transform = `translate3d(0,${(Math.max(-1, Math.min(1, p)) * -16).toFixed(2)}px,0)`;
  });
}
addEventListener('scroll', req, { passive: true }); addEventListener('resize', req);

/* water ripple through the film */
if (!fine || reduce) return;
const VS = 'attribute vec2 p; varying vec2 uv; void main(){ uv = p * 0.5 + 0.5; uv.y = 1.0 - uv.y; gl_Position = vec4(p, 0.0, 1.0); }';
const FS = `precision mediump float;
  varying vec2 uv; uniform sampler2D tex; uniform vec2 res, cover; uniform float t; uniform vec4 d[8];
  void main(){
    vec2 a = vec2(res.x / res.y, 1.0), off = vec2(0.0); float hi = 0.0;
    for (int i = 0; i < 8; i++) {
      vec4 q = d[i]; float age = t - q.z; if (q.w <= 0.0 || age < 0.0 || age > 2.2) continue;
      vec2 v = (uv - q.xy) * a; float dist = length(v), r = age * 0.42, w = dist - r;
      float env = exp(-w * w * 90.0) * exp(-age * 1.6) * q.w;
      float s = sin(w * 48.0) * env;
      off += normalize(v + 1e-5) / a * s * 0.03; hi += s;
    }
    vec2 cuv = (uv + off - 0.5) * cover + 0.5;                 // object-fit: cover
    vec3 c = texture2D(tex, cuv).rgb;
    c += hi * 0.11;
    gl_FragColor = vec4(c, 1.0);
  }`;
cards.forEach(card => {
  const film = card.querySelector('.rp-film'), video = film.querySelector('video');
  let gl, cv, prog, U = {}, tex, drops = [], running = false, t0 = 0, last = null, dn = 0;
  function init() {
    cv = document.createElement('canvas'); cv.className = 'rp-ripple'; cv.setAttribute('aria-hidden', 'true'); film.appendChild(cv);
    gl = cv.getContext('webgl', { premultipliedAlpha: false, antialias: false }); if (!gl) return false;
    const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); return s; };
    prog = gl.createProgram(); gl.attachShader(prog, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(prog); gl.useProgram(prog);
    const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    const pl = gl.getAttribLocation(prog, 'p'); gl.enableVertexAttribArray(pl); gl.vertexAttribPointer(pl, 2, gl.FLOAT, false, 0, 0);
    ['res', 'cover', 't', 'd'].forEach(n => U[n] = gl.getUniformLocation(prog, n));
    tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    return true;
  }
  function size() {
    const r = film.getBoundingClientRect(), pr = Math.min(devicePixelRatio || 1, 1.5);
    cv.width = Math.round(r.width * pr); cv.height = Math.round(r.height * pr); gl.viewport(0, 0, cv.width, cv.height);
    const va = (video.videoWidth || 16) / (video.videoHeight || 9), fa = r.width / r.height;
    gl.uniform2f(U.res, cv.width, cv.height);
    gl.uniform2f(U.cover, va > fa ? fa / va : 1, va > fa ? 1 : va / fa);
  }
  function drop(e, strength) {
    const r = film.getBoundingClientRect();
    drops[dn % 8] = [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height, (performance.now() - t0) / 1000, strength]; dn++;
    if (!running) { running = true; card.classList.add('rippling'); requestAnimationFrame(frame); }
  }
  function frame() {
    const t = (performance.now() - t0) / 1000;
    const live = drops.some(q => q && t - q[2] < 2.2);
    if (!live) { running = false; card.classList.remove('rippling'); return; }
    if (video.readyState >= 2) { gl.bindTexture(gl.TEXTURE_2D, tex); try { gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, video); } catch (e) {} }
    gl.uniform1f(U.t, t);
    const flat = new Float32Array(32); drops.forEach((q, i) => q && flat.set(q, i * 4)); gl.uniform4fv(U.d, flat);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    requestAnimationFrame(frame);
  }
  card.addEventListener('pointerenter', e => {
    if (!gl) { if (!init()) return; t0 = performance.now(); }
    size(); last = [e.clientX, e.clientY]; drop(e, 1);
  });
  card.addEventListener('pointermove', e => {
    if (!gl || !last) return;
    if (Math.hypot(e.clientX - last[0], e.clientY - last[1]) > 90) { last = [e.clientX, e.clientY]; drop(e, 0.55); }   // a soft wake, not a storm
  });
  card.addEventListener('pointerleave', () => { last = null; });
  addEventListener('resize', () => { if (gl) size(); });
});
})();
