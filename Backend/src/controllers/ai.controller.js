import { asyncHandler } from "../utils/asyncHandler.js";
import { ApiError } from "../utils/apiError.js";
import { ApiResponse } from "../utils/apiResponse.js";
import { User } from "../models/models.js";
import { chat } from "../services/ai/assistant.js";
import { aiEnabled, toAiApiError } from "../services/ai/llm.js";
import { buildFootprint } from "../services/ai/footprint.js";
import { proofMode } from "../services/ai/proof.js";
import { getRecommendations } from "../services/ai/recommendations.js";

const currentUser = async (req) => {
  const user = await User.findOne({ clerkId: req.auth.userId });
  if (!user) throw new ApiError(404, "User not found. Open your profile once to finish setting up your account.");
  return user;
};

/** Lets the UI show or hide AI features without guessing. Reveals no configuration beyond on/off. */
export const aiStatus = asyncHandler(async (req, res) =>
  res.status(200).json(new ApiResponse(200, { assistant: aiEnabled(), recommendations: aiEnabled() ? "ai" : "rules", proofChecks: proofMode() !== "off" }, "AI status")));

export const getAiRecommendations = asyncHandler(async (req, res) => {
  const user = await currentUser(req);
  const data = await getRecommendations(user, await buildFootprint(user));
  return res.status(200).json(new ApiResponse(200, data, "Recommendations ready"));
});

export const postChat = asyncHandler(async (req, res) => {
  if (!aiEnabled()) throw new ApiError(503, "The assistant is not available on this server.");
  const user = await currentUser(req);
  try {
    return res.status(200).json(new ApiResponse(200, await chat(user, req.body?.messages), "OK"));
  } catch (err) {
    throw toAiApiError(err);
  }
});
