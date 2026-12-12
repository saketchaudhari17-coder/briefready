// BriefReady 3D desk: the scene and its scroll timeline. Loaded on demand by desk3d.js.
//
// Everything on screen is a pure function of one number, the scroll progress p (0..1): see pose() and
// update(p). No timers drive the animation, so scrolling back plays it backwards exactly and any point
// can be shown directly. Static props come from Blender (desk/desk-high.glb, desk-lite.glb); everything that carries text
// is built here and drawn with the site's own fonts, so the words stay sharp and real.
import * as THREE from '/vendor/three/build/three.module.js';
import { GLTFLoader } from '/vendor/three/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from '/vendor/three/jsm/libs/meshopt_decoder.module.js';
import { RoomEnvironment } from '/vendor/three/jsm/environments/RoomEnvironment.js';
import { RoundedBoxGeometry } from '/vendor/three/jsm/geometries/RoundedBoxGeometry.js';

// ------------------------------------------------------------------ palette (light "archival paper" tokens)
const C = {
  paper: '#f4eddf', paperEdge: '#e6dcc8', ink: '#191612', muted: '#52493d', rule: '#d4c8b4',
  brass: '#8a5a12', brassHi: '#c99a4b',
  ok: '#1f702b', okBg: '#d4efd0', vague: '#8a5a00', vagueBg: '#f6e2b0', conflict: '#a3121f', conflictBg: '#f6d3d3',
  review: '#7430a3', reviewBg: '#ecd7f8', redact: '#1c1a19', gold: '#e5b869',
  cardCream: '#f7f0e1', cardSage: '#dcebd3', cardAmber: '#f3dfb0', cardLav: '#e3d6f2', cardRed: '#fbefe9',
};
const F = {
  serif: '"Newsreader Variable", Newsreader, Georgia, serif',
  sans: '"IBM Plex Sans", "Inter Variable", system-ui, sans-serif',
  mono: '"IBM Plex Mono", ui-monospace, monospace',
  hand: '"Segoe Print", "Bradley Hand", "Comic Sans MS", cursive',
};

// ------------------------------------------------------------------ math helpers
const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
const seg = (p, a, b) => clamp01((p - a) / (b - a));
const lerp = (a, b, t) => a + (b - a) * t;
const E = {
  linear: (t) => t,
  in: (t) => t * t * t,
  out: (t) => 1 - Math.pow(1 - t, 3),
  inOut: (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2),
  outBack: (t) => { const c1 = 1.25, c3 = c1 + 1; return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2); },
  sine: (t) => -(Math.cos(Math.PI * t) - 1) / 2,
};
const deg = THREE.MathUtils.degToRad;

/** Keyframed pose: keys = [{t, p:[x,y,z], r:[x,y,z], s, e}] → {p, r, s} at progress t. Deterministic. */
function track(keys) {
  return (t) => {
    if (t <= keys[0].t) return keys[0];
    for (let i = 1; i < keys.length; i++) {
      const a = keys[i - 1], b = keys[i];
      if (t <= b.t) {
        const k = (E[b.e || 'inOut'])((t - a.t) / (b.t - a.t || 1));
        return {
          p: [lerp(a.p[0], b.p[0], k), lerp(a.p[1], b.p[1], k), lerp(a.p[2], b.p[2], k)],
          r: [lerp(a.r[0], b.r[0], k), lerp(a.r[1], b.r[1], k), lerp(a.r[2], b.r[2], k)],
          s: lerp(a.s ?? 1, b.s ?? 1, k),
          o: lerp(a.o ?? 1, b.o ?? 1, k),
        };
      }
    }
    return keys[keys.length - 1];
  };
}
const apply = (obj, st) => {
  obj.position.set(st.p[0], st.p[1], st.p[2]);
  obj.rotation.set(st.r[0], st.r[1], st.r[2]);
  obj.scale.setScalar(st.s ?? 1);
};

// ------------------------------------------------------------------ canvas text
function wrapLayout(ctx, segments, maxW, x0, y0, lineH, font) {
  // segments: [{t, k?}] → draws nothing; returns words with positions and rects per keyed phrase.
  ctx.font = font;
  const words = [];
  for (const s of segments) for (const w of s.t.split(/(\s+)/)) if (w) words.push({ w, k: s.k });
  let x = x0, y = y0;
  const placed = [];
  const space = ctx.measureText(' ').width;
  for (const it of words) {
    if (/^\s+$/.test(it.w)) { if (x > x0) x += space; continue; }
    const w = ctx.measureText(it.w).width;
    if (x + w > x0 + maxW && x > x0) { x = x0; y += lineH; }
    placed.push({ ...it, x, y, width: w });
    x += w;
  }
  const rects = {};
  for (let i = 0; i < placed.length; i++) {
    const it = placed[i];
    if (!it.k) continue;
    const r = (rects[it.k] ||= []);
    const last = r[r.length - 1];
    if (last && Math.abs(last.y - it.y) < 1 && it.x - (last.x + last.w) < space * 2) last.w = it.x + it.width - last.x;
    else r.push({ x: it.x, y: it.y, w: it.width });
  }
  return { placed, rects, endY: y + lineH };
}

