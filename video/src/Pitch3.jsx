// BriefReady pitch v3: real frame-stepped footage of the live site, camera moves, spotlights, drawn arrows, kinetic
// type, montages, sound effects and a music bed that ducks under the voice. Every cue is keyed to a spoken word
// (src/timings3.json, built by tools/timing3.mjs from the voice's word timestamps).
import { AbsoluteFill, Audio, Img, OffthreadVideo, Freeze, Sequence, staticFile, useCurrentFrame, interpolate, Easing, delayRender, continueRender } from 'remotion';
import { useEffect, useState } from 'react';
import T from './timings3.json';
import CL from './clips.json';

const C = { bg: '#f6f1e7', band: '#ede6d8', paper: '#fdfaf4', ink: '#191612', muted: '#52493d', faint: '#6b6153', line: '#d4c8b4', brass: '#8a5a12', gold: '#b8873a', walnut: '#3a2a1d', ok: '#1f702b', okBg: '#d4efd0', vague: '#8f5400', vagueBg: '#fbe5bd', miss: '#a3420f', missBg: '#f8dcc8', red: '#a8261b' };
const SERIF = 'Newsreader, Georgia, serif', SANS = 'Plex, system-ui, sans-serif', MONO = 'PlexMono, monospace';
const FPS = T.fps;
const EASE = Easing.bezier(0.22, 1, 0.36, 1);
const S = Object.fromEntries(T.scenes.map((s) => [s.id, s]));
const norm = (w) => w.toLowerCase().replace(/[^a-z0-9]/g, '');
const cue = (id, w, n = 0, off = 0) => {
  const hits = S[id].words.filter((x) => norm(x.w).startsWith(norm(w)));
  const hit = hits[n] ?? hits[0];
  if (!hit) throw new Error(`cue ${id}:${w}`);
  return hit.f + Math.round(off * FPS);
};
const sFrom = (id) => S[id].from;
const sEnd = (id) => S[id].from + S[id].frames;
const ramp = (f, a, b, from = 0, to = 1, ease = EASE) => interpolate(f, [a, b], [from, to], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: ease });

function useFonts() {
  const [h] = useState(() => delayRender('fonts'));
  useEffect(() => {
    const list = [
      ['Newsreader', 'newsreader-latin-opsz-normal', 'normal', '200 800'], ['Newsreader', 'newsreader-latin-opsz-italic', 'italic', '200 800'],
      ['Plex', 'ibm-plex-sans-latin-400-normal', 'normal', '400'], ['Plex', 'ibm-plex-sans-latin-500-normal', 'normal', '500'], ['Plex', 'ibm-plex-sans-latin-600-normal', 'normal', '600 700'],
      ['PlexMono', 'ibm-plex-mono-latin-500-normal', 'normal', '400 700'],
    ].map(([fam, file, style, weight]) => new FontFace(fam, `url(${staticFile(`fonts/${file}.woff2`)})`, { style, weight }));
    Promise.all(list.map((f) => f.load().then(() => document.fonts.add(f)))).then(() => continueRender(h));
  }, [h]);
}

