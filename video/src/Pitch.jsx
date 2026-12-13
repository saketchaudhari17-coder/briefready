// BriefReady pitch video. Every move is a function of the frame; scene timing comes from src/timings.json,
// which tools/voice.mjs writes from the measured voice-over lengths.
import { AbsoluteFill, Audio, Img, Sequence, staticFile, useCurrentFrame, interpolate, Easing, delayRender, continueRender } from 'remotion';
import { useEffect, useState } from 'react';
import T from './timings.json';

const C = { bg: '#f6f1e7', band: '#ede6d8', paper: '#fdfaf4', ink: '#191612', muted: '#52493d', faint: '#6b6153', line: '#d4c8b4', brass: '#8a5a12', walnut: '#3a2a1d', ok: '#1f702b', okBg: '#d4efd0', vague: '#8f5400', vagueBg: '#fbe5bd', miss: '#a3420f', missBg: '#f8dcc8', conf: '#a8261b' };
const SERIF = 'Newsreader, Georgia, serif', SANS = 'Plex, system-ui, sans-serif', MONO = 'PlexMono, monospace';
const EASE = Easing.bezier(0.22, 1, 0.36, 1);
const S = Object.fromEntries(T.scenes.map((s) => [s.id, s]));
const at = (id, sec = 0) => S[id].from + Math.round(sec * T.fps);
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

// ---------------------------------------------------------------- the stage: one browser window
const WIN = { x: 210, y: 92, w: 1500, h: 830 };
const VIEW = { w: WIN.w, h: WIN.h - 46 };
// Camera over a screenshot: keyframes give the source point at the viewport centre and a zoom (viewport px per source px).
function Shot({ src, size, keys }) {
  const f = useCurrentFrame();
  const pick = (k) => interpolate(f, keys.map((x) => x.f), keys.map((x) => x[k]), { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.inOut(Easing.cubic) });
  const z = pick('z'), cx = pick('x'), cy = pick('y');
  return <Img src={staticFile(`shots/${src}`)} style={{ position: 'absolute', width: size[0] * z, height: size[1] * z, left: VIEW.w / 2 - cx * z, top: VIEW.h / 2 - cy * z }} />;
}
const SIZES = { '01-landing.png': [2880, 1800], 's1.png': [1628, 2093], 's2.png': [1628, 3400], 's4.png': [1628, 3400], 'reply.png': [1620, 3500] };

function Browser({ children, opacity = 1, y = 0, scale = 1 }) {
  return (
    <div style={{ position: 'absolute', left: WIN.x, top: WIN.y, width: WIN.w, height: WIN.h, opacity, transform: `translateY(${y}px) scale(${scale})`, transformOrigin: '50% 50%', borderRadius: 18, overflow: 'hidden', background: C.paper, boxShadow: '0 2px 0 rgba(255,255,255,.7) inset, 0 30px 70px -30px rgba(60,40,15,.55), 0 0 0 1.5px ' + C.line }}>
      <div style={{ height: 46, background: C.band, borderBottom: `1.5px solid ${C.line}`, display: 'flex', alignItems: 'center', gap: 9, padding: '0 18px' }}>
        {[0, 1, 2].map((i) => <div key={i} style={{ width: 13, height: 13, borderRadius: 7, background: C.line }} />)}
        <div style={{ marginLeft: 18, flex: 1, maxWidth: 560, height: 28, borderRadius: 14, background: C.paper, border: `1.5px solid ${C.line}`, font: `500 15px ${MONO}`, color: C.faint, display: 'flex', alignItems: 'center', padding: '0 14px' }}>briefready-gamma.vercel.app</div>
      </div>
      <div style={{ position: 'absolute', left: 0, top: 46, width: VIEW.w, height: VIEW.h, overflow: 'hidden', background: C.bg }}>{children}</div>
    </div>
  );
}

// A screenshot shown in the window between two scene boundaries, with a cross-fade at both ends.
function Layer({ from, to, children }) {
  const f = useCurrentFrame();
  const o = Math.min(ramp(f, from, from + 14), 1 - ramp(f, to - 10, to));
  if (f < from - 1 || f > to + 1) return null;
  return <AbsoluteFill style={{ opacity: o }}>{children}</AbsoluteFill>;
}

