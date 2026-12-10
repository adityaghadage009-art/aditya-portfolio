/* Footer koi pond. The footer's paper and dot grid become the floor of a clear pond:
   koi, lily pads, rain and real ripple refraction play behind the content.
   Hover a key and the koi swim to it; tap the water and they scatter, then come to look.
   Loaded on demand by base.js when the footer is near the viewport. */
const THREE = await import('https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.min.js');

const footer = document.getElementById('contact');
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
if (footer) startPond();

function startPond() {
const host = document.createElement('div');
host.className = 'koi-pond'; host.setAttribute('aria-hidden', 'true');
footer.prepend(host);
footer.classList.add('has-pond');

const TAU = Math.PI * 2;
const rand = (a = 0, b = 1) => a + Math.random() * (b - a);
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const lerp = (a, b, t) => a + (b - a) * t;
const wrapAngle = a => { while (a > Math.PI) a -= TAU; while (a < -Math.PI) a += TAU; return a; };
const WATER_Y = -0.35, FLOOR_Y = -2.75, SKY_SPAN = 44;
const PAPER = 0xeeeae6;
let W = 0, H = 0;
const size = () => { const r = footer.getBoundingClientRect(); W = Math.max(50, Math.round(r.width)); H = Math.max(50, Math.round(r.height)); };
size();

const NOISE_GLSL = `
  float hash(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  float noise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*f*(f*(f*6.0-15.0)+10.0);
    return mix(mix(hash(i), hash(i + vec2(1,0)), f.x), mix(hash(i + vec2(0,1)), hash(i + vec2(1,1)), f.x), f.y); }
  float fbm(vec2 p){ float a = 0.5, s = 0.0; for (int i = 0; i < 5; i++) { s += a * noise(p); p = p * 2.03 + 17.1; a *= 0.5; } return s; }
`;

// ---------- renderer / scene ----------
const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
let PR = Math.min(devicePixelRatio, W < 700 ? 1 : 1.25);
renderer.setPixelRatio(PR);
renderer.setSize(W, H);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.0;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.shadowMap.autoUpdate = false;
host.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(PAPER);
const under = new THREE.Group(); scene.add(under);
const topOnly = new THREE.Group(); scene.add(topOnly);

const camera = new THREE.PerspectiveCamera(40, W / H, 1, 80);
camera.up.set(0, 0, -1);
const view = { w: 8, h: 5 };
function frameCamera() {
  camera.aspect = W / H; camera.updateProjectionMatrix();
  const D = 9.4, tanV = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)), tanH = tanV * camera.aspect;
  const d = D / Math.hypot(tanV, tanH);
  view.w = d * tanH; view.h = d * tanV;
  camera.position.set(0, d + WATER_Y, 0);
  camera.lookAt(0, WATER_Y, 0);
  camera.updateMatrixWorld(true);
}
frameCamera();

const hemi = new THREE.HemisphereLight(0xf4efe8, 0xb8b0a4, 1.5);
scene.add(hemi);
const sun = new THREE.DirectionalLight(0xfff4e6, 1.6);
sun.position.set(-1.2, 14, -0.9);
sun.castShadow = true;
sun.shadow.mapSize.set(1024, 1024);
Object.assign(sun.shadow.camera, { left: -13, right: 13, top: 13, bottom: -13, near: 1, far: 40 });
sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.03; sun.shadow.radius = 2;
scene.add(sun);

{
  const envScene = new THREE.Scene();
  envScene.add(new THREE.Mesh(new THREE.SphereGeometry(10, 32, 16), new THREE.ShaderMaterial({
    side: THREE.BackSide,
    vertexShader: 'varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `varying vec3 vP; void main(){ float h = normalize(vP).y;
      vec3 sky = mix(vec3(0.85, 0.86, 0.88), vec3(1.6, 1.62, 1.6), smoothstep(0.25, 1.0, h));
      vec3 c = mix(vec3(0.45, 0.43, 0.40), sky, smoothstep(0.2, 0.5, h));
      if (h < 0.0) c = vec3(0.3, 0.29, 0.27);
      gl_FragColor = vec4(c, 1.0); }`
  })));
  const pm = new THREE.PMREMGenerator(renderer);
  scene.environment = pm.fromScene(envScene, 0.03).texture;
  scene.environmentIntensity = 0.7;
  pm.dispose();
}

// ---------- overhead sky + canopy (mirrored by the water, and the soft leaf shade on the floor) ----------
const skyRT = new THREE.WebGLRenderTarget(256, 256, { type: THREE.HalfFloatType, depthBuffer: false });
skyRT.texture.wrapS = skyRT.texture.wrapT = THREE.MirroredRepeatWrapping;
const skyMat = new THREE.ShaderMaterial({
  uniforms: { time: { value: 0 }, light: { value: 1 }, gust: { value: 0.5 }, seed: { value: rand(0, 50) } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
  fragmentShader: `
    uniform float time, light, gust, seed; varying vec2 vUv;
    ${NOISE_GLSL}
    void main(){
      vec2 p = vUv * ${SKY_SPAN.toFixed(1)} + seed;
      float c = fbm(p * 0.07 + vec2(time * 0.012, time * 0.005));
      vec3 sky = mix(vec3(0.78, 0.80, 0.84), vec3(1.0, 1.0, 0.98), smoothstep(0.28, 0.7, c)) * 2.2 * light;
      float g = 0.55 + 1.5 * gust;
      vec2 sway = vec2(sin(time * 0.9 + p.y * 0.35), cos(time * 0.75 + p.x * 0.3)) * 0.22 * g
                + (vec2(noise(p * 0.5 + time * 0.45), noise(p * 0.5 - time * 0.4)) - 0.5) * 0.7 * g
                + (vec2(noise(p * 2.2 + time * 1.6), noise(p * 2.2 - time * 1.4)) - 0.5) * 0.16 * g;
      vec2 q = p + sway;
      float big = fbm(q * 0.10 + 3.7);
      float leaf = fbm(q * 0.85 + 9.1);
      float fine = noise(q * 3.4 + 2.0);
      float m = smoothstep(0.36, 0.52, big + (leaf - 0.5) * 0.22 + (fine - 0.5) * 0.03);
      float holes = smoothstep(0.60, 0.70, fbm(q * 1.5 + 30.0)) * 0.7;
      m *= 1.0 - holes;
      vec3 leafCol = vec3(0.32, 0.34, 0.27) * (0.6 + leaf) * light;
      gl_FragColor = vec4(mix(sky, leafCol, m), 1.0);
    }`
});
const skyScene = new THREE.Scene();
skyScene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), skyMat));
const skyCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

// ---------- shared helpers ----------
const timeU = { value: 0 }, lightU = { value: 1 };
const DAPPLE_GLSL = `
  uniform sampler2D tDap;
  float dapple(vec2 xz){
    vec2 uv = xz / ${SKY_SPAN.toFixed(1)} + 0.5; float o = 0.012;
    vec3 c = texture2D(tDap, uv + vec2(o, o)).rgb + texture2D(tDap, uv + vec2(-o, o)).rgb + texture2D(tDap, uv + vec2(o, -o)).rgb + texture2D(tDap, uv + vec2(-o, -o)).rgb;
    return smoothstep(0.3, 1.6, dot(c, vec3(0.075, 0.1475, 0.0275)) * 2.2);
  }`;
const CAUSTIC_GLSL = `
  float caustic(vec2 uv, float t){
    vec2 p = mod(uv * 6.28318, 6.28318) - 250.0;
    vec2 i = p; float c = 1.0; float inten = 0.005;
    for (int n = 0; n < 5; n++) {
      float tt = t * 0.45 * (1.0 - (3.5 / float(n + 1)));
      i = p + vec2(cos(tt - i.x) + sin(tt + i.y), sin(tt - i.y) + cos(tt + i.x));
      c += 1.0 / length(vec2(p.x / (sin(i.x + tt) / inten), p.y / (cos(i.y + tt) / inten)));
    }
    c /= 5.0; c = 1.17 - pow(c, 1.4);
    return clamp(pow(abs(c), 8.0), 0.0, 1.0);
  }`;
function addCaustics(mat, strength, shade = [0.3, 0.6]) {
  mat.onBeforeCompile = sh => {
    sh.uniforms.uTime = timeU; sh.uniforms.uCau = { value: strength }; sh.uniforms.tDap = { value: skyRT.texture };
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vCW;')
      .replace('#include <project_vertex>', `#include <project_vertex>
        vec4 cwp = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          cwp = instanceMatrix * cwp;
        #endif
        vCW = (modelMatrix * cwp).xyz;`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vCW; uniform float uTime, uCau;\n${DAPPLE_GLSL}\n${CAUSTIC_GLSL}`)
      .replace('#include <aomap_fragment>', `#include <aomap_fragment>
        float dpl = dapple(vCW.xz);
        reflectedLight.directDiffuse *= mix(${shade[0].toFixed(2)}, 1.0, dpl); reflectedLight.indirectDiffuse *= mix(${shade[1].toFixed(2)}, 1.0, dpl);
        reflectedLight.directDiffuse += diffuseColor.rgb * caustic(vCW.xz / 5.0, uTime) * uCau * dpl;`);
  };
  mat.customProgramCacheKey = () => 'caustic' + strength + shade.join();
  return mat;
}
function canvasTex(w, h, draw, opts = {}) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  if (!opts.data) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = renderer.capabilities.getMaxAnisotropy();
  if (opts.repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}
function wrapBlob(g, S, x, y, r, color) {
  for (const dx of [-S, 0, S]) for (const dy of [-S, 0, S]) {
    if (x + dx + r < 0 || x + dx - r > S || y + dy + r < 0 || y + dy - r > S) continue;
    const gr = g.createRadialGradient(x + dx, y + dy, 0, x + dx, y + dy, r);
    gr.addColorStop(0, color); gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr; g.fillRect(x + dx - r, y + dy - r, 2 * r, 2 * r);
  }
}

// ---------- pond floor: the footer's own paper and dot grid ----------
const DOT_PX = 8;
const FLOOR_TINT = new THREE.Color(...(window.__koiTint || [0.649, 0.672, 0.730]));   // calibrated so the floor renders as the footer's #eeeae6
const SC = 0.6;                                            // koi and pads sized for a footer, not a full window                       // the footer's dot spacing on screen
const floorH = (x, z) => FLOOR_Y;
let floor;
function floorTexture() {
  // world units per screen pixel at the floor's depth, so the dots line up with the page's 8px grid
  const distFloor = camera.position.y - FLOOR_Y, pxPerUnit = H / (2 * distFloor * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)));
  const tile = 64 * DOT_PX / pxPerUnit;                     // one texture tile = 64 dots
  const T = 1024, step = T / 64;
  const tex = canvasTex(T, T, (g) => {
    g.fillStyle = '#eeeae6'; g.fillRect(0, 0, T, T);
    g.fillStyle = '#d3cfca';
    for (let y = step / 2; y < T; y += step) for (let x = step / 2; x < T; x += step) { g.beginPath(); g.arc(x, y, step * 0.12, 0, TAU); g.fill(); }
  }, { repeat: true });
  tex.repeat.set(32 / tile, 32 / tile);
  return tex;
}
{
  const g = new THREE.PlaneGeometry(32, 32, 1, 1); g.rotateX(-Math.PI / 2); g.translate(0, FLOOR_Y, 0);
  floor = new THREE.Mesh(g, addCaustics(new THREE.MeshStandardMaterial({ map: floorTexture(), color: FLOOR_TINT, roughness: 1, envMapIntensity: 0.5 }), 0.16, [0.93, 0.97]));
  floor.receiveShadow = true; under.add(floor);
}

