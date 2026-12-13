// Bundles once and renders stills at the given frames (or 2 per scene) to out/s2/.
import { bundle } from '@remotion/bundler';
import { renderStill, selectComposition } from '@remotion/renderer';
import fs from 'node:fs';
import path from 'node:path';
const T = JSON.parse(fs.readFileSync('src/timings2.json', 'utf8'));
let frames = process.argv.slice(2).map(Number);
if (!frames.length) frames = T.scenes.flatMap((s) => [s.from + Math.round(s.frames * 0.35), s.from + Math.round(s.frames * 0.8)]);
fs.mkdirSync('out/s2', { recursive: true });
const serveUrl = await bundle({ entryPoint: path.resolve('src/index.jsx') });
const browserExecutable = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const composition = await selectComposition({ serveUrl, id: 'Pitch2', browserExecutable });
for (const frame of frames) await renderStill({ serveUrl, composition, frame, output: `out/s2/f${String(frame).padStart(4, '0')}.png`, browserExecutable, scale: 0.75 });
console.log(frames.join(' '));
