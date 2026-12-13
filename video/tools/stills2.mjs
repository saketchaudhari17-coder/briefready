// Bundles once and renders stills at the given frames (or 2 per scene) to out/s2/.
import { bundle } from '@remotion/bundler';
import { renderStill, selectComposition } from '@remotion/renderer';
import fs from 'node:fs';
import path from 'node:path';
const ID = process.env.COMP || 'Pitch2'; const T = JSON.parse(fs.readFileSync(ID === 'Pitch3' ? 'src/timings3.json' : 'src/timings2.json', 'utf8'));
let frames = process.argv.slice(2).map(Number);
if (!frames.length) frames = T.scenes.flatMap((s) => [s.from + Math.round(s.frames * 0.35), s.from + Math.round(s.frames * 0.8)]);
fs.mkdirSync('out/s2', { recursive: true });
const serveUrl = await bundle({ entryPoint: path.resolve('src/index.jsx') });
const browserExecutable = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const composition = await selectComposition({ serveUrl, id: ID, browserExecutable });
for (const frame of frames) await renderStill({ serveUrl, composition, frame, output: `out/s2/f${String(frame).padStart(4, '0')}.png`, browserExecutable, scale: ID === 'Pitch3' ? 0.5 : 0.75 });
console.log(frames.join(' '));
