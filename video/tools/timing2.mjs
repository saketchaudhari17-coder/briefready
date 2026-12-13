// Builds src/timings2.json from public/vo2/*.mp3 lengths and their word timestamps.
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
const FP = 'node_modules/@remotion/compositor-win32-x64-msvc/ffprobe.exe';
const lines = JSON.parse(fs.readFileSync('tools/script2.json', 'utf8'));
const FPS = 30, LEAD = 5, TAIL = 6;
let at = 0;
const scenes = lines.map((l) => {
  const sec = +execFileSync(FP, ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', `public/vo2/${l.id}.mp3`]).toString().trim();
  const wl = JSON.parse(fs.readFileSync(`public/vo2/${l.id}.words.json`, 'utf8')).at(-1); const vf = Math.min(Math.ceil(sec * FPS), Math.ceil((wl.t + wl.d + 0.35) * FPS));
  const words = JSON.parse(fs.readFileSync(`public/vo2/${l.id}.words.json`, 'utf8')).map((w) => ({ w: w.w, f: at + LEAD + Math.round(w.t * FPS), e: at + LEAD + Math.round((w.t + w.d) * FPS) }));
  const s = { id: l.id, from: at, frames: LEAD + vf + TAIL, voiceFrom: at + LEAD, voiceFrames: vf, words };
  at += s.frames; return s;
});
const last = scenes.at(-1); last.frames += 60;
fs.writeFileSync('src/timings2.json', JSON.stringify({ fps: FPS, total: at + 60, scenes }));
console.log((at + 60) / FPS, 's');