// Labels placed beside the window
function Tag({ children, tone = 'ok', x, y, show, size = 34 }) {
  const f = useCurrentFrame();
  const t = ramp(f, show, show + 16);
  const bg = { ok: C.okBg, vague: C.vagueBg, miss: C.missBg, brass: '#f3e3c3', ink: C.ink }[tone];
  const fg = { ok: C.ok, vague: C.vague, miss: C.miss, brass: C.brass, ink: C.paper }[tone];
  return <div style={{ position: 'absolute', left: x, top: y, opacity: t, transform: `translateY(${(1 - t) * 18}px)`, background: bg, color: fg, font: `600 ${size}px ${SANS}`, padding: `${size * 0.32}px ${size * 0.6}px`, borderRadius: 999, boxShadow: '0 10px 24px -14px rgba(60,40,15,.5)', whiteSpace: 'nowrap' }}>{children}</div>;
}
function Big({ children, x, y, show, hide = 1e9, size = 64, color = C.ink, italic, w }) {
  const f = useCurrentFrame();
  const t = Math.min(ramp(f, show, show + 18), 1 - ramp(f, hide - 10, hide));
  return <div style={{ position: 'absolute', left: x, top: y, width: w, opacity: t, transform: `translateY(${(1 - t) * 22}px)`, font: `${italic ? 'italic ' : ''}400 ${size}px/1.08 ${SERIF}`, color, letterSpacing: '-0.01em' }}>{children}</div>;
}
// Highlight box over the viewport (viewport coordinates)
function Mark({ x, y, w, h, show, hide = 1e9, color = C.brass }) {
  const f = useCurrentFrame();
  const t = Math.min(ramp(f, show, show + 12), 1 - ramp(f, hide - 8, hide));
  return <div style={{ position: 'absolute', left: WIN.x + x, top: WIN.y + 46 + y, width: w * (0.6 + 0.4 * t), height: h, border: `4px solid ${color}`, borderRadius: 12, opacity: t, boxShadow: `0 0 0 9999px rgba(25,22,18,${0.18 * t})` }} />;
}

// ---------------------------------------------------------------- captions, from the same timing array
function chunks(text) {
  const words = text.split(/\s+/); const out = []; let cur = '';
  for (const w of words) { if ((cur + ' ' + w).trim().length > 46 && cur) { out.push(cur); cur = w; } else cur = (cur + ' ' + w).trim(); if (/[.?!:]$/.test(w) && cur.length > 22) { out.push(cur); cur = ''; } }
  if (cur) out.push(cur); return out;
}
function Captions() {
  const f = useCurrentFrame();
  for (const s of T.scenes) {
    if (f < s.voiceFrom || f >= s.voiceFrom + s.voiceFrames + 6) continue;
    const parts = chunks(s.text); const total = parts.reduce((a, p) => a + p.length, 0);
    let t = s.voiceFrom;
    for (const p of parts) { const len = (p.length / total) * s.voiceFrames; if (f < t + len) return <div style={{ position: 'absolute', left: 0, right: 0, bottom: 44, display: 'flex', justifyContent: 'center' }}><div style={{ background: 'rgba(25,22,18,.86)', color: '#fbf6ec', font: `500 34px/1.3 ${SANS}`, padding: '10px 26px', borderRadius: 12, maxWidth: 1500, textAlign: 'center' }}>{p.replace(/A S A P/g, 'ASAP').replace(/U P I I Ds/g, 'UPI IDs')}</div></div>; t += len; }
  }
  return null;
}

