import { asyncHandler } from "../utils/asyncHandler.js";
import { ApiError } from "../utils/apiError.js";
import { ApiResponse } from "../utils/apiResponse.js";
import { Forestation, User } from "../models/models.js";
import { creditTokens, ledgerHas } from "../services/rewards.js";
import { uploadBuffer } from "../utils/cloudinary.js";
import { sha256, sniff } from "../utils/file.js";
import { proofMeta, recordCredited, verifyProof } from "../services/ai/proof.js";
import { toNumber, toText } from "../utils/validate.js";

const TOKENS_PER_PLANT = 10;

export const logPlanting = asyncHandler(async (req, res) => {
  const count = toNumber(req.body?.plantCount, "Plant count", { min: 1, max: 500, integer: true });
  const location = toText(req.body?.plantationLocation, "Plantation location", { max: 160 });
  const rawSpecies = req.body?.treeSpecies;
  const species = (Array.isArray(rawSpecies) ? rawSpecies : [rawSpecies]).map((s) => String(s ?? "").trim()).filter(Boolean);
  if (!species.length || species.length > 20 || species.some((s) => s.length > 60)) {
    throw new ApiError(400, "Provide between 1 and 20 tree species (up to 60 characters each).");
  }
  if (!req.file) throw new ApiError(400, "A photo of the plantation is required for verification.");
  if (!["png", "jpeg", "webp"].includes(sniff(req.file.buffer))) throw new ApiError(415, "The photo must be a JPG, PNG or WebP image.");
  const user = await User.findOne({ clerkId: req.auth.userId });
  if (!user) throw new ApiError(404, "User not found");

  const key = `plantation:${sha256(req.file.buffer)}`; // one reward per photo
  if (await ledgerHas(key)) throw new ApiError(409, "This photo was already used for a reward.");

  // checked before the upload and before any tokens move, so a rejected photo costs nothing and is not stored
  const proof = await verifyProof({ kind: "plantation", userId: user._id, buffer: req.file.buffer, filename: req.file.originalname,
    mime: req.file.mimetype, claim: { count, species, location } });
  const imageUrl = await uploadBuffer(req.file.buffer, { folder: "greenlens/plantation" });
  const tokens = count * TOKENS_PER_PLANT;
  const credit = await creditTokens({
    userId: user._id, kind: "plantation", tokens, idempotencyKey: key, meta: { count, location, species, ...proofMeta(proof) },
  });
  if (credit.duplicate) throw new ApiError(409, "This photo was already used for a reward.");
  await recordCredited(proof, { imageUrl });

  const forestation = await Forestation.findOneAndUpdate(
    { userID: user._id },
    { $inc: { totalPlants: count }, $set: { lastPic: imageUrl, lastLocation: location, lastSpecies: species } },
    { new: true, upsert: true }
  );
  return res.status(201).json(new ApiResponse(201, {
    plantsAdded: count, tokensEarned: tokens, totalPlants: forestation.totalPlants, newTotalTokens: credit.balance,
  }, "Planting logged successfully!"));
});
