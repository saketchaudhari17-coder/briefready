// Synthesises each line with the Windows speech engine (offline), then writes src/timings.json from the WAV lengths.
// Usage: node tools/voice.mjs [VoiceName]   (default: Microsoft David Desktop)
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { SCRIPT } from './script.mjs';
const VOICE = process.argv[2] || 'Microsoft David Desktop';
const OUT = path.resolve('public/vo');
fs.mkdirSync(OUT, { recursive: true });
const ps = `Add-Type -AssemblyName System.Speech
$s = New-Object System.Speech.Synthesis.SpeechSynthesizer
$s.SelectVoice('${VOICE}')
$s.Rate = -1
$items = Get-Content -Raw -Encoding UTF8 '${path.resolve('tools/_lines.json').replace(/\\/g, '/')}' | ConvertFrom-Json
foreach ($i in $items) {
  $fmt = New-Object System.Speech.AudioFormat.SpeechAudioFormatInfo(24000, [System.Speech.AudioFormat.AudioBitsPerSample]::Sixteen, [System.Speech.AudioFormat.AudioChannel]::Mono)
  $s.SetOutputToWaveFile($i.file, $fmt)
  $s.Speak($i.text)
  $s.SetOutputToNull()
}`;
fs.writeFileSync('tools/_lines.json', JSON.stringify(SCRIPT.map((s) => ({ file: path.join(OUT, `${s.id}.wav`), text: s.text }))));
fs.writeFileSync('tools/_voice.ps1', ps);
const r = spawnSync('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', 'tools/_voice.ps1'], { encoding: 'utf8' });
if (r.status !== 0) { console.error(r.stderr || r.stdout); process.exit(1); }
const wavSeconds = (f) => { const b = fs.readFileSync(f); let o = 12; while (o < b.length) { const id = b.toString('ascii', o, o + 4), sz = b.readUInt32LE(o + 4); if (id === 'data') return sz / b.readUInt32LE(28); o += 8 + sz; } throw new Error(f); };
const FPS = 30, LEAD = 12, TAIL = 14; // frames of air before and after each line
let at = 0;
const scenes = SCRIPT.map((s) => { const sec = wavSeconds(path.join(OUT, `${s.id}.wav`)); const frames = LEAD + Math.ceil(sec * FPS) + TAIL; const sc = { id: s.id, text: s.text, from: at, frames, voiceFrom: at + LEAD, voiceFrames: Math.ceil(sec * FPS) }; at += frames; return sc; });
fs.writeFileSync('src/timings.json', JSON.stringify({ fps: FPS, total: at + 45, voice: VOICE, scenes }, null, 2));
fs.rmSync('tools/_lines.json'); fs.rmSync('tools/_voice.ps1');
console.log(`${VOICE}: ${scenes.length} lines, ${(at / FPS).toFixed(1)} s`);
for (const s of scenes) console.log(s.id, (s.frames / FPS).toFixed(1));