// ---------- ripple simulation (height field on the CPU) ----------
const N = W < 700 ? 112 : 144, S = 9.7;
let cur = new Float32Array(N * N), prev = new Float32Array(N * N);
const edgeDamp = new Float32Array(N * N);
for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
  const d = Math.min(i, j, N - 1 - i, N - 1 - j);
  edgeDamp[j * N + i] = d < 10 ? 0.9 + 0.1 * d / 10 : 1;
}
const simData = new Uint16Array(N * N * 2).fill(THREE.DataUtils.toHalfFloat(0));
const simTex = new THREE.DataTexture(simData, N, N, THREE.RGFormat, THREE.HalfFloatType);
simTex.magFilter = simTex.minFilter = THREE.LinearFilter;
simTex.needsUpdate = true;
function disturb(x, z, amp, rad) {
  rad *= N / 256;
  const gi = (x / (2 * S) + 0.5) * N, gj = (0.5 - z / (2 * S)) * N;
  const r = Math.ceil(rad * 2.2), ci = Math.round(gi), cj = Math.round(gj);
  for (let dj = -r; dj <= r; dj++) for (let di = -r; di <= r; di++) {
    const i = ci + di, j = cj + dj;
    if (i < 1 || j < 1 || i >= N - 1 || j >= N - 1) continue;
    const d2 = (i - gi) ** 2 + (j - gj) ** 2;
    cur[j * N + i] += amp * Math.exp(-d2 / (rad * rad));
  }
}
function sampleH(x, z) {
  const i = Math.round((x / (2 * S) + 0.5) * N), j = Math.round((0.5 - z / (2 * S)) * N);
  if (i < 1 || j < 1 || i >= N - 1 || j >= N - 1) return [0, 0, 0];
  const idx = j * N + i;
  return [cur[idx], cur[idx + 1] - cur[idx - 1], -(cur[idx + N] - cur[idx - N])];
}
function simStep() {
  const C2 = 0.3, DAMP = 0.987;
  for (let j = 1; j < N - 1; j++) {
    const row = j * N;
    for (let i = 1; i < N - 1; i++) {
      const idx = row + i, h = cur[idx];
      const lap = cur[idx - 1] + cur[idx + 1] + cur[idx - N] + cur[idx + N] - 4 * h;
      prev[idx] = (h + (h - prev[idx]) * DAMP + C2 * lap) * edgeDamp[idx];
    }
  }
  const t = prev; prev = cur; cur = t;
}
const toHalf = THREE.DataUtils.toHalfFloat;
function updateSimTex() {
  for (let j = 1; j < N - 1; j++) for (let i = 1; i < N - 1; i++) {
    const idx = j * N + i, o = idx * 2;
    simData[o] = toHalf(clamp((cur[idx + 1] - cur[idx - 1]) * 3.0, -8, 8));
    simData[o + 1] = toHalf(clamp(-(cur[idx + N] - cur[idx - N]) * 3.0, -8, 8));
  }
  simTex.needsUpdate = true;
}

// ---------- refraction target ----------
const dbSize = new THREE.Vector2();
renderer.getDrawingBufferSize(dbSize);
const RTS = 0.6;                                     // refraction pass at 60%: it is softened by the water anyway
const rt = new THREE.WebGLRenderTarget(Math.round(dbSize.x * RTS), Math.round(dbSize.y * RTS), { type: THREE.HalfFloatType, depthTexture: new THREE.DepthTexture(Math.round(dbSize.x * RTS), Math.round(dbSize.y * RTS)) });

// ---------- water surface: clear, so the paper floor reads true ----------
const waterMat = new THREE.ShaderMaterial({
  uniforms: {
    tSim: { value: simTex }, tRefract: { value: rt.texture }, tDepth: { value: rt.depthTexture }, tSky: { value: skyRT.texture },
    res: { value: dbSize.clone() }, time: timeU, light: lightU, wind: { value: 0.05 },
    camNear: { value: camera.near }, camFar: { value: camera.far },
    zr: { value: Array.from({ length: 16 }, () => new THREE.Vector4()) }, zn: { value: 0 }, feather: { value: 24 }, dpx: { value: 8 },
    paper: { value: new THREE.Color(...(window.__koiPaper || [0.955, 0.94, 0.925])) }
  },
  vertexShader: `
    varying vec2 vUv; varying vec3 vWorld; varying float vViewZ;
    void main(){ vUv = uv; vec4 w = modelMatrix * vec4(position, 1.0); vWorld = w.xyz;
      vec4 mv = viewMatrix * w; vViewZ = -mv.z; gl_Position = projectionMatrix * mv; }`,
  fragmentShader: `
    #include <packing>
    uniform sampler2D tSim, tRefract, tDepth, tSky;
    uniform vec2 res; uniform float time, light, wind, camNear, camFar;
    uniform vec4 zr[16]; uniform int zn; uniform float feather, dpx; uniform vec3 paper;
    varying vec2 vUv; varying vec3 vWorld; varying float vViewZ;
    ${NOISE_GLSL}
    float textMask(vec2 p){ float m = 0.0; for (int i = 0; i < 16; i++) { if (i >= zn) break;
      vec2 c = zr[i].xy, h = zr[i].zw; vec2 d = max(abs(p - c) - h, 0.0); m = max(m, 1.0 - smoothstep(0.0, feather, length(d))); } return m; }
    float wave(vec2 p){
      return 0.50 * noise(p * 1.1 + vec2(time * 0.28, time * 0.17))
           + 0.26 * noise(p * 2.9 + vec2(-time * 0.42, time * 0.31))
           + 0.07 * noise(p * 6.1 + vec2(time * 0.75, -time * 0.58))
           + 0.016 * noise(p * 13.0 + vec2(-time * 1.25, time * 1.05));
    }
    float sceneDist(vec2 uv){ return -perspectiveDepthToViewZ(texture2D(tDepth, uv).x, camNear, camFar); }
    void main(){
      vec2 p = vWorld.xz;
      vec2 g = texture2D(tSim, vUv).rg;
      float e = 0.035, w0 = wave(p);
      vec2 gw = vec2(wave(p + vec2(e, 0.0)) - w0, wave(p + vec2(0.0, e)) - w0) / e;
      float gust = 0.55 + 0.9 * noise(p * 0.16 + vec2(time * 0.11, time * 0.07));
      g += gw * wind * gust;
      vec3 N = normalize(vec3(-g.x, 1.0, -g.y));
      vec3 V = normalize(cameraPosition - vWorld);
      float ndv = max(dot(N, V), 0.0);
      float F = 0.03 + 0.97 * pow(1.0 - ndv, 5.0);
      vec3 R = reflect(-V, N);
      vec2 hit = p + R.xz / max(R.y, 0.3) * 4.0;
      vec2 suvk = hit / ${SKY_SPAN.toFixed(1)} + 0.5; float so = 0.011;
      vec3 refl = (texture2D(tSky, suvk + vec2(so, 0.0)).rgb + texture2D(tSky, suvk - vec2(so, 0.0)).rgb
                 + texture2D(tSky, suvk + vec2(0.0, so)).rgb + texture2D(tSky, suvk - vec2(0.0, so)).rgb) * 0.25;
      vec2 suv = gl_FragCoord.xy / res;
      float th0 = max(sceneDist(suv) - vViewZ, 0.0);
      vec2 ruv = suv + vec2(N.x, -N.z) * 0.03 * min(th0, 1.3);
      float th = max(sceneDist(ruv) - vViewZ, 0.0);
      vec2 px = (0.15 + th * 0.35) * (res.y / 1000.0) / res;
      vec3 refr = texture2D(tRefract, ruv).rgb * 0.36
                + (texture2D(tRefract, ruv + px * vec2(1.0, 0.6)).rgb + texture2D(tRefract, ruv + px * vec2(-0.6, 1.0)).rgb
                 + texture2D(tRefract, ruv + px * vec2(-1.0, -0.6)).rgb + texture2D(tRefract, ruv + px * vec2(0.6, -1.0)).rgb) * 0.16;
      // clear water: the barest teal cast with depth
      vec3 trans = exp(-th * vec3(0.014, 0.008, 0.011));
      refr = refr * trans;
      vec3 L = normalize(vec3(-0.6, 0.75, -0.42));
      float spec = pow(max(dot(R, L), 0.0), 320.0) * 3.0 * light;
      refr = min(max(refr, vec3(0.0)), vec3(24.0));
      float tm = textMask(gl_FragCoord.xy);
      vec2 dq = mod(gl_FragCoord.xy, dpx) - dpx * 0.5;                 // the footer's own 8px dot grid
      vec3 pap = mix(paper, paper * vec3(0.93, 0.928, 0.925), 1.0 - smoothstep(dpx * 0.07, dpx * 0.21, length(dq)));
      refr = mix(refr, pap, tm);
      vec3 col = mix(refr, refl, F * 0.6 * (1.0 - tm)) + vec3(spec) * (1.0 - tm);
      gl_FragColor = vec4(col, 1.0);
    }`
});
const waterGeo = new THREE.PlaneGeometry(2 * S, 2 * S, 1, 1); waterGeo.rotateX(-Math.PI / 2);
const water = new THREE.Mesh(waterGeo, waterMat);
water.position.y = WATER_Y;
scene.add(water);