function canvasOf(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

function texture(canvas, renderer) {
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = renderer.capabilities.getMaxAnisotropy();
  return t;
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

// Paper grain: faint fibres so the sheet does not read as flat white.
function paperGrain(ctx, w, h, seed = 1) {
  let s = seed;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  ctx.save();
  for (let i = 0; i < (w * h) / 900; i++) {
    ctx.fillStyle = `rgba(90,70,40,${0.025 + rnd() * 0.03})`;
    ctx.fillRect(rnd() * w, rnd() * h, 1 + rnd() * 2.5, 1);
  }
  ctx.restore();
}

// ------------------------------------------------------------------ the request (what the client sent)
const REQUEST = {
  w: 0.2625, h: 0.371, px: 5200,
  paras: [
    [{ t: 'Hi! We are a small bakery and we need a new website: ' }, { t: 'a menu page', k: 'menu' }, { t: ', ' },
      { t: 'an online order form', k: 'order' }, { t: ' and ' }, { t: 'a gallery of our cakes', k: 'gallery' }, { t: '.' }],
    [{ t: 'We want it to look ' }, { t: 'modern and premium', k: 'modern' }, { t: ', and we need it ' }, { t: 'ASAP', k: 'asap' }, { t: '.' }],
    [{ t: 'It must be live within 3 days', k: 'c3' }, { t: ' for our Diwali launch. ' },
      { t: 'Every page goes through our 2-week approval process', k: 'c14' }, { t: ' before anything is published.' }],
    [{ t: 'Budget: ₹60,000', k: 'budget' }, { t: ', paid in two parts.' }],
  ],
  contact: [
    [{ t: 'Email: ' }, { t: 'priya@crumbandco.in', k: 'email' }],
    [{ t: 'Phone: ' }, { t: '+91 98765 43210', k: 'phone' }],
    [{ t: 'Shop: 14 Baker Lane, Koregaon Park, Pune' }],
  ],
};
const TONE = { menu: 'ok', order: 'ok', gallery: 'ok', budget: 'ok', modern: 'vague', asap: 'vague', c3: 'conflict', c14: 'conflict' };

function drawRequest() {
  const { w, h, px } = REQUEST;
  const cw = Math.round(w * px), ch = Math.round(h * px);
  const c = canvasOf(cw, ch);
  const ctx = c.getContext('2d');
  ctx.fillStyle = C.paper;
  ctx.fillRect(0, 0, cw, ch);
  paperGrain(ctx, cw, ch, 7);
  const m = 104;
  ctx.fillStyle = C.brass;
  ctx.font = `600 46px ${F.serif}`;
  ctx.fillText('CRUMB & CO', m, 150);
  ctx.font = `500 22px ${F.sans}`;
  ctx.fillStyle = C.muted;
  ctx.fillText('Neighbourhood bakery · Pune', m, 188);
  ctx.textAlign = 'right';
  ctx.fillText('12 October', cw - m, 150);
  ctx.textAlign = 'left';
  ctx.strokeStyle = C.rule;
  ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(m, 222); ctx.lineTo(cw - m, 222); ctx.stroke();
  ctx.fillStyle = C.ink;
  ctx.font = `600 50px ${F.serif}`;
  ctx.fillText('Website project request', m, 318);

  const body = `400 38px ${F.sans}`;
  const rects = {};
  let y = 420;
  for (const para of REQUEST.paras) {
    const L = wrapLayout(ctx, para, cw - m * 2, m, y, 60, body);
    Object.assign(rects, L.rects);
    ctx.fillStyle = C.ink;
    ctx.font = body;
    for (const it of L.placed) ctx.fillText(it.w, it.x, it.y);
    y = L.endY + 34;
  }
  y += 10;
  ctx.font = `600 24px ${F.mono}`;
  ctx.fillStyle = C.muted;
  ctx.fillText('CONTACT', m, y);
  y += 56;
  for (const line of REQUEST.contact) {
    const L = wrapLayout(ctx, line, cw - m * 2, m, y, 56, body);
    Object.assign(rects, L.rects);
    ctx.fillStyle = C.ink;
    ctx.font = body;
    for (const it of L.placed) ctx.fillText(it.w, it.x, it.y);
    y = L.endY + 6;
  }
  y += 50;
  ctx.font = body;
  ctx.fillText('Thanks,', m, y);
  ctx.fillText('Priya Shah, Owner', m, y + 56);
  return { canvas: c, rects, cw, ch };
}

// ------------------------------------------------------------------ the final brief
const BRIEF = { w: 0.30, h: 0.42, px: 5000 };
function drawBrief() {
  const { w, h, px } = BRIEF;
  const cw = Math.round(w * px), ch = Math.round(h * px);
  const c = canvasOf(cw, ch);
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#f7f1e4';
  ctx.fillRect(0, 0, cw, ch);
  paperGrain(ctx, cw, ch, 11);
  const m = 96;
  const rows = {};
  ctx.fillStyle = C.brass;
  ctx.font = `600 24px ${F.mono}`;
  ctx.fillText('BRIEFREADY · DRAFT BRIEF', m, 120);
  ctx.fillStyle = C.ink;
  ctx.font = `600 56px ${F.serif}`;
  ctx.fillText('Crumb & Co website', m, 200);
  ctx.font = `400 26px ${F.sans}`;
  ctx.fillStyle = C.muted;
  ctx.fillText('Built from confirmed points only. Open points read “To be confirmed”.', m, 246);
  // Readiness label (the number is its own texture, see score()).
  ctx.font = `600 22px ${F.mono}`;
  ctx.fillStyle = C.muted;
  ctx.textAlign = 'right';
  ctx.fillText('READINESS', cw - m, 120);
  ctx.textAlign = 'left';
  rows.score = { x: cw - m - 230, y: 132, w: 230, h: 110 };
  ctx.strokeStyle = C.rule;
  ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(m, 280); ctx.lineTo(cw - m, 280); ctx.stroke();

  let y = 336;
  const head = (t) => {
    ctx.font = `600 27px ${F.mono}`;
    ctx.fillStyle = C.brass;
    ctx.fillText(t.toUpperCase(), m, y);
    y += 52;
  };
  const line = (t, key, opts = {}) => {
    ctx.font = `${opts.weight || 400} 36px ${F.sans}`;
    ctx.fillStyle = opts.color || C.ink;
    if (opts.dot) { ctx.fillStyle = opts.dot; ctx.beginPath(); ctx.arc(m + 8, y - 10, 7, 0, Math.PI * 2); ctx.fill(); ctx.fillStyle = opts.color || C.ink; }
    ctx.fillText(t, m + (opts.dot ? 30 : 0), y);
    if (key) rows[key] = { x: cw - m - 300, y: y - 38, w: 300, h: 50 };
    y += 58;
  };
  head('Project overview');
  ctx.font = `400 33px ${F.sans}`;
  ctx.fillStyle = C.ink;
  for (const l of ['A website for a neighbourhood bakery: a menu page, an', 'online order form and a cake gallery. Look: “modern and', 'premium” (to be confirmed).']) { ctx.fillText(l, m, y); y += 46; }
  y += 22;
  head('Confirmed requirements');
  line('Menu page', 'r_menu');
  line('Online order form', 'r_order');
  line('Gallery of cakes', 'r_gallery');
  line('Budget ₹60,000', 'r_budget');
  y += 14;
  head('Needs clarification');
  line('“modern and premium”: which look?', 'r_modern', { dot: C.vague });
  line('“ASAP”: which date?', 'r_asap', { dot: C.vague });
  y += 14;
  head('Unverified claims');
  line('iOS and Android app: no quote', 'r_app', { dot: C.review });
  y += 14;
  head('Conflicting requirements');
  line('Live in 3 days  ↔  2-week approval', 'r_conflict', { dot: C.conflict, weight: 600 });
  y += 14;
  head('Missing information');
  line('Who writes the menu text', 'r_m1');
  line('How online orders are paid', 'r_m2');
  line('What counts as done', 'r_m3');
  y += 14;
  head('Next actions');
  ctx.font = `400 33px ${F.sans}`;
  ctx.fillStyle = C.ink;
  ctx.fillText('Send Priya 6 questions; agree the launch date first.', m, y);
  return { canvas: c, rows, cw, ch };
}

function pill(text, fg, bg, opts = {}) {
  const font = `${opts.weight || 700} ${opts.size || 30}px ${opts.font || F.mono}`;
  const probe = canvasOf(8, 8).getContext('2d');
  probe.font = font;
  const tw = Math.ceil(probe.measureText(text).width);
  const pad = opts.pad ?? 26, hh = opts.h ?? 54;
  const c = canvasOf(tw + pad * 2, hh);
  const ctx = c.getContext('2d');
  roundRect(ctx, 2, 2, c.width - 4, hh - 4, opts.radius ?? (hh / 2 - 2));
  if (bg) { ctx.fillStyle = bg; ctx.fill(); }
  if (opts.border) { ctx.lineWidth = 4; ctx.strokeStyle = opts.border; ctx.stroke(); }
  ctx.fillStyle = fg;
  ctx.font = font;
  ctx.textBaseline = 'middle';
  ctx.fillText(text, pad, hh / 2 + 1);
  return c;
}

// A rubber-stamp impression: double border, letters with a little ink loss.
function stampImpression(text, color, opts = {}) {
  const font = `800 ${opts.size || 44}px ${F.mono}`;
  const probe = canvasOf(8, 8).getContext('2d');
  probe.font = font;
  const tw = Math.ceil(probe.measureText(text).width);
  const c = canvasOf(tw + 70, (opts.size || 44) + 54);
  const ctx = c.getContext('2d');
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = 6;
  roundRect(ctx, 6, 6, c.width - 12, c.height - 12, 10); ctx.stroke();
  ctx.lineWidth = 2;
  roundRect(ctx, 15, 15, c.width - 30, c.height - 30, 6); ctx.stroke();
  ctx.font = font;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'center';
  ctx.fillText(text, c.width / 2, c.height / 2 + 2);
  // Ink loss: knock out small specks.
  ctx.globalCompositeOperation = 'destination-out';
  let s = 3;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < c.width * c.height / 160; i++) {
    ctx.globalAlpha = 0.25 + rnd() * 0.6;
    ctx.fillRect(rnd() * c.width, rnd() * c.height, 1 + rnd() * 3, 1 + rnd() * 2);
  }
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
  return c;
}

function drawCard({ tag, tagFg, tagBg, quote, foot, fill, border }) {
  const cw = 640, ch = 390;
  const c = canvasOf(cw, ch);
  const ctx = c.getContext('2d');
  roundRect(ctx, 0, 0, cw, ch, 22);
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.save();
  ctx.clip();
  paperGrain(ctx, cw, ch, quote.length);
  ctx.restore();
  if (border) { ctx.lineWidth = 10; ctx.strokeStyle = border; roundRect(ctx, 5, 5, cw - 10, ch - 10, 18); ctx.stroke(); }
  // Ruled index-card lines.
  ctx.strokeStyle = 'rgba(120,100,70,0.16)';
  ctx.lineWidth = 2;
  for (let y = 150; y < ch - 40; y += 52) { ctx.beginPath(); ctx.moveTo(34, y); ctx.lineTo(cw - 34, y); ctx.stroke(); }
  const tagC = pill(tag, tagFg, tagBg, { size: 22, h: 44, pad: 18 });
  ctx.drawImage(tagC, 34, 34);
  ctx.fillStyle = C.ink;
  const L = wrapLayout(ctx, [{ t: `“${quote}”` }], cw - 80, 40, 142, 50, `500 38px ${F.sans}`);
  ctx.font = `500 38px ${F.sans}`;
  for (const it of L.placed) ctx.fillText(it.w, it.x, it.y);
  ctx.font = `500 22px ${F.mono}`;
  ctx.fillStyle = C.muted;
  ctx.fillText(foot, 40, ch - 36);
  return c;
}

function drawSticky(lines, color, seed) {
  const cw = 420, ch = 420;
  const c = canvasOf(cw, ch);
  const ctx = c.getContext('2d');
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, cw, ch);
  const g = ctx.createLinearGradient(0, 0, 0, ch);
  g.addColorStop(0, 'rgba(0,0,0,0.06)');
  g.addColorStop(0.18, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, cw, ch);
  paperGrain(ctx, cw, ch, seed);
  ctx.fillStyle = '#3a3026';
  ctx.font = `400 46px ${F.hand}`;
  lines.forEach((l, i) => ctx.fillText(l, 40, 130 + i * 72));
  return c;
}

// ------------------------------------------------------------------ scene objects
const PAPER_T = 0.0006;
const CARD = { w: 0.105, h: 0.064, t: 0.0016 };

