import axios from "axios";
import { ApiError } from "../utils/apiError.js";

// Render's free tier can take over a minute to wake up, hence the generous parse timeout.
const T = { calc: 45_000, parse: 100_000 };
const timeout = (k) => Number(process.env.ML_TIMEOUT_MS) || T[k];
const base = () => (process.env.ML_API_URL || "").replace(/\/+$/, "");
const auth = () => (process.env.ML_INTERNAL_TOKEN ? { "x-internal-token": process.env.ML_INTERNAL_TOKEN } : {});

function detailOf(data) {
  const d = data?.detail;
  if (typeof d === "string") return d;
  if (Array.isArray(d)) return d.map((x) => `${(x.loc || []).slice(1).join(".")}: ${x.msg}`).join("; ");
  return "";
}

export function toApiError(err) {
  if (err.response) {
    const { status, data } = err.response;
    const detail = detailOf(data);
    if (status === 413) return new ApiError(413, detail || "The file is too large.");
    if (status === 400 || status === 422) return new ApiError(422, detail || "The analysis service rejected this input.");
    if (status === 503 && detail) return new ApiError(503, detail);
    if (status === 401) console.error("[ml] ML service rejected our service token (check ML_INTERNAL_TOKEN)");
    return new ApiError(502, "The analysis service returned an error. Please try again.");
  }
  if (err.code === "ECONNABORTED" || err.code === "ETIMEDOUT") {
    return new ApiError(504, "The analysis service took too long to respond. Please try again.");
  }
  return new ApiError(503, "The analysis service is unavailable. Please try again shortly.");
}

// Every ML call here is side-effect free, so one retry on a network error / 502 / 504 is safe.
async function request(fn, { retries = 1 } = {}) {
  for (let attempt = 0; ; attempt++) {
    try {
      return (await fn()).data;
    } catch (err) {
      const retryable = !err.response || [502, 504].includes(err.response.status);
      if (attempt < retries && retryable) continue;
      throw toApiError(err);
    }
  }
}

const post = (path, body, kind = "calc", extra = {}) =>
  axios.post(`${base()}${path}`, body, { timeout: timeout(kind), headers: { ...auth(), ...extra } });

export const parseBill = (buffer, filename, mime) => {
  const form = new FormData();
  form.append("file", new Blob([buffer], { type: mime || "application/octet-stream" }), filename || "bill");
  return request(() => post("/parse-bill", form, "parse"), { retries: 0 });
};
export const validateBill = (values) => request(() => post("/validate-bill", values));
export const checkAnomaly = (history, current) => request(() => post("/anomaly-check", { history, current }));
export const calculateElectricity = (payload) => request(() => post("/calculate-electricity", payload));
export const calculateTravel = (payload) => request(() => post("/calculate-travel", payload));
export const calculateSolar = (payload) => request(() => post("/calculate-solar", payload));
export const prepareImage = (buffer, filename, mime) => {
  const form = new FormData();
  form.append("file", new Blob([buffer], { type: mime || "application/octet-stream" }), filename || "proof");
  return request(() => post("/prepare-image", form));
};