// ---------- lily pads ----------
const surface = new THREE.Group(); scene.add(surface);
const surfMats = [];
const pads = [];
const PT = 1024;
const padVeins = [];
{
  const c = PT / 2;
  const branch = (x, y, ang, len, w, depth) => {
    const bendA = ang + rand(-0.12, 0.12), ex = x + Math.cos(bendA) * len, ey = y + Math.sin(bendA) * len;
    padVeins.push({ x, y, mx: x + Math.cos(ang) * len * 0.5, my: y + Math.sin(ang) * len * 0.5, ex, ey, w });
    if (depth > 0) { const sp = rand(0.16, 0.3); branch(ex, ey, bendA + sp, len * rand(0.58, 0.68), w * 0.62, depth - 1); branch(ex, ey, bendA - sp, len * rand(0.58, 0.68), w * 0.62, depth - 1); }
  };
  const n = 17;
  for (let i = 0; i < n; i++) branch(c, c, i / n * TAU + rand(-0.06, 0.06), c * rand(0.4, 0.5), 5.2, 3);
}
const strokeVeins = (g, color, scale) => {
  g.strokeStyle = color; g.lineCap = 'round';
  for (const v of padVeins) { g.lineWidth = v.w * scale; g.beginPath(); g.moveTo(v.x, v.y); g.quadraticCurveTo(v.mx, v.my, v.ex, v.ey); g.stroke(); }
};
const padPleats = (g, light, dark, amt) => {
  const c = PT / 2, n = 340;
  for (let i = 0; i < n; i++) {
    const a0 = i / n * TAU, k = Math.sin(a0 * 17 + 0.8) * 0.6 + Math.sin(a0 * 41 + 2.0) * 0.4;
    g.fillStyle = k > 0 ? light.replace('A', (k * amt).toFixed(3)) : dark.replace('A', (-k * amt).toFixed(3));
    g.beginPath(); g.moveTo(c, c); g.arc(c, c, c, a0, a0 + TAU / n + 0.004); g.closePath(); g.fill();
  }
};
const padSpecks = Array.from({ length: 5200 }, () => { const a = rand(0, TAU), r = Math.sqrt(Math.random()) * PT / 2; return [PT / 2 + Math.cos(a) * r, PT / 2 + Math.sin(a) * r, rand(0, TAU), rand(5, 15), Math.random()]; });
const padSpots = Array.from({ length: 38 }, () => { const a = rand(0, TAU), r = rand(.15, .97) * PT / 2; return [PT / 2 + Math.cos(a) * r, PT / 2 + Math.sin(a) * r, rand(3, 16), Math.random()]; });
const padTex = canvasTex(PT, PT, (g, S2) => {
  const c = S2 / 2;
  const base = g.createRadialGradient(c, c, 0, c, c, c);
  base.addColorStop(0, '#5cbd78'); base.addColorStop(0.5, '#38a45f'); base.addColorStop(0.9, '#27894c'); base.addColorStop(1, '#1a6b3a');
  g.fillStyle = base; g.fillRect(0, 0, S2, S2);
  for (let i = 0; i < 160; i++) wrapBlob(g, S2, rand(0, S2), rand(0, S2), rand(20, 110), i % 2 ? 'rgba(0,40,14,.13)' : 'rgba(150,225,120,.07)');
  padPleats(g, 'rgba(170,235,150,A)', 'rgba(0,45,18,A)', 0.09);
  for (const [x, y, a, l, k] of padSpecks) {
    g.strokeStyle = k < 0.55 ? 'rgba(190,240,170,.10)' : 'rgba(0,45,15,.12)'; g.lineWidth = 1;
    g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke();
  }
  strokeVeins(g, 'rgba(12,70,30,.30)', 1.9);
  strokeVeins(g, 'rgba(178,232,150,.62)', 0.7);
  for (const [x, y, r, k] of padSpots) {
    wrapBlob(g, S2, x, y, r, k < 0.75 ? 'rgba(10,55,25,.5)' : 'rgba(190,230,150,.35)');
    if (k < 0.2) { g.fillStyle = 'rgba(8,40,18,.55)'; g.beginPath(); g.ellipse(x, y, r * 0.3, r * 0.22, k * 9, 0, TAU); g.fill(); }
  }
  for (let i = 0; i < 9000; i++) { const v = Math.random(); g.fillStyle = v < 0.5 ? `rgba(210,250,190,${rand(0, .09)})` : `rgba(0,35,10,${rand(0, .12)})`; g.fillRect(rand(0, S2), rand(0, S2), rand(1, 3), rand(1, 3)); }
  const rim = g.createRadialGradient(c, c, c * 0.86, c, c, c);
  rim.addColorStop(0, 'rgba(8,60,28,0)'); rim.addColorStop(1, 'rgba(8,60,28,.5)');
  g.fillStyle = rim; g.fillRect(0, 0, S2, S2);
});
const padBump = canvasTex(PT, PT, (g, S2) => {
  g.fillStyle = '#808080'; g.fillRect(0, 0, S2, S2);
  padPleats(g, 'rgba(255,255,255,A)', 'rgba(0,0,0,A)', 0.16);
  for (const [x, y, a, l, k] of padSpecks) {
    g.strokeStyle = k < 0.55 ? 'rgba(255,255,255,.14)' : 'rgba(0,0,0,.16)'; g.lineWidth = 1.2;
    g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke();
  }
  strokeVeins(g, 'rgba(0,0,0,.55)', 2.0);
  strokeVeins(g, 'rgba(255,255,255,.75)', 0.75);
  for (const [x, y, r, k] of padSpots) wrapBlob(g, S2, x, y, r, 'rgba(0,0,0,.4)');
  for (let i = 0; i < 9000; i++) { g.fillStyle = Math.random() < 0.5 ? 'rgba(255,255,255,.10)' : 'rgba(0,0,0,.10)'; g.fillRect(rand(0, S2), rand(0, S2), 2, 2); }
}, { data: true });
const padMat = new THREE.MeshStandardMaterial({ map: padTex, bumpMap: padBump, bumpScale: 1.6, vertexColors: true, roughness: 0.78, side: THREE.DoubleSide, envMapIntensity: 0.12 });
padMat.onBeforeCompile = sh => {
  sh.uniforms.tSkyP = { value: skyRT.texture }; sh.uniforms.tDap = { value: skyRT.texture };
  sh.vertexShader = sh.vertexShader
    .replace('#include <common>', '#include <common>\nvarying vec3 vPW;')
    .replace('#include <project_vertex>', '#include <project_vertex>\nvPW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
  sh.fragmentShader = sh.fragmentShader
    .replace('#include <common>', `#include <common>\nvarying vec3 vPW; uniform sampler2D tSkyP;\n${DAPPLE_GLSL}`)
    .replace('#include <aomap_fragment>', `#include <aomap_fragment>
      vec2 nW = vec2(normal.x, -normal.y);
      vec3 skyP = texture2D(tSkyP, (vPW.xz + nW * 3.0) / ${SKY_SPAN.toFixed(1)} + 0.5).rgb;
      float lit = mix(0.55, 0.98, dapple(vPW.xz));
      reflectedLight.directDiffuse *= lit; reflectedLight.indirectDiffuse *= lit;
      reflectedLight.indirectSpecular += skyP * 0.006;`);
};
const haloMat = new THREE.MeshBasicMaterial({ color: 0x55605a, transparent: true, opacity: 0.35, depthWrite: false });
const dropMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.12, metalness: 0.0, transparent: true, opacity: 0.22, envMapIntensity: 1.2 });
const stemMat = new THREE.MeshStandardMaterial({ color: 0x8c9a6e, roughness: 0.9, envMapIntensity: 0.3 });
surfMats.push(padMat, dropMat);
const dropGeo = new THREE.SphereGeometry(1, 12, 8, 0, TAU, 0, Math.PI / 2);
function makePadGeo() {
  const o = { notch: rand(0.05, 0.17), p1: rand(0, TAU), p2: rand(0, TAU), p3: rand(0, TAU), curl: rand(0.2, 1.4),
    bite: Math.random() < 0.3, biteA: rand(0.8, TAU - 0.8), biteD: rand(0.08, 0.22), biteW: rand(0.07, 0.16),
    fold: Math.random() < 0.3, foldA: rand(0.6, TAU - 0.6), foldH: rand(1.2, 2.6), tone: rand(0.78, 1.08), warm: rand(-0.04, 0.07) };
  const NA = 84, NR = 8, pos = [], uv = [], idx = [], col = [];
  for (let i = 0; i <= NA; i++) {
    const a = o.notch + i / NA * (TAU - 2 * o.notch);
    const dn = Math.min(a - o.notch, TAU - o.notch - a);
    let R = 1 + 0.028 * Math.sin(3 * a + o.p1) + 0.02 * Math.sin(7 * a + o.p2) + 0.012 * Math.sin(15 * a + o.p3) + 0.006 * Math.sin(31 * a + o.p1);
    R *= 1 - 0.12 * Math.exp(-(dn * dn) / 0.03);
    if (o.bite) { const da = wrapAngle(a - o.biteA); R -= o.biteD * Math.exp(-(da * da) / (o.biteW * o.biteW)); }
    let curl = o.curl * (0.5 + 0.5 * Math.sin(2 * a + o.p2));
    if (o.fold) { const da = wrapAngle(a - o.foldA); curl += o.foldH * Math.exp(-(da * da) / 0.08); }
    for (let j = 0; j <= NR; j++) {
      const rr = j / NR, r = rr * R;
      const y = Math.pow(Math.max(0, rr - 0.78) / 0.22, 2) * curl * 0.07
              + rr * (0.016 * Math.sin(a * 5 + o.p1) + 0.010 * Math.sin(a * 11 + rr * 6 + o.p3)) + 0.008 * Math.sin(rr * 9 + o.p2);
      pos.push(Math.cos(a) * r, y, Math.sin(a) * r);
      uv.push(0.5 + 0.49 * Math.cos(a) * rr, 0.5 + 0.49 * Math.sin(a) * rr);
      col.push(o.tone * (1 + o.warm), o.tone, o.tone * (1 - o.warm));
    }
  }
  for (let i = 0; i < NA; i++) for (let j = 0; j < NR; j++) {
    const a = i * (NR + 1) + j, b = a + NR + 1;
    idx.push(a, a + 1, b, b, a + 1, b + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx); g.computeVertexNormals();
  return g;
}

// ---------- water lilies ----------
function petalGeometry(len, wid, colorFn) {
  const g = new THREE.PlaneGeometry(1, 1, 8, 14);
  const p = g.attributes.position, col = [];
  for (let i = 0; i < p.count; i++) {
    const u = p.getX(i), t = p.getY(i) + 0.5;
    const w = wid * Math.pow(Math.sin(Math.PI * Math.min(t * 0.92 + 0.04, 1)), 0.75) * (1 - 0.35 * t * t);
    p.setXYZ(i, u * 2 * w, (u * u) * 4 * w * 0.45 + t * t * len * 0.12, t * len);
    const c = colorFn(t, Math.abs(u) * 2);
    const vein = 1 - 0.05 * Math.pow(Math.abs(Math.sin(u * 38)), 3);
    col.push(c[0] * vein, c[1] * vein, c[2] * vein);
  }
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.computeVertexNormals();
  return g;
}
const mixc = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const lin = h => { const c = new THREE.Color(h); return [c.r, c.g, c.b]; };
const P_BASE = lin(0xfbe0d6), P_MID = lin(0xf877ae), P_TIP = lin(0xe01f6c), P_EDGE = lin(0xfa9cc4);
const petalColor = (t, e) => {
  const c = t < 0.35 ? mixc(P_BASE, P_MID, t / 0.35) : mixc(P_MID, P_TIP, Math.pow((t - 0.35) / 0.65, 1.3));
  return mixc(c, P_EDGE, e * e * 0.25 * (1 - t));
};
const S_IN = lin(0x6e7a46), S_TIP = lin(0x8a6a58);
const PETAL_GEOS = [petalGeometry(0.62, 0.15, petalColor), petalGeometry(0.55, 0.14, petalColor), petalGeometry(0.46, 0.12, petalColor)];
const SEPAL_GEO = petalGeometry(0.58, 0.17, t => mixc(S_IN, S_TIP, t * t));
const petalDraw = data => (g, W2, H2) => {
  g.fillStyle = data ? '#808080' : '#ffffff'; g.fillRect(0, 0, W2, H2);
  const line = (x0, x1, col, lw) => { g.strokeStyle = col; g.lineWidth = lw; g.beginPath(); g.moveTo(W2 / 2 + (x0 - W2 / 2) * 0.25, H2); g.bezierCurveTo(x0, H2 * 0.6, x1, H2 * 0.3, x1 + (x1 - W2 / 2) * 0.1, 0); g.stroke(); };
  for (let i = 0; i < 26; i++) {
    const x = (i + 0.5) / 26 * W2 + rand(-3, 3);
    if (data) { line(x, x, 'rgba(0,0,0,.5)', 2.4); line(x + 3, x + 3, 'rgba(255,255,255,.4)', 2.4); }
    else { line(x, x, i % 3 ? 'rgba(175,40,100,.42)' : 'rgba(150,20,80,.6)', i % 3 ? 1.6 : 2.6); }
  }
  for (let i = 0; i < 40; i++) {
    const x = rand(0, W2), y = rand(0, H2), gr = g.createLinearGradient(x - 8, 0, x + 8, 0);
    const c = data ? (i % 2 ? '255,255,255' : '0,0,0') : (i % 2 ? '255,255,255' : '200,60,120');
    gr.addColorStop(0, `rgba(${c},0)`); gr.addColorStop(.5, `rgba(${c},${data ? .12 : .16})`); gr.addColorStop(1, `rgba(${c},0)`);
    g.fillStyle = gr; g.fillRect(x - 8, y, 16, rand(60, 220));
  }
  for (let i = 0; i < 2600; i++) { g.fillStyle = Math.random() < 0.5 ? `rgba(255,255,255,${rand(0, .12)})` : `rgba(${data ? '0,0,0' : '150,30,80'},${rand(0, .12)})`; g.fillRect(rand(0, W2), rand(0, H2), 1.5, rand(1.5, 5)); }
  if (!data) { const e = g.createLinearGradient(0, 0, W2, 0); e.addColorStop(0, 'rgba(255,255,255,.3)'); e.addColorStop(.18, 'rgba(255,255,255,0)'); e.addColorStop(.82, 'rgba(255,255,255,0)'); e.addColorStop(1, 'rgba(255,255,255,.3)'); g.fillStyle = e; g.fillRect(0, 0, W2, H2); }
};
const petalTex = canvasTex(256, 512, petalDraw(false)), petalBump = canvasTex(256, 512, petalDraw(true), { data: true });
const flowerShade = (mat, glow) => {
  mat.onBeforeCompile = sh => {
    sh.uniforms.tDap = { value: skyRT.texture };
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vPW;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvPW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vPW;\n${DAPPLE_GLSL}`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * ${glow.toFixed(2)};`)
      .replace('#include <aomap_fragment>', `#include <aomap_fragment>
        float litF = mix(0.6, 1.0, dapple(vPW.xz));
        reflectedLight.directDiffuse *= litF; reflectedLight.indirectDiffuse *= litF;`);
  };
  mat.customProgramCacheKey = () => 'flower' + glow;
};
const petalMat = new THREE.MeshStandardMaterial({ map: petalTex, bumpMap: petalBump, bumpScale: 1.4, vertexColors: true, roughness: 0.85, side: THREE.DoubleSide, envMapIntensity: 0.15 });
flowerShade(petalMat, 0.12);
const sepalMat = new THREE.MeshStandardMaterial({ map: petalTex, bumpMap: petalBump, bumpScale: 1.4, vertexColors: true, roughness: 0.8, side: THREE.DoubleSide, envMapIntensity: 0.2 });
flowerShade(sepalMat, 0.0);
const stamenMat = new THREE.MeshStandardMaterial({ color: 0xf5bd1f, roughness: 0.7, emissive: 0x2a1a00 });
const carpelMat = new THREE.MeshStandardMaterial({ color: 0xd9a52a, roughness: 0.8 });
surfMats.push(petalMat, sepalMat, stamenMat, carpelMat);
const stamenGeo = new THREE.CylinderGeometry(0.008, 0.012, 0.13, 5); stamenGeo.translate(0, 0.065, 0);
function makeFlower(scale) {
  const f = new THREE.Group();
  const add = (geo, mat, n, tilt, s, yaw0, jit) => {
    for (let i = 0; i < n; i++) {
      const m = new THREE.Mesh(geo, mat); m.castShadow = true; m.receiveShadow = true;
      m.rotation.set(-(tilt + rand(-jit, jit)), i / n * TAU + yaw0 + rand(-0.12, 0.12), rand(-0.08, 0.08), 'YXZ');
      m.scale.setScalar(s * rand(0.9, 1.08));
      f.add(m);
    }
  };
  const y0 = rand(0, TAU);
  add(SEPAL_GEO, sepalMat, 4, 0.12, 1.0, y0, 0.05);
  add(PETAL_GEOS[0], petalMat, 9, 0.38, 1.0, y0 + 0.35, 0.1);
  add(PETAL_GEOS[1], petalMat, 8, 0.72, 0.95, y0 + 0.7, 0.12);
  add(PETAL_GEOS[2], petalMat, 7, 1.02, 0.9, y0 + 1.1, 0.12);
  for (let i = 0; i < 22; i++) {
    const a = i / 22 * TAU, st = new THREE.Mesh(stamenGeo, stamenMat);
    st.position.set(Math.cos(a) * 0.07, 0.03, Math.sin(a) * 0.07);
    st.rotation.set(Math.sin(a) * 0.5, 0, -Math.cos(a) * 0.5);
    st.scale.y = rand(0.8, 1.2);
    f.add(st);
  }
  const carpel = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, 0.05, 14), carpelMat);
  carpel.position.y = 0.06; f.add(carpel);
  f.scale.setScalar(scale);
  return f;
}