function curlMaterial(mat, uniforms, plane) {
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uCurl = uniforms.uCurl;
    sh.uniforms.uHalf = uniforms.uHalf;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uCurl; uniform vec2 uHalf;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vec2 q = ${plane ? 'vec2(transformed.x, -transformed.y)' : 'transformed.xz'} / uHalf;
        float lift = uCurl * 0.014 * (0.6 * q.x * q.x + 0.4 * q.y * q.y);
        ${plane ? 'transformed.z += lift;' : 'transformed.y += lift;'}`);
  };
  return mat;
}

/** A sheet of paper: a thin box body plus a printed top surface, both bendable by uCurl. */
function makeSheet(w, h, map, renderer) {
  const g = new THREE.Group();
  const uniforms = { uCurl: { value: 0 }, uHalf: { value: new THREE.Vector2(w / 2, h / 2) } };
  const edge = curlMaterial(new THREE.MeshStandardMaterial({ color: C.paperEdge, roughness: 0.92 }), uniforms, false);
  const body = new THREE.Mesh(new THREE.BoxGeometry(w, PAPER_T, h, 18, 1, 24), edge);
  body.castShadow = true;
  body.receiveShadow = true;
  g.add(body);
  const top = new THREE.Mesh(
    new THREE.PlaneGeometry(w, h, 18, 24),
    curlMaterial(new THREE.MeshStandardMaterial({ map, roughness: 0.88, metalness: 0 }), uniforms, true),
  );
  top.rotation.x = -Math.PI / 2;
  top.position.y = PAPER_T / 2 + 0.00005;
  top.receiveShadow = true;
  g.add(top);
  g.userData.uniforms = uniforms;
  return g;
}

function decal(canvas, widthM, renderer, opts = {}) {
  const hM = widthM * canvas.height / canvas.width;
  const m = new THREE.MeshStandardMaterial({
    map: texture(canvas, renderer), transparent: true, depthWrite: false, roughness: opts.rough ?? 0.8,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(widthM, hM), m);
  mesh.rotation.x = -Math.PI / 2;
  mesh.receiveShadow = true;
  return mesh;
}

function makeCard(spec, renderer) {
  const g = new THREE.Group();
  const body = new THREE.Mesh(
    new RoundedBoxGeometry(CARD.w, CARD.t, CARD.h, 2, 0.003),
    new THREE.MeshStandardMaterial({ color: spec.fill, roughness: 0.85 }),
  );
  body.castShadow = true;
  body.receiveShadow = true;
  g.add(body);
  const face = new THREE.Mesh(
    new THREE.PlaneGeometry(CARD.w, CARD.h),
    new THREE.MeshStandardMaterial({ map: texture(drawCard(spec), renderer), roughness: 0.82, transparent: true, alphaTest: 0.5 }),
  );
  face.rotation.x = -Math.PI / 2;
  face.position.y = CARD.t / 2 + 0.00006;
  face.receiveShadow = true;
  g.add(face);
  return g;
}

// ------------------------------------------------------------------ build
export async function createDesk({ canvas, onProgress, quality = 'high' } = {}) {
  await Promise.all([
    `600 40px ${F.serif}`, `400 30px ${F.sans}`, `500 30px ${F.sans}`, `600 30px ${F.sans}`, `600 24px ${F.mono}`, `800 30px ${F.mono}`,
  ].map((f) => document.fonts.load(f).catch(() => null)));

  const mobile = matchMedia('(max-width: 760px), (pointer: coarse)').matches;
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  let maxRatio = mobile ? 1.5 : 2;
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, maxRatio));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;
  // No real-time shadow map: static props' shadows are baked into the desk lightmap (Blender), and moving
  // papers, cards, the stamp and the pin get soft contact shadows (see blobs below). The shadow pass was
  // over half of each frame on a throttled laptop.
  renderer.shadowMap.enabled = false;

  const scene = new THREE.Scene();
  // Background: a soft warm glow behind the desk, fading to the page's walnut black at the edges.
  const bgCanvas = canvasOf(512, 512);
  {
    const ctx = bgCanvas.getContext('2d');
    const g = ctx.createRadialGradient(256, 210, 10, 256, 256, 360);
    g.addColorStop(0, '#3a2715');
    g.addColorStop(0.45, '#22180f');
    g.addColorStop(1, '#14100c');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 512, 512);
  }
  const bgTex = new THREE.CanvasTexture(bgCanvas);
  bgTex.colorSpace = THREE.SRGBColorSpace;
  scene.background = bgTex;
  scene.fog = new THREE.Fog('#14100c', 2.4, 5.0);
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envRT = pmrem.fromScene(new RoomEnvironment(), 0.04);
  scene.environment = envRT.texture;
  pmrem.dispose();
  scene.environmentIntensity = 0.5;

  const camera = new THREE.PerspectiveCamera(32, 16 / 9, 0.02, 20);

  // Lights: warm 3200 K lamp (the one shadow caster), cool fill from the upper left, a little sky.
  const lampHead = new THREE.Vector3(0.394, 0.403, -0.119);
  const lampAim = new THREE.Vector3(0.11, 0, 0.11);
  const spot = new THREE.SpotLight('#ffc993', 2.4, 0, deg(70), 1.0, 1.1);
  spot.position.copy(lampHead);
  spot.target.position.copy(lampAim);
  spot.castShadow = false;
  spot.shadow.mapSize.set(mobile ? 1024 : 2048, mobile ? 1024 : 2048);
  spot.shadow.camera.near = 0.05;
  spot.shadow.camera.far = 2.5;
  spot.shadow.bias = -0.00025;
  spot.shadow.normalBias = 0.004;
  spot.shadow.radius = 5;
  scene.add(spot, spot.target);
  const fill = new THREE.DirectionalLight('#b4c4ee', 0.9);
  fill.position.set(-1.3, 1.6, -0.9);
  scene.add(fill);
  scene.add(new THREE.HemisphereLight('#f3e6d2', '#2a1a10', 0.55));

  // Props from Blender.
  // Meshopt geometry and WebP textures (blender/desk_scene.py, then gltf-transform). "lite" has 1K textures.
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const [gltf, lightmap] = await Promise.all([
    loader.loadAsync(quality === 'lite' ? '/desk/desk-lite.glb' : '/desk/desk-high.glb', (e) => onProgress && e.total && onProgress(e.loaded / e.total)),
    new THREE.TextureLoader().loadAsync('/desk/desk-lm.webp'),
  ]);
  const props = {};
  const aniso = Math.min(quality === 'lite' ? 4 : 8, renderer.capabilities.getMaxAnisotropy());
  // Static props no longer cast real-time shadows: their soft shadows and contact occlusion are baked into
  // the desk's lightmap in Blender. Only things that move (stamp, pin, papers, cards) keep a live shadow.
  const LIVE_SHADOW = new Set(['Stamp', 'Pin']);
  gltf.scene.traverse((o) => {
    if (o.isMesh) {
      const top = o.parent && o.parent !== gltf.scene ? o.parent.name : o.name;
      o.castShadow = LIVE_SHADOW.has(top) || LIVE_SHADOW.has(o.name);
      o.receiveShadow = o.name === 'Desk' || top === 'Desk';
      for (const m of [].concat(o.material)) for (const k of ['map', 'normalMap', 'roughnessMap']) if (m[k]) m[k].anisotropy = aniso;
    }
  });
  for (const o of gltf.scene.children) props[o.name] = o;
  scene.add(gltf.scene);

  // Baked lightmap on the desk (uv1): R = lamp shadow, G = ambient occlusion. Multiplied into the lighting
  // after three.js has summed it, so the live lamp still gives the varnish its moving highlight.
  lightmap.flipY = false;
  lightmap.channel = 1;
  lightmap.colorSpace = THREE.NoColorSpace;
  const bakeU = { shadowAmt: { value: 1 }, aoAmt: { value: 0.9 } };
  props.Desk.traverse((o) => {
    if (!o.isMesh) return;
    const m = o.material;
    m.lightMap = lightmap;
    m.lightMapIntensity = 0; // only switches on the uv1 varying; nothing is added
    m.onBeforeCompile = (sh) => {
      sh.uniforms.bakeShadowAmt = bakeU.shadowAmt;
      sh.uniforms.bakeAoAmt = bakeU.aoAmt;
      sh.fragmentShader = 'uniform float bakeShadowAmt;\nuniform float bakeAoAmt;\n' + sh.fragmentShader.replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
        vec4 bakeLM = texture2D( lightMap, vLightMapUv );
        float bakeSh = mix( 1.0, bakeLM.r, bakeShadowAmt );
        float bakeAo = mix( 1.0, bakeLM.g, bakeAoAmt );
        reflectedLight.directDiffuse *= bakeSh * mix( 1.0, bakeAo, 0.35 );
        reflectedLight.directSpecular *= bakeSh;
        reflectedLight.indirectDiffuse *= bakeAo;
        reflectedLight.indirectSpecular *= bakeAo;`);
    };
    m.customProgramCacheKey = () => 'desk-baked';
    m.needsUpdate = true;
  });

  // Phone screen: the client's chat, drawn in the browser (real text). A second layer shows BriefReady's
  // questions going back as one WhatsApp reply (the "Questions" chapter; Copy as WhatsApp in the product).
  const PHONE_W = 512, PHONE_H = 1100;
  const QUESTIONS = [
    'Launch: in 3 days, or after your 2-week approval?',
    '“ASAP”: which date exactly?',
    '“Modern and premium”: any sites you like?',
    'Who writes the menu text?',
    'How will online orders be paid?',
    'What counts as done for you?',
  ];
  function wrapLines(ctx, t, maxW) {
    const words = t.split(' '); const lines = []; let line = '';
    for (const w of words) { const tryL = line ? line + ' ' + w : w; if (ctx.measureText(tryL).width > maxW && line) { lines.push(line); line = w; } else line = tryL; }
    lines.push(line);
    return lines;
  }
  function ticks(ctx, x, y, color) {
    ctx.strokeStyle = color; ctx.lineWidth = 3; ctx.lineCap = 'round';
    for (const dx of [0, 8]) { ctx.beginPath(); ctx.moveTo(x + dx, y); ctx.lineTo(x + dx + 5, y + 6); ctx.lineTo(x + dx + 15, y - 6); ctx.stroke(); }
  }
  function drawPhone(withReply) {
    const c = canvasOf(PHONE_W, PHONE_H), ctx = c.getContext('2d');
    ctx.fillStyle = '#0b141a'; ctx.fillRect(0, 0, PHONE_W, PHONE_H);
    ctx.fillStyle = '#1f2c34'; ctx.fillRect(0, 0, PHONE_W, 150);
    ctx.fillStyle = '#d9d9d9'; ctx.beginPath(); ctx.arc(70, 92, 34, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#e9edef'; ctx.font = `600 34px ${F.sans}`; ctx.fillText('Priya (Crumb & Co)', 122, 88);
    ctx.fillStyle = '#8696a0'; ctx.font = `400 24px ${F.sans}`; ctx.fillText(withReply ? 'online' : 'typing\u2026', 122, 122);
    const incoming = [
      ['Hi! We need a new website for our bakery', '10:12'],
      ['Make it look modern, like the big brands', '10:12'],
      ['Gallery of our cakes + an order form', '10:13'],
      ['Need it live in 3 days pls!! Diwali rush', '10:13'],
    ];
    // With the reply, the chat has scrolled: only the last messages stay in view.
    let y = withReply ? -150 : 200;
    ctx.font = `400 27px ${F.sans}`;
    for (const [t, time] of incoming) {
      const lines = wrapLines(ctx, t, 360);
      const h = 30 + lines.length * 36 + 26;
      if (y + h > 160) {
        ctx.fillStyle = '#202c33'; roundRect(ctx, 24, y, 420, h, 18); ctx.fill();
        ctx.fillStyle = '#e9edef'; lines.forEach((l, i) => ctx.fillText(l, 46, y + 50 + i * 36));
        ctx.fillStyle = '#8696a0'; ctx.font = `400 20px ${F.sans}`; ctx.fillText(time, 380, y + h - 14); ctx.font = `400 27px ${F.sans}`;
      }
      y += h + 18;
    }
    if (!withReply) {
      // Voice note
      ctx.fillStyle = '#202c33'; roundRect(ctx, 24, y, 420, 96, 18); ctx.fill();
      ctx.fillStyle = '#00a884'; ctx.beginPath(); ctx.arc(76, y + 48, 26, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#0b141a'; ctx.beginPath(); ctx.moveTo(68, y + 34); ctx.lineTo(90, y + 48); ctx.lineTo(68, y + 62); ctx.fill();
      ctx.fillStyle = '#8696a0';
      for (let i = 0; i < 34; i++) { const amp = 6 + 26 * Math.abs(Math.sin(i * 1.7) * Math.cos(i * 0.6)); ctx.fillRect(118 + i * 8, y + 48 - amp / 2, 4, amp); }
      ctx.font = `400 20px ${F.sans}`; ctx.fillText('0:14', 380, y + 84);
    } else {
      // Outgoing reply (right-aligned, WhatsApp green), the questions BriefReady drafted.
      ctx.font = `400 25px ${F.sans}`;
      const head = 'Thanks Priya! A few quick questions before we start:';
      const body = [];
      wrapLines(ctx, head, 372).forEach((l) => body.push([l, false]));
      QUESTIONS.forEach((q, i) => wrapLines(ctx, `${i + 1}. ${q}`, 372).forEach((l, j) => body.push([j ? '    ' + l : l, true])));
      const h = 34 + body.length * 33 + 40;
      const top = Math.max(y, PHONE_H - 40 - h);
      ctx.fillStyle = '#005c4b'; roundRect(ctx, 52, top, 432, h, 18); ctx.fill();
      ctx.fillStyle = '#e9edef';
      body.forEach(([l], i) => ctx.fillText(l, 72, top + 46 + i * 33));
      ctx.fillStyle = '#9fd3c7'; ctx.font = `400 20px ${F.sans}`; ctx.fillText('10:24', 372, top + h - 14);
      ticks(ctx, 432, top + h - 21, '#53bdeb');
    }
    // Rounded screen corners (the black glass shows through).
    const mask = canvasOf(PHONE_W, PHONE_H), mc = mask.getContext('2d');
    mc.fillStyle = '#000'; roundRect(mc, 0, 0, PHONE_W, PHONE_H, 70); mc.fill();
    ctx.globalCompositeOperation = 'destination-in'; ctx.drawImage(mask, 0, 0); ctx.globalCompositeOperation = 'source-over';
    return c;
  }
  const phoneGeo = new THREE.PlaneGeometry(0.0664, 0.1426);
  const screenMat = (canvas) => {
    const tex = texture(canvas, renderer);
    tex.colorSpace = THREE.SRGBColorSpace;
    return new THREE.MeshBasicMaterial({ map: tex, transparent: true, toneMapped: false, depthWrite: false });
  };
  const phoneScreen = new THREE.Mesh(phoneGeo, screenMat(drawPhone(false)));
  const phoneReply = new THREE.Mesh(phoneGeo, screenMat(drawPhone(true)));
  phoneScreen.renderOrder = 2;
  phoneReply.renderOrder = 3;
  phoneReply.material.opacity = 0;
  const phoneCam = { pos: new THREE.Vector3(), look: new THREE.Vector3() };
  if (props.Phone) {
    // The phone's node transform holds mesh-quantisation scale, so place the screen in world space from the
    // phone's bounds instead of parenting it. 14 degrees: the phone's turn in blender/desk_scene.py.
    gltf.scene.updateMatrixWorld(true);
    const bb = new THREE.Box3().setFromObject(props.Phone);
    const c = bb.getCenter(new THREE.Vector3());
    for (const [m, dy] of [[phoneScreen, 0.00004], [phoneReply, 0.00006]]) {
      m.position.set(c.x, bb.max.y + dy, c.z);
      m.rotateY(deg(14));
      m.rotateX(-Math.PI / 2);
      scene.add(m);
    }
    // Close-up for the Questions chapter: just above the phone, looking down at the screen, upright.
    phoneCam.look.set(c.x + 0.004, 0, c.z + 0.012);
    phoneCam.base = phoneCam.look.clone();
    phoneCam.dir = new THREE.Vector3(0.03, 0.275, 0.118).normalize();
  }
  const stampRest = props.Stamp.position.clone();
  props.Pin.visible = false;

  // --- the request sheet
  const req = drawRequest();
  const reqSheet = makeSheet(REQUEST.w, REQUEST.h, texture(req.canvas, renderer), renderer);
  scene.add(reqSheet);
  const reqLocal = (r, lift = 0) => new THREE.Vector3(
    (r.x + r.w / 2) / req.cw * REQUEST.w - REQUEST.w / 2, PAPER_T / 2 + lift, (r.y - 13) / req.ch * REQUEST.h - REQUEST.h / 2);
  const pxToM = REQUEST.w / req.cw;

  // Marker highlights (they sweep in from the left), masking strips and their gold labels.
  const highlights = [];
  for (const [k, tone] of Object.entries(TONE)) {
    for (const r of req.rects[k] || []) {
      const color = tone === 'ok' ? '#bfe5b6' : tone === 'vague' ? '#f7d98c' : '#f2aab0';
      const w = (r.w + 12) * pxToM, hgt = 44 * pxToM;
      const geo = new THREE.PlaneGeometry(w, hgt);
      geo.translate(w / 2, 0, 0);
      const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 1, depthWrite: false, toneMapped: false, blending: THREE.MultiplyBlending, premultipliedAlpha: true }));
      mesh.rotation.x = -Math.PI / 2;
      const c = reqLocal(r, 0.00012);
      mesh.position.set(c.x - w / 2 + 6 * pxToM, c.y, c.z);
      mesh.scale.x = 0.0001;
      reqSheet.add(mesh);
      highlights.push({ mesh, tone });
    }
  }
  const masks = [];
  for (const [k, label] of [['email', 'EMAIL_1'], ['phone', 'PHONE_1']]) {
    const r = req.rects[k][0];
    const w = (r.w + 30) * pxToM, hgt = 52 * pxToM;
    const strip = new THREE.Group();
    const bar = new THREE.Mesh(new THREE.BoxGeometry(w, 0.0004, hgt), new THREE.MeshStandardMaterial({ color: C.redact, roughness: 0.95 }));
    bar.castShadow = true;
    strip.add(bar);
    const tag = decal(pill(label, C.gold, null, { size: 30, h: 50, pad: 10 }), Math.min(w * 0.9, 0.05), renderer, { rough: 0.4 });
    tag.position.y = 0.00024;
    tag.material.opacity = 0;
    strip.add(tag);
    const target = reqLocal(r, 0.0005);
    target.x -= 3 * pxToM;
    reqSheet.add(strip);
    // Brass "found it" frame: an outline rectangle drawn on a canvas.
    const oc = canvasOf(512, Math.round(512 * hgt / w * 1.4));
    const octx = oc.getContext('2d');
    octx.strokeStyle = C.brassHi;
    octx.lineWidth = 10;
    roundRect(octx, 8, 8, oc.width - 16, oc.height - 16, 14); octx.stroke();
    const frame = decal(oc, w * 1.12, renderer, { rough: 0.5 });
    frame.material.opacity = 0;
    frame.position.copy(target).setY(0.0003);
    reqSheet.add(frame);
    masks.push({ strip, tag, target, frame, w });
  }

  // Optical scan beam: a thin warm-gold bar that sweeps down the letter while contact details are found.
  const beamCanvas = canvasOf(8, 128);
  {
    const ctx = beamCanvas.getContext('2d');
    const g = ctx.createLinearGradient(0, 0, 0, 128);
    g.addColorStop(0, 'rgba(255,200,110,0)');
    g.addColorStop(0.42, 'rgba(255,205,120,0.35)');
    g.addColorStop(0.5, 'rgba(255,236,190,1)');
    g.addColorStop(0.58, 'rgba(255,205,120,0.35)');
    g.addColorStop(1, 'rgba(255,200,110,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 8, 128);
  }
  const beamTex = new THREE.CanvasTexture(beamCanvas);
  const beam = new THREE.Mesh(new THREE.PlaneGeometry(REQUEST.w * 1.04, 0.022),
    new THREE.MeshBasicMaterial({ map: beamTex, transparent: true, opacity: 0, depthWrite: false, toneMapped: false, blending: THREE.AdditiveBlending }));
  beam.rotation.x = -Math.PI / 2;
  beam.position.y = PAPER_T / 2 + 0.0009;
  beam.visible = false;
  reqSheet.add(beam);

  // Sticky notes.
  const notes = [
    { c: drawSticky(['Diwali menu', '(due Friday)'], '#f6c3a6', 5), rest: [0.13, 0.0012, -0.06], ry: deg(-9), side: [-0.44, 0.0012, 0.33], sry: deg(6) },
    { c: drawSticky(['Call Priya re:', 'order #4592'], '#f3e39a', 9), rest: [0.17, 0.0024, 0.03], ry: deg(8), side: [-0.34, 0.0024, 0.37], sry: deg(-5) },
  ].map((n) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.0008, 0.075), [
      ...Array(2).fill(new THREE.MeshStandardMaterial({ color: '#e9d18a', roughness: 0.9 })),
      new THREE.MeshStandardMaterial({ map: texture(n.c, renderer), roughness: 0.9 }),
      ...Array(3).fill(new THREE.MeshStandardMaterial({ color: '#e9d18a', roughness: 0.9 })),
    ]);
    m.castShadow = m.receiveShadow = true;
    scene.add(m);
    return { ...n, mesh: m };
  });

  // --- extracted cards
  const CARDS = [
    { key: 'menu', tag: 'QUOTE FOUND ✓', tagFg: C.ok, tagBg: C.okBg, quote: 'a menu page', foot: 'Confirmed · paragraph 1', fill: C.cardCream },
    { key: 'order', tag: 'QUOTE FOUND ✓', tagFg: C.ok, tagBg: C.okBg, quote: 'an online order form', foot: 'Confirmed · paragraph 1', fill: C.cardSage },
    { key: 'gallery', tag: 'QUOTE FOUND ✓', tagFg: C.ok, tagBg: C.okBg, quote: 'a gallery of our cakes', foot: 'Confirmed · paragraph 1', fill: C.cardCream },
    { key: 'budget', tag: 'QUOTE FOUND ✓', tagFg: C.ok, tagBg: C.okBg, quote: 'Budget: ₹60,000', foot: 'Confirmed · paragraph 4', fill: C.cardSage },
    { key: 'modern', tag: 'UNCLEAR', tagFg: C.vague, tagBg: C.vagueBg, quote: 'modern and premium', foot: 'Vague · needs a clear meaning', fill: C.cardAmber },
  ].map((s) => ({ ...s, obj: makeCard(s, renderer) }));
  CARDS.forEach((c) => scene.add(c.obj));
  const claim = makeCard({ tag: 'NO QUOTE', tagFg: C.review, tagBg: C.reviewBg, quote: 'Includes an iOS and Android app', foot: 'Not found in the request', fill: C.cardLav }, renderer);
  scene.add(claim);
  const notFound = decal(stampImpression('NOT FOUND', '#b3202c', { size: 46 }), 0.07, renderer, { rough: 0.6 });
  notFound.position.set(0.012, CARD.t / 2 + 0.0002, 0.004);
  notFound.rotation.z = deg(9);
  notFound.material.opacity = 0;
  claim.add(notFound);
  const reviewLabel = decal(pill('NEEDS REVIEW', '#f6ecff', C.review, { size: 26, h: 48, pad: 20, radius: 6 }), 0.07, renderer, { rough: 0.5 });
  reviewLabel.position.set(0.47, 0.0058, 0.385);
  scene.add(reviewLabel);

  const conflicts = [
    { key: 'c3', quote: 'It must be live within 3 days', side: -1 },
    { key: 'c14', quote: 'Every page goes through our 2-week approval process', side: 1 },
  ].map((s) => {
    const obj = makeCard({ tag: 'CONFLICT', tagFg: '#fff', tagBg: C.conflict, quote: s.quote, foot: 'Held open · both sides shown', fill: C.cardRed, border: C.conflict }, renderer);
    scene.add(obj);
    return { ...s, obj };
  });
  const cordMat = new THREE.MeshStandardMaterial({ color: '#b3121f', roughness: 0.55, emissive: '#5a0008', emissiveIntensity: 0 });
  const cords = conflicts.map(() => {
    const m = new THREE.Mesh(new THREE.BufferGeometry(), cordMat);
    m.castShadow = true;
    scene.add(m);
    return m;
  });
  const pulse = new THREE.Mesh(new THREE.RingGeometry(0.02, 0.026, 48), new THREE.MeshBasicMaterial({ color: '#ff3b4a', transparent: true, opacity: 0, depthWrite: false, toneMapped: false }));
  pulse.rotation.x = -Math.PI / 2;
  scene.add(pulse);

  // --- what each card says when inspected: real character positions in the letter's body text
  const bodyText = REQUEST.paras.map((para) => para.map((s) => s.t).join('')).join('\n\n');
  const charRange = (q) => {
    const i = bodyText.indexOf(q);
    return i < 0 ? '' : `CHAR ${i + 1}–${i + q.length}`;
  };
  const inspectables = [
    ...CARDS.map((c) => ({
      obj: c.obj, kind: c.key === 'modern' ? 'unclear' : 'confirmed', quote: c.quote,
      badge: c.key === 'modern' ? `VAGUE WORDING · ${charRange(c.quote)}` : `EXACT MATCH · ${charRange(c.quote)}`,
      note: c.key === 'modern' ? 'Found word for word, but it does not say what “modern” means. It becomes a question for the client.' : 'Found word for word in the request, so it can go in the brief.',
    })),
    { obj: claim, kind: 'review', quote: 'Includes an iOS and Android app', badge: 'NO MATCH · NOT IN THE REQUEST', note: 'Nothing in the request says this, so it is set aside for review and kept out of the brief.' },
    ...conflicts.map((c, i) => ({
      obj: c.obj, kind: 'conflict', quote: c.quote, badge: `CONFLICT · DELIVERY DATE · ${charRange(c.quote)}`,
      note: `Cannot hold together with “${conflicts[1 - i].quote}”. Both sides stay open until the client decides.`,
    })),
  ];
  inspectables.forEach((it, i) => {
    it.id = i;
    it.obj.userData.inspectId = i;
    it.hover = 0;       // damped 0..1
    it.tilt = 0;
    it.body = it.obj.children[0];
    it.face = it.obj.children[1];
  });

  // --- proof filaments: slim curved lines from a phrase on the letter to its card. Buffers are allocated
  // once; each frame only rewrites the points and the draw range.
  const FIL_N = 40;
  const makeFilament = (color) => {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(FIL_N * 3), 3));
    const line = new THREE.Line(geo, new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0, depthWrite: false, toneMapped: false, blending: THREE.AdditiveBlending }));
    line.frustumCulled = false;
    line.visible = false;
    scene.add(line);
    return line;
  };
  const goldFils = CARDS.map(() => makeFilament('#ffcf7a'));
  const redFils = conflicts.map(() => makeFilament('#ff4a57'));
  const qA = new THREE.Vector3(), qM = new THREE.Vector3(), qB = new THREE.Vector3(), qP = new THREE.Vector3();
  function bez(out, a, m, b, t) {
    const u = 1 - t;
    return out.set(u * u * a.x + 2 * u * t * m.x + t * t * b.x, u * u * a.y + 2 * u * t * m.y + t * t * b.y, u * u * a.z + 2 * u * t * m.z + t * t * b.z);
  }
  function drawFilament(line, from, to, lift, grow, opacity) {
    if (grow <= 0 || opacity <= 0.001) { line.visible = false; return; }
    line.visible = true;
    qM.copy(from).lerp(to, 0.5);
    qM.y = Math.max(from.y, to.y) + lift;
    const pos = line.geometry.attributes.position.array;
    for (let k = 0; k < FIL_N; k++) {
      bez(qP, from, qM, to, k / (FIL_N - 1));
      pos[k * 3] = qP.x; pos[k * 3 + 1] = qP.y; pos[k * 3 + 2] = qP.z;
    }
    line.geometry.attributes.position.needsUpdate = true;
    line.geometry.setDrawRange(0, Math.max(2, Math.round(FIL_N * grow)));
    line.material.opacity = opacity;
  }

  // --- the final brief
  const brief = drawBrief();
  const briefSheet = makeSheet(BRIEF.w, BRIEF.h, texture(brief.canvas, renderer), renderer);
  scene.add(briefSheet);
  const bLocal = (r, dx = 0) => new THREE.Vector3((r.x + dx) / brief.cw * BRIEF.w - BRIEF.w / 2, PAPER_T / 2 + 0.0002, (r.y + r.h / 2) / brief.ch * BRIEF.h - BRIEF.h / 2);
  const bPx = BRIEF.w / brief.cw;
  const pills = [];
  const addPill = (rowKey, canvasP, widthM, dx = 0) => {
    const d = decal(canvasP, widthM, renderer, { rough: 0.7 });
    d.position.copy(bLocal(brief.rows[rowKey], dx));
    d.position.x += widthM / 2;
    d.material.opacity = 0;
    briefSheet.add(d);
    pills.push({ row: rowKey, d });
    return d;
  };
  const okPill = pill('CONFIRMED', C.ok, C.okBg, { size: 26, h: 48, pad: 18 });
  ['r_menu', 'r_order', 'r_gallery', 'r_budget'].forEach((k) => addPill(k, okPill, 0.036, 120));
  addPill('r_modern', pill('NEEDS CLARIFICATION', C.vague, C.vagueBg, { size: 22, h: 44, pad: 16 }), 0.052, 40);
  addPill('r_asap', pill('NEEDS CLARIFICATION', C.vague, C.vagueBg, { size: 22, h: 44, pad: 16 }), 0.052, 40);
  addPill('r_app', pill('NEEDS REVIEW', C.review, C.reviewBg, { size: 22, h: 44, pad: 16 }), 0.04, 100);
  addPill('r_conflict', pill('CONFLICT', '#fff', C.conflict, { size: 22, h: 44, pad: 16 }), 0.032, 130);
  const tbcCanvas = stampImpression('TO BE CONFIRMED', '#8a5a12', { size: 30 });
  const tbc = ['r_m1', 'r_m2', 'r_m3'].map((k, i) => {
    const d = decal(tbcCanvas, 0.062, renderer, { rough: 0.6 });
    d.position.copy(bLocal(brief.rows[k], 60));
    d.position.x += 0.031;
    d.rotation.z = deg([-3, 2, -1.5][i]);
    d.material.opacity = 0;
    briefSheet.add(d);
    return d;
  });
  // Readiness score: its own small texture, redrawn only when the number changes.
  const scoreCanvas = canvasOf(460, 220);
  const scoreTex = texture(scoreCanvas, renderer);
  const scoreMesh = new THREE.Mesh(new THREE.PlaneGeometry(brief.rows.score.w * bPx * 1.0, brief.rows.score.w * bPx * 220 / 460),
    new THREE.MeshStandardMaterial({ map: scoreTex, transparent: true, roughness: 0.8, polygonOffset: true, polygonOffsetFactor: -2 }));
  scoreMesh.rotation.x = -Math.PI / 2;
  scoreMesh.position.copy(bLocal(brief.rows.score, brief.rows.score.w / 2));
  briefSheet.add(scoreMesh);
  let shownScore = -1;
  const drawScore = (n) => {
    if (n === shownScore) return;
    shownScore = n;
    const ctx = scoreCanvas.getContext('2d');
    ctx.clearRect(0, 0, 460, 220);
    ctx.textAlign = 'right';
    ctx.fillStyle = C.ink;
    ctx.font = `600 120px ${F.serif}`;
    ctx.fillText(String(n), 330, 128);
    ctx.font = `500 40px ${F.mono}`;
    ctx.fillStyle = C.muted;
    ctx.fillText('/100', 452, 128);
    ctx.fillStyle = '#e3d8c3';
    ctx.fillRect(20, 168, 432, 14);
    ctx.fillStyle = n < 40 ? '#b7792a' : '#5b8c4a';
    ctx.fillRect(20, 168, 432 * n / 100, 14);
    scoreTex.needsUpdate = true;
  };
  drawScore(14);

  // ------------------------------------------------------------------ timeline
  // Chapter ranges (shared with the captions in desk3d.js).
  const REQ_REST = { p: [-0.18, PAPER_T / 2, 0.02], r: [0, deg(6), 0] };
  const reqTrack = track([
    { t: 0.0, p: [-0.95, 0.07, 0.5], r: [deg(-4), deg(28), deg(3)] },
    { t: 0.065, p: [-0.2, 0.012, 0.03], r: [0, deg(8), 0], e: 'out' },
    { t: 0.085, ...REQ_REST, e: 'sine' },
    { t: 0.765, ...REQ_REST },
    { t: 0.81, p: [-0.56, PAPER_T / 2, 0.01], r: [0, deg(14), 0] },
  ]);
  const reqCurl = (p) => (p < 0.065 ? lerp(1.2, 0, E.out(seg(p, 0, 0.065))) : p < 0.085 ? -0.35 * Math.sin(Math.PI * seg(p, 0.065, 0.085)) : p > 0.765 && p < 0.81 ? 0.4 * Math.sin(Math.PI * seg(p, 0.765, 0.81)) : 0);

  // Where a phrase on the request sits in the world (the request is at rest during chapters 1–4).
  const reqMatrix = new THREE.Matrix4().compose(new THREE.Vector3(...REQ_REST.p), new THREE.Quaternion().setFromEuler(new THREE.Euler(...REQ_REST.r)), new THREE.Vector3(1, 1, 1));
  const phraseWorld = (k) => reqLocal(req.rects[k][0]).applyMatrix4(reqMatrix);

  // Chapter 3: cards lift off the page and land in a grid at the middle right of the desk.
  const grid = [[0.1, -0.13], [0.23, -0.12], [0.11, -0.04], [0.24, -0.03], [0.17, 0.06]];
  const BRIEF_REST = { p: [0.1, PAPER_T / 2, 0.0], r: [0, 0, 0] };
  CARDS.forEach((c, i) => {
    const from = phraseWorld(c.key);
    const t0 = 0.385 + i * 0.016;
    const [gx, gz] = grid[i];
    const yaw = deg([-4, 3, 2, -3, 5][i]);
    const row = { menu: 'r_menu', order: 'r_order', gallery: 'r_gallery', budget: 'r_budget', modern: 'r_modern' }[c.key];
    // Shingled column beside the brief, in the brief's order (confirmed first, then the unclear one).
    const rowZ = -0.135 + i * 0.05;
    const tuckX = BRIEF_REST.p[0] - BRIEF.w / 2 - CARD.w / 2 - 0.014;
    const tuckY = CARD.t / 2 + i * (CARD.t + 0.0004);
    const t1 = 0.768 + i * 0.01;
    c.pose = track([
      { t: 0, p: [from.x, from.y + 0.0004, from.z], r: [0, deg(6), 0], s: 0.35 },
      { t: t0, p: [from.x, from.y + 0.0004, from.z], r: [0, deg(6), 0], s: 0.35 },
      { t: t0 + 0.03, p: [lerp(from.x, gx, 0.45), 0.09, lerp(from.z, gz, 0.45)], r: [deg(16), yaw * 2, deg(5)], s: 1, e: 'out' },
      { t: t0 + 0.065, p: [gx, CARD.t / 2, gz], r: [0, yaw, 0], s: 1, e: 'inOut' },
      { t: t1, p: [gx, CARD.t / 2, gz], r: [0, yaw, 0] },
      { t: t1 + 0.03, p: [lerp(gx, tuckX, 0.5), 0.07, lerp(gz, rowZ, 0.5)], r: [deg(8), yaw, 0], e: 'out' },
      { t: t1 + 0.055, p: [tuckX, tuckY, rowZ], r: [0, deg(1.5 - i), 0], e: 'inOut' },
    ]);
    c.hidden = (p) => p < t0 - 0.002;
  });

  // The unverified claim: rises from the page with no quote under it, drops into the tray, gets stamped.
  const trayCard = [0.47, 0.0058 + CARD.t / 2, 0.29];
  const claimPose = track([
    { t: 0.47, p: [-0.16, 0.002, 0.02], r: [0, deg(6), 0], s: 0.3 },
    { t: 0.495, p: [0.05, 0.1, 0.12], r: [deg(18), deg(-10), deg(-6)], s: 1, e: 'out' },
    { t: 0.52, p: [0.4, 0.07, 0.27], r: [deg(10), deg(-4), deg(4)], e: 'inOut' },
    { t: 0.532, p: trayCard, r: [0, deg(-4), 0], e: 'in' },
  ]);
  const claimSettle = (p) => (p > 0.532 && p < 0.542 ? 0.004 * Math.sin(Math.PI * seg(p, 0.532, 0.542)) : 0);

  // The stamp: chapter 3 press on the claim, chapter 5 three presses on the missing-information rows.
  const stampAbove = (x, z, h = 0.11) => [x, h, z];
  const rowWorld = (k) => {
    const r = brief.rows[k];
    return [BRIEF_REST.p[0] + ((r.x + 60) / brief.cw * BRIEF.w - BRIEF.w / 2) + 0.031, BRIEF_REST.p[2] + (r.y + r.h / 2) / brief.ch * BRIEF.h - BRIEF.h / 2];
  };
  const rest = [stampRest.x, stampRest.y, stampRest.z];
  const pressKeys = (t, x, z, surf) => [
    { t, p: stampAbove(x, z), r: [0, 0, 0], e: 'inOut' },
    { t: t + 0.008, p: [x, surf, z], r: [0, 0, 0], e: 'in' },
    { t: t + 0.011, p: [x, surf + 0.012, z], r: [0, 0, deg(1)], e: 'out' },
    { t: t + 0.014, p: [x, surf + 0.0005, z], r: [0, 0, 0], e: 'in' },
    { t: t + 0.022, p: stampAbove(x, z), r: [0, 0, 0], e: 'out' },
  ];
  const claimSurf = trayCard[1] + CARD.t / 2;
  const briefSurf = PAPER_T + 0.0002;
  const presses = [['r_m1', 0.892], ['r_m2', 0.917], ['r_m3', 0.942]];
  const stampPose = track([
    { t: 0, p: rest, r: [0, 0, 0] },
    { t: 0.538, p: rest, r: [0, 0, 0] },
    { t: 0.55, p: stampAbove(trayCard[0], trayCard[2], 0.13), r: [deg(4), 0, deg(-3)], e: 'inOut' },
    ...pressKeys(0.552, trayCard[0], trayCard[2], claimSurf).slice(1),
    { t: 0.6, p: rest, r: [0, 0, 0], e: 'inOut' },
    { t: 0.87, p: rest, r: [0, 0, 0] },
    ...presses.flatMap(([k, t]) => { const [x, z] = rowWorld(k); return pressKeys(t, x, z, briefSurf); }),
    { t: 0.982, p: rest, r: [0, 0, 0], e: 'inOut' },
  ]);
  const contact = (p, t) => seg(p, t + 0.007, t + 0.009);

  // Chapter 4: the two conflicting statements rise apart; a pin drops between them; cords pull taut.
  const PIN = new THREE.Vector3(0.0, 0, -0.25);
  conflicts.forEach((c, i) => {
    const from = phraseWorld(c.key);
    const t0 = 0.6 + i * 0.012;
    const hover = [c.side * 0.17, 0.12, -0.2];
    const settle = [0.34 + i * 0.05, CARD.t / 2, -0.26 + i * 0.085];
    c.pose = track([
      { t: 0, p: [from.x, from.y + 0.0004, from.z], r: [0, deg(6), 0], s: 0.35 },
      { t: t0, p: [from.x, from.y + 0.0004, from.z], r: [0, deg(6), 0], s: 0.35 },
      { t: t0 + 0.035, p: [lerp(from.x, hover[0], 0.6), 0.1, lerp(from.z, hover[2], 0.6)], r: [deg(35), c.side * deg(-8), 0], s: 1, e: 'out' },
      { t: t0 + 0.06, p: hover, r: [deg(58), c.side * deg(-14), c.side * deg(3)], e: 'inOut' },
      { t: 0.8, p: hover, r: [deg(58), c.side * deg(-14), c.side * deg(3)] },
      { t: 0.84 + i * 0.01, p: settle, r: [0, deg(-6 + i * 9), 0], e: 'inOut' },
    ]);
    c.hidden = (p) => p < t0 - 0.002;
    c.anchor = new THREE.Vector3(-c.side * CARD.w * 0.42, 0, -CARD.h * 0.2); // card corner nearest the pin
  });
  const cardFrom = CARDS.map((c) => phraseWorld(c.key));
  const conflictFrom = conflicts.map((c) => phraseWorld(c.key));
  const cardT0 = CARDS.map((c, i) => 0.385 + i * 0.016);
  const pinPose = (p) => {
    const t = seg(p, 0.665, 0.7);
    const y = t < 1 ? lerp(0.32, 0, E.in(t)) : 0;
    const wob = p > 0.7 && p < 0.72 ? Math.sin(seg(p, 0.7, 0.72) * Math.PI * 2) * deg(6) * (1 - seg(p, 0.7, 0.72)) : 0;
    return { p: [PIN.x, y, PIN.z], r: [deg(8) + wob, 0, deg(-6)] };
  };
  const pinHead = new THREE.Vector3(PIN.x, 0.03, PIN.z);
  // Cords: a fixed tube mesh (24 segments × 6 sides) whose vertices are rewritten in place, so pulling a
  // cord taut allocates nothing per frame.
  const CORD_SEG = 24, CORD_SIDES = 6, CORD_R = 0.0011;
  cords.forEach((mesh) => {
    const verts = (CORD_SEG + 1) * (CORD_SIDES + 1);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(verts * 3), 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(verts * 3), 3));
    const idx = [];
    for (let s = 0; s < CORD_SEG; s++) for (let r = 0; r < CORD_SIDES; r++) {
      const a = s * (CORD_SIDES + 1) + r, b = a + CORD_SIDES + 1;
      idx.push(a, b, a + 1, b, b + 1, a + 1);
    }
    geo.setIndex(idx);
    mesh.geometry.dispose();
    mesh.geometry = geo;
    mesh.frustumCulled = false;
  });
  const cA = new THREE.Vector3(), cM = new THREE.Vector3(), cP = new THREE.Vector3(), cT = new THREE.Vector3(), cN = new THREE.Vector3(), cB = new THREE.Vector3(), cQ = new THREE.Vector3();
  const UP = new THREE.Vector3(0, 1, 0);
  function updateCord(i, p) {
    const grow = seg(p, 0.695 + i * 0.006, 0.725 + i * 0.006);
    const mesh = cords[i];
    if (grow <= 0) { mesh.visible = false; return; }
    mesh.visible = true;
    const card = conflicts[i].obj;
    cA.copy(conflicts[i].anchor).applyMatrix4(card.matrixWorld);
    const slack = lerp(0.06, 0.0, E.out(seg(p, 0.715, 0.75)));
    cM.copy(cA).lerp(pinHead, 0.5);
    cM.y -= slack;
    const pos = mesh.geometry.attributes.position.array, nor = mesh.geometry.attributes.normal.array;
    for (let s = 0; s <= CORD_SEG; s++) {
      const t = (s / CORD_SEG) * grow;
      bez(cP, cA, cM, pinHead, t);
      bez(cQ, cA, cM, pinHead, Math.min(1, t + 0.01));
      cT.subVectors(cQ, cP);
      if (cT.lengthSq() < 1e-12) cT.set(1, 0, 0);
      cT.normalize();
      cN.crossVectors(cT, UP);
      if (cN.lengthSq() < 1e-8) cN.set(1, 0, 0);
      cN.normalize();
      cB.crossVectors(cN, cT).normalize();
      for (let r = 0; r <= CORD_SIDES; r++) {
        const ang = (r / CORD_SIDES) * Math.PI * 2, cs = Math.cos(ang), sn = Math.sin(ang);
        const o = (s * (CORD_SIDES + 1) + r) * 3;
        const nx = cN.x * cs + cB.x * sn, ny = cN.y * cs + cB.y * sn, nz = cN.z * cs + cB.z * sn;
        nor[o] = nx; nor[o + 1] = ny; nor[o + 2] = nz;
        pos[o] = cP.x + nx * CORD_R; pos[o + 1] = cP.y + ny * CORD_R; pos[o + 2] = cP.z + nz * CORD_R;
      }
    }
    mesh.geometry.attributes.position.needsUpdate = true;
    mesh.geometry.attributes.normal.needsUpdate = true;
  }

  // --- dust motes drifting in the lamp's light cone
  const DUST = 50;
  const dustCanvas = canvasOf(64, 64);
  {
    const ctx = dustCanvas.getContext('2d');
    const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, 'rgba(255,236,200,1)');
    g.addColorStop(0.35, 'rgba(255,210,150,0.45)');
    g.addColorStop(1, 'rgba(255,200,140,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 64, 64);
  }
  const dustTex = new THREE.CanvasTexture(dustCanvas);
  const dustBase = new Float32Array(DUST * 4); // x, y, z, phase
  let ds = 11;
  const drnd = () => ((ds = (ds * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < DUST; i++) {
    const h = drnd(); // 0 at the desk, 1 at the lamp head
    const y = lerp(0.03, lampHead.y - 0.03, h);
    const cx = lerp(lampAim.x, lampHead.x, h), cz = lerp(lampAim.z, lampHead.z, h);
    const rad = lerp(0.2, 0.05, h) * Math.sqrt(drnd()), a = drnd() * Math.PI * 2;
    dustBase.set([cx + Math.cos(a) * rad, y, cz + Math.sin(a) * rad, drnd() * 100], i * 4);
  }
  const dustGeo = new THREE.BufferGeometry();
  dustGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(DUST * 3), 3));
  const dustMat = new THREE.PointsMaterial({ map: dustTex, size: 0.0045, sizeAttenuation: true, color: '#ffd9a0', transparent: true, opacity: 0.55, depthWrite: false, toneMapped: false, blending: THREE.AdditiveBlending });
  const dust = new THREE.Points(dustGeo, dustMat);
  dust.frustumCulled = false;
  scene.add(dust);
  function updateDust(time) {
    const pos = dustGeo.attributes.position.array;
    for (let i = 0; i < DUST; i++) {
      const b = i * 4, ph = dustBase[b + 3];
      pos[i * 3] = dustBase[b] + Math.sin(time * 0.13 + ph) * 0.02;
      pos[i * 3 + 1] = dustBase[b + 1] + Math.sin(time * 0.09 + ph * 1.7) * 0.025;
      pos[i * 3 + 2] = dustBase[b + 2] + Math.cos(time * 0.11 + ph * 0.6) * 0.02;
    }
    dustGeo.attributes.position.needsUpdate = true;
  }
  updateDust(0);

  const briefTrack = track([
    { t: 0.0, p: [1.3, 0.05, -0.04], r: [0, deg(-18), 0] },
    { t: 0.82, p: [1.3, 0.05, -0.04], r: [0, deg(-18), 0] },
    { t: 0.86, p: [0.13, 0.01, 0.0], r: [0, deg(-2), 0], e: 'out' },
    { t: 0.872, ...BRIEF_REST, e: 'sine' },
  ]);
  const briefCurl = (p) => (p < 0.86 ? 0.9 * (1 - E.out(seg(p, 0.82, 0.86))) : p < 0.872 ? -0.3 * Math.sin(Math.PI * seg(p, 0.86, 0.872)) : 0);

  // Camera: keyframes with a position and a point to look at. Smooth (Catmull-Rom) through the keys,
  // eased inside each segment so the camera settles while each chapter's action plays.
  const CAM = [
    { t: 0.0, pos: [0.02, 1.38, 1.12], look: [0.0, 0, -0.02] },
    { t: 0.05, pos: [-0.04, 1.2, 0.98], look: [-0.06, 0, 0.0] },
    { t: 0.15, pos: [-0.27, 0.66, 0.56], look: [-0.28, 0, 0.02] },
    { t: 0.22, pos: [-0.29, 0.56, 0.42], look: [-0.29, 0, 0.07] },
    { t: 0.33, pos: [-0.31, 0.5, 0.38], look: [-0.3, 0, 0.09] },
    { t: 0.4, pos: [-0.02, 0.6, 0.5], look: [0.03, 0, -0.04] },
    { t: 0.5, pos: [0.12, 0.46, 0.36], look: [0.1, 0, -0.05] },
    { t: 0.56, pos: [0.36, 0.44, 0.66], look: [0.42, 0, 0.24] },
    { t: 0.63, pos: [0.0, 0.46, 0.46], look: [0.0, 0.07, -0.19] },
    { t: 0.73, pos: [0.04, 0.4, 0.4], look: [0.0, 0.07, -0.2] },
    { t: 0.81, pos: [0.0, 0.98, 0.86], look: [0.0, 0, -0.02] },
    { t: 0.875, pos: [-0.02, 0.6, 0.46], look: [-0.03, 0, -0.02] },
    { t: 0.955, pos: [0.0, 0.47, 0.37], look: [-0.02, 0, 0.0] },
    { t: 1.0, pos: [0.04, 1.08, 0.92], look: [0.04, 0, -0.03] },
  ];
  const camPos = new THREE.CatmullRomCurve3(CAM.map((k) => new THREE.Vector3(...k.pos)), false, 'centripetal');
  const camLook = new THREE.CatmullRomCurve3(CAM.map((k) => new THREE.Vector3(...k.look)), false, 'centripetal');
  const camU = (p) => {
    for (let i = 1; i < CAM.length; i++) {
      if (p <= CAM[i].t) return (i - 1 + E.sine(seg(p, CAM[i - 1].t, CAM[i].t))) / (CAM.length - 1);
    }
    return 1;
  };
  const lookV = new THREE.Vector3();

  let aspect = 16 / 9;
  // ---- contact shadows for everything that moves
  // One soft, blurred footprint per moving object, lying on the desk. It is pushed away from the lamp by the
  // object's height (as a real shadow would be), grows and fades as the object lifts, and dims with the lamp.
  const blobTex = (() => {
    const c = canvasOf(128, 128), ctx = c.getContext('2d');
    ctx.filter = 'blur(9px)';
    ctx.fillStyle = '#000';
    roundRect(ctx, 22, 22, 84, 84, 10);
    ctx.fill();
    const t = new THREE.CanvasTexture(c);
    return t;
  })();
  const blobGeo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  const blobs = [];
  {
    const owners = new Map();
    const topOf = (o) => { let a = o; while (a.parent && a.parent !== scene && a.parent !== gltf.scene) a = a.parent; return a; };
    scene.traverse((o) => {
      if (!o.isMesh || !o.castShadow) return;
      o.castShadow = false;
      const owner = topOf(o);
      if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
      const bb = o.geometry.boundingBox;
      const w = (bb.max.x - bb.min.x) * o.scale.x, d = (bb.max.z - bb.min.z) * o.scale.z;
      const prev = owners.get(owner);
      owners.set(owner, prev ? { w: Math.max(prev.w, w), d: Math.max(prev.d, d) } : { w, d });
    });
    for (const [owner, f] of owners) {
      // Upright props (stamp, pin) are measured lying down in Blender's axes; use their footprint.
      const w = Math.max(0.012, f.w), d = Math.max(0.012, Math.min(f.d, 0.5));
      const mesh = new THREE.Mesh(blobGeo, new THREE.MeshBasicMaterial({
        map: blobTex, color: '#000', transparent: true, depthWrite: false, toneMapped: false, opacity: 0,
        polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
      }));
      mesh.renderOrder = -1;
      mesh.matrixAutoUpdate = false;
      scene.add(mesh);
      blobs.push({ owner, mesh, w: w / 0.66, d: d / 0.66 });
    }
  }
  const bp = new THREE.Vector3(), bq = new THREE.Quaternion(), be = new THREE.Euler(0, 0, 0, 'YXZ'), bs = new THREE.Vector3();
  function updateBlobs(lampLevel) {
    for (const b of blobs) {
      let vis = b.owner.visible;
      for (let a = b.owner.parent; vis && a; a = a.parent) vis = a.visible;
      b.mesh.visible = vis;
      if (!vis) continue;
      b.owner.getWorldPosition(bp);
      b.owner.getWorldQuaternion(bq);
      be.setFromQuaternion(bq, 'YXZ');
      const h = Math.max(0, bp.y);
      const reach = Math.min(0.6, h / Math.max(0.05, lampHead.y - h)); // similar triangles from the bulb
      const grow = 1 + h * 2.5;
      bp.x += (bp.x - lampHead.x) * reach;
      bp.z += (bp.z - lampHead.z) * reach;
      bp.y = 0.0003;
      bq.setFromEuler(be.set(0, be.y, 0, 'YXZ'));
      bs.set(b.w * grow, 1, b.d * grow);
      b.mesh.matrix.compose(bp, bq, bs);
      b.mesh.material.opacity = 0.62 * (1 - clamp01(h / 0.2)) * lerp(0.35, 1, lampLevel);
    }
  }

  function setSize(w, h) {
    renderer.setSize(w, h, false);
    aspect = w / h;
    camera.aspect = aspect;
    // Keep about the same horizontal view on narrow screens (up to a limit), so the desk still fits.
    const hfov = deg(54);
    const vfov = 2 * Math.atan(Math.tan(hfov / 2) / aspect);
    camera.fov = THREE.MathUtils.radToDeg(Math.min(Math.max(vfov, deg(30)), deg(72)));
    camera.updateProjectionMatrix();
    // Phone close-up: near enough that the phone fills about 80% of whichever side of the screen limits it.
    // On portrait screens it sits a little smaller and higher, between the step bar and the caption.
    if (phoneCam.dir) {
      const tv = Math.tan(deg(camera.fov) / 2), th = tv * aspect;
      const fill = aspect < 1 ? 0.64 : 0.8;
      const d = Math.max((0.150 / fill) / 2 / tv, (0.075 / fill) / 2 / th);
      phoneCam.look.copy(phoneCam.base);
      if (aspect < 1) phoneCam.look.z += 0.03 * (1 - aspect);
      phoneCam.pos.copy(phoneCam.look).addScaledVector(phoneCam.dir, d);
    }
  }

  // p: story time (the original five chapters). ask: progress through the "Questions" chapter, 0..1
  // (desk3d.js holds p still while it plays): the camera glides to the phone and the reply goes out.
  function update(p, ask = 0) {
    p = clamp01(p);
    ask = clamp01(ask);
    // Camera; on portrait screens pull back a little further along the view line.
    const u = camU(p);
    camPos.getPoint(u, camera.position);
    camLook.getPoint(u, lookV);
    if (aspect < 1) {
      // Portrait: pull back along the view line and rise a little, so the letter and the cards fit.
      camera.position.lerp(lookV, -0.18 * (1 - aspect));
      camera.position.y += 0.08 * (1 - aspect);
    }
    // The story opens on the phone (the chat as it arrives), then pulls back to the desk as the request lands;
    // it returns to the phone for the Questions chapter.
    const opening = 1 - E.sine(seg(p, 0.015, 0.1));
    const toPhone = Math.max(opening, ask > 0 ? E.sine(seg(ask, 0, 0.26)) * (1 - E.sine(seg(ask, 0.84, 1))) : 0);
    if (toPhone > 0) {
      camera.position.lerp(phoneCam.pos, toPhone);
      lookV.lerp(phoneCam.look, toPhone);
    }
    camera.lookAt(lookV);
    // Phone: lit while the client's message arrives and while the reply goes out, asleep (dim) otherwise.
    const lit = Math.max(1 - seg(p, 0.12, 0.2), seg(ask, 0.04, 0.2) * (1 - seg(ask, 0.9, 1)));
    phoneScreen.material.color.setScalar(lerp(0.2, 0.9, lit));
    phoneReply.material.color.setScalar(lerp(0.2, 0.9, lit));
    phoneReply.material.opacity = E.sine(seg(ask, 0.3, 0.5));
    phoneScreen.material.opacity = 1 - 0.85 * phoneReply.material.opacity;

    // Chapter 1: the request lands; marker highlights sweep across stated, vague and conflicting phrases.
    apply(reqSheet, reqTrack(p));
    reqSheet.userData.uniforms.uCurl.value = reqCurl(p);
    const order = { ok: 0, vague: 1, conflict: 2 };
    for (const h of highlights) {
      const t0 = 0.095 + order[h.tone] * 0.022;
      h.mesh.scale.x = Math.max(0.0001, E.out(seg(p, t0, t0 + 0.03)));
      h.mesh.visible = p > t0;
    }

    // Chapter 2: brass frames find the contact details; charcoal strips slide over them; labels appear.
    masks.forEach((m, i) => {
      const f = seg(p, 0.205 + i * 0.012, 0.24 + i * 0.012);
      m.frame.material.opacity = Math.sin(Math.PI * f) * 0.95;
      m.frame.scale.setScalar(lerp(1.25, 1.0, f));
      const s = seg(p, 0.245 + i * 0.022, 0.29 + i * 0.022);
      const k = E.out(s);
      m.strip.visible = s > 0;
      m.strip.position.set(m.target.x - (1 - k) * 0.22, m.target.y + 0.012 * Math.sin(Math.PI * s), m.target.z + (1 - k) * 0.03);
      m.strip.rotation.set(0, (1 - k) * deg(-10), 0);
      m.tag.material.opacity = seg(p, 0.29 + i * 0.022, 0.315 + i * 0.022);
    });
    // The scan beam sweeps from the top of the letter to the bottom, ahead of the masking strips.
    const sweep = seg(p, 0.19, 0.25);
    beam.visible = sweep > 0 && sweep < 1;
    beam.position.z = lerp(-REQUEST.h / 2, REQUEST.h / 2, E.inOut(sweep));
    beam.material.opacity = Math.sin(Math.PI * sweep) * 0.95;
    notes.forEach((n, i) => {
      const s = seg(p, 0.3 + i * 0.02, 0.35 + i * 0.02);
      const k = E.inOut(s);
      n.mesh.position.set(lerp(n.rest[0], n.side[0], k), lerp(n.rest[1], n.side[1], k) + Math.sin(Math.PI * s) * 0.035, lerp(n.rest[2], n.side[2], k));
      n.mesh.rotation.set(Math.sin(Math.PI * s) * deg(-12), lerp(n.ry, n.sry, k), Math.sin(Math.PI * s) * deg(6));
    });

    // Chapter 3: cards lift out; the unverified claim lands in the tray and is stamped NOT FOUND.
    CARDS.forEach((c, i) => {
      c.obj.visible = !c.hidden(p);
      apply(c.obj, c.pose(p));
      // Gold proof filament from the quoted phrase to its card, while the letter is at rest.
      const t0 = cardT0[i];
      const grow = E.out(seg(p, t0 + 0.005, t0 + 0.06));
      const fade = 1 - seg(p, 0.585, 0.62); // gone before the conflict chapter
      qB.copy(c.obj.position);
      qA.copy(cardFrom[i]);
      drawFilament(goldFils[i], qA, qB, 0.05, grow, 0.75 * fade);
    });
    claim.visible = p > 0.468;
    const cp = claimPose(p);
    apply(claim, cp);
    claim.position.y += claimSettle(p);
    notFound.material.opacity = contact(p, 0.552);
    apply(props.Stamp, stampPose(p));

    // Chapter 4: conflicts rise; the pin drops; cords reach the pin and pull taut; a red pulse.
    for (const c of conflicts) {
      c.obj.visible = !c.hidden(p);
      apply(c.obj, c.pose(p));
      c.obj.updateMatrixWorld();
    }
    // Taut red filaments from each contradictory line on the letter to its card.
    conflicts.forEach((c, i) => {
      const t0 = 0.6 + i * 0.012;
      const grow = E.out(seg(p, t0 + 0.01, t0 + 0.06));
      const fade = 1 - seg(p, 0.75, 0.765);
      qB.copy(c.anchor).applyMatrix4(c.obj.matrixWorld);
      drawFilament(redFils[i], conflictFrom[i], qB, 0.015, grow, 0.85 * fade);
    });
    props.Pin.visible = p > 0.665;
    apply(props.Pin, pinPose(p));
    cords.forEach((_, i) => updateCord(i, p));
    const pz = seg(p, 0.72, 0.76);
    const wave = pz > 0 && pz < 1 ? Math.sin(pz * Math.PI * 2) : 0;
    pulse.position.set(PIN.x, 0.0008, PIN.z);
    pulse.scale.setScalar(1 + pz * 2.2);
    pulse.material.opacity = Math.max(0, wave) * 0.85 * (1 - pz * 0.5);
    cordMat.emissiveIntensity = Math.max(0, wave) * 2.2;

    // Chapter 5: the brief slides in; cards settle beside their rows; stamps land; the score counts up.
    apply(briefSheet, briefTrack(p));
    briefSheet.userData.uniforms.uCurl.value = briefCurl(p);
    briefSheet.visible = p > 0.815;
    pills.forEach((pl, i) => {
      const t = 0.874 + i * 0.0035; // the brief has landed; each row is marked in turn
      pl.d.material.opacity = seg(p, t, t + 0.006);
    });
    tbc.forEach((d, i) => { d.material.opacity = contact(p, presses[i][1]); });
    const score = p < 0.875 ? 14 : p < 0.89 ? Math.round(lerp(14, 22, seg(p, 0.875, 0.89))) : p < 0.955 ? Math.round(lerp(22, 35, seg(p, 0.89, 0.952))) : Math.round(lerp(35, 46, seg(p, 0.955, 0.985)));
    drawScore(score);
  }

  // ------------------------------------------------------------------ interaction (applied after update(p))
  // Everything here is preallocated; interact() runs every frame while the desk is on screen.
  const brassGlow = new THREE.Color(C.brassHi);
  inspectables.forEach((it) => it.body.material.emissive.copy(brassGlow));
  const ui = { hover: -1, focus: -1, peek: 0, peekOn: false, lamp: 1, lampOn: true, yaw: 0, pitch: 0, dim: 0 };
  const sph = new THREE.Spherical();
  const offV = new THREE.Vector3();
  const ray = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  const pickList = [];
  const hits = [];
  const projV = new THREE.Vector3();
  let dustCount = DUST;

  function interact(dt, time, vel) {
    const k = 1 - Math.exp(-dt / 0.09);
    // Camera: pointer parallax and drag orbit around the point the scroll camera looks at.
    if (ui.yaw || ui.pitch) {
      offV.subVectors(camera.position, lookV);
      sph.setFromVector3(offV);
      sph.theta += ui.yaw;
      sph.phi = Math.min(1.45, Math.max(0.08, sph.phi - ui.pitch));
      offV.setFromSpherical(sph);
      camera.position.copy(lookV).add(offV);
      camera.lookAt(lookV);
    }
    // Cards: hover lift and tilt toward the camera, brass edge glow, the rest dimmed a little;
    // floating cards lean with the scroll speed, as if they had some air resistance.
    // busy: something is still easing, so the page must keep drawing frames (render on demand otherwise).
    let busy = false;
    let active = 0;
    for (const it of inspectables) {
      const want = it.obj.visible && (it.id === ui.hover || it.id === ui.focus) ? 1 : 0;
      if (Math.abs(want - it.hover) > 1e-3) busy = true;
      it.hover += (want - it.hover) * k;
      if (it.hover > 0.01) active = Math.max(active, it.hover);
    }
    if (Math.abs(active - ui.dim) > 1e-3) busy = true;
    ui.dim += (active - ui.dim) * k;
    const lean = Math.max(-0.35, Math.min(0.35, vel * 0.5));
    for (const it of inspectables) {
      const floating = clamp01((it.obj.position.y - 0.012) / 0.05);
      if (Math.abs(lean * floating - it.tilt) > 1e-4) busy = true;
      it.tilt += (lean * floating - it.tilt) * k;
      it.obj.position.y += 0.014 * it.hover;
      it.obj.rotation.x += 0.28 * it.hover + it.tilt;
      it.body.material.emissiveIntensity = 0.45 * it.hover;
      it.face.material.color.setScalar(1 - 0.3 * ui.dim * (1 - it.hover));
      if (it.id < goldFils.length && goldFils[it.id].visible) {
        goldFils[it.id].material.opacity *= (1 + 0.9 * it.hover) * (1 - 0.5 * ui.dim * (1 - it.hover));
      }
    }
    // Hold to peek: the masking strips slide aside to show what they cover.
    if (Math.abs((ui.peekOn ? 1 : 0) - ui.peek) > 1e-3) busy = true;
    ui.peek += ((ui.peekOn ? 1 : 0) - ui.peek) * k;
    if (ui.peek > 0.001) masks.forEach((m) => {
      m.strip.position.x += m.w * 1.08 * ui.peek;
      m.strip.position.y += 0.006 * Math.sin(Math.PI * Math.min(1, ui.peek * 1.2));
      m.tag.material.opacity *= 1 - ui.peek;
    });
    // Desk lamp.
    if (Math.abs((ui.lampOn ? 1 : 0) - ui.lamp) > 1e-3) busy = true;
    ui.lamp += ((ui.lampOn ? 1 : 0) - ui.lamp) * k;
    spot.intensity = 2.4 * lerp(0.1, 1, ui.lamp);
    bakeU.shadowAmt.value = ui.lamp; // with the lamp off, its baked shadows fade with it
    dustMat.opacity = 0.55 * ui.lamp;
    updateDust(time);
    updateBlobs(ui.lamp);
    return busy;
  }

  function pick(x, y) {
    ndc.set(x, y);
    ray.setFromCamera(ndc, camera);
    pickList.length = 0;
    for (const it of inspectables) if (it.obj.visible) pickList.push(it.obj);
    hits.length = 0;
    ray.intersectObjects(pickList, true, hits);
    for (const h of hits) {
      let o = h.object;
      while (o && o.userData.inspectId === undefined) o = o.parent;
      if (o) return o.userData.inspectId;
    }
    return -1;
  }

  function screenOf(id, out) {
    const it = inspectables[id];
    projV.copy(it.obj.position).project(camera);
    out.x = projV.x; out.y = projV.y; out.visible = it.obj.visible && projV.z < 1;
    return out;
  }

  function setQuality(level) {
    if (level !== 'low') return;
    maxRatio = 1;
    renderer.setPixelRatio(Math.min(devicePixelRatio || 1, maxRatio));

    dustCount = 24;
    dustGeo.setDrawRange(0, dustCount);
  }

  function dispose() {
    const textures = new Set();
    scene.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
      for (const m of [].concat(o.material || [])) {
        for (const v of Object.values(m)) if (v && v.isTexture) textures.add(v);
        m.dispose();
      }
    });
    textures.forEach((t) => t.dispose());
    [bgTex, beamTex, dustTex, blobTex].forEach((t) => t.dispose());
    envRT.dispose();
    renderer.dispose();
    renderer.forceContextLoss();
  }

  return {
    renderer, scene, camera, update, setSize, interact, pick, screenOf, setQuality, dispose,
    inspect: (id) => inspectables[id] && { id, kind: inspectables[id].kind, quote: inspectables[id].quote, badge: inspectables[id].badge, note: inspectables[id].note },
    setHover: (id) => { ui.hover = id; },
    setFocus: (id) => { ui.focus = id; },
    setPeek: (on) => { ui.peekOn = !!on; },
    setLamp: (on) => { ui.lampOn = !!on; },
    setView: (yaw, pitch) => { ui.yaw = yaw; ui.pitch = pitch; },
    render: () => renderer.render(scene, camera),
  };
}
