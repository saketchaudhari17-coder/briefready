# Transcribes each voice line and prints words that differ from the script (pronunciation check).
import json, re, difflib
from faster_whisper import WhisperModel
m = WhisperModel("small.en", device="cpu", compute_type="int8")
norm = lambda s: re.sub(r"[^a-z0-9 ]", " ", s.lower()).split()
for l in json.load(open("tools/script3.json", encoding="utf-8")):
    segs, _ = m.transcribe(f"public/vo3/{l['id']}.mp3", beam_size=5)
    heard = " ".join(s.text for s in segs)
    a, b = norm(l["text"]), norm(heard)
    diffs = [(" ".join(a[i1:i2]), " ".join(b[j1:j2])) for op, i1, i2, j1, j2 in difflib.SequenceMatcher(None, a, b).get_opcodes() if op != "equal"]
    print(l["id"], "OK" if not diffs else diffs)
