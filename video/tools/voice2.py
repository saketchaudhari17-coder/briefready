# Natural voice via edge-tts (Microsoft online TTS). Writes public/vo2/<id>.mp3 and public/vo2/<id>.words.json.
import asyncio, json, sys, edge_tts
VOICE = sys.argv[1] if len(sys.argv) > 1 else "en-IN-NeerjaExpressiveNeural"
lines = json.load(open("tools/script2.json", encoding="utf-8"))
async def one(l):
    c = edge_tts.Communicate(l["text"], VOICE, rate="+10%", boundary="WordBoundary")
    words = []
    with open(f"public/vo2/{l['id']}.mp3", "wb") as f:
        async for ch in c.stream():
            if ch["type"] == "audio": f.write(ch["data"])
            elif ch["type"] == "WordBoundary": words.append({"t": ch["offset"] / 1e7, "d": ch["duration"] / 1e7, "w": ch["text"]})
    json.dump(words, open(f"public/vo2/{l['id']}.words.json", "w"))
    print(l["id"], round(words[-1]["t"] + words[-1]["d"], 2))
async def main():
    for l in lines: await one(l)
asyncio.run(main())
