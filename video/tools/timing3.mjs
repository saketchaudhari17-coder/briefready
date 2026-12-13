// Builds src/timings3.json from public/vo3/*.mp3 lengths and their word timestamps.
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
const FP = 'node_modules/@remotion/compositor-win32-x64-msvc/ffprobe.exe';
const lines = JSON.parse(fs.readFileSync('tools/script3.json', 'utf8'));
const FPS = 30, LEAD = 5, TAIL = 4;
let at = 0;
const scenes = lines.map((l) => {
  const sec = +execFileSync(FP, ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', `public/vo3/${l.id}.mp3`]).toString().trim();
  const wl = JSON.parse(fs.readFileSync(`public/vo3/${l.id}.words.json`, 'utf8')).at(-1); const vf = Math.min(Math.ceil(sec * FPS), Math.ceil((wl.t + wl.d + 0.35) * FPS));
  const words = JSON.parse(fs.readFileSync(`public/vo3/${l.id}.words.json`, 'utf8')).map((w) => ({ w: w.w, f: at + LEAD + Math.round(w.t * FPS), e: at + LEAD + Math.round((w.t + w.d) * FPS) }));
  for (let i = 0; i < words.length - 1; i++) { const a = words[i], b = words[i + 1], c = words[i + 2]; if (a.w === 'U' && b.w === 'P' && c && /^I/.test(c.w)) { a.w = 'UPI' + c.w.slice(1); a.e = c.e; words.splice(i + 1, 2); } else if (a.w === 'Brief' && /^Ready/.test(b.w)) { a.w = 'BriefReady' + b.w.slice(5); a.e = b.e; words.splice(i + 1, 1); } }
  const s = { id: l.id, from: at, frames: LEAD + vf + TAIL, voiceFrom: at + LEAD, voiceFrames: vf, words };
  at += s.frames; return s;
});
const last = scenes.at(-1); last.frames += 60;
fs.writeFileSync('src/timings3.json', JSON.stringify({ fps: FPS, total: at + 60, scenes }));
console.log((at + 60) / FPS, 's');
