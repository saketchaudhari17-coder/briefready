// Generates the music bed and sound effects (original, made in code; no third-party audio).
import fs from 'node:fs';
const SR = 44100;
fs.mkdirSync('public/sfx', { recursive: true });
function wav(name, data, ch = 1) {
  const n = data.length / ch, buf = Buffer.alloc(44 + data.length * 2);
  buf.write('RIFF', 0); buf.writeUInt32LE(36 + data.length * 2, 4); buf.write('WAVEfmt ', 8); buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(ch, 22);
  buf.writeUInt32LE(SR, 24); buf.writeUInt32LE(SR * 2 * ch, 28); buf.writeUInt16LE(2 * ch, 32); buf.writeUInt16LE(16, 34); buf.write('data', 36); buf.writeUInt32LE(data.length * 2, 40);
  let peak = 0; for (const v of data) peak = Math.max(peak, Math.abs(v)); const g = peak > 0 ? 0.89 / peak : 1;
  data.forEach((v, i) => buf.writeInt16LE(Math.round(v * g * 32767), 44 + i * 2));
  fs.writeFileSync(`public/sfx/${name}.wav`, buf); console.log(name, (n / SR).toFixed(2) + 's');
}
let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1;
const hz = (m) => 440 * Math.pow(2, (m - 69) / 12);

// --- whoosh: band-limited noise sweeping up then down
{ const L = Math.round(0.55 * SR), d = new Float64Array(L); let lp = 0, lp2 = 0;
  for (let i = 0; i < L; i++) { const t = i / L; const env = Math.sin(Math.PI * Math.pow(t, 0.7)) ** 2; const c = 0.02 + 0.25 * Math.sin(Math.PI * t); lp += c * (rnd() - lp); lp2 += c * (lp - lp2); d[i] = (lp - lp2 * 0.6) * env; }
  wav('whoosh', d); }
// --- click: short UI tick
{ const L = Math.round(0.06 * SR), d = new Float64Array(L);
  for (let i = 0; i < L; i++) { const t = i / SR; d[i] = (Math.sin(2 * Math.PI * 2200 * t) * 0.6 + rnd() * 0.4) * Math.exp(-t * 140); } wav('click', d); }
// --- pop: soft bubble for labels
{ const L = Math.round(0.14 * SR), d = new Float64Array(L); let ph = 0;
  for (let i = 0; i < L; i++) { const t = i / SR; const f = 900 * Math.exp(-t * 18) + 380; ph += 2 * Math.PI * f / SR; d[i] = Math.sin(ph) * Math.exp(-t * 30) * Math.min(1, t * 400); } wav('pop', d); }
// --- ding: bright confirmation
{ const L = Math.round(0.9 * SR), d = new Float64Array(L);
  for (let i = 0; i < L; i++) { const t = i / SR; d[i] = (Math.sin(2 * Math.PI * 1318.5 * t) + 0.5 * Math.sin(2 * Math.PI * 1975.5 * t) + 0.2 * Math.sin(2 * Math.PI * 2637 * t)) * Math.exp(-t * 5) * Math.min(1, t * 300); } wav('ding', d); }
// --- type: a few keyboard taps
{ const L = Math.round(1.2 * SR), d = new Float64Array(L);
  for (let k = 0; k < 14; k++) { const s = Math.round((k * 0.08 + (rnd() + 1) * 0.015) * SR); for (let i = 0; i < 0.03 * SR && s + i < L; i++) { const t = i / SR; d[s + i] += (rnd() * 0.7 + Math.sin(2 * Math.PI * 1600 * t) * 0.3) * Math.exp(-t * 220) * (0.6 + 0.4 * Math.abs(rnd())); } }
  wav('type', d); }
// --- riser: build into a reveal
{ const L = Math.round(1.4 * SR), d = new Float64Array(L); let lp = 0, ph = 0;
  for (let i = 0; i < L; i++) { const t = i / L; lp += (0.01 + 0.3 * t) * (rnd() - lp); ph += 2 * Math.PI * (200 + 600 * t * t) / SR; d[i] = (lp * 0.7 + Math.sin(ph) * 0.15) * t * t * (t < 0.96 ? 1 : (1 - t) / 0.04); }
  wav('riser', d); }
// --- impact: low hit for the title
{ const L = Math.round(1.6 * SR), d = new Float64Array(L); let ph = 0, lp = 0;
  for (let i = 0; i < L; i++) { const t = i / SR; ph += 2 * Math.PI * (55 + 80 * Math.exp(-t * 25)) / SR; lp += 0.08 * (rnd() - lp); d[i] = Math.sin(ph) * Math.exp(-t * 3) + lp * Math.exp(-t * 12) * 0.8; }
  wav('impact', d); }
// --- music: warm pad + soft plucked arpeggio + sub, 100 bpm, 190 s, stereo
{ const BPM = 100, beat = 60 / BPM, bar = beat * 4, dur = 190; const L = Math.round(dur * SR); const d = new Float64Array(L * 2);
  const prog = [[48, 52, 55, 59, 62], [45, 48, 52, 55, 59], [41, 45, 48, 52, 55], [43, 47, 50, 55, 57]]; // Cmaj9, Am9, Fmaj7(9), G6
  for (let i = 0; i < L; i++) {
    const t = i / SR, b = Math.floor(t / bar), ch = prog[b % 4], tb = t - b * bar;
    const fadeIn = Math.min(1, t / 3), fadeOut = Math.min(1, (dur - t) / 4);
    const xf = Math.min(1, tb / 0.6, (bar - tb) / 0.6 + 0.2);
    let pad = 0; for (const m of ch) { const f = hz(m + 12); pad += Math.sin(2 * Math.PI * f * t + Math.sin(2 * Math.PI * 0.3 * t) * 0.6) * 0.5 + Math.sin(2 * Math.PI * f * 2.003 * t) * 0.08; }
    pad *= 0.11 * xf;
    const step = Math.floor(tb / (beat / 2)), ts = tb - step * (beat / 2); const pm = ch[[0, 2, 4, 3, 1, 3, 2, 4][step % 8]] + 24;
    const pl = Math.sin(2 * Math.PI * hz(pm) * ts) * Math.exp(-ts * 7) * 0.16 * Math.min(1, ts * 200) + Math.sin(2 * Math.PI * hz(pm) * 2 * ts) * Math.exp(-ts * 12) * 0.05;
    const sub = Math.sin(2 * Math.PI * hz(ch[0] - 12) * t) * 0.22 * Math.min(1, tb / 0.05) * Math.exp(-Math.max(0, tb - 0.1) * 0.6);
    const kt = tb % beat, kick = (Math.floor(tb / beat) % 2 === 0 ? 1 : 0) * Math.sin(2 * Math.PI * (50 + 90 * Math.exp(-kt * 30)) * kt) * Math.exp(-kt * 9) * 0.35;
    const hat = (Math.floor(tb / (beat / 2)) % 2 === 1 ? 1 : 0) * rnd() * Math.exp(-((tb % (beat / 2))) * 60) * 0.05;
    const g = fadeIn * fadeOut; const pan = Math.sin(2 * Math.PI * hz(pm) * 0.0005);
    d[i * 2] = (pad + pl * (0.8 + 0.2 * pan) + sub + kick + hat) * g; d[i * 2 + 1] = (pad + pl * (0.8 - 0.2 * pan) + sub + kick + hat) * g;
  }
  wav('music', d, 2); }
