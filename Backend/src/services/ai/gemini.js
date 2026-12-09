import { AiAuth, AiBusy, AiRefusal, AiTimeout, AiTooManySteps, AiTruncated } from "./errors.js";

/**
 * Gemini provider over plain REST. Same two operations as claude.js: a JSON-schema call (optionally with
 * an image or PDF) and a tool loop. The key goes in the x-goog-api-key header only and is never logged.
 */
const BASE = "https://generativelanguage.googleapis.com/v1beta";
// the lite alias answers in about a second; gemini-flash-latest took a minute on a trivial prompt
export const geminiModel = () => process.env.GEMINI_MODEL || "gemini-flash-lite-latest";
export const geminiEnabled = () => Boolean(process.env.GEMINI_API_KEY);

let fetchImpl = null;
/** Tests inject a fake fetch. */
export const setGeminiFetch = (f) => { fetchImpl = f; };

class GeminiHttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
const BLOCKED = new Set(["SAFETY", "PROHIBITED_CONTENT", "BLOCKLIST", "SPII", "RECITATION", "IMAGE_SAFETY", "IMAGE_PROHIBITED_CONTENT"]);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function call(body, { timeoutMs = 60_000 } = {}) {
  const url = `${BASE}/models/${encodeURIComponent(geminiModel())}:generateContent`;
  const retryDelay = Number(process.env.AI_RETRY_DELAY_MS ?? 800);
  for (let attempt = 0; ; attempt++) {
    let res;
    try {
      res = await (fetchImpl || fetch)(url, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-goog-api-key": process.env.GEMINI_API_KEY },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (err) {
      if (err?.name === "TimeoutError" || err?.name === "AbortError") throw new AiTimeout(err.message);
      if (attempt < 2) { await sleep(retryDelay * (attempt + 1)); continue; }
      throw new Error(`Gemini request failed: ${err?.message}`);
    }
    if (res.ok) return res.json();
    let msg = "";
    try { msg = (await res.json())?.error?.message || ""; } catch { /* not JSON */ }
    if ([429, 500, 502, 503, 504].includes(res.status) && attempt < 2) { await sleep(retryDelay * (attempt + 1)); continue; }
    if (res.status === 429) throw new AiBusy(msg);
    if (res.status === 401 || res.status === 403 || /api key/i.test(msg)) throw new AiAuth(msg);
    throw new GeminiHttpError(res.status, msg.slice(0, 300));
  }
}

/** The first candidate, after turning blocks and truncation into errors. Always call before reading content. */
function usable(resp) {
  const block = resp.promptFeedback?.blockReason;
  if (block) throw new AiRefusal(block);
  const cand = resp.candidates?.[0];
  if (!cand) throw new Error("Gemini returned no candidates.");
  if (BLOCKED.has(cand.finishReason)) throw new AiRefusal(cand.finishReason);
  if (cand.finishReason === "MAX_TOKENS") throw new AiTruncated();
  if (cand.finishReason && !["STOP", "FINISH_REASON_UNSPECIFIED"].includes(cand.finishReason)) throw new Error(`Gemini stopped: ${cand.finishReason}`);
  return cand;
}
const textOf = (parts) => (parts || []).filter((p) => typeof p.text === "string" && !p.thought).map((p) => p.text).join("").trim();

function logUsage(label, resp) {
  const u = resp.usageMetadata;
  if (u) console.log(`[ai] ${label} model=${resp.modelVersion || geminiModel()} in=${u.promptTokenCount} out=${u.candidatesTokenCount}`);
}

export async function generateJson({ label, system, text, media, schema, maxTokens = 16000 }) {
  const parts = [...(media ? [{ inlineData: { mimeType: media.mime, data: media.base64 } }] : []), { text }];
  const resp = await call({
    systemInstruction: { parts: [{ text: system }] },
    contents: [{ role: "user", parts }],
    generationConfig: { responseMimeType: "application/json", responseJsonSchema: schema, maxOutputTokens: maxTokens },
  });
  logUsage(label, resp);
  const cand = usable(resp);
  try {
    return { data: JSON.parse(textOf(cand.content?.parts)), model: resp.modelVersion || geminiModel() };
  } catch {
    throw new Error("The model returned malformed JSON.");
  }
}

// Gemini's function schemas are an OpenAPI subset: no additionalProperties.
const stripSchema = (s) => {
  if (Array.isArray(s)) return s.map(stripSchema);
  if (s && typeof s === "object") return Object.fromEntries(Object.entries(s).filter(([k]) => k !== "additionalProperties").map(([k, v]) => [k, stripSchema(v)]));
  return s;
};
const declaration = (t) => {
  const params = stripSchema(t.input_schema);
  return { name: t.name, description: t.description, ...(Object.keys(params.properties || {}).length ? { parameters: params } : {}) };
};
const wrap = (r) => {
  if (r.is_error) return { error: r.content };
  try { return { result: JSON.parse(r.content) }; } catch { return { result: r.content }; }
};

export async function runChat({ system, messages, tools, runTool, maxRounds = 6 }) {
  const contents = messages.map((m) => ({ role: m.role === "assistant" ? "model" : "user", parts: [{ text: m.content }] }));
  const toolsUsed = [];
  for (let round = 0; round <= maxRounds; round++) {
    const resp = await call({
      systemInstruction: { parts: [{ text: system }] }, contents,
      tools: [{ functionDeclarations: tools.map(declaration) }],
      toolConfig: { functionCallingConfig: { mode: "AUTO" } },
      generationConfig: { maxOutputTokens: 16000 },
    });
    logUsage("chat", resp);
    const cand = usable(resp);
    const parts = cand.content?.parts || [];
    const calls = parts.filter((p) => p.functionCall);
    if (!calls.length) {
      const reply = textOf(parts);
      if (!reply) throw new Error("The assistant returned no text.");
      return { reply, toolsUsed: [...new Set(toolsUsed)] };
    }
    contents.push({ role: "model", parts }); // verbatim: thought signatures on function calls must be echoed back
    const results = [];
    for (const { functionCall: c } of calls) {
      toolsUsed.push(c.name);
      results.push({ functionResponse: { name: c.name, ...(c.id ? { id: c.id } : {}), response: wrap(await runTool(c.name, c.args || {})) } });
    }
    contents.push({ role: "user", parts: results });
  }
  throw new AiTooManySteps();
}
