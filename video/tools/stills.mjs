// Renders one still inside each scene (at the given fraction of the scene) to out/stills/.
import { execSync } from 'node:child_process';
import fs from 'node:fs';
const T = JSON.parse(fs.readFileSync('src/timings.json', 'utf8'));
const frac = Number(process.argv[2] ?? 0.6);
const only = process.argv[3];
fs.mkdirSync('out/stills', { recursive: true });
const frames = T.scenes.filter((s) => !only || s.id === only).map((s) => [s.id, s.from + Math.round(s.frames * frac)]);
for (const [id, fr] of frames) {
  execSync(`npx remotion still src/index.jsx Pitch out/stills/${id}-${Math.round(frac * 100)}.png --frame=${fr} --scale=0.5 --browser-executable="C:/Program Files/Google/Chrome/Application/chrome.exe" --log=error`, { stdio: 'inherit' });
}
console.log(frames.map((x) => x.join('@')).join(' '));