// screen <-> world helpers (used to keep pads clear of the footer's content)
const ndc = new THREE.Vector2(), ray = new THREE.Raycaster(), waterPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -WATER_Y), hitV = new THREE.Vector3();
function screenToWater(cx, cy) {
  const r = footer.getBoundingClientRect();
  ndc.set((cx - r.left) / r.width * 2 - 1, -((cy - r.top) / r.height) * 2 + 1);
  ray.setFromCamera(ndc, camera);
  return ray.ray.intersectPlane(waterPlane, hitV) ? { x: hitV.x, z: hitV.z } : null;
}
function rectToWorld(el, pad = 0) {
  if (!el) return null;
  const r = el.getBoundingClientRect(); if (!r.width) return null;
  const a = screenToWater(r.left - pad, r.top - pad), b = screenToWater(r.right + pad, r.bottom + pad);
  return a && b ? { x0: Math.min(a.x, b.x), x1: Math.max(a.x, b.x), z0: Math.min(a.z, b.z), z1: Math.max(a.z, b.z) } : null;
}
function textRect(el) {                    // the heading's actual text, not its full-width box
  if (!el) return null; const rg = document.createRange(); rg.selectNodeContents(el); return rg.getBoundingClientRect();
}
function boxToWorld(r, pad = 0) {
  if (!r || !r.width) return null;
  const a = screenToWater(r.left - pad, r.top - pad), b = screenToWater(r.right + pad, r.bottom + pad);
  return a && b ? { x0: Math.min(a.x, b.x), x1: Math.max(a.x, b.x), z0: Math.min(a.z, b.z), z1: Math.max(a.z, b.z) } : null;
}
function contentRects() {
  const parts = [textRect(footer.querySelector('h2')), ...[...footer.querySelectorAll('.kw, .key, .note')].map(e => e.getBoundingClientRect())].filter(r => r && r.width);
  const out = [];
  if (parts.length) {                       // one calm area around the heading, keys and notes
    const u = { left: Math.min(...parts.map(r => r.left)), top: Math.min(...parts.map(r => r.top)), right: Math.max(...parts.map(r => r.right)), bottom: Math.max(...parts.map(r => r.bottom)) };
    u.width = u.right - u.left; u.height = u.bottom - u.top; out.push(boxToWorld(u, 70));
  }
  out.push(boxToWorld(footer.querySelector('.fbar')?.getBoundingClientRect(), 30));
  return out.filter(Boolean);
}
const inRect = (x, z, r, m = 0) => x > r.x0 - m && x < r.x1 + m && z > r.z0 - m && z < r.z1 + m;

{
  // rafts of pads along the sides, kept clear of the heading, keys and footer bar
  const placed = [], blocks = contentRects();
  const Wv = view.w, Hv = view.h, small = Wv < 5;
  const edgeSpot = () => {
    const side = (Math.random() * 4) | 0, r = rand(0.75, 1.2);
    if (side === 0) return [rand(-Wv, Wv), -Hv - r * rand(-0.1, 0.45)];
    if (side === 1) return [rand(-Wv, Wv), Hv + r * rand(-0.1, 0.45)];
    if (side === 2) return [-Wv - r * rand(-0.1, 0.45), rand(-Hv, Hv)];
    return [Wv + r * rand(-0.1, 0.45), rand(-Hv, Hv)];
  };
  const clear = (x, z, r) => !blocks.some(b => inRect(x, z, b, r + 0.15));
  const clusters = small ? 2 : 3;
  let cl = 0, tries = 0;
  while (cl < clusters && tries++ < 900) {
    const onEdge = cl < Math.ceil(clusters * 0.6);
    const [cx, cz] = onEdge ? edgeSpot() : [rand(-Wv + 1.2, Wv - 1.2), rand(-Hv + 1.2, Hv - 1.2)];
    const r0 = rand(0.7, 1.2) * SC * (small ? 0.8 : 1);
    if (!clear(cx, cz, r0)) continue;
    if (placed.some(p => Math.hypot(p.x - cx, p.z - cz) < p.r + r0 + 0.05)) continue;
    const mine = [{ x: cx, z: cz, r: r0, cl, layer: 0, cx, cz }];
    const n = 1 + ((Math.random() * 2) | 0);
    for (let k = 1, guard = 0; k < n && guard < 30; guard++) {
      const pv = mine[(Math.random() * mine.length) | 0], r = (Math.random() < 0.25 ? rand(0.3, 0.5) : rand(0.55, 1.05)) * SC * (small ? 0.8 : 1);
      const a = rand(0, TAU), d = (pv.r + r) * rand(0.6, 0.85);
      const x = pv.x + Math.cos(a) * d, z = pv.z + Math.sin(a) * d;
      if (Math.abs(x) > Wv + r * 0.55 || Math.abs(z) > Hv + r * 0.55 || !clear(x, z, r)) continue;
      if (placed.some(p => Math.hypot(p.x - x, p.z - z) < p.r + r + 0.05)) continue;
      if (mine.some(p => Math.hypot(p.x - x, p.z - z) < (p.r + r) * 0.55)) continue;
      mine.push({ x, z, r, cl, layer: k, cx, cz }); k++;
    }
    placed.push(...mine);
    cl++;
  }
  placed.forEach(p => { p.top = !placed.some(q => q.cl === p.cl && q.layer > p.layer); });
  let fc = 0;
  placed.forEach(p => { p.flower = p.top && p.r > 0.5 * SC && Math.abs(p.x) < Wv - 0.4 && Math.abs(p.z) < Hv - 0.4 && (fc++ % 2 === 0); });
  placed.forEach(p => {
    const grp = new THREE.Group();
    const geo = makePadGeo();
    const pad = new THREE.Mesh(geo, padMat); pad.scale.set(p.r, 1, p.r); grp.add(pad);
    pad.castShadow = pad.receiveShadow = true;
    const halo = new THREE.Mesh(geo, haloMat);
    halo.scale.set(p.r * 1.04 + 0.012, 0.2, p.r * 1.04 + 0.012); halo.position.y = -0.012; halo.renderOrder = -1; grp.add(halo);
    for (let d = 0, nd = (Math.random() * 6) | 0; d < nd; d++) {
      const dr = rand(0.015, 0.045), a = rand(0.4, TAU - 0.4), rr = rand(0.15, 0.7) * p.r;
      const drop = new THREE.Mesh(dropGeo, dropMat);
      drop.scale.set(dr, dr * 0.55, dr); drop.position.set(Math.cos(a) * rr, 0.012, Math.sin(a) * rr);
      grp.add(drop);
    }
    if (p.flower) {
      const fl = makeFlower(rand(0.85, 1.05) * Math.min(1, p.r / SC + 0.3) * SC);
      fl.position.set(rand(-0.2, 0.2) * p.r, 0.04, rand(-0.2, 0.2) * p.r);
      fl.rotation.y = rand(0, TAU);
      grp.add(fl);
    }
    const yaw = rand(0, TAU);
    grp.position.set(p.x, WATER_Y + 0.05, p.z);
    grp.rotation.y = yaw;
    surface.add(grp);
    pads.push({ grp, x0: p.x, z0: p.z, x: p.x, z: p.z, r: p.r, cx: p.cx, cz: p.cz, layer: p.layer, yaw, seed: p.cl * 1.7, wob: rand(0, TAU) });
    const dx = rand(-1.6, 1.6), dz = rand(-1.6, 1.6);
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(p.x, WATER_Y - 0.02, p.z), new THREE.Vector3(p.x + dx * 0.15, WATER_Y - 0.5, p.z + dz * 0.15),
      new THREE.Vector3(p.x + dx * 0.6, -1.7, p.z + dz * 0.6), new THREE.Vector3(p.x + dx, FLOOR_Y, p.z + dz)]);
    const stem = new THREE.Mesh(new THREE.TubeGeometry(curve, 14, 0.018 + p.r * 0.01, 5), stemMat);
    stem.castShadow = true; under.add(stem);
  });
}
surfMats.push(haloMat);
const padAt = (x, z) => { for (const p of pads) if (Math.hypot(p.x - x, p.z - z) < p.r * 0.93) return p; return null; };

