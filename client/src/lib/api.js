// Thin API client. In development VITE_API_URL is empty and Vite proxies /api.
const BASE = (import.meta.env.VITE_API_URL || '').replace(/\/$/, '');

export class ApiError extends Error {
  constructor(message, { status, code } = {}) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
  }
}

export async function apiRequest(path, { method = 'GET', body, signal } = {}) {
  let res;
  try {
    res = await fetch(`${BASE}${path}`, {
      method,
      signal,
      headers: body ? { 'Content-Type': 'application/json' } : undefined,
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch (err) {
    if (err.name === 'AbortError') throw err;
    throw new ApiError('Cannot reach the BriefReady server. Check that it is running.', { code: 'NETWORK' });
  }

  let data = null;
  try {
    data = await res.json();
  } catch {
    // Non-JSON response
  }

  if (!res.ok) {
    throw new ApiError(data?.error?.message || `Request failed (${res.status}).`, {
      status: res.status,
      code: data?.error?.code,
    });
  }
  return data;
}

export const getHealth = (opts) => apiRequest('/api/health', opts);
