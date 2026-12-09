// Single place that talks to the Express gateway. Every browser call goes through here so that
// auth, error handling and the base URL are consistent (the browser never calls the ML service).

export const API_BASE = (process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8080/api/v1').replace(/\/$/, '');

export class ApiError extends Error {
  constructor(message, { status = 0, issues = [], body = null } = {}) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.issues = issues; // validation issues on a 422
    this.body = body;
  }
}

/** A random key so a retried/double-clicked request is applied once by the server. */
export function newIdempotencyKey() {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) return crypto.randomUUID();
  return `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

/**
 * apiFetch(getToken, path, { method, json, formData, headers })
 * Resolves to the `data` field of the gateway's ApiResponse. Throws ApiError with a readable message.
 */
export async function apiFetch(getToken, path, { method = 'GET', json, formData, headers = {} } = {}) {
  let token = null;
  try {
    token = await getToken();
  } catch {
    token = null;
  }
  if (!token) throw new ApiError('You are signed out. Please sign in again.', { status: 401 });

  const init = { method, headers: { Authorization: `Bearer ${token}`, ...headers } };
  if (formData) {
    init.body = formData; // the browser sets the multipart boundary
  } else if (json !== undefined) {
    init.headers['Content-Type'] = 'application/json';
    init.body = JSON.stringify(json);
  }

  let res;
  try {
    res = await fetch(`${API_BASE}${path}`, init);
  } catch {
    throw new ApiError('Could not reach the GreenLens server. Check your connection and try again.');
  }

  let body = null;
  try {
    body = await res.json();
  } catch {
    body = null;
  }
  if (!res.ok) {
    const message = body?.message || (res.status === 429 ? 'Too many requests. Please wait a moment.' : `Request failed (${res.status}).`);
    throw new ApiError(message, { status: res.status, issues: body?.errors || [], body });
  }
  return body?.data ?? body;
}
