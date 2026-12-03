import { config } from '../../config.js';
import { createGeminiProvider } from './gemini.js';

let cached;

/** Returns the configured provider, or null in development mode (no key). */
export function getProvider() {
  if (config.mode !== 'live') return null;
  if (!cached) {
    switch (config.provider) {
      case 'gemini':
        cached = createGeminiProvider({
          apiKey: config.geminiApiKey,
          model: config.geminiModel,
          fallbackModels: config.geminiFallbackModels,
        });
        break;
      default:
        throw new Error(`Unsupported AI provider: ${config.provider}`);
    }
  }
  return cached;
}