// ---------- koi ----------
const profile = pts => s => {
  let i = 1; while (i < pts.length - 1 && s > pts[i][0]) i++;
  const [x0, y0] = pts[i - 1], [x1, y1] = pts[i];
  const pa = pts[Math.max(i - 2, 0)], pb = pts[Math.min(i + 1, pts.length - 1)];
  const m0 = (y1 - pa[1]) / (x1 - pa[0]), m1 = (pb[1] - y0) / (pb[0] - x0);
  const h = x1 - x0, t = clamp((s - x0) / h, 0, 1), t2 = t * t, t3 = t2 * t;
  return (2 * t3 - 3 * t2 + 1) * y0 + (t3 - 2 * t2 + t) * h * m0 + (-2 * t3 + 3 * t2) * y1 + (t3 - t2) * h * m1;
};
const noseCap = s => { const k = 1 - Math.min(s / 0.03, 1); return Math.sqrt(1 - k * k); };
const wProf = profile([[0, .2], [.03, .3], [.08, .52], [.14, .76], [.2, .92], [.28, 1], [.36, .99], [.5, .9], [.65, .72], [.8, .46], [.92, .25], [1, .17]]);
const hProf = profile([[0, .2], [.03, .3], [.08, .52], [.15, .78], [.22, .93], [.3, 1], [.4, .98], [.55, .86], [.72, .62], [.88, .43], [1, .37]]);
const bodyW = s => 0.228 * wProf(s) * noseCap(s), bodyH = s => 0.2 * hProf(s) * noseCap(s);
const BODY_Y = 0.02;
const koiBodyGeo = (() => {
  const NS = 48, NR = 16, pos = [], uv = [], idx = [];
  for (let i = 0; i <= NS + 1; i++) {
    const s = i > NS ? 1 : Math.pow(i / NS, 1.4), closed = i > NS;
    const x = closed ? -1.02 : 1 - 2 * s, ww = closed ? 0 : bodyW(s), hh = closed ? 0 : bodyH(s);
    for (let j = 0; j <= NR; j++) {
      const v = j / NR, th = (v - 0.5) * TAU;
      let y = Math.cos(th) * hh; if (y < 0) y *= 0.82;
      pos.push(x, y + BODY_Y, Math.sin(th) * ww);
      uv.push(s, v);
    }
  }
  for (let i = 0; i <= NS; i++) for (let j = 0; j < NR; j++) {
    const a = i * (NR + 1) + j, b = a + NR + 1;
    idx.push(a, b, a + 1, b, b + 1, a + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx); g.computeVertexNormals();
  return g;
})();
const KW = 512, KH = 256;
const SKINS = {
  kohaku:   { base: '#f1ece1', fin: 0xf6efe6 },
  tancho:   { base: '#f3efe7', fin: 0xf8f4ee },
  sanke:    { base: '#f0eae0', fin: 0xf3ece2 },
  showa:    { base: '#161514', fin: 0x8f8a84 },
  ogon:     { base: '#d2a045', fin: 0xe2bc6e, metal: 0.55 },
  yamabuki: { base: '#e2c467', fin: 0xecd690, metal: 0.5 },
  platinum: { base: '#d9dcdc', fin: 0xe9eced, metal: 0.55 },
  chagoi:   { base: '#86603c', fin: 0xa98660 },
  asagi:    { base: '#6c7f96', fin: 0xd98a62 },
  benigoi:  { base: '#c9481b', fin: 0xe58a5c },
};
function scaleRows(fn) { for (let row = 0, y = 4; y < KH; y += 8, row++) for (let x = 104 + (row % 2) * 5.5; x < KW + 6; x += 11) fn(x, y); }
function koiSkin(kind) {
  const sk = SKINS[kind];
  const map = canvasTex(KW, KH, g => {
    g.fillStyle = sk.base; g.fillRect(0, 0, KW, KH);
    const patch = (color, cx, cy, sx, sy, n = 9) => {
      g.fillStyle = color;
      for (let i = 0; i < n; i++) { g.beginPath(); g.ellipse(cx + rand(-sx, sx) * 0.6, cy + rand(-sy, sy) * 0.6, rand(sx * .35, sx * .7), rand(sy * .35, sy * .7), rand(0, Math.PI), 0, TAU); g.fill(); }
    };
    const red = '#c2331a', black = '#151312', white = '#efe9de';
    try { g.filter = 'blur(1.4px)'; } catch (e) {}
    if (kind === 'kohaku') { for (const cx of [70, 190, 310, 420]) if (Math.random() < 0.85) patch(red, cx + rand(-25, 25), 128 + rand(-18, 18), rand(38, 60), rand(42, 70)); }
    if (kind === 'tancho') { g.fillStyle = red; g.beginPath(); g.ellipse(58, 128, 24, 30, 0, 0, TAU); g.fill(); }
    if (kind === 'sanke') { for (const cx of [80, 230, 380]) patch(red, cx + rand(-30, 30), 128 + rand(-15, 15), rand(36, 55), rand(40, 62));
      for (let i = 0; i < 7; i++) patch(black, rand(130, 480), 128 + rand(-58, 58), rand(8, 16), rand(8, 18), 4); }
    if (kind === 'showa') { for (const cx of [60, 200, 330, 450]) patch(white, cx + rand(-25, 25), 128 + rand(-45, 45), rand(26, 44), rand(26, 48), 6);
      for (const cx of [110, 260, 400]) patch(red, cx + rand(-25, 25), 128 + rand(-30, 30), rand(28, 46), rand(30, 50), 7); }
    if (kind === 'asagi') {
      g.fillStyle = '#c75a2c'; g.fillRect(96, 0, KW, 58); g.fillRect(96, KH - 58, KW, 58);
      g.fillStyle = '#cdd1cf'; g.fillRect(0, 0, 98, KH);
      g.fillStyle = '#c75a2c'; g.beginPath(); g.ellipse(70, 40, 30, 22, 0, 0, TAU); g.ellipse(70, KH - 40, 30, 22, 0, 0, TAU); g.fill();
    }
    g.filter = 'none';
    if (kind !== 'showa' && kind !== 'asagi') {
      const lg = g.createLinearGradient(0, 0, 0, KH);
      lg.addColorStop(0, 'rgba(255,246,228,.6)'); lg.addColorStop(.26, 'rgba(255,246,228,0)');
      lg.addColorStop(.74, 'rgba(255,246,228,0)'); lg.addColorStop(1, 'rgba(255,246,228,.6)');
      g.fillStyle = lg; g.fillRect(0, 0, KW, KH);
    }
    const dg = g.createLinearGradient(0, 108, 0, 148);
    dg.addColorStop(0, 'rgba(0,0,0,0)'); dg.addColorStop(.5, 'rgba(0,0,0,.10)'); dg.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = dg; g.fillRect(0, 108, KW, 40);
    const dark = kind === 'chagoi' ? .26 : kind === 'asagi' ? .34 : sk.metal ? .2 : .1;
    g.lineWidth = 1.1;
    scaleRows((x, y) => {
      g.strokeStyle = `rgba(0,0,0,${dark})`; g.beginPath(); g.arc(x - 3, y, 6.2, -1.25, 1.25); g.stroke();
      if (kind === 'asagi' && y > 60 && y < KH - 60) { g.strokeStyle = 'rgba(225,232,240,.5)'; g.beginPath(); g.arc(x - 4, y, 6.2, -1.2, 1.2); g.stroke(); }
      else if (sk.metal) { g.strokeStyle = 'rgba(255,255,255,.18)'; g.beginPath(); g.arc(x - 4.2, y, 6.2, -1.1, 1.1); g.stroke(); }
    });
    g.strokeStyle = 'rgba(0,0,0,.22)'; g.lineWidth = 2;
    g.beginPath(); g.moveTo(98, 52); g.quadraticCurveTo(114, 128, 98, 204); g.stroke();
    g.fillStyle = 'rgba(0,0,0,.35)';
    for (const y of [112, 144]) { g.beginPath(); g.ellipse(12, y, 2.2, 2.6, 0, 0, TAU); g.fill(); }
    g.fillStyle = 'rgba(120,60,50,.25)'; g.fillRect(0, 0, 3, KH);
  });
  const bump = canvasTex(KW, KH, g => {
    g.fillStyle = '#808080'; g.fillRect(0, 0, KW, KH);
    scaleRows((x, y) => {
      const gr = g.createRadialGradient(x - 5, y, 0.5, x - 3, y, 6.4);
      gr.addColorStop(0, 'rgba(255,255,255,.55)'); gr.addColorStop(.8, 'rgba(160,160,160,.3)'); gr.addColorStop(1, 'rgba(0,0,0,.55)');
      g.fillStyle = gr; g.beginPath(); g.arc(x - 3, y, 6.4, 0, TAU); g.fill();
    });
  }, { data: true });
  return { map, bump, sk };
}
const finTex = canvasTex(128, 128, g => {
  g.clearRect(0, 0, 128, 128);
  const m = g.createLinearGradient(0, 128, 0, 0);
  m.addColorStop(0, 'rgba(205,205,205,.95)'); m.addColorStop(.3, 'rgba(200,200,200,.6)'); m.addColorStop(.88, 'rgba(195,195,195,.36)'); m.addColorStop(1, 'rgba(195,195,195,0)');
  g.fillStyle = m; g.fillRect(0, 0, 128, 128);
  g.lineCap = 'round';
  for (let i = 0; i < 13; i++) {
    const x = 5 + i * 9.8;
    g.strokeStyle = 'rgba(255,255,255,.9)'; g.lineWidth = 1.8;
    g.beginPath(); g.moveTo(x, 128); g.lineTo(x, 8); g.stroke();
    g.strokeStyle = 'rgba(255,255,255,.7)'; g.lineWidth = 1;
    g.beginPath(); g.moveTo(x, 62); g.lineTo(x + 4.9, 6); g.stroke();
  }
});
const pecGeo = (() => {
  const NA = 10, NR = 4, pos = [], uv = [], idx = [], nor = [];
  for (let i = 0; i <= NA; i++) {
    const u = i / NA, th = -0.3 + u * 1.3;
    const R = (0.6 + 0.4 * Math.pow(Math.cos(u * Math.PI / 2), 0.7)) * (0.82 + 0.18 * Math.sin(Math.PI * Math.min(u * 3.2, 1) / 2));
    for (let j = 0; j <= NR; j++) {
      const rr = j / NR;
      pos.push(-Math.sin(th) * R * rr, -0.06 * rr * rr, Math.cos(th) * R * rr); uv.push(u, rr); nor.push(0, 1, 0);
    }
  }
  for (let i = 0; i < NA; i++) for (let j = 0; j < NR; j++) { const a = i * (NR + 1) + j, b = a + NR + 1; idx.push(a, a + 1, b, b, a + 1, b + 1); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setIndex(idx); return g;
})();
function gridGeo(NU, NV, uvFn) {
  const n = (NU + 1) * (NV + 1), idx = [], uv = [], nor = [];
  for (let i = 0; i <= NU; i++) for (let j = 0; j <= NV; j++) { uv.push(...uvFn(i / NU, j / NV)); nor.push(0, 1, 0); }
  for (let i = 0; i < NU; i++) for (let j = 0; j < NV; j++) { const a = i * (NV + 1) + j, b = a + NV + 1; idx.push(a, a + 1, b, b, a + 1, b + 1); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setIndex(idx); return g;
}
const TAIL_U = 9, TAIL_V = 8, DORS_U = 12, DORS_V = 2;
function poseFin(mesh, phase, wave, spread) {
  const a = mesh.geometry.attributes.position.array; let o = 0;
  for (let i = 0; i <= 10; i++) {
    const u = i / 10;
    const R = (0.6 + 0.4 * Math.pow(Math.cos(u * Math.PI / 2), 0.7)) * (0.82 + 0.18 * Math.sin(Math.PI * Math.min(u * 3.2, 1) / 2));
    for (let j = 0; j <= 4; j++) {
      const rr = j / 4;
      const th = -0.3 + u * 1.3 * spread + wave * rr * (0.35 + 0.65 * u) * Math.sin(phase - u * 2.8 - rr * 1.3);
      a[o++] = -Math.sin(th) * R * rr; a[o++] = -0.06 * rr * rr; a[o++] = Math.cos(th) * R * rr;
    }
  }
  mesh.geometry.attributes.position.needsUpdate = true;
}
const eyeGeo = new THREE.SphereGeometry(0.03, 10, 8);
const eyeMat = new THREE.MeshStandardMaterial({ color: 0x050505, roughness: 0.12, envMapIntensity: 1.5 });
const barbelGeo = new THREE.CylinderGeometry(0.003, 0.007, 0.08, 4); barbelGeo.translate(0, -0.04, 0);
function makeKoi(kind) {
  const { map, bump, sk } = koiSkin(kind);
  const geo = koiBodyGeo.clone();
  const base = Float32Array.from(geo.attributes.position.array);
  const body = new THREE.Mesh(geo, addCaustics(new THREE.MeshStandardMaterial({
    map, bumpMap: bump, bumpScale: 0.45, roughness: sk.metal ? 0.34 : 0.46, metalness: sk.metal || 0, envMapIntensity: sk.metal ? 1.0 : 0.55 }), 0.09));
  body.castShadow = body.receiveShadow = true;
  const finMat = new THREE.MeshStandardMaterial({ map: finTex, color: sk.fin, transparent: true, alphaTest: 0.03, side: THREE.DoubleSide, roughness: 0.55, envMapIntensity: 0.4 });
  finMat.onBeforeCompile = sh => {
    sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);');
  };
  finMat.customProgramCacheKey = () => 'fin';
  const tail = new THREE.Mesh(gridGeo(TAIL_U, TAIL_V, (u, v) => [v, u]), finMat);
  const dorsal = new THREE.Mesh(gridGeo(DORS_U, DORS_V, (u, v) => [u, v * 0.8]), finMat);
  tail.frustumCulled = dorsal.frustumCulled = false;
  tail.castShadow = dorsal.castShadow = true;
  const fin = (len, x, y, z, side) => { const m = new THREE.Mesh(pecGeo.clone(), finMat); m.frustumCulled = false; m.castShadow = true; m.scale.set(len, len, len * side); m.position.set(x, y, z * side); return m; };
  const pecL = fin(0.54, 0.52, -0.05, 0.185, 1), pecR = fin(0.54, 0.52, -0.05, 0.185, -1);
  const pelL = fin(0.32, -0.08, -0.1, 0.12, 1), pelR = fin(0.32, -0.08, -0.1, 0.12, -1);
  const eyeL = new THREE.Mesh(eyeGeo, eyeMat), eyeR = new THREE.Mesh(eyeGeo, eyeMat);
  eyeL.position.set(0.8, 0.05, 0.138); eyeR.position.set(0.8, 0.05, -0.138);
  const bMat = new THREE.MeshStandardMaterial({ color: sk.fin, roughness: 0.6 });
  const barL = new THREE.Mesh(barbelGeo, bMat), barR = new THREE.Mesh(barbelGeo, bMat);
  barL.position.set(0.955, -0.02, 0.035); barL.rotation.set(0.9, 0, -0.5);
  barR.position.set(0.955, -0.02, -0.035); barR.rotation.set(-0.9, 0, -0.5);
  const grp = new THREE.Group(); grp.rotation.order = 'YXZ';
  grp.add(body, tail, dorsal, pecL, pecR, pelL, pelR, eyeL, eyeR, barL, barR);
  return { grp, body, tail, dorsal, pecL, pecR, pelL, pelR, eyeL, eyeR, rest: base, pos: geo.attributes.position };
}
const allKinds = ['kohaku', 'tancho', 'ogon', 'showa', 'sanke', 'asagi', 'kohaku', 'yamabuki', 'platinum', 'chagoi', 'benigoi'];
const kinds = view.w < 5 ? ['kohaku', 'ogon', 'showa', 'tancho'] : ['kohaku', 'ogon', 'showa', 'chagoi', 'tancho'];
const koi = kinds.map((kind, i) => {
  const k = makeKoi(kind);
  k.x = rand(-view.w + 1.5, view.w - 1.5); k.z = rand(-view.h + 1.2, view.h - 1.2); k.a = rand(-Math.PI, Math.PI);
  k.size = kind === 'chagoi' ? 1.45 : (kind === 'platinum' || kind === 'yamabuki') ? rand(0.62, 0.75) : rand(0.92, 1.25);
  k.size *= SC * (view.w < 5 ? 0.85 : 1);
  k.depth = rand(-1.9, -0.9); k.depthT = k.depth; k.top = WATER_Y - 0.27 * k.size - 0.04;
  k.base = rand(0.42, 0.7) * (0.75 + 0.25 * k.size / SC) * 0.72; k.speed = k.base * 0.6;
  k.phase = rand(0, TAU); k.finPh = rand(0, TAU); k.seed = rand(0, 100); k.f1 = rand(0.6, 1.4); k.f2 = rand(0.6, 1.4);
  k.turn = 0; k.amp = 0.05; k.sweep = 0.8; k.burst = 0; k.kick = 0; k.droop = rand(0.5, 0.8) * (Math.random() < 0.5 ? -1 : 1);
  k.mode = 'cruise'; k.modeUntil = rand(2, 14); k.mouthAt = 0;
  k.target = null; k.fleeA = 0; k.fleeUntil = -1;
  k.grp.scale.setScalar(k.size);
  under.add(k.grp);
  return k;
});

// text stays readable: every piece of footer text is a no-swim zone
let zones = [];
function refreshZones() {
  const rects = [textRect(footer.querySelector('h2')), textRect(footer.querySelector('.flabel'))];
  footer.querySelectorAll('.note').forEach(n => rects.push(n.getBoundingClientRect()));
  footer.querySelectorAll('.fbar span').forEach(n => rects.push(textRect(n)));
  zones = rects.map(r => boxToWorld(r, 10)).filter(Boolean);
  const fr = footer.getBoundingClientRect(), pr = renderer.getPixelRatio(), u = waterMat.uniforms;
  let n = 0;
  for (const r of rects) { if (!r || !r.width || n >= 16) continue;
    const pad = 8;
    u.zr.value[n++].set((r.left + r.width / 2 - fr.left) * pr, (fr.bottom - (r.top + r.height / 2)) * pr, (r.width / 2 + pad) * pr, (r.height / 2 + pad) * pr); }
  u.zn.value = n; u.feather.value = 22 * pr; u.dpx.value = 8 * pr;
}
const ZM = 0.16;                                  // clear water kept between a fish and any text
function zonePush(x, z, m) {                      // shortest way out of a zone, or null when clear
  for (const r of zones) if (inRect(x, z, r, m)) {
    const l = x - (r.x0 - m), rr = (r.x1 + m) - x, t = z - (r.z0 - m), b = (r.z1 + m) - z, k = Math.min(l, rr, t, b);
    return k === l ? [-l, 0] : k === rr ? [rr, 0] : k === t ? [0, -t] : [0, b];
  }
  return null;
}
const freeAt = (x, z, m) => !zones.some(r => inRect(x, z, r, m));
const PM = ZM + 0.34;                               // corridor margin: half a fish plus clear water
function lineFree(x0, z0, x1, z1) {
  const n = Math.ceil(Math.hypot(x1 - x0, z1 - z0) / 0.12);
  for (let i = 0; i <= n; i++) { const t = i / n; if (!freeAt(x0 + (x1 - x0) * t, z0 + (z1 - z0) * t, PM)) return false; }
  return true;
}
function findPath(x0, z0, x1, z1) {                  // shortest route through open water, then smoothed
  const C = 0.24, X0 = -view.w + 0.4, Z0 = -view.h + 0.3, nx = Math.max(2, Math.floor((2 * view.w - 0.8) / C)), nz = Math.max(2, Math.floor((2 * view.h - 0.6) / C));
  const cell = (x, z) => [clamp(Math.round((x - X0) / C), 0, nx - 1), clamp(Math.round((z - Z0) / C), 0, nz - 1)];
  const pos = (i, j) => [X0 + i * C, Z0 + j * C];
  const open = new Uint8Array(nx * nz);
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const [x, z] = pos(i, j); open[j * nx + i] = freeAt(x, z, PM) ? 1 : 0; }
  let [si, sj] = cell(x0, z0); const [gi, gj] = cell(x1, z1);
  const prev = new Int32Array(nx * nz).fill(-2), q = new Int32Array(nx * nz);
  let h = 0, tl = 0; const s0 = sj * nx + si; prev[s0] = -1; q[tl++] = s0;
  const goal = gj * nx + gi; let found = false;
  while (h < tl) {
    const c = q[h++]; if (c === goal) { found = true; break; }
    const ci = c % nx, cj = (c / nx) | 0;
    for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
      if (!di && !dj) continue; const i = ci + di, j = cj + dj; if (i < 0 || j < 0 || i >= nx || j >= nz) continue;
      const n = j * nx + i; if (prev[n] !== -2 || (!open[n] && n !== goal)) continue;
      if (di && dj && (!open[cj * nx + i] || !open[j * nx + ci])) continue;      // no corner cutting
      prev[n] = c; q[tl++] = n;
    }
  }
  if (!found) return null;
  const pts = []; for (let c = goal; c !== -1; c = prev[c]) pts.push(pos(c % nx, (c / nx) | 0));
  pts.reverse(); pts[pts.length - 1] = [x1, z1];
  const out = []; let a = [x0, z0];                  // string-pull: keep only the turns that are needed
  for (let i = 1; i < pts.length; i++) if (!lineFree(a[0], a[1], pts[i][0], pts[i][1])) { a = pts[i - 1]; out.push(a); }
  out.push([x1, z1]);
  return out;
}

