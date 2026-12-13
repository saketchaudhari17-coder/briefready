// Encodes raw/<clip> frame folders into public/clips/<clip>.mp4 (30 fps). Real-time clips use their timestamps.
import fs from 'node:fs'; import path from 'node:path'; import { execFileSync } from 'node:child_process';
const FF = path.resolve('node_modules/@remotion/compositor-win32-x64-msvc/ffmpeg.exe');
fs.mkdirSync('public/clips', { recursive: true });
const out = {};
for (const name of fs.readdirSync('raw')) {
  const d = path.resolve('raw', name); const frames = fs.readdirSync(d).filter((f) => f.endsWith('.jpg')).sort();
  const dst = path.resolve('public/clips', `${name}.mp4`);
  const enc = ['-c:v', 'libx264', '-preset', 'medium', '-crf', '17', '-bf', '0', '-g', '10', '-pix_fmt', 'yuv420p', '-r', '30', '-movflags', '+faststart', dst];
  if (fs.existsSync(path.join(d, 'times.json'))) {
    const t = JSON.parse(fs.readFileSync(path.join(d, 'times.json'), 'utf8'));
    const lines = ['ffconcat version 1.0'];
    frames.forEach((f, i) => { lines.push(`file '${path.join(d, f).replace(/\\/g, '/')}'`); lines.push(`duration ${Math.max(1 / 30, (t[i + 1] ?? t[i] + 1) - t[i]).toFixed(4)}`); });
    lines.push(`file '${path.join(d, frames.at(-1)).replace(/\\/g, '/')}'`);
    fs.writeFileSync(path.join(d, 'list.ffconcat'), lines.join('\n'));
    execFileSync(FF, ['-y', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', path.join(d, 'list.ffconcat'), ...enc]);
  } else {
    execFileSync(FF, ['-y', '-loglevel', 'error', '-framerate', '30', '-i', path.join(d, '%05d.jpg'), ...enc]);
  }
  const FP = FF.replace('ffmpeg.exe', 'ffprobe.exe');
  out[name] = +execFileSync(FP, ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', dst]).toString().trim();
}
fs.writeFileSync('src/clips.json', JSON.stringify(out, null, 1)); console.log(out);
