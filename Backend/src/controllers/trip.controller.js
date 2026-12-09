import crypto from "node:crypto";
import { asyncHandler } from "../utils/asyncHandler.js";
import { ApiError } from "../utils/apiError.js";
import { ApiResponse } from "../utils/apiResponse.js";
import { TripLog, User } from "../models/models.js";
import * as ml from "../services/mlClient.js";
import { creditTokens } from "../services/rewards.js";
import { toKey, toNumber } from "../utils/validate.js";

const MODES = {
  bicycle: "Bicycle", walk: "Bicycle", "e-bike": "E-Bike", "two wheeler": "Scooter",
  "four wheeler": "Car", "public transport": "Three-Wheeler", default: "Other",
};

export const logTrip = asyncHandler(async (req, res) => {
  const mode = String(req.body?.mode ?? "").trim().toLowerCase();
  if (!(mode in MODES)) throw new ApiError(400, `mode must be one of: ${Object.keys(MODES).join(", ")}.`);
  const distance = toNumber(req.body?.distance, "Distance (km)", { min: 0.1, max: 2000 });
  const isEV = req.body?.isEV === true || req.body?.isEV === "true";
  const user = await User.findOne({ clerkId: req.auth.userId });
  if (!user) throw new ApiError(404, "User not found");

  const vehicle = mode === "bicycle" || mode === "walk" ? "Bicycle" : isEV ? "E-Bike" : MODES[mode];
  const calc = await ml.calculateTravel({ vehicle_type: vehicle, kmCovered: distance });

  // a client-supplied key makes a double click harmless; without one each request is its own trip
  const key = toKey(req.get("idempotency-key") || req.body?.idempotencyKey, "Idempotency key") || crypto.randomUUID();
  const credit = await creditTokens({
    userId: user._id, kind: "trip", tokens: calc.tokens_awarded, idempotencyKey: `trip:${user._id}:${key}`,
    meta: { mode, distance, vehicle },
  });
  if (credit.duplicate) throw new ApiError(409, "This trip was already logged.");
  const trip = await TripLog.create({ userID: user._id, mode, distance, isEV });
  return res.status(201).json(new ApiResponse(201, {
    trip, tokensEarned: calc.tokens_awarded, co2Footprint: calc.user_co2_footprint_kg, newTotalTokens: credit.balance,
  }, "Trip logged successfully!"));
});
