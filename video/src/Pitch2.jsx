// BriefReady pitch, edited cut. Every move is a function of the frame and is keyed to a spoken word
// (src/timings2.json, built by tools/timing2.mjs from the voice's word timestamps).
import { AbsoluteFill, Audio, Img, Sequence, staticFile, useCurrentFrame, interpolate, Easing, delayRender, continueRender } from 'remotion';
import { useEffect, useState } from 'react';
import T from './timings2.json';

const C = { bg: '#f6f1e7', band: '#ede6d8', paper: '#fdfaf4', ink: '#191612', muted: '#52493d', faint: '#6b6153', line: '#d4c8b4', brass: '#8a5a12', gold: '#b8873a', walnut: '#3a2a1d', ok: '#1f702b', okBg: '#d4efd0', vague: '#8f5400', vagueBg: '#fbe5bd', miss: '#a3420f', missBg: '#f8dcc8', red: '#a8261b' };
const SERIF = 'Newsreader, Georgia, serif', SANS = 'Plex, system-ui, sans-serif', MONO = 'PlexMono, monospace';
const EASE = Easing.bezier(0.22, 1, 0.36, 1);
const S = Object.fromEntries(T.scenes.map((s) => [s.id, s]));
const norm = (w) => w.toLowerCase().replace(/[^a-z0-9]/g, '');
// Frame at which the nth word starting with `w` is spoken in scene `id` (plus an offset in seconds).
const cue = (id, w, n = 0, off = 0) => {
  const hits = S[id].words.filter((x) => norm(x.w).startsWith(norm(w)));
  const hit = hits[n] || hits[0];
  if (!hit) throw new Error(`cue ${id}:${w}`);
  return hit.f + Math.round(off * T.fps);
};
const sEnd = (id) => S[id].from + S[id].frames;
const ramp = (f, a, b, from = 0, to = 1, ease = EASE) => interpolate(f, [a, b], [from, to], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: ease });
const inOut = (f, a, b, fade = 10) => Math.min(ramp(f, a, a + fade), 1 - ramp(f, b - fade, b));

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