// ------------------------------------------------------------------ building blocks
// A scene layer: enters with a quick push (scale + blur), leaves with a fade.
function Scene({ from, to, children, enter = 'push' }) {
  const f = useCurrentFrame();
  if (f < from - 1 || f > to + 1) return null;
  const i = ramp(f, from, from + 12), o = 1 - ramp(f, to - 8, to);
  const sc = enter === 'push' ? 1.06 - 0.06 * i : 1;
  return <AbsoluteFill style={{ opacity: Math.min(i, o), transform: `scale(${sc})`, filter: i < 1 ? `blur(${(1 - i) * 10}px)` : undefined }}>{children}</AbsoluteFill>;
}
// Clip from public/clips, frozen on its last frame when the scene outlasts it.
function Clip({ name, from, start = 0, rate = 1 }) {
  const f = useCurrentFrame();
  const len = Math.floor(((CL[name] - start) * FPS) / rate) - 2;
  const local = f - from;
  const v = <OffthreadVideo src={staticFile(`clips/${name}.mp4`)} startFrom={Math.round(start * FPS)} playbackRate={rate} muted style={{ width: 1920, height: 1080, display: 'block' }} />;
  return <Sequence from={from} layout="none">{local < len ? v : <Freeze frame={len}>{v}</Freeze>}</Sequence>;
}
// Camera over a 1920x1080 (or any) layer: keys [{f,x,y,z}] give the source point at frame centre and zoom.
function Cam({ keys, w = 1920, h = 1080, vw = 1920, vh = 1080, children }) {
  const f = useCurrentFrame();
  const k = [...keys].sort((a, b) => a.f - b.f);
  const pick = (p) => (k.length === 1 ? k[0][p] : interpolate(f, k.map((x) => x.f), k.map((x) => x[p]), { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.inOut(Easing.cubic) }));
  const z = pick('z'), cx = pick('x'), cy = pick('y');
  return <div style={{ position: 'absolute', left: vw / 2 - cx * z, top: vh / 2 - cy * z, width: w, height: h, transform: `scale(${z})`, transformOrigin: '0 0' }}>{children}</div>;
}
// Browser window that holds a 1920x1080 layer scaled into it.
const WIN = { x: 150, y: 70, w: 1620, h: 911 + 44 };
function Window({ children, f0, tilt = true }) {
  const f = useCurrentFrame();
  const t = ramp(f, f0, f0 + 18);
  const ry = tilt ? (1 - t) * 8 : 0;
  return (
    <div style={{ position: 'absolute', left: WIN.x, top: WIN.y, width: WIN.w, height: WIN.h, borderRadius: 18, overflow: 'hidden', background: C.paper, boxShadow: `0 40px 80px -40px rgba(60,40,15,.65), 0 0 0 1.5px ${C.line}`, transform: `perspective(2200px) rotateY(${ry}deg) translateY(${(1 - t) * 40}px) scale(${0.94 + 0.06 * t})` }}>
      <div style={{ height: 44, background: C.band, borderBottom: `1.5px solid ${C.line}`, display: 'flex', alignItems: 'center', gap: 9, padding: '0 18px' }}>
        {['#d98c6a', '#e3c06a', '#9bbf7a'].map((c) => <div key={c} style={{ width: 13, height: 13, borderRadius: 7, background: c }} />)}
        <div style={{ marginLeft: 18, width: 520, height: 26, borderRadius: 13, background: C.paper, border: `1.5px solid ${C.line}`, font: `500 15px ${MONO}`, color: C.faint, display: 'flex', alignItems: 'center', padding: '0 14px' }}>briefready-gamma.vercel.app</div>
      </div>
      <div style={{ position: 'absolute', left: 0, top: 44, width: 1920, height: 1080, transform: `scale(${WIN.w / 1920})`, transformOrigin: '0 0', overflow: 'hidden' }}>{children}</div>
    </div>
  );
}
function Box({ x, y, w, h, show, hide = 1e9, color = C.brass, dim = true, sw = 5, r = 14 }) {
  const f = useCurrentFrame();
  const t = Math.min(ramp(f, show, show + 10), 1 - ramp(f, hide - 8, hide));
  if (t <= 0) return null;
  const pad = 14 * (1 - t);
  return (
    <>
      {dim && <div style={{ position: 'absolute', left: x - 4000, top: y - 4000, width: w + 8000, height: h + 8000, border: '4000px solid rgba(24,18,12,0.32)', opacity: t, borderRadius: 4000 + r, boxSizing: 'border-box' }} />}
      <div style={{ position: 'absolute', left: x - 8 - pad, top: y - 8 - pad, width: w + 16 + 2 * pad, height: h + 16 + 2 * pad, border: `${sw}px solid ${color}`, borderRadius: r, opacity: t, boxShadow: `0 0 0 ${4 + 8 * (1 - t)}px ${color}2e, 0 0 30px ${color}44` }} />
    </>
  );
}
function Arrow({ x1, y1, x2, y2, show, hide = 1e9, color = C.brass, bend = 0.25, sw = 6 }) {
  const f = useCurrentFrame();
  const draw = ramp(f, show, show + 14), o = 1 - ramp(f, hide - 8, hide);
  if (draw <= 0 || o <= 0) return null;
  const mx = (x1 + x2) / 2 - (y2 - y1) * bend, my = (y1 + y2) / 2 + (x2 - x1) * bend;
  const len = Math.hypot(x2 - x1, y2 - y1) * 1.3;
  const ang = Math.atan2(y2 - my, x2 - mx), a = 0.5, L = 26;
  const head = `M ${x2 - L * Math.cos(ang - a)} ${y2 - L * Math.sin(ang - a)} L ${x2} ${y2} L ${x2 - L * Math.cos(ang + a)} ${y2 - L * Math.sin(ang + a)}`;
  return (
    <svg style={{ position: 'absolute', left: 0, top: 0, overflow: 'visible', opacity: o }} width={1} height={1}>
      <g fill="none" stroke={color} strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round">
        <path d={`M ${x1} ${y1} Q ${mx} ${my} ${x2} ${y2}`} strokeDasharray={len} strokeDashoffset={len * (1 - draw)} />
        {draw > 0.85 && <path d={head} />}
      </g>
    </svg>
  );
}
function Pill({ children, tone = 'brass', x, y, show, hide = 1e9, size = 34, icon }) {
  const f = useCurrentFrame();
  const t = Math.min(ramp(f, show, show + 12, 0, 1, Easing.out(Easing.back(1.8))), 1 - ramp(f, hide - 8, hide));
  if (t <= 0) return null;
  const bg = { ok: C.okBg, vague: C.vagueBg, miss: C.missBg, brass: '#f3e3c3', ink: C.ink, red: '#f6d5cf', paper: C.paper }[tone];
  const fg = { ok: C.ok, vague: C.vague, miss: C.miss, brass: C.brass, ink: C.paper, red: C.red, paper: C.ink }[tone];
  return <div style={{ position: 'absolute', left: x, top: y, opacity: Math.min(1, t), transform: `scale(${Math.max(0, t)})`, transformOrigin: '0 50%', background: bg, color: fg, font: `600 ${size}px ${SANS}`, padding: `${size * 0.3}px ${size * 0.62}px`, borderRadius: 999, boxShadow: '0 16px 34px -16px rgba(60,40,15,.65)', whiteSpace: 'nowrap', zIndex: 5, display: 'flex', alignItems: 'center', gap: 12 }}>{icon}{children}</div>;
}
// Kinetic title: words rise in one by one.
function Words({ text, x, y, w, show, hide = 1e9, size = 96, color = C.ink, align = 'left', italic, stagger = 3, accent = [] }) {
  const f = useCurrentFrame();
  const o = 1 - ramp(f, hide - 10, hide);
  if (f < show || o <= 0) return null;
  return (
    <div style={{ position: 'absolute', left: x, top: y, width: w, textAlign: align, font: `${italic ? 'italic ' : ''}400 ${size}px/1.06 ${SERIF}`, color, letterSpacing: '-0.015em', opacity: o }}>
      {text.split(' ').map((wd, i) => { const t = ramp(f, show + i * stagger, show + i * stagger + 14); return <span key={i} style={{ display: 'inline-block', opacity: t, transform: `translateY(${(1 - t) * 0.5}em)`, marginRight: '0.24em', color: accent.includes(i) ? C.brass : undefined }}>{wd}</span>; })}
    </div>
  );
}
function Kicker({ children, x, y, show, hide = 1e9, color = C.brass, align = 'left', w, size = 24 }) {
  const f = useCurrentFrame();
  const t = Math.min(ramp(f, show, show + 12), 1 - ramp(f, hide - 8, hide));
  if (t <= 0) return null;
  return <div style={{ position: 'absolute', left: x, top: y, width: w, textAlign: align, opacity: t, font: `500 ${size}px ${MONO}`, letterSpacing: '.18em', textTransform: 'uppercase', color }}>{children}</div>;
}
function Bubble({ text, x, y, w = 1000, size = 50, show, revealEnd, hide = 1e9, who = 'Client', marks = [], tone = 'in' }) {
  const f = useCurrentFrame();
  const t = Math.min(ramp(f, show, show + 12, 0, 1, Easing.out(Easing.back(1.4))), 1 - ramp(f, hide - 10, hide));
  if (t <= 0) return null;
  const n = Math.round(ramp(f, show + 4, revealEnd, 0, text.length, Easing.linear));
  let parts = [text.slice(0, n)];
  for (const m of marks) parts = parts.flatMap((p) => (typeof p !== 'string' ? [p] : p.split(new RegExp(`(${m.text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})`)).map((s, i) => (i % 2 ? { s, m } : s))));
  return (
    <div style={{ position: 'absolute', left: x, top: y, width: w, opacity: Math.min(1, t), transform: `scale(${0.9 + 0.1 * t})`, transformOrigin: '0 100%' }}>
      <div style={{ font: `500 20px ${MONO}`, letterSpacing: '.14em', color: C.brass, marginBottom: 12, textTransform: 'uppercase' }}>{who}</div>
      <div style={{ background: tone === 'in' ? '#e7f4dc' : C.paper, border: `2px solid ${tone === 'in' ? '#c8dfb4' : C.line}`, borderRadius: '28px 28px 28px 8px', padding: '26px 36px', font: `400 ${size}px/1.34 ${SANS}`, color: C.ink, boxShadow: '0 26px 50px -30px rgba(40,60,20,.55)' }}>
        {parts.map((p, i) => (typeof p === 'string' ? <span key={i}>{p}</span> : (() => { const k = ramp(f, p.m.at, p.m.at + 10); return <span key={i} style={{ background: `linear-gradient(transparent 55%, ${p.m.color} 55%)`, backgroundSize: `${k * 100}% 100%`, backgroundRepeat: 'no-repeat' }}>{p.s}</span>; })()))}
        <span style={{ opacity: n < text.length && Math.floor(f / 8) % 2 ? 1 : 0, color: C.brass }}>|</span>
      </div>
    </div>
  );
}
function Cursor({ x, y, show, hide, clickAt, fromX, fromY }) {
  const f = useCurrentFrame();
  const t = Math.min(ramp(f, show, show + 8), 1 - ramp(f, hide - 6, hide));
  if (t <= 0) return null;
  const mv = ramp(f, show, (clickAt ?? show + 20) - 2);
  const cx = fromX != null ? interpolate(mv, [0, 1], [fromX, x]) : x, cy = fromY != null ? interpolate(mv, [0, 1], [fromY, y]) : y;
  const press = clickAt ? 1 - 0.2 * Math.sin(Math.PI * ramp(f, clickAt, clickAt + 8, 0, 1, Easing.linear)) : 1;
  const ring = clickAt ? ramp(f, clickAt, clickAt + 18) : 0;
  return (
    <div style={{ position: 'absolute', left: cx, top: cy, opacity: t, zIndex: 9 }}>
      {ring > 0 && ring < 1 && <div style={{ position: 'absolute', left: -50 * ring, top: -50 * ring, width: 100 * ring, height: 100 * ring, borderRadius: '50%', border: `5px solid ${C.gold}`, opacity: 1 - ring }} />}
      <svg width="50" height="60" viewBox="0 0 23 28" style={{ transform: `scale(${press})`, transformOrigin: '0 0', filter: 'drop-shadow(0 4px 6px rgba(0,0,0,.35))' }}><path d="M2 1 L2 22 L7.5 17 L11 26 L14.5 24.5 L11 16 L18.5 16 Z" fill={C.ink} stroke="#fff" strokeWidth="1.6" strokeLinejoin="round" /></svg>
    </div>
  );
}
function Shot({ src, w, h }) { return <Img src={staticFile(`shots/${src}`)} style={{ position: 'absolute', left: 0, top: 0, width: w, height: h }} />; }
// Full-bleed footage with a slow push and a soft vignette.
function Bleed({ name, from, to, start, rate = 1, z0 = 1.02, z1 = 1.1, cx = 960, cy = 540, dark = 0 }) {
  const f = useCurrentFrame();
  const z = interpolate(f, [from, to], [z0, z1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  return (
    <AbsoluteFill style={{ overflow: 'hidden', background: '#1c140d' }}>
      <div style={{ position: 'absolute', left: 0, top: 0, width: 1920, height: 1080, transform: `scale(${z})`, transformOrigin: `${cx}px ${cy}px` }}><Clip name={name} from={from} start={start} rate={rate} /></div>
      <AbsoluteFill style={{ background: `radial-gradient(ellipse at center, transparent 50%, rgba(20,12,6,${0.45 + dark}) 100%)` }} />
      {dark > 0 && <AbsoluteFill style={{ background: `rgba(20,12,6,${dark})` }} />}
    </AbsoluteFill>
  );
}

// ------------------------------------------------------------------ captions
function Captions() {
  const f = useCurrentFrame();
  for (const s of T.scenes) {
    if (f < s.voiceFrom - 2 || f > s.voiceFrom + s.voiceFrames) continue;
    const groups = []; let g = [];
    for (const w of s.words) { g.push(w); if (g.length >= 7 || (/[.?!:,]$/.test(w.w) && g.length >= 3)) { groups.push(g); g = []; } }
    if (g.length) groups.push(g);
    const cur = groups.find((gr, i) => f < (groups[i + 1]?.[0].f ?? 1e9)) ?? groups.at(-1);
    if (!cur || f < cur[0].f - 3) return null;
    return (
      <div style={{ position: 'absolute', left: 0, right: 0, bottom: 40, display: 'flex', justifyContent: 'center', zIndex: 30 }}>
        <div style={{ background: 'rgba(22,17,12,.86)', padding: '12px 30px', borderRadius: 16, font: `600 40px/1.25 ${SANS}`, color: '#fbf6ec', maxWidth: 1650, textAlign: 'center', boxShadow: '0 10px 30px -10px rgba(0,0,0,.5)' }}>
          {cur.map((w, i) => <span key={i} style={{ color: f >= w.f ? (f < w.e + 4 ? '#f0c06a' : '#fbf6ec') : 'rgba(251,246,236,.42)' }}>{w.w.replace(/^Brief$/, 'Brief').replace(/^U$/, 'U').replace(/^IDs/, 'IDs')}{i < cur.length - 1 ? ' ' : ''}</span>)}
        </div>
      </div>
    );
  }
  return null;
}

// ------------------------------------------------------------------ scenes
function Hook() {
  const f = useCurrentFrame();
  const a = sFrom('hook'), hi = cue('hook', 'Hi'), how = cue('hook', 'how'), who = cue('hook', 'Who'), wh = cue('hook', 'what'), gu = cue('hook', 'Guess');
  return (
    <>
      <Scene from={a} to={hi + 4} enter="none"><Bleed name="story" from={a} to={hi + 4} start={8.6} rate={0.9} z0={1.0} z1={1.12} cx={1500} cy={420} /></Scene>
      <Scene from={hi} to={gu + 4}>
        <Kicker x={0} w={1920} align="center" y={120} show={hi}>Every freelancer knows this message</Kicker>
        <Bubble who="Sweet Crumbs Bakery · WhatsApp" text="Hi! Need a modern website ASAP. 3-4 pages. Budget around 40k." x={360} y={200} w={1200} size={60} show={hi} revealEnd={how - 8}
          marks={[{ text: '3-4 pages', at: how, color: C.vagueBg }, { text: 'ASAP', at: wh, color: C.vagueBg }, { text: 'modern', at: wh + 6, color: C.vagueBg }]} />
        {[['How many pages, exactly?', 180, 640, how, -2], ['Who writes the content?', 1060, 620, who, 2], ['What does ASAP really mean?', 520, 780, wh, -1]].map(([q, x, y, s, r]) => { const t = ramp(f, s, s + 12, 0, 1, Easing.out(Easing.back(1.6))); return <div key={q} style={{ position: 'absolute', left: x, top: y, opacity: Math.min(1, t), transform: `scale(${t}) rotate(${r}deg)`, font: `italic 400 62px ${SERIF}`, color: C.walnut }}>{q}</div>; })}
      </Scene>
      <Scene from={gu} to={sEnd('hook')}>
        <Words text="Guess wrong, and you get" x={0} w={1920} y={260} align="center" size={100} show={gu} />
        {[['disputes', 'Disputes'], ['unpaid', 'Unpaid work'], ['missed', 'Missed deadlines']].map(([k, w], i) => { const s = cue('hook', k); const t = ramp(f, s, s + 10); const shake = Math.sin((f - s) * 1.9) * 9 * (1 - ramp(f, s, s + 16)); return <div key={w} style={{ position: 'absolute', left: 210 + i * 520, width: 460, top: 500, textAlign: 'center', opacity: t, transform: `translateX(${shake}px) scale(${0.6 + 0.4 * t})`, font: `600 60px ${SANS}`, color: C.red, borderBottom: `7px solid ${C.red}`, paddingBottom: 10 }}>{w}</div>; })}
      </Scene>
    </>
  );
}
function Intro() {
  const f = useCurrentFrame();
  const a = sFrom('intro'), tu = cue('intro', 'turns');
  const t = ramp(f, a, a + 16, 0, 1, Easing.out(Easing.back(1.3)));
  return (
    <>
      <Scene from={a} to={tu + 6} enter="none">
        <AbsoluteFill style={{ background: 'linear-gradient(160deg, #2a1d14, #4a3322 60%, #3a2a1d)' }} />
        <div style={{ position: 'absolute', left: 0, width: 1920, top: 380, textAlign: 'center', font: `400 200px/1 ${SERIF}`, color: '#f3e6cf', transform: `scale(${0.7 + 0.3 * t})`, opacity: Math.min(1, t * 1.4), letterSpacing: '-0.02em' }}>BriefReady</div>
        <div style={{ position: 'absolute', left: 860, width: 200, top: 620, height: 4, background: C.gold, transform: `scaleX(${ramp(f, a + 10, a + 30)})` }} />
      </Scene>
      <Scene from={tu} to={sEnd('intro')}>
        <Window f0={tu}><Clip name="hero" from={tu} /></Window>
        <Pill x={1280} y={30} show={cue('intro', 'without')} tone="ink" size={30}>Never guesses for you</Pill>
      </Scene>
    </>
  );
}
function Input() {
  const a = sFrom('input'), pa = cue('input', 'Paste'), pd = cue('input', 'PDF'), di = cue('input', 'Dictate'), gm = cue('input', 'Gmail');
  const chips = [['PDF', pd], ['Word', cue('input', 'Word')], ['Screenshot', cue('input', 'screenshot')], ['Voice note', cue('input', 'voice')]];
  return (
    <Scene from={a} to={sEnd('input')}>
      <Window f0={a} tilt={false}>
        <Cam keys={[{ f: a, x: 960, y: 540, z: 1 }, { f: pa, x: 1250, y: 440, z: 1.55 }, { f: pd - 6, x: 1250, y: 440, z: 1.55 }, { f: pd + 8, x: 1250, y: 800, z: 1.45 }, { f: gm - 6, x: 1250, y: 800, z: 1.45 }, { f: gm + 8, x: 1170, y: 700, z: 1.6 }]}>
          <Clip name="type" from={a} />
          <Box x={973} y={351} w={557} h={167} show={pa} hide={pd} dim={false} />
          <Box x={973} y={740} w={557} h={98} show={pd} hide={di} />
          <Box x={973} y={856} w={196} h={34} show={di} hide={gm} />
          <Box x={973} y={686} w={390} h={40} show={gm} />
          <Arrow x1={880} y1={600} x2={1060} y2={690} show={gm + 2} />
        </Cam>
      </Window>
      {chips.map(([c, s], i) => <Pill key={c} x={1460} y={260 + i * 92} show={s} tone="paper" size={32}>{c}</Pill>)}
    </Scene>
  );
}
function Privacy() {
  const a = sFrom('privacy'), ph = cue('privacy', 'phone'), pr = cue('privacy', 'preview');
  return (
    <>
      <Scene from={a} to={pr + 4} enter="none">
        <Bleed name="story" from={a} to={pr + 4} start={13.4} rate={0.45} z0={1.04} z1={1.16} cx={1250} cy={480} />
        <Pill x={120} y={820} show={ph} tone="paper" size={36}>Phone, Aadhaar, PAN, UPI, bank: masked</Pill>
      </Scene>
      <Scene from={pr} to={sEnd('privacy')}>
        <Window f0={pr} tilt={false}>
          <Cam keys={[{ f: pr, x: 960, y: 540, z: 1 }, { f: pr + 22, x: 1000, y: 480, z: 1.6 }]}>
            <Clip name="mask" from={pr} />
            <Box x={1138} y={503} w={72} h={24} show={pr + 22} dim={false} color={C.ok} sw={4} r={8} />
          </Cam>
        </Window>
        <Pill x={1340} y={30} show={pr + 22} tone="ok" size={30}>Preview what is sent</Pill>
      </Scene>
    </>
  );
}
function Review() {
  const a = sFrom('review'), hit = cue('review', 'review');
  return (
    <Scene from={a} to={sEnd('review')}>
      <Window f0={a - 10} tilt={false}>
        <Cam keys={[{ f: a, x: 960, y: 420, z: 1.0 }, { f: sEnd('review'), x: 760, y: 420, z: 1.45 }]}>
          <Clip name="review" from={a} start={3.2} rate={1.6} />
        </Cam>
      </Window>
      <Cursor x={WIN.x + 900} y={WIN.y + 560} fromX={WIN.x + 1300} fromY={WIN.y + 800} show={a - 2} hide={hit + 12} clickAt={hit} />
    </Scene>
  );
}
function Stage1() {
  const a = sFrom('stage1'), co = cue('stage1', 'Confirmed'), un = cue('stage1', 'Unclear'), mi = cue('stage1', 'Missing'), wr = cue('stage1', 'writes');
  return (
    <Scene from={a} to={sEnd('stage1')}>
      <Window f0={a} tilt={false}>
        <Scene from={a} to={co + 4} enter="none"><Clip name="stage1" from={a} rate={0.9} /></Scene>
        <Scene from={co} to={mi + 4}>
          <Cam keys={[{ f: co, x: 814, y: 280, z: 1.2 }, { f: un - 4, x: 814, y: 300, z: 1.2 }, { f: un + 12, x: 700, y: 690, z: 1.35 }]} w={1628} h={960}>
            <Shot src="c-list.png" w={1628} h={960} />
            <Box x={90} y={105} w={1230} h={315} color={C.ok} show={co + 2} hide={un} />
            <Box x={90} y={615} w={420} h={120} color={C.vague} show={un + 4} />
          </Cam>
        </Scene>
        <Scene from={mi} to={sEnd('stage1')}>
          <Cam keys={[{ f: mi, x: 700, y: 760, z: 1.15 }, { f: wr, x: 640, y: 780, z: 1.45 }]} w={1620} h={1100}>
            <Shot src="c-gaps.png" w={1620} h={1100} />
            <Box x={85} y={660} w={820} h={58} color={C.miss} show={mi + 4} hide={wr} />
            <Box x={120} y={748} w={810} h={58} color={C.miss} show={wr} />
          </Cam>
        </Scene>
      </Window>
      <Kicker x={WIN.x} y={22} show={a} size={22}>Stage 1 · Understood</Kicker>
      <Pill tone="ok" x={1560} y={160} show={co} size={40}>Confirmed</Pill>
      <Pill tone="vague" x={1560} y={250} show={un} size={40}>Unclear</Pill>
      <Pill tone="miss" x={1560} y={340} show={mi} size={40}>Missing</Pill>
    </Scene>
  );
}
function Trust() {
  const f = useCurrentFrame();
  const a = sFrom('trust'), code = cue('trust', 'code'), no = cue('trust', 'No');
  const link = ramp(f, code + 6, code + 26), bad = ramp(f, no, no + 12);
  return (
    <Scene from={a} to={sEnd('trust')}>
      <Words text="The AI suggests. Only code confirms." x={140} y={110} w={1640} size={100} show={a + 2} accent={[3, 4, 5]} />
      <div style={{ position: 'absolute', left: 140, top: 340, width: 780, background: '#e7f4dc', border: '2px solid #c8dfb4', borderRadius: 24, padding: '28px 34px', font: `400 38px/1.45 ${SANS}`, color: C.ink, opacity: ramp(f, a + 14, a + 26) }}>
        <div style={{ font: `500 18px ${MONO}`, letterSpacing: '.14em', color: C.brass, marginBottom: 8 }}>ORIGINAL MESSAGE</div>
        Need a modern website ASAP, 3-4 pages. <span style={{ background: `rgba(31,112,43,${0.25 * link})`, outline: link > 0.5 ? `3px solid ${C.ok}` : 'none', borderRadius: 6 }}>Budget around 40k.</span> My nephew will send the photos.
      </div>
      <div style={{ position: 'absolute', left: 1040, top: 370, width: 760, opacity: ramp(f, code - 6, code + 6) }}>
        <div style={{ background: C.paper, border: `2px solid ${link > 0.9 ? C.ok : C.line}`, borderRadius: 20, padding: '24px 30px', font: `500 36px ${SANS}`, color: C.ink, display: 'flex', alignItems: 'center', gap: 18 }}>
          <span style={{ width: 24, height: 24, borderRadius: 12, background: C.ok }} />Budget around 40k
          <span style={{ marginLeft: 'auto', font: `600 26px ${SANS}`, color: C.ok, opacity: link }}>Quote found</span>
        </div>
        <div style={{ marginTop: 28, background: C.paper, border: `2px solid ${f > no + 14 ? C.red : C.line}`, borderRadius: 20, padding: '24px 30px', font: `500 36px ${SANS}`, color: C.ink, display: 'flex', alignItems: 'center', gap: 18, opacity: bad, transform: `translateX(${f > no + 14 && f < no + 26 ? Math.sin(f * 2) * 8 : 0}px)` }}>
          <span style={{ width: 24, height: 24, borderRadius: 12, background: f > no + 14 ? C.vague : C.ok }} /><span style={{ textDecoration: f > no + 14 ? `line-through 4px ${C.red}` : 'none' }}>Delivery in 2 days</span>
          <span style={{ marginLeft: 'auto', font: `600 26px ${SANS}`, color: C.red }}>{f > no + 14 ? 'No quote' : ''}</span>
        </div>
      </div>
      <svg style={{ position: 'absolute', left: 0, top: 0 }} width={1920} height={1080}><path d="M 860 480 C 950 480, 960 420, 1040 420" fill="none" stroke={C.ok} strokeWidth={6} strokeDasharray={260} strokeDashoffset={260 * (1 - link)} strokeLinecap="round" /></svg>
      <Kicker x={140} y={760} w={1640} show={no + 18}>A point the client never wrote is never confirmed</Kicker>
    </Scene>
  );
}
// Four quick panels.
function Extras() {
  const f = useCurrentFrame();
  const a = sFrom('extras'), co = cue('extras', 'contradictions'), sc = cue('extras', 'scores'), ri = cue('extras', 'risky'), di = cue('extras', 'Diwali');
  const panel = (from, to, title, body) => <Scene from={from} to={to}>{body}<Kicker x={WIN.x} y={24} show={from} size={24}>{title}</Kicker></Scene>;
  return (
    <>
      {panel(a, sc + 4, 'Contradictions stay open', <><Bleed name="story" from={a} to={sc + 4} start={17.4} rate={0.6} z0={1.05} z1={1.15} cx={1300} cy={420} /></>)}
      {panel(sc, ri + 4, 'Readiness score', <Window f0={sc} tilt={false}><Cam keys={[{ f: sc, x: 1360, y: 470, z: 1.5 }, { f: ri, x: 1360, y: 440, z: 2.1 }]}><Freeze frame={20}><OffthreadVideo src={staticFile('clips/stage1.mp4')} muted style={{ width: 1920, height: 1080 }} /></Freeze></Cam></Window>)}
      {panel(ri, di + 4, 'Risky terms, with a polite reply', (
        <>
          <Bubble who="Client" text="Unlimited revisions, of course. Payment after launch." x={220} y={220} w={1100} size={50} show={ri} revealEnd={ri + 24} marks={[{ text: 'Unlimited revisions', at: ri + 26, color: C.missBg }, { text: 'Payment after launch', at: ri + 34, color: C.missBg }]} />
          {(() => { const t = ramp(f, ri + 34, ri + 46, 0, 1, Easing.out(Easing.back(1.4))); return <div style={{ position: 'absolute', left: 700, top: 560, width: 1000, opacity: Math.min(1, t), transform: `scale(${t})`, transformOrigin: '0 0', background: C.paper, border: `2px solid ${C.gold}`, borderRadius: 22, padding: '24px 30px', font: `400 34px/1.45 ${SANS}`, color: C.ink }}><div style={{ font: `500 18px ${MONO}`, letterSpacing: '.14em', color: C.brass, marginBottom: 8 }}>SUGGESTED REPLY (EXAMPLE)</div>Happy to include two rounds of revisions, and to split payment by milestone.</div>; })()}
        </>
      ))}
      {panel(di, sEnd('extras'), 'Festival dates become questions', (
        <Window f0={di} tilt={false}>
          <Cam keys={[{ f: di, x: 810, y: 330, z: 1.05 }, { f: sEnd('extras'), x: 810, y: 330, z: 1.2 }]} w={1620} h={800}>
            <AbsoluteFill style={{ background: C.bg }} />
            <Shot src="c-dates.png" w={1620} h={800} />
            <Box x={50} y={285} w={215} h={50} show={di + 2} dim={false} />
            <Arrow x1={300} y1={300} x2={1100} y2={300} bend={-0.12} show={di + 8} />
            <Box x={1120} y={290} w={435} h={44} color={C.ok} show={di + 18} dim={false} />
          </Cam>
        </Window>
      ))}
    </>
  );
}
function Stage2() {
  const f = useCurrentFrame();
  const a = sFrom('stage2'), im = cue('stage2', 'important'), em = cue('stage2', 'email'), li = cue('stage2', 'link');
  return (
    <Scene from={a} to={sEnd('stage2')}>
      <Scene from={a} to={li + 4} enter="none">
        <Window f0={a} tilt={false}><Clip name="stage2" from={a} start={0} rate={0.85} /></Window>
        <Kicker x={WIN.x} y={22} show={a} size={22}>Stage 2 · Clarify</Kicker>
        <Pill x={1450} y={210} show={im} tone="brass" size={32}>Most important first</Pill>
        <Pill x={1450} y={300} show={em} tone="paper" size={32}>Email</Pill>
        <Pill x={1610} y={300} show={em + 8} tone="ok" size={32}>WhatsApp</Pill>
      </Scene>
      <Scene from={li} to={sEnd('stage2')}>
        <Words text="A client answer link." x={140} y={260} w={900} size={92} show={li} />
        <Kicker x={140} y={500} w={800} show={li + 20}>No account needed · you approve every answer</Kicker>
        {(() => { const t = ramp(f, li, li + 16, 0, 1, Easing.out(Easing.back(1.2))); return (
          <div style={{ position: 'absolute', left: 1180, top: 90, width: 440, height: 880, borderRadius: 64, background: C.walnut, padding: 16, opacity: Math.min(1, t), transform: `translateY(${(1 - t) * 80}px) rotate(${(1 - t) * 6}deg)` }}>
            <div style={{ width: '100%', height: '100%', borderRadius: 50, background: C.bg, padding: '64px 28px', boxSizing: 'border-box' }}>
              <div style={{ font: `400 36px/1.1 ${SERIF}`, color: C.ink, marginBottom: 24 }}>Sweet Crumbs: 3 quick questions</div>
              {[['Which payment provider?', 'Razorpay'], ['Who writes the text?', 'My sister'], ['Launch date?', '20 October']].map(([q, ans], i) => { const s = ramp(f, li + 10 + i * 8, li + 18 + i * 8); const typed = ans.slice(0, Math.round(ramp(f, li + 26 + i * 14, li + 40 + i * 14, 0, ans.length, Easing.linear))); return <div key={q} style={{ background: C.paper, border: `1.5px solid ${C.line}`, borderRadius: 16, padding: '14px 16px', marginBottom: 14, opacity: s }}><div style={{ font: `600 23px ${SANS}`, color: C.ink }}>{q}</div><div style={{ marginTop: 8, height: 38, borderRadius: 8, border: `1.5px solid ${C.line}`, font: `400 23px/38px ${SANS}`, padding: '0 10px', color: C.ok }}>{typed}</div></div>; })}
              <div style={{ marginTop: 18, background: C.ink, color: C.paper, font: `600 25px ${SANS}`, textAlign: 'center', padding: '16px 0', borderRadius: 14, transform: `scale(${1 - 0.05 * Math.sin(Math.PI * ramp(f, li + 80, li + 88, 0, 1, Easing.linear))})` }}>Send answers</div>
            </div>
          </div>); })()}
      </Scene>
    </Scene>
  );
}
const TRADES = ['Bakery', 'Tailor', 'Caterer', 'Decorator', 'Carpenter', 'Garage', 'Installer', 'Photographer', 'Printing', 'Gifting', 'Movers', 'Salon'];
function Vendor() {
  const f = useCurrentFrame();
  const a = sFrom('vendor'), tw = cue('vendor', 'twelve'), as = cue('vendor', 'asks'), un = cue('vendor', 'units'), hg = cue('vendor', 'Hinglish'), sl = cue('vendor', 'slip');
  return (
    <>
      <Scene from={a} to={as + 4}>
        <Kicker x={0} w={1920} align="center" y={170} show={a} size={28}>Improvement 3</Kicker>
        <Words text="Offline Vendor Mode" x={0} w={1920} y={220} align="center" size={140} show={a + 4} />
        {TRADES.map((t, i) => { const s = tw - 6 + i * 2; const k = ramp(f, s, s + 12, 0, 1, Easing.out(Easing.back(2))); const big = i < 3; return <div key={t} style={{ position: 'absolute', left: 230 + (i % 6) * 250, top: 520 + Math.floor(i / 6) * 120, opacity: Math.min(1, k), transform: `scale(${k})`, background: big ? C.gold : '#f3e3c3', color: big ? '#fff' : C.brass, font: `600 36px ${SANS}`, padding: '16px 30px', borderRadius: 999 }}>{t}</div>; })}
      </Scene>
      <Scene from={as} to={sEnd('vendor')}>
        <Window f0={as} tilt={false}>
          <Cam w={1620} h={1165} keys={[{ f: as, x: 700, y: 360, z: 1.35 }, { f: as + 30, x: 800, y: 620, z: 1.15 }, { f: hg - 6, x: 800, y: 620, z: 1.15 }, { f: hg + 10, x: 620, y: 1000, z: 1.4 }, { f: sl, x: 760, y: 1000, z: 1.4 }]}>
            <AbsoluteFill style={{ background: C.bg }} />
            <Shot src="trade.png" w={1620} h={1165} />
            <Box x={52} y={280} w={404} h={64} color={C.ok} show={as} hide={as + 30} />
            <Box x={52} y={520} w={1503} h={50} show={as + 26} hide={hg} dim={false} color={C.miss} />
            <Box x={52} y={600} w={1503} h={50} show={as + 32} hide={hg} dim={false} color={C.miss} />
            <Box x={52} y={680} w={1503} h={50} show={as + 38} hide={hg} dim={false} color={C.miss} />
            <Box x={52} y={925} w={1495} h={88} show={un} hide={hg} dim={false} />
            <Box x={449} y={1055} w={242} h={58} show={hg} hide={sl} />
            <Box x={707} y={1055} w={230} h={58} show={sl} color={C.ok} />
          </Cam>
        </Window>
        <Pill x={1380} y={24} show={as} hide={hg} tone="miss">What sets the price</Pill>
        <Pill x={1460} y={24} show={hg} hide={sl} tone="brass">English or Hinglish</Pill>
        <Pill x={1500} y={24} show={sl} tone="ok">Order slip</Pill>
      </Scene>
    </>
  );
}
function Replies() {
  const f = useCurrentFrame();
  const a = sFrom('replies'), ea = cue('replies', 'Earlier'), no = cue('replies', 'Now'), bo = cue('replies', 'both'), ta = cue('replies', 'tags'), wa = cue('replies', 'waits'), th = cue('replies', 'thirteen');
  const count = Math.round(ramp(f, th, th + 24, 0, 13, Easing.out(Easing.cubic)));
  return (
    <>
      <Scene from={a} to={bo + 4}>
        <Kicker x={140} y={90} show={a}>When the client replies</Kicker>
        <Bubble who="First message" text="3-4 pages: home, menu, about, contact." x={140} y={170} w={900} size={48} show={a + 6} revealEnd={a + 30} tone="out" marks={[{ text: '3-4 pages', at: ea, color: '#f6c9c0' }]} />
        <Bubble who="Client reply" text="Thanks! Razorpay please. And yes, so the 6 pages." x={760} y={480} w={1020} size={48} show={a + 30} revealEnd={ea} marks={[{ text: 'so the 6 pages', at: no, color: '#f6c9c0' }]} />
        <svg style={{ position: 'absolute', left: 0, top: 0 }} width={1920} height={1080}><path d="M 560 340 C 560 520, 700 660, 980 690" fill="none" stroke={C.red} strokeWidth={7} strokeDasharray={640} strokeDashoffset={640 * (1 - ramp(f, no + 4, no + 20))} strokeLinecap="round" /></svg>
        <Pill x={240} y={600} show={no + 16} tone="red" size={40}>Conflict</Pill>
      </Scene>
      <Scene from={bo} to={sEnd('replies')}>
        <Window f0={bo} tilt={false}>
          <Cam w={1620} h={820} keys={[{ f: bo, x: 810, y: 350, z: 1.15 }, { f: ta - 4, x: 810, y: 350, z: 1.15 }, { f: ta + 8, x: 700, y: 140, z: 1.6 }, { f: wa - 4, x: 700, y: 140, z: 1.6 }, { f: wa + 8, x: 600, y: 620, z: 1.4 }]}>
            <AbsoluteFill style={{ background: C.bg }} />
            <Shot src="c-reply.png" w={1620} h={820} />
            <Box x={127} y={288} w={650} h={118} color={C.red} show={bo + 2} hide={ta} dim={false} />
            <Box x={843} y={288} w={650} h={118} color={C.ok} show={bo + 10} hide={ta} dim={false} />
            <Box x={744} y={116} w={197} h={42} show={ta} hide={wa} />
            <Box x={127} y={640} w={794} h={64} show={wa} />
          </Cam>
        </Window>
        {(() => { const t = ramp(f, th, th + 14, 0, 1, Easing.out(Easing.back(1.4))); if (t <= 0) return null; return (
          <div style={{ position: 'absolute', left: 1330, top: 560, width: 500, height: 320, background: C.walnut, borderRadius: 28, color: '#f3e6cf', opacity: Math.min(1, t), transform: `scale(${t})`, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', boxShadow: '0 30px 60px -30px rgba(0,0,0,.6)' }}>
            <div style={{ font: `400 140px/1 ${SERIF}` }}>{count}<span style={{ fontSize: 70, color: '#d9b77a' }}> / 15</span></div>
            <div style={{ font: `500 20px ${MONO}`, letterSpacing: '.12em', color: '#d9b77a', marginTop: 14, textTransform: 'uppercase' }}>conflicts caught · test set</div>
          </div>); })()}
      </Scene>
    </>
  );
}
function Brief() {
  const a = sFrom('brief'), tb = cue('brief', 'to'), ed = cue('brief', 'Edit'), pd = cue('brief', 'PDF'), pa = cue('brief', 'passcode'), bp = cue('brief', 'build');
  return (
    <Scene from={a} to={sEnd('brief')}>
      <Window f0={a} tilt={false}>
        <Cam keys={[{ f: a, x: 960, y: 540, z: 1.0 }, { f: tb, x: 760, y: 470, z: 1.25 }, { f: bp - 10, x: 760, y: 520, z: 1.15 }, { f: bp + 10, x: 760, y: 620, z: 1.3 }]}>
          <Clip name="stage4" from={a} rate={0.95} />
        </Cam>
      </Window>
      <Kicker x={WIN.x} y={22} show={a} size={22}>Stage 4 · Final brief</Kicker>
      <Pill x={1440} y={180} show={tb} tone="vague" size={32}>TO BE CONFIRMED</Pill>
      <Pill x={1440} y={270} show={ed} tone="paper" size={32}>Edit any field</Pill>
      <Pill x={1440} y={360} show={pd} tone="paper" size={32}>Export PDF</Pill>
      <Pill x={1440} y={450} show={pa} tone="paper" size={32}>Share with passcode</Pill>
      <Pill x={1440} y={540} show={bp} tone="ink" size={32}>Build prompt</Pill>
    </Scene>
  );
}
function Safety() {
  const f = useCurrentFrame();
  const a = sFrom('safety'), da = cue('safety', 'dark'), an = cue('safety', 'And', 1);
  return (
    <>
      <Scene from={a} to={da + 4}>
        <Window f0={a} tilt={false}><Cam keys={[{ f: a, x: 960, y: 540, z: 1 }, { f: a + 20, x: 560, y: 620, z: 1.5 }]}><Clip name="privacy" from={a} /></Cam></Window>
        <Pill x={1300} y={180} show={cue('safety', 'encrypted')} tone="ok" size={32}>Encrypted history</Pill>
        <Pill x={1300} y={270} show={cue('safety', 'private')} tone="paper" size={32}>Private mode</Pill>
        <Pill x={1300} y={360} show={cue('safety', 'wipe')} tone="red" size={32}>One-click wipe</Pill>
      </Scene>
      <Scene from={da} to={an + 4}>
        <Window f0={da} tilt={false}><Clip name="dark" from={da - 12} /></Window>
      </Scene>
      <Scene from={an} to={sEnd('safety')}>
        <Words text="AI down? A quick check still runs." x={140} y={300} w={1640} size={100} show={an} accent={[2, 3, 4, 5, 6]} />
        {(() => { const t = ramp(f, an + 20, an + 34, 0, 1, Easing.out(Easing.back(1.4))); return <div style={{ position: 'absolute', left: 140, top: 580, opacity: Math.min(1, t), transform: `scale(${t})`, transformOrigin: '0 50%', background: C.vagueBg, color: C.vague, font: `600 38px ${SANS}`, padding: '14px 30px', borderRadius: 999 }}>Labelled "Quick check only": nothing is marked Confirmed</div>; })()}
      </Scene>
    </>
  );
}
function Proof() {
  const f = useCurrentFrame();
  const a = sFrom('proof'), si = cue('proof', 'sixteen'), ac = cue('proof', 'accessibility');
  const stat = (n, label, s, i) => { const t = ramp(f, s, s + 14, 0, 1, Easing.out(Easing.back(1.4))); const v = typeof n === 'number' ? Math.round(ramp(f, s, s + 26, 0, n, Easing.out(Easing.cubic))) : n; return <div key={label} style={{ position: 'absolute', left: 160 + i * 560, top: 330, width: 500, textAlign: 'center', opacity: Math.min(1, t), transform: `scale(${t})` }}><div style={{ font: `400 200px/1 ${SERIF}`, color: C.ink }}>{v}</div><div style={{ font: `500 26px ${MONO}`, letterSpacing: '.14em', color: C.brass, marginTop: 20, textTransform: 'uppercase' }}>{label}</div></div>; };
  return (
    <Scene from={a} to={sEnd('proof')}>
      {stat(170, 'automated tests', a + 2, 0)}
      {stat(16, 'security checks', si, 1)}
      {stat('AA', 'accessibility checks', ac, 2)}
      <Kicker x={0} w={1920} align="center" y={720} show={cue('proof', 'All')} size={30} color={C.ok}>All passing</Kicker>
    </Scene>
  );
}
function Close() {
  const f = useCurrentFrame();
  const a = sFrom('close'), d = cue('close', 'Don');
  const t = ramp(f, a, a + 18);
  return (
    <AbsoluteFill style={{ opacity: t }}>
      <Bleed name="story" from={a} to={sEnd('close')} start={21.5} rate={0.5} z0={1.05} z1={1.12} dark={0.45} />
      <div style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: 8, background: C.gold }} />
      <AbsoluteFill style={{ alignItems: 'center', justifyContent: 'center', textAlign: 'center', color: '#f3e6cf' }}>
        <div style={{ font: `400 190px/1 ${SERIF}`, transform: `scale(${0.92 + 0.08 * t})`, textShadow: '0 10px 40px rgba(0,0,0,.5)' }}>BriefReady</div>
        <div style={{ font: `italic 400 62px ${SERIF}`, color: '#efe2c9', marginTop: 34, opacity: ramp(f, d, d + 14) }}>Don't assume. Understand before you build.</div>
        <div style={{ font: `500 32px ${MONO}`, letterSpacing: '.08em', color: '#e0be82', marginTop: 56, opacity: ramp(f, d + 26, d + 40) }}>briefready-gamma.vercel.app</div>
        <div style={{ font: `500 22px ${MONO}`, letterSpacing: '.18em', color: '#c9a978', marginTop: 20, opacity: ramp(f, d + 36, d + 50), textTransform: 'uppercase' }}>Team Kaizen · CodeCrafters India 2026</div>
      </AbsoluteFill>
    </AbsoluteFill>
  );
}

// ------------------------------------------------------------------ sound
function useSfx() {
  const list = [];
  const add = (frame, name, volume = 0.5) => list.push({ frame: Math.max(0, frame), name, volume });
  for (const s of T.scenes) if (s.id !== 'hook') add(s.from - 4, 'whoosh', 0.32);
  add(cue('hook', 'Hi'), 'pop', 0.45); add(cue('hook', 'Hi') + 4, 'type', 0.35);
  ['how', 'Who', 'what'].forEach((w) => add(cue('hook', w), 'pop', 0.4));
  ['disputes', 'unpaid', 'missed'].forEach((w) => add(cue('hook', w), 'click', 0.5));
  add(sFrom('intro') - 40, 'riser', 0.35); add(sFrom('intro'), 'impact', 0.6);
  add(sFrom('input') + 8, 'type', 0.3); add(sFrom('input') + 50, 'type', 0.3);
  ['PDF', 'Word', 'screenshot', 'voice'].forEach((w) => add(cue('input', w), 'pop', 0.35));
  add(cue('review', 'review'), 'click', 0.6);
  add(cue('stage1', 'Confirmed'), 'ding', 0.3); add(cue('stage1', 'Unclear'), 'pop', 0.4); add(cue('stage1', 'Missing'), 'pop', 0.4);
  add(cue('trust', 'code') + 20, 'ding', 0.35); add(cue('trust', 'No') + 14, 'click', 0.5);
  add(cue('vendor', 'twelve'), 'pop', 0.4); add(cue('vendor', 'twelve') + 8, 'pop', 0.3);
  add(cue('replies', 'Now') + 16, 'click', 0.5); add(cue('replies', 'thirteen') + 20, 'ding', 0.4);
  add(cue('stage2', 'link') + 84, 'click', 0.45);
  add(cue('proof', 'All'), 'ding', 0.45); add(sFrom('close'), 'impact', 0.45);
  return list;
}
function Sound() {
  const sfx = useSfx();
  const voiceAt = (f) => T.scenes.some((s) => f >= s.voiceFrom - 4 && f <= s.voiceFrom + s.voiceFrames + 4);
  return (
    <>
      <Audio src={staticFile('sfx/music.mp4')} volume={(f) => (voiceAt(f) ? 0.1 : 0.26) * Math.min(1, (T.total - f) / 60)} />
      {T.scenes.map((s) => <Sequence key={s.id} from={s.voiceFrom} durationInFrames={s.voiceFrames + 20}><Audio src={staticFile(`vo3/${s.id}.mp3`)} volume={1} /></Sequence>)}
      {sfx.map((x, i) => <Sequence key={i} from={x.frame} durationInFrames={60}><Audio src={staticFile(`sfx/${x.name}.wav`)} volume={x.volume} /></Sequence>)}
    </>
  );
}

export const Pitch3 = () => {
  useFonts();
  const f = useCurrentFrame();
  return (
    <AbsoluteFill style={{ background: C.bg, overflow: 'hidden' }}>
      <AbsoluteFill style={{ background: `radial-gradient(ellipse at ${30 + 10 * Math.sin(f / 90)}% 20%, #fbf4e4 0%, ${C.bg} 55%, #ece2cf 100%)` }} />
      <Sound />
      <Hook /><Intro /><Input /><Privacy /><Review /><Stage1 /><Trust /><Extras /><Stage2 /><Vendor /><Replies /><Brief /><Safety /><Proof />
      {f >= sFrom('close') - 2 && <Close />}
      {f < sFrom('close') && <Captions />}
      <div style={{ position: 'absolute', left: 0, right: 0, top: 0, height: 10, background: 'linear-gradient(90deg,#2c1f15,#5a4029 40%,#3a2a1d)', zIndex: 40 }} />
    </AbsoluteFill>
  );
};