// ---------------------------------------------------------------- the opening: the client's message
function Bubble() {
  const f = useCurrentFrame();
  const a = at('hook', 0.2), end = at('solution', 1.4);
  const msg = 'Hi, need a modern website asap for my bakery. 3-4 pages. Budget around 40k.';
  const typed = Math.round(ramp(f, a + 4, at('hook', 5), 0, msg.length, Easing.linear));
  const moveT = ramp(f, at('solution', 0.2), end);
  const x = interpolate(moveT, [0, 1], [460, 1120]), y = interpolate(moveT, [0, 1], [300, 360]), sc = interpolate(moveT, [0, 1], [1, 0.42]);
  const o = 1 - ramp(f, end - 6, end + 4);
  if (f > end + 6) return null;
  const hl = (w, show, tone) => { const t = ramp(f, show, show + 10); return <span style={{ background: `linear-gradient(transparent 58%, ${tone} 58%)`, backgroundSize: `${t * 100}% 100%`, backgroundRepeat: 'no-repeat' }}>{w}</span>; };
  const shown = msg.slice(0, typed);
  const render = () => {
    const parts = shown.split(/(modern|asap)/);
    return parts.map((p, i) => p === 'modern' ? <span key={i}>{hl('modern', at('stakes', 0.2), C.vagueBg)}</span> : p === 'asap' ? <span key={i}>{hl('asap', at('stakes', 3.2), C.vagueBg)}</span> : <span key={i}>{p}</span>);
  };
  return (
    <div style={{ position: 'absolute', left: x, top: y, width: 1000, transform: `scale(${sc})`, transformOrigin: '0 0', opacity: o }}>
      <div style={{ font: `500 22px ${MONO}`, letterSpacing: '.14em', color: C.brass, marginBottom: 16, textTransform: 'uppercase', opacity: ramp(f, a, a + 12) }}>New message · client</div>
      <div style={{ background: '#e7f4dc', border: '2px solid #c8dfb4', borderRadius: '30px 30px 30px 8px', padding: '34px 42px', font: `400 56px/1.32 ${SANS}`, color: C.ink, boxShadow: '0 30px 60px -34px rgba(40,60,20,.5)', opacity: ramp(f, a, a + 10) }}>{render()}<span style={{ opacity: typed < msg.length && Math.floor(f / 8) % 2 ? 1 : 0, color: C.brass }}>|</span></div>
    </div>
  );
}
function Stakes() {
  const f = useCurrentFrame();
  const qs = [['How many pages?', 1600, 220, 0.2], ['Who writes the content?', 1500, 640, 1.6], ['What does “asap” mean?', 120, 760, 3.2]];
  const out = ramp(f, at('stakes', 8.6), at('stakes', 9.6));
  const cost = at('stakes', 9.4);
  const costOut = ramp(f, at('solution', 0), at('solution', 0.6));
  return (
    <>
      {qs.map(([q, x, y, s]) => { const t = ramp(f, at('stakes', s), at('stakes', s + 0.6)); return <div key={q} style={{ position: 'absolute', left: x > 1000 ? undefined : x, right: x > 1000 ? 1920 - x - 140 : undefined, top: y, opacity: t * (1 - out), transform: `translateY(${(1 - t) * 20}px) rotate(${x > 1000 ? 2 : -2}deg)`, font: `italic 400 58px ${SERIF}`, color: C.walnut }}>{q}</div>; })}
      <div style={{ position: 'absolute', left: 0, right: 0, top: 790, textAlign: 'center', opacity: ramp(f, cost, cost + 14) * (1 - costOut) }}>
        {['Disputes', 'Unpaid work', 'Missed deadlines'].map((w, i) => { const t = ramp(f, cost + i * 22, cost + i * 22 + 14); return <span key={w} style={{ display: 'inline-block', margin: '0 22px', opacity: t, font: `600 50px ${SANS}`, color: C.conf, borderBottom: `5px solid ${C.conf}`, paddingBottom: 4 }}>{w}</span>; })}
      </div>
    </>
  );
}