// ------------------------------------------------------------------ the stage: one browser window
const WIN = { x: 210, y: 70, w: 1500, h: 830 };
const VIEW = { w: WIN.w, h: WIN.h - 46 };
function Browser({ opacity = 1, children, url = 'briefready-gamma.vercel.app' }) {
  return (
    <div style={{ position: 'absolute', left: WIN.x, top: WIN.y, width: WIN.w, height: WIN.h, opacity, borderRadius: 18, overflow: 'hidden', background: C.paper, boxShadow: `0 28px 60px -30px rgba(60,40,15,.55), 0 0 0 1.5px ${C.line}` }}>
      <div style={{ height: 46, background: C.band, borderBottom: `1.5px solid ${C.line}`, display: 'flex', alignItems: 'center', gap: 9, padding: '0 18px' }}>
        {['#d98c6a', '#e3c06a', '#9bbf7a'].map((c) => <div key={c} style={{ width: 13, height: 13, borderRadius: 7, background: c }} />)}
        <div style={{ marginLeft: 18, width: 520, height: 28, borderRadius: 14, background: C.paper, border: `1.5px solid ${C.line}`, font: `500 15px ${MONO}`, color: C.faint, display: 'flex', alignItems: 'center', padding: '0 14px' }}>{url}</div>
      </div>
      <div style={{ position: 'absolute', left: 0, top: 46, width: VIEW.w, height: VIEW.h, overflow: 'hidden', background: C.bg }}>{children}</div>
    </div>
  );
}
// Camera over an image. keys: [{f, x, y, z}] = source point at the centre of the view, zoom. Overlays use source px.
function Cam({ src, w, h, keys, children }) {
  const f = useCurrentFrame();
  const k = [...keys].sort((a, b) => a.f - b.f);
  const pick = (p) => (k.length === 1 ? k[0][p] : interpolate(f, k.map((x) => x.f), k.map((x) => x[p]), { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.inOut(Easing.cubic) }));
  const z = pick('z'), cx = pick('x'), cy = pick('y');
  return (
    <div style={{ position: 'absolute', left: VIEW.w / 2 - cx * z, top: VIEW.h / 2 - cy * z, width: w, height: h, transform: `scale(${z})`, transformOrigin: '0 0' }}>
      <Img src={staticFile(`shots/${src}`)} style={{ position: 'absolute', left: 0, top: 0, width: w, height: h }} />
      {children}
    </div>
  );
}
// Highlight box (source px) with a soft dim outside it.
function Box({ x, y, w, h, show, hide = 1e9, color = C.brass, dim = true, sw = 6 }) {
  const f = useCurrentFrame();
  const t = Math.min(ramp(f, show, show + 10), 1 - ramp(f, hide - 8, hide));
  if (t <= 0) return null;
  const pad = 10 * (1 - t);
  return (
    <>
      {dim && <div style={{ position: 'absolute', left: x - 4000, top: y - 4000, width: w + 8000, height: h + 8000, border: '4000px solid rgba(30,22,14,0.22)', opacity: t, borderRadius: 4014, boxSizing: 'border-box', pointerEvents: 'none' }} />}
      <div style={{ position: 'absolute', left: x - 8 - pad, top: y - 8 - pad, width: w + 16 + 2 * pad, height: h + 16 + 2 * pad, border: `${sw}px solid ${color}`, borderRadius: 14, opacity: t, boxShadow: `0 0 0 ${3 + 6 * (1 - t)}px ${color}33` }} />
    </>
  );
}
// Hand-drawn style arrow (source px), drawn on over 14 frames.
function Arrow({ x1, y1, x2, y2, show, hide = 1e9, color = C.brass, bend = 0.25, sw = 7 }) {
  const f = useCurrentFrame();
  const draw = ramp(f, show, show + 14);
  const o = 1 - ramp(f, hide - 8, hide);
  if (draw <= 0 || o <= 0) return null;
  const mx = (x1 + x2) / 2 - (y2 - y1) * bend, my = (y1 + y2) / 2 + (x2 - x1) * bend;
  const len = Math.hypot(x2 - x1, y2 - y1) * 1.25;
  const ang = Math.atan2(y2 - my, x2 - mx), a = 0.5, L = 30;
  const head = `M ${x2 - L * Math.cos(ang - a)} ${y2 - L * Math.sin(ang - a)} L ${x2} ${y2} L ${x2 - L * Math.cos(ang + a)} ${y2 - L * Math.sin(ang + a)}`;
  const minX = Math.min(x1, x2, mx) - 60, minY = Math.min(y1, y2, my) - 60;
  return (
    <svg style={{ position: 'absolute', left: minX, top: minY, overflow: 'visible', opacity: o }} width={1} height={1}>
      <g transform={`translate(${-minX} ${-minY})`} fill="none" stroke={color} strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round">
        <path d={`M ${x1} ${y1} Q ${mx} ${my} ${x2} ${y2}`} strokeDasharray={len} strokeDashoffset={len * (1 - draw)} />
        {draw > 0.85 && <path d={head} />}
      </g>
    </svg>
  );
}
function Layer({ from, to, children, fade = 10 }) {
  const f = useCurrentFrame();
  if (f < from - 1 || f > to + 1) return null;
  return <AbsoluteFill style={{ opacity: inOut(f, from, to, fade) }}>{children}</AbsoluteFill>;
}
// Label pill beside the window (screen px).
function Pill({ children, tone = 'brass', x, y, show, hide = 1e9, size = 32 }) {
  const f = useCurrentFrame();
  const t = Math.min(ramp(f, show, show + 12), 1 - ramp(f, hide - 8, hide));
  if (t <= 0) return null;
  const bg = { ok: C.okBg, vague: C.vagueBg, miss: C.missBg, brass: '#f3e3c3', ink: C.ink, red: '#f6d5cf' }[tone];
  const fg = { ok: C.ok, vague: C.vague, miss: C.miss, brass: C.brass, ink: C.paper, red: C.red }[tone];
  return <div style={{ position: 'absolute', left: x, top: y, opacity: t, transform: `translateY(${(1 - t) * 16}px) scale(${0.9 + 0.1 * t})`, transformOrigin: '0 50%', background: bg, color: fg, font: `600 ${size}px ${SANS}`, padding: `${size * 0.3}px ${size * 0.62}px`, borderRadius: 999, boxShadow: '0 14px 30px -16px rgba(60,40,15,.6)', whiteSpace: 'nowrap', zIndex: 5 }}>{children}</div>;
}
function Title({ children, x, y, show, hide = 1e9, size = 84, color = C.ink, italic, w, align = 'left' }) {
  const f = useCurrentFrame();
  const t = Math.min(ramp(f, show, show + 16), 1 - ramp(f, hide - 10, hide));
  if (t <= 0) return null;
  return <div style={{ position: 'absolute', left: x, top: y, width: w, textAlign: align, opacity: t, transform: `translateY(${(1 - t) * 26}px)`, font: `${italic ? 'italic ' : ''}400 ${size}px/1.06 ${SERIF}`, color, letterSpacing: '-0.01em' }}>{children}</div>;
}
function Kicker({ children, x, y, show, hide = 1e9, color = C.brass, align = 'left', w }) {
  const f = useCurrentFrame();
  const t = Math.min(ramp(f, show, show + 12), 1 - ramp(f, hide - 8, hide));
  if (t <= 0) return null;
  return <div style={{ position: 'absolute', left: x, top: y, width: w, textAlign: align, opacity: t, font: `500 24px ${MONO}`, letterSpacing: '.16em', textTransform: 'uppercase', color }}>{children}</div>;
}
// Chat bubble with text revealed between two frames.
function Bubble({ text, x, y, w = 1000, size = 52, show, revealEnd, hide = 1e9, who = 'Client', marks = [], tone = 'in' }) {
  const f = useCurrentFrame();
  const t = Math.min(ramp(f, show, show + 12), 1 - ramp(f, hide - 10, hide));
  if (t <= 0) return null;
  const n = Math.round(ramp(f, show + 6, revealEnd, 0, text.length, Easing.linear));
  const shown = text.slice(0, n);
  let parts = [shown];
  for (const m of marks) parts = parts.flatMap((p) => (typeof p !== 'string' ? [p] : p.split(new RegExp(`(${m.text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})`)).map((s, i) => (i % 2 ? { s, m } : s))));
  return (
    <div style={{ position: 'absolute', left: x, top: y, width: w, opacity: t, transform: `translateY(${(1 - t) * 24}px)` }}>
      <div style={{ font: `500 20px ${MONO}`, letterSpacing: '.14em', color: C.brass, marginBottom: 12, textTransform: 'uppercase' }}>{who}</div>
      <div style={{ background: tone === 'in' ? '#e7f4dc' : '#fdfaf4', border: `2px solid ${tone === 'in' ? '#c8dfb4' : C.line}`, borderRadius: '28px 28px 28px 8px', padding: '28px 38px', font: `400 ${size}px/1.34 ${SANS}`, color: C.ink, boxShadow: '0 24px 50px -30px rgba(40,60,20,.5)', minHeight: size * 1.34 + 56 }}>
        {parts.map((p, i) => (typeof p === 'string' ? <span key={i}>{p}</span> : (() => { const k = ramp(f, p.m.at, p.m.at + 10); return <span key={i} style={{ background: `linear-gradient(transparent 55%, ${p.m.color} 55%)`, backgroundSize: `${k * 100}% 100%`, backgroundRepeat: 'no-repeat' }}>{p.s}</span>; })()))}
        <span style={{ opacity: n < text.length && Math.floor(f / 8) % 2 ? 1 : 0, color: C.brass }}>|</span>
      </div>
    </div>
  );
}
function Cursor({ x, y, show, hide, clickAt }) {
  const f = useCurrentFrame();
  const t = Math.min(ramp(f, show, show + 10), 1 - ramp(f, hide - 8, hide));
  if (t <= 0) return null;
  const press = clickAt ? 1 - 0.18 * Math.sin(Math.PI * ramp(f, clickAt, clickAt + 8, 0, 1, Easing.linear)) : 1;
  const ring = clickAt ? ramp(f, clickAt, clickAt + 16) : 0;
  return (
    <div style={{ position: 'absolute', left: x, top: y, opacity: t }}>
      {ring > 0 && ring < 1 && <div style={{ position: 'absolute', left: -40 * ring, top: -40 * ring, width: 80 * ring, height: 80 * ring, borderRadius: '50%', border: `5px solid ${C.gold}`, opacity: 1 - ring }} />}
      <svg width="46" height="56" viewBox="0 0 23 28" style={{ transform: `scale(${press})`, transformOrigin: '0 0' }}><path d="M2 1 L2 22 L7.5 17 L11 26 L14.5 24.5 L11 16 L18.5 16 Z" fill={C.ink} stroke="#fff" strokeWidth="1.6" strokeLinejoin="round" /></svg>
    </div>
  );
}