function updateKoi(dt, t) {
  for (const k of koi) {
    if (t > k.modeUntil) {
      if (k.mode !== 'cruise') { k.mode = 'cruise'; k.modeUntil = t + rand(6, 18); }
      else {
        const r = Math.random();
        if (r < 0.3) { k.mode = 'rest'; k.modeUntil = t + rand(3, 8); }
        else if (r < 0.5) { k.mode = 'surface'; k.modeUntil = t + rand(4, 6.5); k.mouthAt = 0; }
        else k.modeUntil = t + rand(5, 14);
      }
    }
    let turn = (Math.sin(t * 0.23 * k.f1 + k.seed) * 0.45 + Math.sin(t * 0.61 * k.f2 + k.seed * 2) * 0.28) * (k.target && k.target.face ? 0.15 : 1) + k.kick;
    let want = k.base * (0.45 + 0.75 * Math.pow(0.5 + 0.5 * Math.sin(t * 0.19 * k.f2 + k.seed * 3), 2));
    k.depthT = Math.min(k.top - 0.1, -1.35 + 0.55 * Math.sin(t * 0.05 * k.f1 + k.seed));
    if (k.mode === 'rest') { want = 0.04; turn *= 0.35; }
    if (k.mode === 'surface') {
      k.depthT = k.top; want = k.base * 0.35;
      if (k.depth > k.top - 0.06 && t > k.mouthAt) {
        const hx = k.x + Math.cos(k.a) * k.size * 0.95, hz = k.z - Math.sin(k.a) * k.size * 0.95;
        if (!padAt(hx, hz)) { disturb(hx, hz, -0.55, 1.2); spawnBubble(hx, hz, WATER_Y - 0.12); }
        k.mouthAt = t + rand(0.9, 1.8);
      }
    }
    const over = Math.max(Math.abs(k.x) - (view.w - 1.6), Math.abs(k.z) - (view.h - 1.4));
    if (over > 0) {
      turn += clamp(wrapAngle(Math.atan2(k.z, -k.x) - k.a) * 3, -2.5, 2.5) * clamp(over / 1.2, 0, 1.6);
      if (k.mode === 'rest') want = k.base * 0.4;
    }
    {                                             // look ahead along the body; turn away well before any text
      const ca = Math.cos(k.a), sa = Math.sin(k.a), body = k.size * 1.05, m = ZM + k.size * 0.25;
      for (const f of (k.target && k.target.face ? [] : [1.6, 0.9, 0])) {
        const px = k.x + ca * body * f, pz = k.z - sa * body * f, push = zonePush(px, pz, m + 0.3 * f);
        if (push) { turn += clamp(wrapAngle(Math.atan2(-push[1], push[0]) - k.a) * 3.2, -3.2, 3.2); if (k.mode === 'rest') { k.mode = 'cruise'; want = k.base * 0.6; } break; }
      }
    }
    let ax = 0, az = 0, cxs = 0, czs = 0, nn = 0;
    for (const o of koi) if (o !== k) {
      const dx = o.x - k.x, dz = o.z - k.z, dd = Math.hypot(dx, dz);
      if (dd < 3.4) { ax += Math.cos(o.a); az += Math.sin(o.a); cxs += dx; czs += dz; nn++; }
      const space = 0.75 * (k.size + o.size) * (k.target && k.target.face && o.target && o.target.face ? 0.45 : 1);
      if (dd < space && Math.abs(o.depth - k.depth) < 0.4) turn += clamp(wrapAngle(Math.atan2(dz, -dx) - k.a), -1, 1) * (space - dd) * 1.6;
    }
    if (nn && k.mode === 'cruise') {
      turn += wrapAngle(Math.atan2(az, ax) - k.a) * 0.22;
      turn += clamp(wrapAngle(Math.atan2(-czs, cxs) - k.a), -1, 1) * 0.12;
    }
    let maxTurn = 0.5 + 1.9 * k.speed;
    if (k.target && t > k.target.until) k.target = null;
    if (k.target && t > k.target.from) {
      const T = k.target;
      let gx = T.x, gz = T.z;
      if (T.path) {
        while (T.path.length > 1 && Math.hypot(T.path[0][0] - k.x, T.path[0][1] - k.z) < 0.45) T.path.shift();
        [gx, gz] = T.path[0];
      }
      const last = !T.path || T.path.length === 1, dd = Math.hypot(gx - k.x, gz - k.z), dx = gx - k.x, dz = gz - k.z;
      const near = T.face ? 0.3 : 1.0 * k.size;
      k._des = Math.atan2(-dz, dx);
      if (dd > near || !last) { turn += clamp(wrapAngle(k._des - k.a) * 3.2, -3.2, 3.2); let rem = dd; if (T.path) for (let i = 1; i < T.path.length; i++) rem += Math.hypot(T.path[i][0] - T.path[i - 1][0], T.path[i][1] - T.path[i - 1][1]);
        want = k.base * (T.hurry || 1.9) * (T.face ? clamp(rem / 3.5, 1, 2.6) : 1) * (T.face && last ? clamp(dd / 2.0, 0.15, 1) : 1); k.depthT = k.top - 0.2; }
      else { want = k.base * (T.face ? 0.03 : 0.45); k.depthT = k.top - 0.05; k._des = null;
        if (T.face) turn += clamp(wrapAngle(Math.atan2(-(T.face[1] - k.z), T.face[0] - k.x) - k.a) * 1.6, -1.6, 1.6); }
      if (k.mode !== 'cruise') { k.mode = 'cruise'; k.modeUntil = t + 6; }
    }
    if (t < k.fleeUntil) {
      turn = clamp(wrapAngle(k.fleeA - k.a) * 9, -9, 9); maxTurn = 9; want = k.base * 1.5; k.depthT = -1.9;
    }
    want += k.burst; k.burst *= Math.exp(-2.6 * dt); k.kick *= Math.exp(-4 * dt);
    k.turn += (clamp(turn, -maxTurn, maxTurn) - k.turn) * Math.min(1, dt * (t < k.fleeUntil ? 12 : 3));
    k.a = wrapAngle(k.a + k.turn * dt);
    const effort = clamp((want - k.speed) / k.base, 0, 1.5);
    k.speed += (want - k.speed) * Math.min(1, dt * (want > k.speed ? 2.2 : (k.target && k.target.face ? 3 : 0.55)));
    k.x += Math.cos(k.a) * k.speed * dt;
    k.z -= Math.sin(k.a) * k.speed * dt;
    {                                             // slide along text edges rather than under them (the water mask is the backstop)
      const ca = Math.cos(k.a), sa = Math.sin(k.a), m = ZM + k.size * 0.12;
      for (let pass = 0; pass < 2; pass++) {
        let moved = false;
        for (const f of [1.0, 0.45, -0.1, -0.65, -1.25]) {
          const push = zonePush(k.x + ca * k.size * f, k.z - sa * k.size * f, m);
          if (push) { k.x += push[0] * 0.9; k.z += push[1] * 0.9; moved = true; }
        }
        if (!moved) break;
      }
    }
    k.depth += (k.depthT - k.depth) * Math.min(1, dt * 0.55);
    k.grp.position.set(k.x, k.depth, k.z);
    k.grp.rotation.y = k.a;
    k.grp.rotation.x = clamp(-k.turn * 0.1, -0.3, 0.3);
    const sf = clamp(k.speed / (k.base * 1.3), 0, 1.4);
    k.phase += dt * (1.6 + 4.2 * sf / Math.sqrt(k.size) + 5 * effort);
    k.amp += (Math.min(0.045 + 0.085 * sf + 0.13 * Math.min(effort, 1.2) + 0.02 * Math.abs(k.turn), 0.27) - k.amp) * Math.min(1, dt * 5);
    k.finPh += dt * (2.6 + 3.2 * sf + 4 * effort);
    const amp = k.amp, bend = clamp(-k.turn * 0.085, -0.26, 0.26), ph = k.phase;
    const off = x0 => { const tt = (1 - x0) * 0.5; return amp * (0.16 + 0.84 * Math.pow(tt, 1.7)) * Math.sin(ph - 5.2 * tt) + bend * tt * tt; };
    const arr = k.pos.array, b = k.rest;
    for (let i = 0; i < arr.length; i += 3) arr[i + 2] = b[i + 2] + off(b[i]);
    k.pos.needsUpdate = true;
    const tp = k.tail.geometry.attributes.position.array, ampN = clamp(amp / 0.14, 0.25, 1.4), fp = k.finPh;
    let o = 0;
    for (let i = 0; i <= TAIL_U; i++) for (let j = 0; j <= TAIL_V; j++) {
      const u = i / TAIL_U, v = j / TAIL_V * 2 - 1;
      const x = -1 - 0.66 * u * (0.7 + 0.3 * Math.pow(Math.abs(v), 1.4));
      const hh = 0.068 + 0.42 * Math.pow(u, 0.75), tt = (1 - x) * 0.5;
      const lean = (k.droop + 0.95 * ampN * Math.cos(ph - 5.2 * tt - 0.7)) * (0.35 + 0.65 * u) + 0.3 * u * Math.sin(fp * 1.4 - u * 3.2 + v * 1.6);
      const lag = -0.16 * ampN * u * u * (0.5 + 0.5 * v * v) * Math.sin(ph - 5.2 * tt - 0.9) + 0.035 * u * Math.sin(fp * 1.9 - u * 5.0 + v * 2.2);
      tp[o++] = x; tp[o++] = BODY_Y + v * hh * Math.cos(lean); tp[o++] = off(x) + lag + v * hh * Math.sin(lean);
    }
    k.tail.geometry.attributes.position.needsUpdate = true;
    const dp = k.dorsal.geometry.attributes.position.array; o = 0;
    for (let i = 0; i <= DORS_U; i++) for (let j = 0; j <= DORS_V; j++) {
      const f = i / DORS_U, x = 0.3 - 0.74 * f, s = (1 - x) * 0.5, hgt = 0.13 * Math.pow(Math.sin(Math.PI * Math.pow(f, 0.55)), 0.8) * (j / DORS_V);
      const lean = 0.35 * Math.sign(k.droop) + 0.5 * ampN * Math.cos(ph - 5.2 * s - 0.5) - k.turn * 0.12 + 0.45 * Math.sin(fp * 1.6 - f * 7.0);
      dp[o++] = x - hgt * 0.35; dp[o++] = BODY_Y + bodyH(s) - 0.012 + hgt * Math.cos(lean); dp[o++] = off(x) + hgt * Math.sin(lean);
    }
    k.dorsal.geometry.attributes.position.needsUpdate = true;
    const slow = 1 - Math.min(sf, 1);
    const scull = Math.sin(fp) * (0.14 + 0.3 * slow);
    const feather = Math.cos(fp) * (0.1 + 0.22 * slow);
    k.sweep += (lerp(0.1, 0.62, Math.min(sf * 1.1, 1)) - k.sweep) * Math.min(1, dt * 3);
    const sL = clamp(k.sweep + scull - k.turn * 0.22, -0.15, 0.85), sR = clamp(k.sweep - scull + k.turn * 0.22, -0.15, 0.85);
    const zo = off(0.52), zo2 = off(-0.08);
    k.pecL.rotation.set(0.28 + feather, -sL, 0); k.pecR.rotation.set(-0.28 + feather, sR, 0);
    const spread = lerp(1.12, 0.72, Math.min(sf, 1)), wv = 0.22 + 0.2 * slow;
    poseFin(k.pecL, fp, wv, spread + 0.12 * Math.sin(fp)); poseFin(k.pecR, fp + Math.PI, wv, spread - 0.12 * Math.sin(fp));
    poseFin(k.pelL, fp * 0.8 + 1.5, wv * 0.8, spread); poseFin(k.pelR, fp * 0.8 + 4.6, wv * 0.8, spread);
    k.pecL.position.z = 0.185 + zo; k.pecR.position.z = -0.185 + zo;
    k.pelL.rotation.set(0.5, -(sL * 0.5 + 0.45 + 0.12 * Math.sin(fp * 0.8)), 0); k.pelR.rotation.set(-0.5, sR * 0.5 + 0.45 - 0.12 * Math.sin(fp * 0.8), 0);
    k.pelL.position.z = 0.12 + zo2; k.pelR.position.z = -0.12 + zo2;
    const ze = off(0.81); k.eyeL.position.z = 0.138 + ze; k.eyeR.position.z = -0.138 + ze;
  }
}