// ---------------------------------------------------------------- privacy masking
function Masking() {
  const f = useCurrentFrame();
  const a = at('privacy', 0.6);
  const swap = (from, to, s) => { const t = ramp(f, a + s, a + s + 14); return <span style={{ position: 'relative', display: 'inline-block' }}><span style={{ opacity: 1 - t, filter: `blur(${t * 6}px)` }}>{from}</span><span style={{ position: 'absolute', left: 0, top: 0, opacity: t, color: C.brass, font: `600 0.86em ${MONO}`, background: '#f3e3c3', borderRadius: 8, padding: '0 8px', whiteSpace: 'nowrap' }}>{to}</span></span>; };
  const o = Math.min(ramp(f, a - 10, a + 6), 1 - ramp(f, at('privacy', 9.4), at('privacy', 10.2)));
  const nums = at('privacy', 9.8);
  return (
    <>
      <div style={{ position: 'absolute', left: 220, top: 250, width: 1480, opacity: o }}>
        <div style={{ font: `500 22px ${MONO}`, letterSpacing: '.14em', color: C.brass, marginBottom: 22 }}>WHAT REACHES THE AI</div>
        <div style={{ background: C.paper, border: `2px solid ${C.line}`, borderRadius: 24, padding: '40px 48px', font: `400 50px/1.5 ${SANS}`, color: C.ink }}>
          Call me on {swap('98765 43210', 'PHONE_1', 60)}. Aadhaar {swap('2345 6789 0123', 'AADHAAR_1', 100)}, pay to {swap('sweetcrumbs@okaxis', 'UPI_1', 140)}.
        </div>
        <div style={{ font: `400 30px ${SANS}`, color: C.muted, marginTop: 22, opacity: ramp(f, a + 170, a + 190) }}>Synthetic example. Nothing is stored on our server.</div>
      </div>
      {[['170 / 170', 'automated tests'], ['16 / 16', 'security checks']].map(([n, l], i) => { const t = Math.min(ramp(f, nums + i * 20, nums + i * 20 + 18), 1 - ramp(f, at('honest', 0), at('honest', 0.6))); return <div key={n} style={{ position: 'absolute', left: 360 + i * 640, top: 380, opacity: t, transform: `translateY(${(1 - t) * 24}px)` }}><div style={{ font: `400 150px/1 ${SERIF}`, color: C.ink }}>{n}</div><div style={{ font: `500 30px ${MONO}`, letterSpacing: '.12em', color: C.brass, marginTop: 14, textTransform: 'uppercase' }}>{l}</div></div>; })}
    </>
  );
}

function AnswerPhone() {
  const f = useCurrentFrame();
  const a = at('improve12', 3.6), out = at('improve12', 9.6);
  const t = Math.min(ramp(f, a, a + 18), 1 - ramp(f, out, out + 12));
  return (
    <div style={{ position: 'absolute', left: 1330, top: 150, width: 390, height: 760, borderRadius: 56, background: C.walnut, padding: 16, opacity: t, transform: `translateY(${(1 - t) * 40}px)`, boxShadow: '0 40px 80px -40px rgba(30,20,10,.7)' }}>
      <div style={{ width: '100%', height: '100%', borderRadius: 42, background: C.bg, padding: '56px 26px', boxSizing: 'border-box' }}>
        <div style={{ font: `400 34px/1.1 ${SERIF}`, color: C.ink, marginBottom: 22 }}>Sweet Crumbs: a few questions</div>
        {[['Which payment provider?', 'Razorpay'], ['Who writes the text?', 'My sister'], ['Pages: 3 or 4?', '']].map(([q, ans], i) => { const s = ramp(f, a + 20 + i * 18, a + 34 + i * 18); const typed = ans.slice(0, Math.round(ramp(f, a + 60 + i * 26, a + 80 + i * 26, 0, ans.length, Easing.linear))); return <div key={q} style={{ background: C.paper, border: `1.5px solid ${C.line}`, borderRadius: 16, padding: '14px 16px', marginBottom: 14, opacity: s }}><div style={{ font: `600 21px ${SANS}`, color: C.ink }}>{q}</div><div style={{ marginTop: 8, height: 34, borderRadius: 8, border: `1.5px solid ${C.line}`, font: `400 20px/34px ${SANS}`, padding: '0 10px', color: C.ok }}>{typed}</div></div>; })}
        <div style={{ marginTop: 18, background: C.ink, color: C.paper, font: `600 22px ${SANS}`, textAlign: 'center', padding: '14px 0', borderRadius: 14 }}>Send answers</div>
      </div>
    </div>
  );
}

