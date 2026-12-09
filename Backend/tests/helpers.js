import crypto from "node:crypto";
import http from "node:http";
import { spawn } from "node:child_process";
import mongoose from "mongoose";
import supertest from "supertest";
import { createApp } from "../src/app.js";
import * as M from "../src/models/models.js";

export const models = M;

/** Throwaway in-memory MongoDB. Tests never touch a real database. */
export async function startMongo() {
  const { MongoMemoryServer } = await import("mongodb-memory-server");
  const mongod = await MongoMemoryServer.create();
  await mongoose.connect(mongod.getUri("greenlens_test"));
  await Promise.all(Object.values(M).map((m) => m.init?.()));
  return { clear: async () => Promise.all(Object.values(M).map((m) => m.deleteMany({}))),
    stop: async () => { await mongoose.disconnect(); await mongod.stop(); } };
}

export function makeApi() {
  // token == user id, so tests can act as different users
  const app = createApp({ verifyToken: async (t) => { if (t === "bad") throw new Error("bad token"); return { sub: t }; }, rateLimits: false });
  const api = supertest(app);
  const as = (user) => ({
    get: (u) => api.get(u).set("Authorization", `Bearer ${user}`),
    post: (u) => api.post(u).set("Authorization", `Bearer ${user}`),
    patch: (u) => api.patch(u).set("Authorization", `Bearer ${user}`),
  });
  return { api, as };
}

/** Minimal stand-in for the ML service; each test overrides the routes it cares about. */
export function stubMl() {
  const calls = [];
  const routes = {};
  const server = http.createServer((req, res) => {
    const chunks = [];
    req.on("data", (c) => chunks.push(c));
    req.on("end", async () => {
      const raw = Buffer.concat(chunks);
      let body = null;
      try { body = JSON.parse(raw.toString()); } catch { /* multipart */ }
      calls.push({ route: `${req.method} ${req.url}`, body, headers: req.headers, bytes: raw.length });
      const h = routes[`${req.method} ${req.url}`];
      const out = h ? await h(body, req) : { status: 404, json: { detail: "no stub" } };
      res.writeHead(out.status ?? 200, { "content-type": "application/json" });
      res.end(JSON.stringify(out.json ?? {}));
    });
  });
  const ok = (json) => () => ({ json });
  let hashCounter = 0;
  const defaults = {
    "POST /validate-bill": ok({ status: "ok", issues: [] }),
    "POST /anomaly-check": ok({ status: "insufficient_history", flagged: false, message: "n/a", n_history: 0 }),
    "POST /calculate-solar": ok({ status: "success", co2_avoided_kg: 38.4, tokens_awarded: 60 }),
    "POST /calculate-travel": (b) => ({ json: { status: "success", user_co2_footprint_kg: b.kmCovered * 0.1, tokens_awarded: 12 } }),
    "POST /calculate-electricity": (b) => ({ json: {
      status: "success", net_kwh: Math.max(0, b.monthly_unitsUsed_kwh - b.monthly_solarUsed_kwh),
      user_co2_footprint_kg: Math.round(b.monthly_unitsUsed_kwh * 0.384 * 100) / 100, co2_saved_kg: 12.5, tokens_awarded: 15,
      tokens_reason: "below baseline", baseline: { source: "reference_model", expected_kwh: 500, label: "typical" },
      benchmark: { available: true, p10_kwh: 200, p50_kwh: 500, p90_kwh: 900, position: "below_typical",
        explanation: { text: "t", model_version: "test" } }, change: null } }),
    // a different (pseudo-random, so far apart in Hamming distance) perceptual hash per call, like different photos
    "POST /prepare-image": () => ({ json: { status: "ok", dhash: crypto.createHash("sha256").update(String(++hashCounter)).digest("hex").slice(0, 16),
      width: 800, height: 600, jpeg_base64: "QUJD", jpeg_width: 800, jpeg_height: 600 } }),
    "POST /parse-bill": ok({ status: "ok", document: { source: "pdf_text", pages: 1, mean_word_score: null, warnings: [] },
      confidence_note: "n", issues: [], fields: Object.fromEntries([["customer_id", "100245879"], ["units_consumed", 412],
        ["previous_reading", 10250], ["current_reading", 10662], ["period_start", "2026-10-05"], ["period_end", "2026-11-04"],
        ["billing_month", "2026-11"], ["carpet_area", null], ["home_type", null]].map(([k, v]) =>
        [k, { name: k, value: v, status: v == null ? "missing" : "ok", confidence: null, confidence_kind: "not_applicable_text_layer", needs_review: v == null }])) }),
  };
  Object.assign(routes, defaults);
  return {
    routes, calls, defaults,
    reset: () => { for (const k of Object.keys(routes)) delete routes[k]; Object.assign(routes, defaults); calls.length = 0; },
    start: () => new Promise((r) => server.listen(0, "127.0.0.1", () => r(`http://127.0.0.1:${server.address().port}`))),
    stop: () => new Promise((r) => server.close(r)),
  };
}

/** Optionally run the REAL FastAPI service (needs ML_PYTHON pointing at a Python with the deps). */
export async function startRealMl(python = process.env.ML_PYTHON) {
  if (!python) return null;
  const port = 18000 + Math.floor(Math.random() * 1000);
  const proc = spawn(python, ["-B", "-m", "uvicorn", "main:app", "--port", String(port), "--log-level", "warning"], {
    cwd: new URL("..", import.meta.url).pathname,
    env: { ...process.env, ML_INTERNAL_TOKEN: "e2e-token", ALLOWED_ORIGINS: "http://localhost:3000" },
    stdio: "ignore",
  });
  const url = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 80; i++) {
    try { const r = await fetch(`${url}/health`); if (r.ok) return { url, stop: () => proc.kill() }; } catch { /* starting */ }
    await new Promise((r) => setTimeout(r, 250));
  }
  proc.kill();
  throw new Error("real ML service did not start");
}

export const ELEC = (over = {}) => ({
  values: { customer_id: "100245879", units_consumed: 412, previous_reading: 10250, current_reading: 10662,
    period_start: "2026-10-05", period_end: "2026-11-04", billing_month: "2026-11", carpet_area: 950,
    home_type: "apartment", solar_used: 0, ...(over.values || {}) },
  acknowledged: over.acknowledged || [], scanId: over.scanId,
});

export async function newUser(as, id) {
  const r = await as(id).post("/api/v1/users/sync").send({ email: `${id}@example.test`, fullName: id });
  if (r.status !== 200) throw new Error(`sync failed ${r.status} ${JSON.stringify(r.body)}`);
  return r.body.data;
}

/**
 * Stand-in for the Claude API. `respond(params, callIndex)` returns a response (or throws); every request
 * is recorded in `calls` so tests can assert on exactly what would have been sent.
 */
export function fakeAi(respond) {
  const calls = [];
  return {
    calls,
    beta: { messages: { create: async (params) => { calls.push(structuredClone(params)); return respond(params, calls.length - 1); } } },
  };
}
export const aiText = (text, extra = {}) => ({ model: "claude-opus-5-5", stop_reason: "end_turn", content: [{ type: "text", text }],
  usage: { input_tokens: 10, output_tokens: 5 }, ...extra });
export const aiJson = (obj) => aiText(JSON.stringify(obj));
export const aiToolUse = (calls) => ({ model: "claude-opus-5-5", stop_reason: "tool_use", usage: { input_tokens: 10, output_tokens: 5 },
  content: calls.map(([name, input], i) => ({ type: "tool_use", id: `toolu_${i}`, name, input })) });
