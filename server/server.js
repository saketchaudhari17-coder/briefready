// Vercel entrypoint for the "server" service: exports the Express app (no listen()).
// Locally, keep using `npm run dev` / `npm start` (src/index.js).
import { createApp } from './src/app.js';

export default createApp();
