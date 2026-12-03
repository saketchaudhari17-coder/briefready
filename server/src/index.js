import { createApp } from './app.js';
import { config } from './config.js';

const app = createApp();

app.listen(config.port, () => {
  console.log(`BriefReady API listening on http://localhost:${config.port}`);
  if (config.mode === 'development') {
    console.log('No GEMINI_API_KEY set: running in DEVELOPMENT MODE (sample data only, clearly labelled).');
  } else {
    console.log(`AI provider: ${config.provider} (${config.geminiModel})`);
  }
});