// ------------------------------------------------------------------ karaoke captions
function Captions() {
  const f = useCurrentFrame();
  for (const s of T.scenes) {
    if (f < s.voiceFrom - 2 || f > s.voiceFrom + s.voiceFrames) continue;
    const ws = s.words; const groups = []; let g = [];
    for (const w of ws) { g.push(w); if (g.length >= 7 || /[.?!:,]$/.test(w.w) && g.length >= 3) { groups.push(g); g = []; } }
    if (g.length) groups.push(g);
    const cur = groups.find((gr, i) => f < (groups[i + 1]?.[0].f ?? 1e9)) || groups.at(-1);
    if (!cur || f < cur[0].f - 3) return null;
    return (
      <div style={{ position: 'absolute', left: 0, right: 0, bottom: 34, display: 'flex', justifyContent: 'center', zIndex: 20 }}>
        <div style={{ background: 'rgba(25,22,18,.88)', padding: '10px 26px', borderRadius: 14, font: `600 36px/1.25 ${SANS}`, color: '#fbf6ec', maxWidth: 1600, textAlign: 'center' }}>
          {cur.map((w, i) => <span key={i} style={{ color: f >= w.f ? (f < w.e + 4 ? '#e8b864' : '#fbf6ec') : 'rgba(251,246,236,.45)' }}>{w.w.replace(/^asap$/i, 'ASAP')}{i < cur.length - 1 ? ' ' : ''}</span>)}
        </div>
      </div>
    );
  }
  return null;
}

