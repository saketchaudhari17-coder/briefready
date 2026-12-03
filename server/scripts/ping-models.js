// Sends a tiny prompt to each model to check availability right now.
// Usage (from server/): node --env-file=.env scripts/ping-models.js model-a model-b ...
import { GoogleGenAI } from '@google/genai';

const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
for (const model of process.argv.slice(2)) {
  const t = Date.now();
  try {
    const r = await ai.models.generateContent({ model, contents: 'Reply with OK.' });
    console.log(`${model}: OK (${Date.now() - t} ms) -> ${r.text?.trim().slice(0, 20)}`);
  } catch (e) {
    console.log(`${model}: ${e.status ?? ''} ${String(e.message).slice(0, 120)}`);
  }
}
