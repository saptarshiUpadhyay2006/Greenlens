import { RewardLedger, User } from "../models/models.js";
import { ApiError } from "../utils/apiError.js";

/**
 * Every token movement goes through RewardLedger under a unique idempotency key, so a retry or double
 * click can't pay twice. Balances change with atomic $inc.
 *
 * The ledger insert and the $inc are two writes (transactions need a replica set), so a crash between
 * them can leave the ledger ahead of the balance. The ledger is what to reconcile against.
 */
export async function creditTokens({ userId, kind, tokens, co2Kg = 0, idempotencyKey, meta = {} }) {
  if (!Number.isInteger(tokens) || tokens < 0) throw new ApiError(500, "Invalid reward amount.");
  let entry;
  try {
    entry = await RewardLedger.create({ userID: userId, kind, tokens, co2Kg, idempotencyKey, meta });
  } catch (err) {
    if (err.code === 11000) return { duplicate: true };
    throw err;
  }
  const user = await User.findByIdAndUpdate(userId, { $inc: { greenTokens: tokens } }, { new: true, projection: { greenTokens: 1 } });
  if (!user) {
    await RewardLedger.deleteOne({ _id: entry._id });
    throw new ApiError(404, "User not found");
  }
  return { duplicate: false, balance: user.greenTokens, entry };
}

export async function debitTokens({ userId, amount, idempotencyKey, meta = {} }) {
  if (!Number.isInteger(amount) || amount <= 0) throw new ApiError(400, "Invalid amount.");
  let entry;
  try {
    entry = await RewardLedger.create({ userID: userId, kind: "redeem", tokens: -amount, idempotencyKey, meta });
  } catch (err) {
    if (err.code !== 11000) throw err;
    const user = await User.findById(userId, { greenTokens: 1 }).lean();
    return { duplicate: true, balance: user?.greenTokens ?? 0 };
  }
  // the balance check and the deduction are one atomic operation
  const user = await User.findOneAndUpdate(
    { _id: userId, greenTokens: { $gte: amount } },
    { $inc: { greenTokens: -amount } },
    { new: true, projection: { greenTokens: 1 } }
  );
  if (!user) {
    await RewardLedger.deleteOne({ _id: entry._id });
    throw new ApiError(400, "Insufficient Green Tokens balance.");
  }
  return { duplicate: false, balance: user.greenTokens, entry };
}

export const ledgerHas = (idempotencyKey) => RewardLedger.exists({ idempotencyKey });
