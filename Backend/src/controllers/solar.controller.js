import { asyncHandler } from "../utils/asyncHandler.js";
import { ApiError } from "../utils/apiError.js";
import { ApiResponse } from "../utils/apiResponse.js";
import { Solar, User } from "../models/models.js";
import * as ml from "../services/mlClient.js";
import { creditTokens, ledgerHas } from "../services/rewards.js";
import { uploadBuffer } from "../utils/cloudinary.js";
import { sha256, sniff } from "../utils/file.js";
import { proofMeta, recordCredited, verifyProof } from "../services/ai/proof.js";
import { toNumber, toText } from "../utils/validate.js";

export const logSolarGeneration = asyncHandler(async (req, res) => {
  const company = toText(req.body?.solarCompany, "Solar company", { max: 80 });
  const units = toNumber(req.body?.unitsGenerated, "Units generated (kWh)", { min: 0.01, max: 100000 });
  if (!req.file) throw new ApiError(400, "A solar generation bill or report is required as proof.");
  if (!["pdf", "png", "jpeg"].includes(sniff(req.file.buffer))) throw new ApiError(415, "The proof must be a PDF, JPG or PNG.");
  const user = await User.findOne({ clerkId: req.auth.userId });
  if (!user) throw new ApiError(404, "User not found");

  const key = `solar:${sha256(req.file.buffer)}`; // the same proof file cannot be claimed twice
  if (await ledgerHas(key)) throw new ApiError(409, "This proof file was already used for a reward.");

  const proof = await verifyProof({ kind: "solar", userId: user._id, buffer: req.file.buffer, filename: req.file.originalname,
    mime: req.file.mimetype, claim: { company, units } });
  const proofUrl = await uploadBuffer(req.file.buffer, { folder: "greenlens/solar" });
  const calc = await ml.calculateSolar({ units_generated_kwh: units });
  const credit = await creditTokens({
    userId: user._id, kind: "solar", tokens: calc.tokens_awarded, co2Kg: calc.co2_avoided_kg,
    idempotencyKey: key, meta: { company, units, ...proofMeta(proof) },
  });
  if (credit.duplicate) throw new ApiError(409, "This proof file was already used for a reward.");
  await recordCredited(proof, { imageUrl: proofUrl });

  const solar = await Solar.findOneAndUpdate(
    { userID: user._id },
    { $inc: { totalSolarUnitsUsed: units }, $set: { modelName: company, lastGenerationBill: proofUrl } },
    { new: true, upsert: true }
  );
  return res.status(201).json(new ApiResponse(201, {
    unitsGenerated: units, tokensEarned: calc.tokens_awarded, co2AvoidedKg: calc.co2_avoided_kg,
    totalSolarUnits: solar.totalSolarUnitsUsed, newTotalTokens: credit.balance,
  }, "Solar generation logged successfully!"));
});
