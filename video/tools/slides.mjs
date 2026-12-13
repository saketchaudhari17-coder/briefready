// Fast path: one designed slide per scene (from the real screenshots), then ffmpeg joins slide + voice line per scene.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { chromium } from 'file:///C:/BriefreadyAI/tests/browser/node_modules/playwright-core/index.mjs';
const T = JSON.parse(fs.readFileSync('src/timings.json', 'utf8'));
const FF = path.resolve('node_modules/@remotion/compositor-win32-x64-msvc/ffmpeg.exe');
const SH = (f) => 'file:///' + path.resolve('public/shots', f).replace(/\\/g, '/');
const FONT = (f) => 'file:///' + path.resolve('public/fonts', f).replace(/\\/g, '/');
const SIZE = { '01-landing.png': 2880, 's1.png': 1628, 's2.png': 1628, 's4.png': 1628, 'reply.png': 1620, 'trade.png': 1620 };
const shot = (f, top, h, w = 700) => `<div class="shot" style="width:${w}px;aspect-ratio:${SIZE[f]}/${h}"><img src="${SH(f)}" style="margin-top:calc(-${top}/${SIZE[f]}*100%)"></div>`;
const tag = (t, c) => `<span class="tag ${c}">${t}</span>`;
const two = (k, h, sub, right) => `<div class="two"><div class="l"><div class="k">${k}</div><h1>${h}</h1>${sub ? `<p>${sub}</p>` : ''}</div><div class="r">${right}</div></div>`;
const S = {
  hook: `<div class="center"><div class="k">New message from a client</div><div class="bubble">Hi, need a <u class="v">modern</u> website <u class="v">asap</u> for my bakery. 3-4 pages. Budget around 40k.</div></div>`,
  stakes: `<div class="center"><div class="qs"><i>How many pages?</i><i>Who writes the content?</i><i>What does "asap" mean?</i></div><div class="cost"><b>Disputes</b><b>Unpaid work</b><b>Missed deadlines</b></div></div>`,
  solution: two('The fix', 'BriefReady', 'Paste a client message, or import it from Gmail, an email file or your voice.', shot('01-landing.png', 0, 1800, 720)),
  labels: two('Stage 1 · Understood', 'Three labels, never a guess', `${tag('Confirmed', 'ok')}<br>${tag('Unclear', 'va')}<br>${tag('Missing', 'mi')}`, shot('s1.png', 1000, 1060, 640)),
  trust: two('Our one rule', 'Only code confirms', 'Every confirmed point quotes the client. Code checks each quote against the original, character by character.', shot('s1.png', 1000, 560, 720)),
  questions: two('Stage 2 · Clarify', 'Gaps become questions', 'Most important first, ready for WhatsApp. "Before Diwali" becomes a date to confirm.', shot('s2.png', 330, 720, 720)),
  improve12: `<div class="center"><div class="k">Round 2 promises, delivered</div><div class="cards"><div class="card"><div class="n">1</div><h2>Client answer link</h2><p>The client answers on their phone. No account needed. You approve every answer.</p></div><div class="card"><div class="n">2</div><h2>Email import</h2><p>From Gmail or an email file, with old quoted text removed.</p></div><div class="card dim"><div class="n">3</div><h2>Offline Vendor Mode</h2><p>Next.</p></div></div></div>`,
  vendor: two('Improvement 3 · Offline Vendor Mode', 'Built for shop orders', 'Detects the trade, asks what blocks the price first, and copies questions in Hinglish. 12 trades. Works without the AI.', shot('trade.png', 0, 1165, 680)),
  replies: two('Also delivered · The client replies', '"3-4 pages" became "6"', 'Both quotes side by side, a scope warning, and no side picked.<br><br><span class="big">13 of 15</span><br>conflicts caught on the locked test set.', shot('reply.png', 505, 1080, 640)),
  brief: two('Stage 4 · Final brief', 'Confirmed points only', `Everything else reads ${tag('TO BE CONFIRMED', 'va')}<br>Edit, export as PDF, or share.`, shot('s4.png', 449, 1150, 640)),
  privacy: `<div class="center"><div class="k">Privacy and testing</div><div class="mask">Call me on <s>98765 43210</s> <em>PHONE_1</em>, pay to <s>sweetcrumbs@okaxis</s> <em>UPI_1</em></div><p class="note">Masked before the AI. Nothing stored on our server. (Synthetic example.)</p><div class="nums"><div><span class="big">170</span>automated tests pass</div><div><span class="big">16</span>security checks pass</div></div></div>`,
  honest: `<div class="center"><div class="k">Honest about limits</div><h1>Not done yet: a test with real users.</h1><div class="road"><span>1 · A real-user test first</span><span>2 · Faster loading on phones</span><span>3 · Questions in Hindi</span></div></div>`,
  close: `<div class="end"><div class="logo">BriefReady</div><div class="tl">Don't assume. Understand before you build.</div><div class="url">briefready-gamma.vercel.app</div><div class="team">Team Kaizen · CodeCrafters India 2026</div></div>`,
};
const css = `@font-face{font-family:N;src:url(${FONT('newsreader-latin-opsz-normal.woff2')})}@font-face{font-family:N;font-style:italic;src:url(${FONT('newsreader-latin-opsz-italic.woff2')})}
@font-face{font-family:P;font-weight:400;src:url(${FONT('ibm-plex-sans-latin-400-normal.woff2')})}@font-face{font-family:P;font-weight:600;src:url(${FONT('ibm-plex-sans-latin-600-normal.woff2')})}@font-face{font-family:M;src:url(${FONT('ibm-plex-mono-latin-500-normal.woff2')})}
*{margin:0;box-sizing:border-box}body{width:1280px;height:720px;background:#f6f1e7;color:#191612;font:400 22px/1.45 P;overflow:hidden;position:relative}
body:before{content:"";position:absolute;inset:0 0 auto;height:8px;background:linear-gradient(90deg,#2c1f15,#5a4029 40%,#3a2a1d);border-bottom:2px solid #b8873a}
.k{font:500 15px M;letter-spacing:.16em;text-transform:uppercase;color:#8a5a12;margin-bottom:14px}h1{font:400 50px/1.06 N;letter-spacing:-.01em;margin-bottom:18px}h2{font:400 30px/1.1 N;margin:10px 0}p{color:#52493d}
.two{display:flex;align-items:center;gap:44px;height:100%;padding:30px 56px}.l{flex:1}.r{flex:none}
.shot{overflow:hidden;border-radius:14px;border:1.5px solid #d4c8b4;background:#fdfaf4;box-shadow:0 24px 50px -26px rgba(60,40,15,.55);max-height:640px}.shot img{display:block;width:100%}
.tag{display:inline-block;font:600 26px P;padding:8px 22px;border-radius:99px;margin:6px 0}.ok{background:#d4efd0;color:#1f702b}.va{background:#fbe5bd;color:#8f5400;font-size:20px}.mi{background:#f8dcc8;color:#a3420f}.l .tag.va{font-size:26px}p .tag.va{font-size:18px;padding:4px 14px}
.center{height:100%;display:flex;flex-direction:column;justify-content:center;align-items:center;text-align:center;padding:40px 90px}
.bubble{background:#e7f4dc;border:2px solid #c8dfb4;border-radius:28px 28px 28px 8px;padding:34px 44px;font:400 42px/1.35 P;text-align:left;max-width:960px;box-shadow:0 26px 50px -30px rgba(40,60,20,.5)}u.v{text-decoration:none;background:linear-gradient(transparent 58%,#fbe5bd 58%)}
.qs{display:flex;flex-direction:column;gap:18px;font:italic 400 52px N;color:#3a2a1d}.cost{margin-top:56px;display:flex;gap:40px}.cost b{font:600 36px P;color:#a8261b;border-bottom:4px solid #a8261b}
.cards{display:flex;gap:26px;margin-top:10px}.card{width:340px;text-align:left;background:#fdfaf4;border:1.5px solid #d4c8b4;border-radius:18px;padding:28px}.card.dim{opacity:.45}.n{font:400 56px N;color:#8a5a12}
.big{font:400 72px/1 N;color:#191612}.mask{font:400 36px/1.6 P;background:#fdfaf4;border:1.5px solid #d4c8b4;border-radius:18px;padding:28px 36px}.mask s{color:#a3420f}.mask em{font:500 28px M;font-style:normal;color:#8a5a12;background:#f3e3c3;border-radius:8px;padding:2px 10px}
.note{margin:14px 0 34px}.nums{display:flex;gap:120px}.nums div{display:flex;flex-direction:column;font:500 16px M;letter-spacing:.12em;text-transform:uppercase;color:#8a5a12}.nums .big{font-size:96px;margin-bottom:8px}
.road{display:flex;flex-direction:column;gap:16px;margin-top:20px}.road span{background:#f3e3c3;color:#8a5a12;font:600 28px P;padding:12px 30px;border-radius:99px}
.end{position:absolute;inset:0;background:linear-gradient(160deg,#2a1d14,#4a3322 60%,#3a2a1d);color:#f3e6cf;display:flex;flex-direction:column;align-items:center;justify-content:center;border-bottom:6px solid #b8873a}.logo{font:400 110px/1 N}.tl{font:italic 400 38px N;margin-top:26px}.url{font:500 22px M;color:#d9b77a;margin-top:44px}.team{font:500 15px M;letter-spacing:.18em;text-transform:uppercase;color:#b99a6a;margin-top:14px}`;
const OUT = path.resolve('out/fast'); fs.mkdirSync(OUT, { recursive: true });
const b = await chromium.launch({ channel: 'chrome', headless: true });
const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
for (const s of T.scenes) {
  fs.writeFileSync(`${OUT}/slide.html`, `<!doctype html><meta charset="utf-8"><style>${css}</style>${S[s.id]}`); await p.goto('file:///' + `${OUT}/slide.html`.replace(/\\/g, '/'), { waitUntil: 'load' });
  await p.evaluate(() => document.fonts.ready);
  await p.screenshot({ path: `${OUT}/${s.id}.png` });
}
await b.close();
const list = [];
for (const s of T.scenes) {
  const dur = (s.frames / T.fps).toFixed(3), seg = `${OUT}/${s.id}.mp4`;
  execFileSync(FF, ['-y', '-loglevel', 'error', '-loop', '1', '-framerate', '30', '-i', `${OUT}/${s.id}.png`, '-i', path.resolve(`public/vo/${s.id}.wav`),
    '-filter_complex', `[0:v]format=yuv420p[v];[1:a]adelay=400|400,apad,aresample=48000[a]`, '-map', '[v]', '-map', '[a]',
    '-t', dur, '-c:v', 'libx264', '-preset', 'veryfast', '-tune', 'stillimage', '-crf', '20', '-c:a', 'aac', '-b:a', '160k', '-ac', '2', seg]);
  list.push(`file '${seg.replace(/\\/g, '/')}'`);
}
fs.writeFileSync(`${OUT}/list.txt`, list.join('\n'));
execFileSync(FF, ['-y', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', `${OUT}/list.txt`, '-c', 'copy', '-movflags', '+faststart', path.resolve('out/BriefReady-Pitch.mp4')]);
console.log('done', fs.statSync('out/BriefReady-Pitch.mp4').size);