// ---------- weather ----------
const weather = { gust: 0.3, wind: 2, light: 1 };
function updateWeather(t) {
  weather.gust = 0.5 + 0.5 * Math.sin(t * 0.13 + Math.sin(t * 0.031) * 2.2);
  weather.wind = 1.0 + 2.6 * weather.gust;
  weather.light = 0.95 + 0.06 * Math.sin(t * 0.045 + 1.0) * Math.sin(t * 0.021);
  waterMat.uniforms.wind.value = 0.012 + 0.026 * weather.gust;
  lightU.value = skyMat.uniforms.light.value = weather.light; skyMat.uniforms.gust.value = weather.gust;
  hemi.intensity = 1.5 * weather.light; sun.intensity = 1.6 * weather.light;
}

// ---------- rain ----------
const RAIN_MAX = 300;
const rainPos = new Float32Array(RAIN_MAX * 6);
const drops = Array.from({ length: RAIN_MAX }, () => ({ x: 0, y: 0, z: 0, v: 0, alive: false }));
function resetDrop(d) { d.x = rand(-view.w - 2.5, view.w); d.z = rand(-view.h, view.h); d.y = rand(18, 24); d.v = rand(17, 24); d.alive = true; }
const rainGeo = new THREE.BufferGeometry();
rainGeo.setAttribute('position', new THREE.BufferAttribute(rainPos, 3));
const rain = new THREE.LineSegments(rainGeo, new THREE.LineBasicMaterial({ color: 0x8fa3a6, transparent: true, opacity: 0.45, depthWrite: false }));
rain.frustumCulled = false; topOnly.add(rain);
const SPL = 400;
const splPos = new Float32Array(SPL * 3).fill(-999);
const spl = Array.from({ length: SPL }, () => ({ life: 0, vx: 0, vy: 0, vz: 0 }));
let splIdx = 0;
const splGeo = new THREE.BufferGeometry();
splGeo.setAttribute('position', new THREE.BufferAttribute(splPos, 3));
const splashes = new THREE.Points(splGeo, new THREE.PointsMaterial({ color: 0x9fb8bb, size: 0.05, transparent: true, opacity: 0.85, depthWrite: false }));
splashes.frustumCulled = false; topOnly.add(splashes);
function splash(x, y, z, n, power = 1) {
  for (let i = 0; i < n; i++) {
    const s = spl[splIdx], o = splIdx * 3; splIdx = (splIdx + 1) % SPL;
    const a = rand(0, TAU), h = rand(0.3, 1) * power;
    s.life = rand(0.18, 0.35) * (power > 1 ? 1.8 : 1);
    s.vx = Math.cos(a) * h * 0.8; s.vz = Math.sin(a) * h * 0.8; s.vy = rand(1.2, 2.2) * power;
    splPos[o] = x; splPos[o + 1] = y; splPos[o + 2] = z;
  }
}
let spawnAcc = 0;
function updateRain(dt) {
  const rate = 0.35 + 2.4 * Math.pow(weather.gust, 2.4);
  spawnAcc += rate * dt;
  for (let i = 0; i < RAIN_MAX; i++) {
    const d = drops[i], o = i * 6;
    if (!d.alive && spawnAcc >= 1) { resetDrop(d); spawnAcc -= 1; }
    if (!d.alive) { rainPos[o + 1] = rainPos[o + 4] = -999; continue; }
    d.y -= d.v * dt; d.x += weather.wind * dt;
    if (d.y <= WATER_Y) {
      const pad = padAt(d.x, d.z);
      if (pad) { splash(d.x, WATER_Y + 0.1, d.z, 3, 0.7); pad.wobT = 1; }
      else {
        disturb(d.x, d.z, -rand(0.6, 1.2), 1.5);
        splash(d.x, WATER_Y, d.z, 5);
        for (const k of koi) if (!(k.target && k.target.face) && k.depth > k.top - 0.3 && Math.hypot(k.x - d.x, k.z - d.z) < 0.8) { k.burst += k.base * 1.1; k.kick = rand(-2, 2); }
      }
      d.alive = false; rainPos[o + 1] = rainPos[o + 4] = -999; continue;
    }
    rainPos[o] = d.x; rainPos[o + 1] = d.y; rainPos[o + 2] = d.z;
    rainPos[o + 3] = d.x - weather.wind * 0.025; rainPos[o + 4] = d.y + 0.45; rainPos[o + 5] = d.z;
  }
  spawnAcc = Math.min(spawnAcc, 5);
  rainGeo.attributes.position.needsUpdate = true;
}
function updateSplashes(dt) {
  for (let i = 0; i < SPL; i++) {
    const s = spl[i]; if (s.life <= 0) continue;
    const o = i * 3;
    s.life -= dt;
    if (s.life <= 0) { splPos[o + 1] = -999; continue; }
    s.vy -= 9.8 * dt;
    splPos[o] += s.vx * dt; splPos[o + 1] += s.vy * dt; splPos[o + 2] += s.vz * dt;
  }
  splGeo.attributes.position.needsUpdate = true;
}

// ---------- bubbles, pollen, leaves, striders ----------
const bubbles = Array.from({ length: 16 }, () => {
  const m = new THREE.Mesh(new THREE.SphereGeometry(1, 8, 6), new THREE.MeshBasicMaterial({ color: 0xc9d6d4, transparent: true, opacity: 0.6 }));
  m.visible = false; under.add(m); return { m, live: false, v: 0, ph: 0 };
});
function spawnBubble(x, z, y = FLOOR_Y + 0.1) {
  const b = bubbles.find(q => !q.live); if (!b) return;
  const s = rand(0.014, 0.04);
  b.live = true; b.v = 0.7 + s * 22; b.ph = rand(0, TAU);
  b.m.scale.setScalar(s); b.m.position.set(x, y, z); b.m.visible = true;
}
let nextBubble = 3;
function updateBubbles(dt, t) {
  if (t > nextBubble) {
    nextBubble = t + rand(2.5, 7);
    const x = rand(-view.w, view.w), z = rand(-view.h, view.h);
    for (let i = 0, n = 1 + ((Math.random() * 3) | 0); i < n; i++) spawnBubble(x + rand(-0.1, 0.1), z + rand(-0.1, 0.1), FLOOR_Y + rand(0.05, 0.5));
  }
  for (const b of bubbles) if (b.live) {
    const p = b.m.position;
    p.y += b.v * dt; p.x += Math.sin(t * 7 + b.ph) * 0.05 * dt;
    if (p.y >= WATER_Y - 0.02) { b.live = false; b.m.visible = false; if (!padAt(p.x, p.z)) disturb(p.x, p.z, 0.3, 0.9); }
  }
}
const POLLEN = 70;
const polPos = new Float32Array(POLLEN * 3);
{
  const streaks = Array.from({ length: 8 }, () => [rand(-view.w, view.w), rand(-view.h, view.h), rand(0, Math.PI)]);
  for (let i = 0; i < POLLEN; i++) {
    const [sx, sz, sa] = streaks[i % streaks.length], d = rand(-1.6, 1.6), w = rand(-0.25, 0.25);
    polPos[i * 3] = sx + Math.cos(sa) * d - Math.sin(sa) * w; polPos[i * 3 + 1] = WATER_Y + 0.006; polPos[i * 3 + 2] = sz + Math.sin(sa) * d + Math.cos(sa) * w;
  }
}
const polGeo = new THREE.BufferGeometry();
polGeo.setAttribute('position', new THREE.BufferAttribute(polPos, 3));
const pollen = new THREE.Points(polGeo, new THREE.PointsMaterial({ color: 0xb8ad6a, size: 0.028, transparent: true, opacity: 0.55, depthWrite: false }));
pollen.frustumCulled = false; topOnly.add(pollen);
const leafGeo = (() => {
  const s = new THREE.Shape();
  s.moveTo(-0.5, 0); s.quadraticCurveTo(-0.15, 0.3, 0.5, 0.02); s.quadraticCurveTo(-0.1, -0.28, -0.5, 0);
  const g = new THREE.ShapeGeometry(s, 8); g.rotateX(-Math.PI / 2); return g;
})();
const leaves = [0x9a8a3a, 0xa8823a].map(c => {
  const m = new THREE.Mesh(leafGeo, new THREE.MeshStandardMaterial({ color: c, roughness: 0.75, side: THREE.DoubleSide, envMapIntensity: 0.4 }));
  const s = rand(0.16, 0.3); m.scale.set(s, 1, s * rand(0.7, 1.1));
  m.position.set(rand(-view.w, view.w), WATER_Y + 0.012, rand(-view.h, view.h)); m.rotation.y = rand(0, TAU);
  topOnly.add(m); return { m, spin: rand(-0.08, 0.08) };
});
function drift(p, dt, t, k) {
  const [, gx, gz] = sampleH(p.x, p.z);
  p.x += (0.012 * weather.wind + 0.03 * Math.sin(p.z * 0.7 + t * 0.1) - gx * 2.5) * dt * k;
  p.z += (0.03 * Math.cos(p.x * 0.6 + t * 0.08) - gz * 2.5) * dt * k;
  const Wv = view.w + 0.6, Hv = view.h + 0.6;
  if (p.x > Wv) p.x -= 2 * Wv; if (p.x < -Wv) p.x += 2 * Wv; if (p.z > Hv) p.z -= 2 * Hv; if (p.z < -Hv) p.z += 2 * Hv;
}
const tmpP = { x: 0, z: 0 };
function updateDrift(dt, t) {
  for (let i = 0; i < POLLEN; i++) {
    tmpP.x = polPos[i * 3]; tmpP.z = polPos[i * 3 + 2]; drift(tmpP, dt, t, 1);
    polPos[i * 3] = tmpP.x; polPos[i * 3 + 2] = tmpP.z;
  }
  polGeo.attributes.position.needsUpdate = true;
  for (const l of leaves) {
    drift(l.m.position, dt, t, 0.8); l.m.rotation.y += l.spin * dt;
    const push = zonePush(l.m.position.x, l.m.position.z, 0.25); if (push) { l.m.position.x += push[0]; l.m.position.z += push[1]; }
  }
}
const striderMat = new THREE.LineBasicMaterial({ color: 0x3a332b });
const striders = Array.from({ length: 2 }, () => {
  const pts = [];
  const leg = (x0, x1, z1) => pts.push(x0, 0, 0, x1, 0, z1);
  leg(0.01, 0.075, 0.07); leg(0.01, 0.075, -0.07); leg(-0.01, -0.085, 0.06); leg(-0.01, -0.085, -0.06); leg(0.03, 0.06, 0.02); leg(0.03, 0.06, -0.02);
  pts.push(-0.035, 0, 0, 0.04, 0, 0);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
  const m = new THREE.LineSegments(g, striderMat);
  let x, z, n = 0; do { x = rand(-view.w + 0.5, view.w - 0.5); z = rand(-view.h + 0.5, view.h - 0.5); } while (padAt(x, z) && n++ < 30);
  m.position.set(x, WATER_Y + 0.008, z);
  topOnly.add(m);
  return { m, a: rand(0, TAU), v: 0, next: rand(0, 3) };
});
function updateStriders(dt, t) {
  for (const s of striders) {
    const p = s.m.position;
    if (t > s.next) {
      s.next = t + (Math.random() < 0.3 ? rand(0.25, 0.5) : rand(0.8, 3.2));
      s.a += rand(-1.3, 1.3);
      if (Math.abs(p.x) > view.w - 0.6 || Math.abs(p.z) > view.h - 0.6) s.a = Math.atan2(p.z, -p.x) + rand(-0.5, 0.5);
      s.v = rand(1.4, 2.8);
      disturb(p.x, p.z, -0.1, 0.8);
    }
    const nx = p.x + Math.cos(s.a) * s.v * dt, nz = p.z - Math.sin(s.a) * s.v * dt;
    if (padAt(nx, nz) || !freeAt(nx, nz, 0.15)) { s.a += Math.PI + rand(-0.6, 0.6); s.v *= 0.5; } else { p.x = nx; p.z = nz; }
    s.v *= Math.exp(-4.5 * dt);
    s.m.rotation.y = s.a;
  }
}

