import { ApiError } from "./apiError.js";

const blank = (v) => v === undefined || v === null || v === "";

/** Coerce a JSON/multipart value to a finite number or throw a 400 naming the field. */
export function toNumber(v, name, { min = -Infinity, max = Infinity, integer = false, required = true } = {}) {
  if (blank(v)) {
    if (required) throw new ApiError(400, `${name} is required.`);
    return null;
  }
  const n = typeof v === "number" ? v : typeof v === "string" ? Number(v.trim()) : NaN;
  if (!Number.isFinite(n)) throw new ApiError(400, `${name} must be a number.`);
  if (integer && !Number.isInteger(n)) throw new ApiError(400, `${name} must be a whole number.`);
  if (n < min || n > max) throw new ApiError(400, `${name} must be between ${min} and ${max}.`);
  return n;
}

export function toText(v, name, { min = 1, max = 200, required = true, pattern } = {}) {
  if (blank(v)) {
    if (required) throw new ApiError(400, `${name} is required.`);
    return null;
  }
  if (typeof v !== "string") throw new ApiError(400, `${name} must be text.`);
  const s = v.trim();
  if (s.length < min || s.length > max) throw new ApiError(400, `${name} must be ${min}-${max} characters.`);
  if (pattern && !pattern.test(s)) throw new ApiError(400, `${name} is not in a valid format.`);
  return s;
}

export function toKey(v, name) {
  return toText(v, name, { min: 8, max: 64, required: false, pattern: /^[A-Za-z0-9_-]+$/ });
}
