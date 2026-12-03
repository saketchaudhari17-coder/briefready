import { AppError } from '../errors.js';
import { toGeminiJsonSchema } from './schemas.js';

function parseJson(text) {
  const trimmed = text.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
  return JSON.parse(trimmed);
}

function summarizeIssues(error) {
  return error.issues
    .slice(0, 8)
    .map((i) => `${i.path.join('.') || '(root)'}: ${i.message}`)
    .join('; ');
}

/**
 * Ask the provider for JSON matching `schema`. Validates with Zod and retries
 * once with the validation errors if the model's output is malformed. Never
 * fabricates output: if both attempts fail, throws.
 */
export async function generateStructured(provider, { system, prompt, schema, signal, stage }) {
  const jsonSchema = toGeminiJsonSchema(schema);
  const usage = [];
  let lastProblem = '';

  for (let attempt = 1; attempt <= 2; attempt++) {
    const fullPrompt =
      attempt === 1
        ? prompt
        : `${prompt}\n\nYour previous response was rejected by the validator: ${lastProblem}\nReturn a corrected JSON object that matches the schema exactly.`;

    const { text, usage: u, model } = await provider.generateJson({ system, prompt: fullPrompt, jsonSchema, signal });
    usage.push({ ...u, stage, model: model ?? provider.model });

    let data;
    try {
      data = parseJson(text);
    } catch {
      lastProblem = 'the response was not valid JSON.';
      continue;
    }
    const parsed = schema.safeParse(data);
    if (parsed.success) return { data: parsed.data, usage, attempts: attempt };
    lastProblem = summarizeIssues(parsed.error);
  }

  throw new AppError('AI_INVALID_OUTPUT', `The AI returned an invalid ${stage} response twice. Please retry.`, {
    status: 502,
    retryable: true,
    details: lastProblem,
  });
}
