// Lists Gemini models your GEMINI_API_KEY can use for generateContent.
// Usage (from server/): npm run models
import { GoogleGenAI } from '@google/genai';

if (!process.env.GEMINI_API_KEY) {
  console.error('GEMINI_API_KEY is not set (server/.env).');
  process.exit(1);
}
const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
const pager = await ai.models.list({ config: { pageSize: 200 } });
for await (const m of pager) {
  if ((m.supportedActions || []).includes('generateContent') && /gemini/i.test(m.name)) {
    console.log(`${m.name.replace(/^models\//, '')}  |  ${m.displayName ?? ''}`);
  }
}
