import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { AppError } from '../errors.js';
import { toGeminiJsonSchema } from './schemas.js';
import { ALLOWED_KINDS, safeFileName, sniff, stripImageMetadata } from '../security/media.js';

/**
 * Text extraction from client media: OCR for images, verbatim transcripts for audio and video.
 *
 * The output is the client's own words (what is written in the image or said in the recording),
 * split into labelled segments (timestamps or image regions) so the website can say exactly where
 * each requirement came from. Visual style observations are returned SEPARATELY as visualNotes:
 * they are the AI's description, not the client's words, and are never mixed into the transcript.
 * Documents (PDF, DOCX, PPTX, TXT) are read in the browser and never reach this endpoint.
 */

export const MEDIA_TYPES = {
  'image/png': 'image',
  'image/jpeg': 'image',
  'image/webp': 'image',
  'audio/mpeg': 'audio',
  'audio/mp3': 'audio',
  'audio/wav': 'audio',
  'audio/x-wav': 'audio',
  'audio/wave': 'audio',
  'audio/mp4': 'audio',
  'audio/x-m4a': 'audio',
  'audio/m4a': 'audio',
  'audio/aac': 'audio',
  'video/mp4': 'video',
  'video/quicktime': 'video',
};

/** Largest decoded file accepted (Vercel caps request bodies at about 4.5 MB including base64). */
export const MAX_MEDIA_BYTES = 3 * 1024 * 1024;

export const ExtractionOutputSchema = z.object({
  segments: z
    .array(
      z.object({
        label: z.string().describe('Where this text is: a start timestamp "mm:ss" for audio/video, or a short region name for images, e.g. "Header", "Sticky note".'),
        text: z.string().describe('The exact words, verbatim. No summarising, no corrections, no additions.'),
      }),
    )
    .describe('All readable or spoken text, in order. Empty if there is none.'),
  visualNotes: z
    .array(z.string())
    .describe('Images/video only: short neutral observations of visual style (colours, layout, mood). Not the client\'s words. Empty for audio.'),
  language: z.string().describe('Main language of the text, e.g. "English", "Hindi", "Hinglish".'),
});

const SYSTEM = `You extract the client's own words from a file a freelancer received.
- Audio/video: transcribe speech verbatim, in the original language and words. Start a new segment at natural pauses; label each with its start time as mm:ss.
- Images: copy all readable text exactly (OCR). Group it by region and label each region briefly.
- Never summarise, translate, correct, interpret or add words. If something is inaudible or illegible, write [inaudible] or [illegible].
- visualNotes: for images and video only, list up to 5 short neutral observations about visual style or layout. These are descriptions, not quotes. Leave empty for audio.
Return only JSON matching the schema.`;

function parseJson(text) {
  return JSON.parse(text.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, ''));
}

export function checkMedia({ fileName, mimeType, data }) {
  const kind = MEDIA_TYPES[String(mimeType).toLowerCase()];
  if (!kind) {
    throw new AppError('UNSUPPORTED_FILE', `Files of type "${mimeType}" can't be read here. Use PNG, JPG, WEBP, MP3, WAV, M4A, MP4 or MOV.`, { status: 415 });
  }
  if (typeof data !== 'string' || !/^[A-Za-z0-9+/=\s]+$/.test(data)) {
    throw new AppError('INVALID_INPUT', 'Field "data" must be the file as base64.', { status: 400 });
  }
  const bytes = Buffer.byteLength(data, 'base64');
  if (bytes > MAX_MEDIA_BYTES) {
    throw new AppError('FILE_TOO_LARGE', `"${safeFileName(fileName)}" is ${(bytes / 1048576).toFixed(1)} MB. The limit is ${MAX_MEDIA_BYTES / 1048576} MB per file; trim or compress it first.`, {
      status: 413,
    });
  }
  // The real type comes from the file's first bytes, not its name or declared type.
  const real = sniff(Buffer.from(data.slice(0, 64), 'base64'));
  if (!real || !ALLOWED_KINDS[String(mimeType).toLowerCase()].includes(real)) {
    throw new AppError('UNSUPPORTED_FILE', "This file's contents do not match a supported image, audio or video type.", { status: 415 });
  }
  return kind;
}

export async function extractMedia({ fileName: rawName, mimeType, data: rawData }, { provider, signal } = {}) {
  const fileName = safeFileName(rawName);
  const kind = checkMedia({ fileName, mimeType, data: rawData });
  // Image metadata (EXIF/GPS, XMP, text chunks) is removed in memory before the AI call.
  const data = kind === 'image' ? stripImageMetadata(Buffer.from(rawData, 'base64'), sniff(Buffer.from(rawData.slice(0, 64), 'base64'))).toString('base64') : rawData;
  const started = Date.now();
  const jsonSchema = toGeminiJsonSchema(ExtractionOutputSchema);
  const file = { inlineData: { mimeType, data } };
  const instruction = `Attached file type: ${kind}. Extract its text as instructed.`; // the file name is not sent: it is user-controlled text
  let problem = '';
  let used = null;
  for (let attempt = 1; attempt <= 2; attempt++) {
    const parts = [file, { text: attempt === 1 ? instruction : `${instruction}\nYour previous response was rejected: ${problem}. Return corrected JSON matching the schema.` }];
    const { text, model } = await provider.generateJson({ system: SYSTEM, prompt: parts, jsonSchema, temperature: 0, signal });
    used = model ?? provider.model;
    let parsed;
    try {
      parsed = ExtractionOutputSchema.safeParse(parseJson(text));
    } catch {
      problem = 'the response was not valid JSON';
      continue;
    }
    if (!parsed.success) {
      problem = parsed.error.issues.slice(0, 5).map((i) => `${i.path.join('.')}: ${i.message}`).join('; ');
      continue;
    }
    const segments = parsed.data.segments
      .map((s) => ({ label: String(s.label).trim().slice(0, 60), text: String(s.text).trim() }))
      .filter((s) => s.text);
    return {
      id: randomUUID(),
      fileName,
      kind,
      language: parsed.data.language,
      segments,
      visualNotes: kind === 'audio' ? [] : parsed.data.visualNotes.map((n) => String(n).trim()).filter(Boolean).slice(0, 5),
      provider: provider.name,
      model: used,
      durationMs: Date.now() - started,
    };
  }
  throw new AppError('AI_INVALID_OUTPUT', `The AI could not read "${fileName}" reliably. Please retry.`, { status: 502, retryable: true, details: problem });
}
