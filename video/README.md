# BriefReady pitch video

A 2 min 52 s narrated pitch (1920 × 1080, 30 fps) built with Remotion from real screenshots of the live site.

- Script: `tools/script.mjs` (one line per scene).
- Voice: the offline Windows speech engine (Microsoft David). `node tools/voice.mjs` re-synthesises every line and
  rewrites `src/timings.json`, so scene lengths and captions follow the audio.
- Scenes: `src/Pitch.jsx`. Screenshots in `public/shots/` (synthetic bakery request on the live site, 13 Dec 2026).
- Render: `npx remotion render src/index.jsx Pitch out/BriefReady-Pitch.mp4 --browser-executable="C:/Program Files/Google/Chrome/Application/chrome.exe"`

To use a human voice instead, record each line as `public/vo/<id>.wav` (ids in `tools/script.mjs`) and set each scene's `voiceFrames` in `src/timings.json` to the new length. Do not run `tools/voice.mjs` afterwards, as it overwrites the recordings.

Remotion is free for individuals and companies of up to three people (see remotion.dev/license). Fonts: Newsreader
and IBM Plex (SIL Open Font License, `public/fonts/`).

## Edited cut (Pitch2)

`src/Pitch2.jsx`, 2 min 53 s: camera zooms, highlight boxes, drawn arrows and word-by-word captions on the real
screenshots. Voice: Microsoft neural text-to-speech (en-IN-NeerjaExpressiveNeural) through `edge-tts`, an
AI-generated voice.

- Script: `tools/script2.json`. Voice and word timings: `python tools/voice2.py`, then `node tools/timing2.mjs`.
- Stills for checking: `node tools/stills2.mjs [frames...]`, sheets with `node tools/sheet.mjs`.
- Render: `npx remotion render src/index.jsx Pitch2 out/BriefReady-Pitch-Edited.mp4 --concurrency=8 --browser-executable="C:/Program Files/Google/Chrome/Application/chrome.exe"`