function Close() {
  const f = useCurrentFrame();
  const a = at('close', 0);
  const t = ramp(f, a, a + 20);
  return (
    <AbsoluteFill style={{ background: `linear-gradient(160deg, #2a1d14, #4a3322 60%, #3a2a1d)`, opacity: t, alignItems: 'center', justifyContent: 'center' }}>
      <div style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: 8, background: '#b8873a' }} />
      <div style={{ textAlign: 'center', color: '#f3e6cf' }}>
        <div style={{ font: `400 150px/1 ${SERIF}`, letterSpacing: '-0.01em', transform: `translateY(${(1 - t) * 20}px)` }}>BriefReady</div>
        <div style={{ font: `italic 400 52px ${SERIF}`, color: '#efe2c9', marginTop: 34, opacity: ramp(f, a + 30, a + 50) }}>Don't assume. Understand before you build.</div>
        <div style={{ font: `500 30px ${MONO}`, letterSpacing: '.08em', color: '#d9b77a', marginTop: 56, opacity: ramp(f, a + 60, a + 80) }}>briefready-gamma.vercel.app</div>
        <div style={{ font: `500 22px ${MONO}`, letterSpacing: '.18em', color: '#b99a6a', marginTop: 20, opacity: ramp(f, a + 70, a + 90), textTransform: 'uppercase' }}>Team Kaizen · CodeCrafters India 2026</div>
      </div>
    </AbsoluteFill>
  );
}