// ------------------------------------------------------------------ scenes
function Hook() {
  const f = useCurrentFrame();
  const a = S.hook.from, hi = cue('hook', 'Hi');
  const notif = ramp(f, cue('hook', 'message'), cue('hook', 'message', 0, 0.5));
  return (
    <Layer from={a} to={cue('stakes', 'Guess', 0, 0.2)}>
      <Title x={0} w={1920} align="center" y={170} size={110} show={a + 4} hide={hi}>Monday, 9:41 AM</Title>
      <div style={{ position: 'absolute', left: 560, top: 420, width: 800, opacity: notif * (1 - ramp(f, hi, hi + 8)), transform: `translateY(${(1 - notif) * -60}px)`, background: C.paper, border: `2px solid ${C.line}`, borderRadius: 24, padding: '22px 28px', display: 'flex', gap: 20, alignItems: 'center', boxShadow: '0 30px 60px -30px rgba(60,40,15,.6)' }}>
        <div style={{ width: 64, height: 64, borderRadius: 16, background: '#25a244', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#fff', font: `600 30px ${SANS}` }}>SC</div>
        <div><div style={{ font: `600 28px ${SANS}`, color: C.ink }}>Sweet Crumbs Bakery</div><div style={{ font: `400 26px ${SANS}`, color: C.muted }}>New message</div></div>
      </div>
      <Bubble who="Sweet Crumbs Bakery · client" text="Hi, need a modern website asap for my bakery. 3-4 pages. Budget around 40k." x={430} y={250} w={1060} size={58} show={hi} revealEnd={S.hook.voiceFrom + S.hook.voiceFrames - 6}
        marks={[{ text: 'modern', at: cue('stakes', 'Sounds'), color: C.vagueBg }, { text: 'asap', at: cue('stakes', 'asap'), color: C.vagueBg }, { text: '3-4 pages', at: cue('stakes', 'pages'), color: C.vagueBg }]} />
    </Layer>
  );
}
function Stakes() {
  const f = useCurrentFrame();
  const qs = [['How many pages, exactly?', 120, 640, cue('stakes', 'How')], ['Who writes the text?', 1150, 640, cue('stakes', 'Who')], ['Tomorrow? Next month?', 640, 760, cue('stakes', 'Tomorrow')]];
  const g = cue('stakes', 'Guess');
  return (
    <>
      <Layer from={S.stakes.from} to={g + 4}>
        {qs.map(([q, x, y, s], i) => { const t = ramp(f, s, s + 12); return <div key={q} style={{ position: 'absolute', left: x, top: y, opacity: t, transform: `translateY(${(1 - t) * 30}px) rotate(${[-2, 2, -1][i]}deg) scale(${0.8 + 0.2 * t})`, font: `italic 400 60px ${SERIF}`, color: C.walnut }}>{q}</div>; })}
      </Layer>
      <Layer from={g} to={sEnd('stakes') + 4}>
        <Title x={0} w={1920} align="center" y={250} size={96} show={g}>Guess wrong, and you get</Title>
        {[['disputes', 'Disputes'], ['unpaid', 'Unpaid work'], ['missed', 'Missed deadlines']].map(([k, w], i) => { const s = cue('stakes', k); const t = ramp(f, s, s + 10); const shake = Math.sin((f - s) * 1.7) * 6 * (1 - ramp(f, s, s + 14)); return <div key={w} style={{ position: 'absolute', left: 250 + i * 500, width: 440, top: 480, textAlign: 'center', opacity: t, transform: `translateX(${shake}px) scale(${0.7 + 0.3 * t})`, font: `600 56px ${SANS}`, color: C.red, borderBottom: `6px solid ${C.red}`, paddingBottom: 8 }}>{w}</div>; })}
      </Layer>
    </>
  );
}
// Landing page with the request typed in.
const REQ = 'Hi, I run a small bakery in Pune (Sweet Crumbs). Need a modern website asap, 3-4 pages: home, menu, about, contact. Customers should be able to order cakes online. Budget around 40k.';
function Solution() {
  const f = useCurrentFrame();
  const a = S.solution.from, meet = cue('solution', 'Meet'), paste = cue('solution', 'Paste'), gm = cue('solution', 'Gmail'), fi = cue('solution', 'file'), vo = cue('solution', 'voice'), rev = cue('solution', 'Review');
  const n = Math.round(ramp(f, paste + 4, gm - 4, 0, REQ.length, Easing.linear));
  return (
    <>
      <Layer from={a} to={paste + 6}>
        <Title x={0} w={1920} align="center" y={340} size={170} show={meet}>BriefReady</Title>
        <Kicker x={0} w={1920} align="center" y={560} show={meet + 10}>Don't assume. Understand before you build.</Kicker>
      </Layer>
      <Layer from={paste} to={sEnd('solution') + 6}>
        <Browser>
          <Cam src="c-landing.png" w={2880} h={1800} keys={[{ f: paste, x: 1500, y: 900, z: 0.56 }, { f: paste + 20, x: 2020, y: 830, z: 0.95 }, { f: gm - 6, x: 2020, y: 830, z: 0.95 }, { f: gm + 8, x: 2000, y: 1300, z: 0.95 }, { f: rev - 4, x: 2000, y: 1450, z: 0.95 }]}>
            <div style={{ position: 'absolute', left: 1470, top: 706, width: 1106, height: 168, background: C.paper, borderRadius: 12, padding: '18px 30px', font: `400 30px/1.4 ${SANS}`, color: C.ink, overflow: 'hidden' }}>{REQ.slice(0, n)}<span style={{ color: C.brass, opacity: n < REQ.length ? 1 : 0 }}>|</span></div>
            <Box x={1466} y={702} w={1114} h={176} show={paste + 16} hide={gm - 2} />
            <Box x={1722} y={1214} w={182} h={78} show={gm} hide={fi} color={C.brass} />
            <Arrow x1={1640} y1={1060} x2={1760} y2={1200} show={gm} hide={fi} />
            <Box x={1925} y={1214} w={307} h={78} show={fi} hide={vo} />
            <Arrow x1={2350} y1={1080} x2={2200} y2={1200} bend={-0.25} show={fi} hide={vo} />
            <Box x={1466} y={1552} w={393} h={69} show={vo} hide={rev} />
            <Arrow x1={1300} y1={1420} x2={1450} y2={1580} show={vo} hide={rev} />
            <div style={{ position: 'absolute', left: 1466, top: 1654, width: 1114, height: 114, borderRadius: 12, background: C.ink, opacity: ramp(f, rev - 6, rev), color: C.paper, font: `600 40px ${SANS}`, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>Review request</div>
          </Cam>
        </Browser>
        <Cursor x={WIN.x + 760} y={WIN.y + 46 + 600} show={rev - 14} hide={sEnd('solution') + 6} clickAt={rev + 2} />
        <Pill x={1450} y={30} show={gm} hide={rev} tone="brass">Gmail · file · voice</Pill>
      </Layer>
    </>
  );
}
function Labels() {
  const f = useCurrentFrame();
  const a = S.labels.from, g = cue('labels', 'Green'), am = cue('labels', 'Amber'), r = cue('labels', 'red'), wr = cue('labels', 'writes');
  return (
    <Layer from={a} to={sEnd('labels') + 6}>
      <Browser>
        <Layer from={a} to={r + 4}>
          <Cam src="c-list.png" w={1628} h={960} keys={[{ f: a, x: 814, y: 300, z: 1.0 }, { f: g + 10, x: 760, y: 260, z: 1.05 }, { f: am - 4, x: 760, y: 260, z: 1.05 }, { f: am + 14, x: 700, y: 700, z: 1.1 }]}>
            <Box x={90} y={105} w={1230} h={315} color={C.ok} show={g} hide={am} />
            <Box x={90} y={615} w={420} h={120} color={C.vague} show={am} hide={r + 4} />
          </Cam>
        </Layer>
        <Layer from={r} to={sEnd('labels') + 6}>
          <Cam src="c-gaps.png" w={1620} h={1100} keys={[{ f: r, x: 700, y: 760, z: 1.0 }, { f: wr, x: 640, y: 760, z: 1.25 }]}>
            <Box x={85} y={660} w={820} h={58} color={C.miss} show={r + 6} hide={wr} />
            <Box x={120} y={748} w={810} h={58} color={C.miss} show={wr} />
          </Cam>
        </Layer>
      </Browser>
      <Pill tone="ok" x={1500} y={130} show={g} size={40}>Confirmed</Pill>
      <Pill tone="vague" x={1500} y={220} show={am} size={40}>Unclear</Pill>
      <Pill tone="miss" x={1500} y={310} show={r} size={40}>Missing</Pill>
    </Layer>
  );
}
function Trust() {
  const f = useCurrentFrame();
  const a = S.trust.from, code = cue('trust', 'code'), no = cue('trust', 'No');
  const link = ramp(f, code + 6, code + 26);
  const bad = ramp(f, no, no + 12);
  return (
    <Layer from={a} to={sEnd('trust') + 6}>
      <Title x={140} y={120} w={1640} size={88} show={a + 4}>The AI suggests. <span style={{ color: C.brass }}>Only code confirms.</span></Title>
      <div style={{ position: 'absolute', left: 140, top: 330, width: 760, background: '#e7f4dc', border: '2px solid #c8dfb4', borderRadius: 24, padding: '26px 32px', font: `400 36px/1.45 ${SANS}`, color: C.ink, opacity: ramp(f, a + 10, a + 24) }}>
        <div style={{ font: `500 18px ${MONO}`, letterSpacing: '.14em', color: C.brass, marginBottom: 8 }}>ORIGINAL MESSAGE</div>
        Need a modern website asap, 3-4 pages. <span style={{ background: `rgba(31,112,43,${0.25 * link})`, outline: link > 0.5 ? `3px solid ${C.ok}` : 'none', borderRadius: 6 }}>Budget around 40k.</span> My nephew will send the photos.
      </div>
      <div style={{ position: 'absolute', left: 1020, top: 360, width: 760, opacity: ramp(f, code - 6, code + 6) }}>
        <div style={{ background: C.paper, border: `2px solid ${C.line}`, borderRadius: 20, padding: '22px 28px', font: `500 34px ${SANS}`, color: C.ink, display: 'flex', alignItems: 'center', gap: 18 }}>
          <span style={{ width: 22, height: 22, borderRadius: 11, background: C.ok }} />Budget around 40k
          <span style={{ marginLeft: 'auto', font: `600 24px ${SANS}`, color: C.ok, opacity: link }}>Quote found</span>
        </div>
        <div style={{ marginTop: 26, background: C.paper, border: `2px solid ${C.line}`, borderRadius: 20, padding: '22px 28px', font: `500 34px ${SANS}`, color: C.ink, display: 'flex', alignItems: 'center', gap: 18, opacity: bad }}>
          <span style={{ width: 22, height: 22, borderRadius: 11, background: bad > 0.9 && f > no + 20 ? C.vague : C.ok }} /><span style={{ textDecoration: f > no + 14 ? `line-through 4px ${C.red}` : 'none' }}>Delivery in 2 days</span>
          <span style={{ marginLeft: 'auto', font: `600 24px ${SANS}`, color: C.red }}>{f > no + 14 ? 'No quote: not confirmed' : ''}</span>
        </div>
      </div>
      <svg style={{ position: 'absolute', left: 0, top: 0 }} width={1920} height={1080}><path d="M 820 470 C 900 470, 940 410, 1020 410" fill="none" stroke={C.ok} strokeWidth={6} strokeDasharray={260} strokeDashoffset={260 * (1 - link)} strokeLinecap="round" /></svg>
      <Kicker x={140} y={720} w={1640} show={no + 20}>A point the client never wrote can't be confirmed.</Kicker>
    </Layer>
  );
}
function Questions() {
  const f = useCurrentFrame();
  const a = S.questions.from, imp = cue('questions', 'important'), di = cue('questions', 'Diwali'), th = cue('questions', 'Thursday');
  return (
    <Layer from={a} to={sEnd('questions') + 6}>
      <Browser>
        <Layer from={a} to={di + 4}>
          <Cam src="c-gaps.png" w={1620} h={1100} keys={[{ f: a, x: 760, y: 260, z: 0.95 }, { f: imp + 10, x: 600, y: 200, z: 1.3 }]}>
            <Box x={120} y={145} w={690} h={58} show={imp} />
          </Cam>
        </Layer>
        <Layer from={di} to={sEnd('questions') + 6}>
          <Cam src="c-dates.png" w={1620} h={800} keys={[{ f: di, x: 810, y: 320, z: 0.95 }, { f: th, x: 810, y: 330, z: 0.95 }]}>
            <Box x={50} y={285} w={215} h={50} show={di + 4} dim={false} />
            <Arrow x1={300} y1={300} x2={1100} y2={300} bend={-0.12} show={th - 4} />
            <Box x={1120} y={290} w={435} h={44} color={C.ok} show={th} />
          </Cam>
        </Layer>
      </Browser>
      <Pill x={1380} y={30} show={imp} hide={di} tone="brass">Key decision first</Pill>
      <Pill x={1300} y={30} show={th} tone="ok">A date to confirm, not a guess</Pill>
    </Layer>
  );
}
function Improve12() {
  const f = useCurrentFrame();
  const a = S.improve12.from, one = cue('improve12', 'One'), two = cue('improve12', 'Two');
  const cards = [['1', 'Client answer link', one], ['2', 'Email import', two], ['3', 'Offline Vendor Mode', 1e9]];
  return (
    <Layer from={a} to={sEnd('improve12') + 6}>
      <Kicker x={140} y={90} show={a + 4}>Round 2 promises</Kicker>
      {cards.map(([n, t, s], i) => { const on = f >= s; const t0 = ramp(f, a + 10 + i * 6, a + 24 + i * 6); return <div key={n} style={{ position: 'absolute', left: 140, top: 150 + i * 150, width: 640, opacity: t0 * (on ? 1 : 0.4), transform: `translateX(${(1 - t0) * -40}px) scale(${on ? 1 + 0.03 * Math.sin(Math.PI * ramp(f, s, s + 12, 0, 1, Easing.linear)) : 1})`, transformOrigin: '0 50%', background: on ? C.paper : 'transparent', border: `2px solid ${on ? C.gold : C.line}`, borderRadius: 22, padding: '22px 30px', display: 'flex', gap: 26, alignItems: 'center' }}><span style={{ font: `400 72px/1 ${SERIF}`, color: C.brass }}>{n}</span><span style={{ font: `400 44px/1.1 ${SERIF}`, color: C.ink }}>{t}</span></div>; })}
      {/* 1: phone answering */}
      {(() => { const t = Math.min(ramp(f, one, one + 14), 1 - ramp(f, two - 8, two)); if (t <= 0) return null; return (
        <div style={{ position: 'absolute', left: 1080, top: 110, width: 420, height: 820, borderRadius: 60, background: C.walnut, padding: 16, opacity: t, transform: `translateY(${(1 - t) * 50}px)` }}>
          <div style={{ width: '100%', height: '100%', borderRadius: 46, background: C.bg, padding: '60px 26px', boxSizing: 'border-box' }}>
            <div style={{ font: `400 34px/1.1 ${SERIF}`, color: C.ink, marginBottom: 22 }}>Sweet Crumbs: 3 quick questions</div>
            {[['Which payment provider?', 'Razorpay'], ['Who writes the text?', 'My sister'], ['Launch date?', '20 October']].map(([q, ans], i) => { const s = ramp(f, one + 10 + i * 10, one + 20 + i * 10); const typed = ans.slice(0, Math.round(ramp(f, one + 30 + i * 18, one + 46 + i * 18, 0, ans.length, Easing.linear))); return <div key={q} style={{ background: C.paper, border: `1.5px solid ${C.line}`, borderRadius: 16, padding: '14px 16px', marginBottom: 14, opacity: s }}><div style={{ font: `600 22px ${SANS}`, color: C.ink }}>{q}</div><div style={{ marginTop: 8, height: 36, borderRadius: 8, border: `1.5px solid ${C.line}`, font: `400 22px/36px ${SANS}`, padding: '0 10px', color: C.ok }}>{typed}</div></div>; })}
            <div style={{ marginTop: 16, background: C.ink, color: C.paper, font: `600 24px ${SANS}`, textAlign: 'center', padding: '16px 0', borderRadius: 14 }}>Send answers</div>
            <div style={{ marginTop: 12, font: `400 18px ${SANS}`, color: C.faint, textAlign: 'center' }}>No account needed</div>
          </div>
        </div>); })()}
      {/* 2: Gmail import */}
      {(() => { const t = ramp(f, two, two + 14); if (t <= 0) return null; const fly = ramp(f, two + 16, two + 40); return (
        <div style={{ position: 'absolute', left: 900, top: 160, width: 900, height: 700, opacity: t }}>
          <div style={{ position: 'absolute', left: 0, top: 60, width: 380, background: C.paper, border: `2px solid ${C.line}`, borderRadius: 20, padding: 22 }}>
            <div style={{ font: `600 24px ${SANS}`, color: '#c5221f', marginBottom: 12 }}>Gmail</div>
            {['Sweet Crumbs: website', 'Re: Re: pages and photos', 'Invoice draft'].map((m, i) => <div key={m} style={{ font: `${i === 0 ? 600 : 400} 22px ${SANS}`, color: C.ink, padding: '12px 10px', borderRadius: 10, background: i === 0 ? '#f3e3c3' : 'transparent' }}>{m}</div>)}
          </div>
          <div style={{ position: 'absolute', left: 120 + fly * 420, top: 120 + fly * 160, width: 110, height: 76, borderRadius: 10, background: C.gold, transform: `rotate(${-8 + fly * 8}deg)`, opacity: fly > 0 && fly < 1 ? 1 : 0, boxShadow: '0 14px 30px -12px rgba(0,0,0,.4)' }}><svg width="110" height="76"><path d="M6 8 L55 44 L104 8" stroke="#fff" strokeWidth="6" fill="none" /></svg></div>
          <div style={{ position: 'absolute', left: 470, top: 220, width: 430, background: C.paper, border: `2px solid ${C.gold}`, borderRadius: 20, padding: 24, font: `400 24px/1.4 ${SANS}`, color: C.ink, opacity: ramp(f, two + 36, two + 46) }}>
            <div style={{ font: `500 18px ${MONO}`, letterSpacing: '.14em', color: C.brass, marginBottom: 8 }}>IMPORTED REQUEST</div>
            Hi, I run a small bakery in Pune. Need a modern website asap...
            <div style={{ marginTop: 10, font: `400 20px ${SANS}`, color: C.faint, textDecoration: 'line-through' }}>On Mon, Dec 7 ... wrote: &gt; quoted history</div>
          </div>
        </div>); })()}
    </Layer>
  );
}
const TRADES = ['Bakery', 'Tailor', 'Caterer', 'Decorator', 'Carpenter', 'Garage', 'Installer', 'Photographer', 'Printing', 'Gifting', 'Movers', 'Salon'];
function Vendor() {
  const f = useCurrentFrame();
  const a = S.vendor.from, bk = cue('vendor', 'bakeries'), sp = cue('vendor', 'spots'), we = cue('vendor', 'Weight'), fl = cue('vendor', 'Flavour'), eg = cue('vendor', 'Eggless'), hg = cue('vendor', 'Hinglish');
  return (
    <Layer from={a} to={sEnd('vendor') + 6}>
      <Layer from={a} to={sp + 6}>
        <Kicker x={0} w={1920} align="center" y={150} show={a + 2}>Improvement 3</Kicker>
        <Title x={0} w={1920} align="center" y={200} size={120} show={a + 6}>Offline Vendor Mode</Title>
        {TRADES.map((t, i) => { const s = bk - 10 + i * 3; const k = ramp(f, s, s + 10); const big = i < 3; return <div key={t} style={{ position: 'absolute', left: 260 + (i % 6) * 240, top: 480 + Math.floor(i / 6) * 110, opacity: k, transform: `scale(${0.6 + 0.4 * k})`, background: big ? C.gold : '#f3e3c3', color: big ? '#fff' : C.brass, font: `600 32px ${SANS}`, padding: '14px 26px', borderRadius: 999 }}>{t}</div>; })}
      </Layer>
      <Layer from={sp} to={sEnd('vendor') + 6}>
        <Browser>
          <Cam src="trade.png" w={1620} h={1165} keys={[{ f: sp, x: 640, y: 340, z: 1.15 }, { f: we - 8, x: 640, y: 340, z: 1.15 }, { f: we + 6, x: 790, y: 620, z: 0.95 }, { f: hg - 6, x: 790, y: 620, z: 0.95 }, { f: hg + 8, x: 600, y: 1000, z: 1.3 }]}>
            <Box x={52} y={280} w={404} h={64} color={C.ok} show={sp + 4} hide={we} />
            <Box x={52} y={362} w={370} h={34} show={sp + 18} hide={we} dim={false} />
            <Arrow x1={700} y1={470} x2={430} y2={385} show={sp + 18} hide={we} bend={0.2} />
            <Box x={52} y={520} w={1503} h={50} show={we} hide={hg} dim={false} color={C.miss} />
            <Box x={52} y={600} w={1503} h={50} show={fl} hide={hg} dim={false} color={C.miss} />
            <Box x={52} y={680} w={1503} h={50} show={eg} hide={hg} dim={false} color={C.miss} />
            <Box x={449} y={1055} w={242} h={58} show={hg} />
          </Cam>
        </Browser>
        <Pill x={1340} y={24} show={sp + 18} hide={we} tone="ok">Trade spotted from the words</Pill>
        <Pill x={1380} y={24} show={we} hide={hg} tone="miss">What sets the price, first</Pill>
        <Pill x={1460} y={24} show={hg} tone="brass">English or Hinglish</Pill>
      </Layer>
    </Layer>
  );
}
function Replies() {
  const f = useCurrentFrame();
  const a = S.replies.from, rep = cue('replies', 'replies'), ea = cue('replies', 'earlier'), ca = cue('replies', 'catches'), si = cue('replies', 'side'), de = cue('replies', 'decide'), th = cue('replies', 'thirteen');
  const count = Math.round(ramp(f, th, th + 24, 0, 13, Easing.out(Easing.cubic)));
  return (
    <Layer from={a} to={sEnd('replies') + 6}>
      <Layer from={a} to={ca + 6}>
        <Kicker x={140} y={90} show={a + 2}>Beyond the three: the reply check</Kicker>
        <Bubble who="First message" text="3-4 pages: home, menu, about, contact." x={140} y={170} w={900} size={46} show={ea - 4} revealEnd={ea + 4} marks={[{ text: '3-4 pages', at: ea + 8, color: '#f6c9c0' }]} tone="out" />
        <Bubble who="Client reply" text="Thanks! Payments through Razorpay please. And yes, so the 6 pages." x={760} y={470} w={1020} size={46} show={rep} revealEnd={rep + 30} marks={[{ text: 'so the 6 pages', at: ea + 8, color: '#f6c9c0' }]} />
        <svg style={{ position: 'absolute', left: 0, top: 0 }} width={1920} height={1080}><path d="M 600 330 C 600 500, 700 640, 980 660" fill="none" stroke={C.red} strokeWidth={6} strokeDasharray={600} strokeDashoffset={600 * (1 - ramp(f, ea + 10, ea + 26))} strokeLinecap="round" /></svg>
        <Pill x={300} y={560} show={ea + 22} tone="red" size={36}>Conflict</Pill>
      </Layer>
      <Layer from={ca} to={sEnd('replies') + 6}>
        <Browser>
          <Cam src="c-reply.png" w={1620} h={820} keys={[{ f: ca, x: 810, y: 300, z: 0.95 }, { f: si, x: 810, y: 330, z: 1.0 }, { f: de - 6, x: 810, y: 330, z: 1.0 }, { f: de + 8, x: 600, y: 600, z: 1.1 }]}>
            <Box x={90} y={8} w={1405} h={50} color={C.miss} show={ca + 4} hide={si} />
            <Box x={127} y={288} w={650} h={118} color={C.red} show={si} hide={de} dim={false} />
            <Box x={843} y={288} w={650} h={118} color={C.ok} show={si + 8} hide={de} dim={false} />
            <Box x={127} y={640} w={794} h={64} show={de} />
          </Cam>
        </Browser>
        {(() => { const t = ramp(f, th, th + 12); if (t <= 0) return null; return (
          <div style={{ position: 'absolute', left: 1360, top: 560, width: 470, height: 300, background: C.walnut, borderRadius: 26, color: '#f3e6cf', opacity: t, transform: `scale(${0.85 + 0.15 * t})`, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', boxShadow: '0 30px 60px -30px rgba(0,0,0,.6)' }}>
            <div style={{ font: `400 130px/1 ${SERIF}` }}>{count}<span style={{ fontSize: 64, color: '#d9b77a' }}> / 15</span></div>
            <div style={{ font: `500 20px ${MONO}`, letterSpacing: '.12em', color: '#d9b77a', marginTop: 14, textTransform: 'uppercase' }}>conflicts caught · test set</div>
          </div>); })()}
      </Layer>
    </Layer>
  );
}
function Brief() {
  const a = S.brief.from, on = cue('brief', 'confirmed'), tb = cue('brief', 'to', 0), ed = cue('brief', 'Edit'), ex = cue('brief', 'export'), sh = cue('brief', 'share');
  return (
    <Layer from={a} to={sEnd('brief') + 6}>
      <Browser>
        <Cam src="c-brief.png" w={1628} h={1150} keys={[{ f: a, x: 814, y: 420, z: 0.95 }, { f: tb, x: 780, y: 160, z: 1.12 }, { f: ed, x: 700, y: 300, z: 1.05 }, { f: ex, x: 1200, y: 120, z: 1.25 }]}>
          <Box x={97} y={400} w={1434} h={277} color={C.ok} show={on} hide={tb} />
          <Box x={912} y={86} w={355} h={44} color={C.vague} show={tb} hide={ed} />
          <Arrow x1={700} y1={240} x2={900} y2={120} show={tb + 4} hide={ed} bend={0.2} />
          <Box x={97} y={170} w={1434} h={197} show={ed} hide={ex} dim={false} />
          <Box x={1336} y={6} w={180} h={44} show={ex} />
          <Box x={1126} y={6} w={172} h={44} show={sh} />
        </Cam>
      </Browser>
      <Pill x={1330} y={24} show={tb} hide={ed} tone="vague">TO BE CONFIRMED</Pill>
    </Layer>
  );
}
function Privacy() {
  const f = useCurrentFrame();
  const a = S.privacy.from, ph = cue('privacy', 'Phone'), up = cue('privacy', 'UPI'), hu = cue('privacy', 'hundred');
  const swap = (from, to, s) => { const t = ramp(f, s, s + 12); return t < 0.5 ? <span style={{ opacity: 1 - t * 2, filter: `blur(${t * 10}px)`, background: t > 0 ? '#f8dcc8' : 'transparent', borderRadius: 8 }}>{from}</span> : <span style={{ opacity: (t - 0.5) * 2, color: C.brass, font: `600 0.86em ${MONO}`, background: '#f3e3c3', borderRadius: 8, padding: '0 8px', whiteSpace: 'nowrap' }}>{to}</span>; };
  const n = Math.round(ramp(f, hu, hu + 30, 0, 170, Easing.out(Easing.cubic)));
  return (
    <Layer from={a} to={sEnd('privacy') + 6}>
      <Layer from={a} to={hu + 4}>
        <Kicker x={220} y={200} show={a + 2}>What reaches the AI</Kicker>
        <div style={{ position: 'absolute', left: 220, top: 260, width: 1480, background: C.paper, border: `2px solid ${C.line}`, borderRadius: 24, padding: '40px 48px', font: `400 52px/1.5 ${SANS}`, color: C.ink, opacity: ramp(f, a + 4, a + 16) }}>
          Call me on {swap('98765 43210', 'PHONE_1', ph + 4)}, pay to {swap('sweetcrumbs@okaxis', 'UPI_1', up + 4)}.
        </div>
        <Kicker x={220} y={520} show={up + 20} color={C.faint}>Synthetic example · nothing stored on our server</Kicker>
      </Layer>
      <Layer from={hu} to={sEnd('privacy') + 6}>
        <div style={{ position: 'absolute', left: 0, width: 1920, top: 280, textAlign: 'center', font: `400 260px/1 ${SERIF}`, color: C.ink }}>{n}</div>
        <Kicker x={0} w={1920} align="center" y={580} show={hu + 6}>automated tests · all passing</Kicker>
      </Layer>
    </Layer>
  );
}
function Close() {
  const f = useCurrentFrame();
  const a = S.close.from;
  const t = ramp(f, a, a + 18);
  const d = cue('close', 'Don');
  return (
    <AbsoluteFill style={{ background: 'linear-gradient(160deg, #2a1d14, #4a3322 60%, #3a2a1d)', opacity: t, alignItems: 'center', justifyContent: 'center' }}>
      <div style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: 8, background: C.gold }} />
      <div style={{ textAlign: 'center', color: '#f3e6cf' }}>
        <div style={{ font: `400 170px/1 ${SERIF}`, transform: `scale(${0.94 + 0.06 * t})` }}>BriefReady</div>
        <div style={{ font: `italic 400 56px ${SERIF}`, color: '#efe2c9', marginTop: 34, opacity: ramp(f, d, d + 14) }}>Don't assume. Understand before you build.</div>
        <div style={{ font: `500 30px ${MONO}`, letterSpacing: '.08em', color: '#d9b77a', marginTop: 56, opacity: ramp(f, d + 30, d + 44) }}>briefready-gamma.vercel.app</div>
        <div style={{ font: `500 22px ${MONO}`, letterSpacing: '.18em', color: '#b99a6a', marginTop: 20, opacity: ramp(f, d + 40, d + 54), textTransform: 'uppercase' }}>Team Kaizen · CodeCrafters India 2026</div>
      </div>
    </AbsoluteFill>
  );
}

export const Pitch2 = () => {
  useFonts();
  const f = useCurrentFrame();
  return (
    <AbsoluteFill style={{ background: C.bg }}>
      <div style={{ position: 'absolute', left: 0, top: 0, width: 1920, height: 1080, transform: 'scale(0.6666667)', transformOrigin: '0 0', overflow: 'hidden', background: C.bg }}>
        <div style={{ position: 'absolute', left: 0, right: 0, top: 0, height: 12, background: 'linear-gradient(90deg,#2c1f15,#5a4029 40%,#3a2a1d)' }} />
        <div style={{ position: 'absolute', left: 0, right: 0, top: 12, height: 3, background: C.gold, opacity: 0.7 }} />
        {T.scenes.map((s) => <Sequence key={s.id} from={s.voiceFrom} durationInFrames={s.voiceFrames + 20}><Audio src={staticFile(`vo2/${s.id}.mp3`)} /></Sequence>)}
        <Hook /><Stakes /><Solution /><Labels /><Trust /><Questions /><Improve12 /><Vendor /><Replies /><Brief /><Privacy />
        {f >= S.close.from - 2 && <Close />}
        {f < S.close.from && <Captions />}
      </div>
    </AbsoluteFill>
  );
};
