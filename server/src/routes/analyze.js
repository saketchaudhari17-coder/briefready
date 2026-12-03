import { Router } from 'express';
import { z } from 'zod';
import { config } from '../config.js';
import { AppError } from '../errors.js';
import { rateLimit } from '../rateLimit.js';
import { analyzeRequest } from '../ai/pipeline.js';
import { getProvider } from '../ai/providers/index.js';
import { SAMPLE_REQUEST, createSampleProvider } from '../ai/providers/sample.js';

const SAMPLE_NOTICE =
  'DEVELOPMENT MODE: no AI key is configured. This is a pre-written sample analysis of the built-in example request, not an AI analysis of your text.';

const AnalyzeBody = z.object({
  text: z.string({ error: 'Field "text" is required.' }),
});

// Strip control characters other than tab/newline; keep everything else exactly as written.
const sanitize = (s) => s.replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '');

export const analyzeRouter = Router();

const aiLimiter = rateLimit({ windowMs: 10 * 60 * 1000, max: 30 });

analyzeRouter.post('/analyze', aiLimiter, async (req, res, next) => {
  try {
    const body = AnalyzeBody.safeParse(req.body);
    if (!body.success) throw new AppError('INVALID_INPUT', body.error.issues[0].message, { status: 400 });

    const text = sanitize(body.data.text);
    const meaningful = text.trim();
    if (meaningful.length < config.minRequestChars) {
      throw new AppError(
        'INPUT_TOO_SHORT',
        `Please paste at least ${config.minRequestChars} characters of the client request.`,
        { status: 400 },
      );
    }
    if (text.length > config.maxRequestChars) {
      throw new AppError(
        'INPUT_TOO_LONG',
        `The request is ${text.length.toLocaleString()} characters; the limit is ${config.maxRequestChars.toLocaleString()}.`,
        { status: 413 },
      );
    }

    // Cancel the model call if the client disconnects.
    const ctrl = new AbortController();
    res.on('close', () => {
      if (!res.writableEnded) ctrl.abort();
    });

    const provider = getProvider();
    if (!provider) {
      const result = await analyzeRequest(SAMPLE_REQUEST, { provider: createSampleProvider(), mode: 'sample' });
      return res.json({ ...result, notice: SAMPLE_NOTICE, submittedText: text });
    }

    const result = await analyzeRequest(text, { provider, mode: 'live', signal: ctrl.signal });
    return res.json(result);
  } catch (err) {
    next(err);
  }
});

analyzeRouter.get('/sample-request', (_req, res) => {
  res.json({ text: SAMPLE_REQUEST });
});
