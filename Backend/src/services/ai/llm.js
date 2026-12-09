import { ApiError } from "../../utils/apiError.js";
import * as claude from "./claude.js";
import { AiAuth, AiBusy, AiRefusal, AiTimeout, AiTooManySteps, AiTruncated } from "./errors.js";
import * as gemini from "./gemini.js";

/**
 * Picks the provider: AI_PROVIDER if set, else Claude when ANTHROPIC_API_KEY exists, else Gemini when
 * GEMINI_API_KEY exists, else AI is off. Nothing above this file knows which one it is.
 */
export function providerName() {
  const forced = (process.env.AI_PROVIDER || "").toLowerCase();
  if (forced === "anthropic" || forced === "gemini") return forced;
  if (claude.claudeEnabled()) return "anthropic";
  if (gemini.geminiEnabled()) return "gemini";
  return null;
}
const impl = () => (providerName() === "gemini" ? gemini : claude);
export const aiEnabled = () => {
  const p = providerName();
  return p === "gemini" ? gemini.geminiEnabled() : p === "anthropic" ? claude.claudeEnabled() : false;
};
export const modelName = () => (providerName() === "gemini" ? gemini.geminiModel() : claude.model());

/** `{ data, model }` for a schema-constrained answer. `media` is { mime, base64 } for an image or PDF. */
export const generateJson = (args) => impl().generateJson(args);
/** `{ reply, toolsUsed }` from a tool loop. `tools` are { name, description, input_schema }. */
export const runChat = (args) => impl().runChat(args);

/** Map any provider failure to an error the user can act on, without leaking provider details. */
export function toAiApiError(err) {
  if (err instanceof ApiError) return err;
  if (err instanceof AiRefusal) return new ApiError(422, "The assistant can't help with that request.");
  if (err instanceof AiBusy) return new ApiError(503, "The assistant is busy right now. Please try again in a minute.");
  if (err instanceof AiAuth) {
    console.error("[ai] the AI provider rejected our credentials");
    return new ApiError(503, "AI features are temporarily unavailable.");
  }
  if (err instanceof AiTimeout) return new ApiError(504, "The assistant took too long to respond. Please try again.");
  if (err instanceof AiTooManySteps) return new ApiError(502, "The assistant needed too many steps to answer. Try a more specific question.");
  if (err instanceof AiTruncated) return new ApiError(502, "The assistant's answer was cut off. Try a more specific question.");
  console.error("[ai] request failed:", err?.status || "", err?.message);
  return new ApiError(502, "The assistant is unavailable right now. Please try again shortly.");
}