// ---------- interaction ----------
let now = 0;
// hover a key: every koi swims over and gathers beneath it, with a soft ring as they arrive
let hoverKey = null;
function callKoi(el) {
  const r = el.getBoundingClientRect(), p = screenToWater(r.left + r.width / 2, r.top + r.height / 2);
  if (!p) return;
  hoverKey = el;
  // the key's note sits above or below it; the fish gather on the other, open side
  const note = el.closest('.kw') && el.closest('.kw').querySelector('.note');
  const noteAbove = note ? note.getBoundingClientRect().top < r.top : false;
  const e2 = screenToWater(r.right, r.bottom), hw = e2 ? Math.abs(e2.x - p.x) : 0.6, hh = e2 ? Math.abs(e2.z - p.z) : 0.6;
  const dir = noteAbove ? 1 : -1;                        // +z is down the screen
  const spots = [];
  for (let ring = 0; ring < 4; ring++) for (let i = -6; i <= 6; i++) {
    const a = i / 6 * 1.25, rad = 0.35 + ring * 0.32;
    const x = p.x + Math.sin(a) * (hw + rad), z = p.z + dir * (hh * 0.9 + Math.cos(a) * rad);
    if (Math.abs(x) < view.w - 0.5 && Math.abs(z) < view.h - 0.4 && freeAt(x, z, PM)) spots.push([x, z, ring + Math.abs(i) * 0.08]);
  }
  spots.sort((a, b) => a[2] - b[2]);
  const used = [];
  koi.forEach((k, i) => {
    let sp = spots.find(q => !used.some(u => Math.hypot(u[0] - q[0], u[1] - q[1]) < 0.55));
    if (!sp) sp = spots[i % Math.max(spots.length, 1)] || [p.x + (i - 2) * 0.8, p.z + dir * (hh + 0.8)];
    used.push(sp);
    const path = findPath(k.x, k.z, sp[0], sp[1]);
    k.target = { x: sp[0], z: sp[1], from: now + i * 0.06, until: now + 1e6, hurry: 5, face: [p.x, p.z], path: path || [[sp[0], sp[1]]] };
    k.fleeUntil = Math.min(k.fleeUntil, now);
    if (k.mode !== 'cruise') { k.mode = 'cruise'; k.modeUntil = now + 8; }
  });
  disturb(p.x, p.z + dir * (hh + 0.3), -0.8, 1.8);
}
function releaseKoi(el) {
  if (hoverKey !== el) return;
  hoverKey = null;
  koi.forEach(k => { if (k.target) k.target.until = now + rand(0.8, 2.2); });
}
footer.querySelectorAll('.key').forEach(el => {
  el.addEventListener('mouseenter', () => callKoi(el));
  el.addEventListener('focus', () => callKoi(el));
  el.addEventListener('mouseleave', () => releaseKoi(el));
  el.addEventListener('blur', () => releaseKoi(el));
});
// tap the water anywhere else: splash, scatter, then come to look
let down = null;
footer.addEventListener('pointerdown', e => { down = { x: e.clientX, y: e.clientY }; });
footer.addEventListener('pointerup', e => {
  if (!down) return;
  const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y); down = null;
  if (moved > 6 || e.target.closest('a,button,.key,.note')) return;
  const p = screenToWater(e.clientX, e.clientY); if (!p) return;
  const { x, z } = p;
  disturb(x, z, -2.5, 3.0);
  splash(x, WATER_Y, z, 26, 1.6);
  setTimeout(() => disturb(x, z, 1.6, 2.2), 140);
  setTimeout(() => disturb(x, z, -0.9, 1.6), 320);
  for (const k of koi) {
    const d = Math.hypot(k.x - x, k.z - z);
    if (d < 1.9 * k.size && k.depth > -1.7) {
      k.fleeA = Math.atan2(-(k.z - z), k.x - x) + rand(-0.4, 0.4); k.fleeUntil = now + rand(0.6, 1.0); k.burst = k.base * rand(4, 6);
      k.target = { x: x + rand(-0.7, 0.7), z: z + rand(-0.7, 0.7), from: now + rand(2.2, 3.8), until: now + rand(7, 10) };
    } else if (d < 8.5) {
      const tx = x + rand(-0.7, 0.7), tz = z + rand(-0.7, 0.7);
      k.target = { x: tx, z: tz, from: now + rand(0.15, 1.3), until: now + rand(4.5, 7.5), path: freeAt(tx, tz, PM) ? findPath(k.x, k.z, tx, tz) : null };
    }
  }
});

// ---------- sizing ----------
function resize() {
  size();
  renderer.setSize(W, H);
  frameCamera();
  renderer.getDrawingBufferSize(dbSize);
  rt.setSize(Math.round(dbSize.x * RTS), Math.round(dbSize.y * RTS));
  waterMat.uniforms.res.value.copy(dbSize);
  floor.material.map.dispose(); floor.material.map = floorTexture(); floor.material.needsUpdate = true;
  refreshZones();
}
new ResizeObserver(() => { const r = footer.getBoundingClientRect(); if (Math.abs(r.width - W) > 1 || Math.abs(r.height - H) > 1) resize(); }).observe(footer);
refreshZones();
for (const k of koi) {                            // start every fish in clear water, away from text
  for (let n = 0; n < 60 && !(freeAt(k.x, k.z, ZM + k.size * 1.3)); n++) { k.x = rand(-view.w + 1.2, view.w - 1.2); k.z = rand(-view.h + 1, view.h - 1); }
}
setTimeout(refreshZones, 800); document.fonts && document.fonts.ready.then(refreshZones);
addEventListener('scroll', () => { if (visible) refreshZones(); }, { passive: true });

// ---------- loop: only while the footer is on screen ----------
const clock = new THREE.Clock();
let acc = 0, visible = false, rafOn = false, slow = 0, tOff = 0;
function frame() {
  if (!visible || document.hidden) { rafOn = false; return; }
  const dt = Math.min(clock.getDelta(), 0.05), t = clock.elapsedTime + tOff;
  now = t; timeU.value = t; skyMat.uniforms.time.value = t;
  updateWeather(t);
  updateRain(dt); updateSplashes(dt);
  updateKoi(dt, t);
  updateBubbles(dt, t); updateStriders(dt, t); updateDrift(dt, t);
  acc += dt; let steps = 0;
  while (acc >= 1 / 60 && steps < 2) { simStep(); acc -= 1 / 60; steps++; }
  if (steps === 2) acc = 0;
  if (steps) updateSimTex();
  for (const p of pads) {
    const [h, gx, gz] = sampleH(p.cx, p.cz);
    p.x = p.x0 + 0.06 * Math.sin(t * 0.13 + p.seed) + 0.025 * weather.gust; p.z = p.z0 + 0.06 * Math.cos(t * 0.11 + p.seed * 1.3);
    p.wobT = (p.wobT || 0) * Math.exp(-3 * dt);
    p.grp.position.set(p.x, WATER_Y + 0.05 + p.layer * 0.016 + clamp(h * 0.03, -0.02, 0.02) + Math.sin(t * 0.8 + p.seed) * 0.005, p.z);
    p.grp.rotation.x = clamp(gz * 0.05, -0.006, 0.006) + p.wobT * 0.012 * Math.sin(t * 16 + p.wob);
    p.grp.rotation.z = clamp(-gx * 0.05, -0.006, 0.006) + p.wobT * 0.012 * Math.cos(t * 14 + p.wob);
    p.grp.rotation.y = p.yaw + 0.05 * Math.sin(t * 0.09 + p.seed * 2);
  }
  render();
  slow = slow * 0.95 + (dt > 0.024 ? 0.05 : 0);
  if (slow > 0.6 && PR > 0.8) { PR = Math.max(0.75, PR - 0.25); renderer.setPixelRatio(PR); resize(); slow = 0; }
  if (reduce) { rafOn = false; return; }
  requestAnimationFrame(frame);
}
let fno = 0;
function render() {
  fno++;
  if (fno % 3 === 1) { renderer.setRenderTarget(skyRT); renderer.render(skyScene, skyCam); }   // the canopy moves slowly
  water.visible = topOnly.visible = false;
  for (const m of surfMats) { m.colorWrite = false; m.depthWrite = false; }
  if (fno % 2 === 1) renderer.shadowMap.needsUpdate = true;
  renderer.setRenderTarget(rt);
  renderer.render(scene, camera);
  for (const m of surfMats) { m.colorWrite = true; m.depthWrite = !(m === dropMat || m === haloMat); }
  under.visible = false; water.visible = topOnly.visible = true;
  renderer.setRenderTarget(null);
  renderer.render(scene, camera);
  under.visible = true;
}
const start = () => { if (rafOn || !visible || document.hidden) return; rafOn = true; clock.getDelta(); requestAnimationFrame(frame); };
new IntersectionObserver(es => es.forEach(e => { visible = e.isIntersecting; if (visible) start(); }), { rootMargin: '100px' }).observe(footer);
document.addEventListener('visibilitychange', start);
if (reduce) {                       // a still pond: settle the scene for a moment, draw once
  for (let i = 0; i < 90; i++) { const dt = 1 / 30; now += dt; timeU.value = now; updateKoi(dt, now); simStep(); }
  updateSimTex(); render();
}
requestAnimationFrame(() => host.classList.add('on'));
if (/koidebug/.test(location.search)) window.__koi = { koi, zones: () => zones, inRect, ZM, pathInfo: () => koi.map(k => k.target && k.target.path ? [k.target.path.length, +k.x.toFixed(2), +k.z.toFixed(2), freeAt(k.x, k.z, PM)] : null), step: n => { for (let i = 0; i < n; i++) { tOff += 1 / 30; now += 1 / 30; updateKoi(1 / 30, now); } } };
}