// ---------------------------------------------------------------- the film
export const Pitch = () => {
  useFonts();
  const f = useCurrentFrame();
  // The browser window enters with the solution and stays until privacy; it steps back for the privacy and honest beats.
  const winIn = ramp(f, at('solution', 0.4), at('solution', 1.6));
  const winOut = ramp(f, at('privacy', 0), at('privacy', 0.7));
  const winBack = ramp(f, at('close', -0.6), at('close', 0));
  const sc = S;
  const L = (id, sec) => at(id, sec);
  return (
    <AbsoluteFill style={{ background: C.bg }}><div style={{ position: 'absolute', left: 0, top: 0, width: 1920, height: 1080, transform: 'scale(0.6666667)', transformOrigin: '0 0' }}>
      <div style={{ position: 'absolute', left: 0, right: 0, top: 0, height: 12, background: 'linear-gradient(90deg,#2c1f15,#5a4029 40%,#3a2a1d)' }} />
      <div style={{ position: 'absolute', left: 0, right: 0, top: 12, height: 3, background: '#b8873a', opacity: 0.7 }} />
      {T.scenes.map((s) => <Sequence key={s.id} from={s.voiceFrom} durationInFrames={s.voiceFrames + 4}><Audio src={staticFile(`vo/${s.id}.wav`)} /></Sequence>)}

      <Bubble />
      <Stakes />

      <Browser opacity={winIn * (1 - winOut)} y={(1 - winIn) * 60} scale={1 - 0.04 * winOut}>
        {/* solution: the landing page, then the import row */}
        <Layer from={L('solution', 0.4)} to={sc.labels.from + 6}>
          <Shot src="01-landing.png" size={SIZES['01-landing.png']} keys={[{ f: L('solution', 0.4), x: 1440, y: 900, z: 0.52 }, { f: L('solution', 5), x: 1440, y: 900, z: 0.52 }, { f: L('solution', 8), x: 1850, y: 1080, z: 0.85 }]} />
        </Layer>
        {/* labels + trust: stage 1 */}
        <Layer from={sc.labels.from} to={sc.questions.from + 6}>
          <Shot src="s1.png" size={SIZES['s1.png']} keys={[{ f: L('labels', 0), x: 814, y: 700, z: 0.92 }, { f: L('labels', 3), x: 814, y: 1260, z: 0.92 }, { f: L('labels', 9), x: 814, y: 1600, z: 0.92 }, { f: L('trust', 1), x: 760, y: 1368, z: 1.6 }, { f: L('trust', 12), x: 760, y: 1368, z: 1.75 }]} />
        </Layer>
        {/* questions: stage 2 */}
        <Layer from={sc.questions.from} to={sc.improve12.from + 6}>
          <Shot src="s2.png" size={SIZES['s2.png']} keys={[{ f: L('questions', 0), x: 814, y: 760, z: 1.0 }, { f: L('questions', 4), x: 814, y: 760, z: 1.0 }, { f: L('questions', 6.4), x: 814, y: 2960, z: 1.15 }]} />
        </Layer>
        {/* improvements 1 and 2: landing import row */}
        <Layer from={sc.improve12.from} to={sc.replies.from + 6}>
          <Shot src="01-landing.png" size={SIZES['01-landing.png']} keys={[{ f: L('improve12', 0), x: 1440, y: 900, z: 0.52 }, { f: L('improve12', 9), x: 1440, y: 900, z: 0.52 }, { f: L('improve12', 11), x: 1850, y: 1253, z: 1.05 }]} />
        </Layer>
        {/* improvement 3: the reply check */}
        <Layer from={sc.replies.from} to={sc.brief.from + 6}>
          <Shot src="reply.png" size={SIZES['reply.png']} keys={[{ f: L('replies', 0), x: 810, y: 420, z: 0.95 }, { f: L('replies', 4), x: 810, y: 420, z: 0.95 }, { f: L('replies', 7), x: 810, y: 900, z: 1.05 }, { f: L('replies', 16), x: 810, y: 900, z: 1.05 }, { f: L('replies', 19), x: 810, y: 1400, z: 0.9 }]} />
        </Layer>
        {/* brief: stage 4 */}
        <Layer from={sc.brief.from} to={sc.privacy.from + 8}>
          <Shot src="s4.png" size={SIZES['s4.png']} keys={[{ f: L('brief', 0), x: 814, y: 1000, z: 0.95 }, { f: L('brief', 3), x: 814, y: 1500, z: 0.95 }, { f: L('brief', 6), x: 760, y: 2070, z: 1.25 }]} />
        </Layer>
      </Browser>

      {/* labels beside the window */}
      <Tag tone="ok" x={1500} y={170} show={L('labels', 3.2)}>Confirmed</Tag>
      <Tag tone="vague" x={1500} y={250} show={L('labels', 6.6)}>Unclear</Tag>
      <Tag tone="miss" x={1500} y={330} show={L('labels', 10.6)}>Missing</Tag>
      {(() => { const t = 1 - ramp(f, sc.trust.from, sc.trust.from + 10); return t > 0 && f > L('labels', 3) ? null : null; })()}
      <Mark x={150} y={380} w={1200} h={70} show={L('trust', 3.4)} hide={sc.questions.from} />
      <Tag tone="ink" x={1140} y={150} show={L('trust', 2)} size={40}>Only code confirms</Tag>
      <Tag tone="brass" x={1420} y={170} show={L('questions', 1.2)}>Key decision first</Tag>
      <Tag tone="brass" x={1460} y={170} show={L('questions', 6.6)} size={30}>“before Diwali” → a date to confirm</Tag>
      <AnswerPhone />
      <Tag tone="brass" x={260} y={170} show={L('improve12', 4)}>1 · Client answer link</Tag>
      <Tag tone="brass" x={260} y={170} show={L('improve12', 9.8)}>2 · Email import</Tag>
      <Tag tone="brass" x={260} y={150} show={L('replies', 0.6)}>3 · Scope changes across replies</Tag>
      <Big x={1380} y={760} w={480} size={90} show={L('replies', 18.6)} hide={sc.brief.from}>13 of 15</Big>
      <Big x={1380} y={860} w={480} size={30} show={L('replies', 19)} hide={sc.brief.from} color={C.brass}>conflicts caught, locked test set</Big>
      <Tag tone="vague" x={1270} y={150} show={L('brief', 5.6)}>TO BE CONFIRMED</Tag>

      <Masking />
      {/* honest */}
      <Big x={220} y={200} w={1480} size={78} show={L('honest', 0.3)} hide={sc.close.from}>Not done yet: a test with real users.</Big>
      {['A real-user test first', 'Faster loading on phones', 'Questions in Hindi'].map((r, i) => <Tag key={r} tone="brass" x={220} y={420 + i * 110} show={L('honest', 4.4 + i * 1.6)} size={40}>{`${i + 1} · ${r}`}</Tag>)}
      {f >= sc.close.from - 2 && <Close />}
      {f < sc.close.from && <Captions />}
    </div></AbsoluteFill>
  );
};
