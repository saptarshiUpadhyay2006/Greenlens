import crypto from "node:crypto";
import { asyncHandler } from "../utils/asyncHandler.js";
import { ApiError } from "../utils/apiError.js";
import { ApiResponse } from "../utils/apiResponse.js";
import { User } from "../models/models.js";
import { creditTokens } from "../services/rewards.js";
import { toNumber, toText } from "../utils/validate.js";

const MAX_TOKENS = 500;
const hash = (s) => crypto.createHash("sha256").update(s).digest("hex").slice(0, 32);

function pastDate(v, name) {
  const s = toText(v, name, { max: 10, pattern: /^\d{4}-\d{2}-\d{2}$/ });
  const d = new Date(`${s}T00:00:00Z`);
  if (Number.isNaN(d.getTime()) || d > new Date()) throw new ApiError(400, `${name} must be a valid date that is not in the future.`);
  return s;
}

/**
 * Self-reported claim (no proof document is collected): the server validates the details,
 * computes the reward itself, and allows each claim only once.
 */
export const logGreenPurchase = asyncHandler(async (req, res) => {
  const type = req.body?.purchaseType;
  const d = req.body?.details ?? {};
  let tokens, key, meta;
  if (type === "solar") {
    const company = toText(d.solarCompany, "Solar company", { max: 80 });
    const capacity = toNumber(d.panelCapacity, "Panel capacity (kW)", { min: 0.1, max: 100 });
    const panels = toNumber(d.numberOfPanels, "Number of panels", { min: 1, max: 200, integer: true });
    const date = pastDate(d.installationDate, "Installation date");
    tokens = Math.min(MAX_TOKENS, 100 + Math.floor(capacity * panels * 10));
    meta = { company, capacity, panels, date };
    key = `purchase:solar:${hash(`${req.auth.userId}|${company.toLowerCase()}|${date}|${capacity}|${panels}`)}`;
  } else if (type === "ev") {
    const brand = toText(d.evBrand, "EV brand", { max: 60 });
    const model = toText(d.evModel, "EV model", { max: 60 });
    const battery = toNumber(d.batteryCapacity, "Battery capacity (kWh)", { min: 1, max: 300 });
    const date = pastDate(d.purchaseDate, "Purchase date");
    const plate = toText(d.vehicleNumber, "Vehicle number", { max: 20 }).toUpperCase().replace(/[\s-]/g, "");
    tokens = Math.min(MAX_TOKENS, 150 + Math.floor(battery * 2));
    meta = { brand, model, battery, date };
    key = `purchase:ev:${hash(plate)}`; // a registration number can only be claimed once, by anyone
  } else {
    throw new ApiError(400, "purchaseType must be 'solar' or 'ev'.");
  }
  const user = await User.findOne({ clerkId: req.auth.userId });
  if (!user) throw new ApiError(404, "User not found");

  const credit = await creditTokens({ userId: user._id, kind: "purchase", tokens, idempotencyKey: key, meta: { type, ...meta } });
  if (credit.duplicate) throw new ApiError(409, "This purchase was already claimed.");
  return res.status(201).json(new ApiResponse(201, {
    purchaseType: type, tokensEarned: tokens, newTotalTokens: credit.balance, verification: "self_reported",
  }, "Purchase logged and tokens rewarded."));
});
