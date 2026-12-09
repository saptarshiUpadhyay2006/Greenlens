import Anthropic from "@anthropic-ai/sdk";
import { AiAuth, AiBusy, AiRefusal, AiTimeout, AiTooManySteps, AiTruncated } from "./errors.js";

/** Claude provider. The key stays in the gateway's environment. */
const FALLBACK_BETA = "server-side-fallback-2026-07-01";

export const model = () => process.env.ANTHROPIC_MODEL || "claude-opus-5-5";

let injected = null;
let client = null;
/** Tests inject a fake client; production builds the real one lazily from ANTHROPIC_API_KEY. */
export const setAiClient = (c) => { injected = c; };
export const claudeEnabled = () => Boolean(injected || process.env.ANTHROPIC_API_KEY);
const getClient = () => injected || (client ||= new Anthropic({ timeout: 90_000, maxRetries: 2 }));

/**
 * One Messages API call. Refusal fallback is on by default (a decline gets re-run on a fallback model
 * server-side); AI_REFUSAL_FALLBACK=off disables it for accounts that reject the beta.
 */
export function createMessage(params) {
  const body = { model: model(), ...params };
  if ((process.env.AI_REFUSAL_FALLBACK || "").toLowerCase() !== "off") {
    body.betas = [FALLBACK_BETA];
    body.fallbacks = "default";
  }
  return getClient().beta.messages.create(body);
}

/** Throws unless the response ended normally. Always check before reading content. */
export function assertUsable(resp) {
  if (resp.stop_reason === "refusal") throw new AiRefusal(resp.stop_details?.category);
  if (resp.stop_reason === "max_tokens") throw new AiTruncated();
}

export const textOf = (resp) => resp.content.filter((b) => b.type === "text").map((b) => b.text).join("").trim();

export function jsonOf(resp) {
  assertUsable(resp);
  try {
    return JSON.parse(textOf(resp));
  } catch {
    throw new Error("The model returned malformed JSON.");
  }
}

/** Only blocks after the last `fallback` marker belong to the answer that was actually served. */
export const servedBlocks = (content) => {
  const i = content.map((b) => b.type).lastIndexOf("fallback");
  return i < 0 ? content : content.slice(i);
};

/**
 * Content to echo back as the assistant turn in a tool loop. After a mid-output fallback, the declined
 * partial's thinking and tool_use blocks are omitted; the `fallback` marker itself stays where it was.
 */
export function echoContent(content) {
  const i = content.map((b) => b.type).lastIndexOf("fallback");
  if (i < 0) return content;
  return content.filter((b, idx) => idx >= i || !["thinking", "redacted_thinking", "tool_use"].includes(b.type));
}

/** Translate SDK failures into the provider-neutral errors (anything unrecognised passes through). */
export function normalizeError(err) {
  if (err instanceof Anthropic.RateLimitError) return new AiBusy(err.message);
  if (err instanceof Anthropic.AuthenticationError || err instanceof Anthropic.PermissionDeniedError) return new AiAuth(err.message);
  if (err instanceof Anthropic.APIConnectionTimeoutError) return new AiTimeout(err.message);
  return err;
}

export function logUsage(label, resp) {
  const u = resp?.usage;
  if (u) console.log(`[ai] ${label} model=${resp.model} in=${u.input_tokens} out=${u.output_tokens} cache_read=${u.cache_read_input_tokens ?? 0}`);
}

const mediaBlock = ({ mime, base64 }) => (mime === "application/pdf"
  ? { type: "document", source: { type: "base64", media_type: "application/pdf", data: base64 } }
  : { type: "image", source: { type: "base64", media_type: mime, data: base64 } });

/** One structured-output call. `media` is optional: { mime, base64 } for an image or a PDF. */
export async function generateJson({ label, system, text, media, schema, effort = "medium", maxTokens = 16000 }) {
  const resp = await createMessage({
    max_tokens: maxTokens, system,
    messages: [{ role: "user", content: media ? [mediaBlock(media), { type: "text", text }] : text }],
    output_config: { effort, format: { type: "json_schema", schema } },
  }).catch((e) => { throw normalizeError(e); });
  logUsage(label, resp);
  return { data: jsonOf(resp), model: resp.model || model() };
}

/**
 * Tool loop. `tools` are neutral ({ name, description, input_schema }); `runTool(name, input)` returns
 * { content, is_error? }. Returns { reply, toolsUsed }.
 */
export async function runChat({ system, messages: history, tools, runTool, maxRounds = 6 }) {
  const messages = [...history];
  const toolsUsed = [];
  const defs = tools.map((t) => ({ ...t, strict: true }));
  try {
    for (let round = 0; round <= maxRounds; round++) {
      const resp = await createMessage({ max_tokens: 16000, system, tools: defs, messages, tool_choice: { type: "auto" }, output_config: { effort: "medium" } });
      logUsage("chat", resp);
      if (resp.stop_reason === "pause_turn") { messages.push({ role: "assistant", content: echoContent(resp.content) }); continue; }
      assertUsable(resp);
      const calls = servedBlocks(resp.content).filter((b) => b.type === "tool_use");
      if (resp.stop_reason !== "tool_use" || !calls.length) {
        const reply = textOf({ content: servedBlocks(resp.content) });
        if (!reply) throw new Error("The assistant returned no text.");
        return { reply, toolsUsed: [...new Set(toolsUsed)] };
      }
      messages.push({ role: "assistant", content: echoContent(resp.content) });
      const results = [];
      for (const call of calls) { // all results go back in ONE user message
        toolsUsed.push(call.name);
        results.push({ type: "tool_result", tool_use_id: call.id, ...(await runTool(call.name, call.input)) });
      }
      messages.push({ role: "user", content: results });
    }
  } catch (e) { throw normalizeError(e); }
  throw new AiTooManySteps();
}
