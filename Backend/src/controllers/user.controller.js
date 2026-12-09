import { asyncHandler } from "../utils/asyncHandler.js";
import { ApiError } from "../utils/apiError.js";
import { ApiResponse } from "../utils/apiResponse.js";
import { Address, ElectricityUsage, Forestation, RewardLedger, TripLog, User } from "../models/models.js";
import { CATALOG, MAX_QUANTITY } from "../constants/catalog.js";
import { creditTokens, debitTokens } from "../services/rewards.js";
import { toKey, toNumber, toText } from "../utils/validate.js";

const SIGNUP_BONUS = 100;
const publicUser = (u) => ({ id: u._id, fullName: u.fullName, email: u.email, avatarUrl: u.avatarUrl, greenTokens: u.greenTokens });

const lastMonths = (n) => {
  const out = [], d = new Date();
  d.setDate(1);
  for (let i = n - 1; i >= 0; i--) {
    const x = new Date(d.getFullYear(), d.getMonth() - i, 1);
    out.push(`${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}`);
  }
  return out;
};

/** Everything on the dashboard comes from stored records: the ledger, saved bills, trips, plantings. */
export const getUserDashboard = asyncHandler(async (req, res) => {
  const user = await User.findOne({ clerkId: req.auth.userId }).populate("addressId");
  if (!user) throw new ApiError(404, "User profile not found in our database");

  const monthStart = new Date(new Date().getFullYear(), new Date().getMonth(), 1);
  const [ledger, bills, forestation, trips] = await Promise.all([
    RewardLedger.aggregate([{ $match: { userID: user._id } }, { $facet: {
      monthly: [{ $match: { tokens: { $gt: 0 }, kind: { $ne: "signup_bonus" } } }, { $group: { _id: { $dateToString: { format: "%Y-%m", date: "$createdAt" } }, tokens: { $sum: "$tokens" } } }],
      byKind: [{ $match: { tokens: { $gt: 0 } } }, { $group: { _id: "$kind", tokens: { $sum: "$tokens" }, count: { $sum: 1 }, co2SavedKg: { $sum: "$co2Kg" } } }],
      spent: [{ $match: { tokens: { $lt: 0 } } }, { $group: { _id: null, tokens: { $sum: { $abs: "$tokens" } } } }],
    } }]),
    ElectricityUsage.find({ userID: user._id, billingMonth: { $type: "string" } }).sort({ billingMonth: 1 }).limit(24)
      .select("billingMonth netKwh unitsUsed co2Kg co2SavedKg tokensAwarded benchmark baseline anomaly verification").lean(),
    Forestation.findOne({ userID: user._id }).lean(),
    TripLog.aggregate([{ $match: { userID: user._id } }, { $group: { _id: null, totalKm: { $sum: "$distance" },
      monthKm: { $sum: { $cond: [{ $gte: ["$createdAt", monthStart] }, "$distance", 0] } } } }]),
  ]);

  const f = ledger[0] ?? { monthly: [], byKind: [], spent: [] };
  const monthlyMap = Object.fromEntries(f.monthly.map((m) => [m._id, m.tokens]));
  const activity = f.byKind.filter((k) => k._id !== "signup_bonus");
  const flagged = bills.filter((b) => b.anomaly?.flagged).length;

  return res.status(200).json(new ApiResponse(200, {
    profile: { fullName: user.fullName, email: user.email, avatarUrl: user.avatarUrl, trustLevel: user.trustLvl, badges: user.badges, address: user.addressId },
    totalGreenTokens: user.greenTokens,
    currentCarbonFootprint: user.carbonFootprint,
    totals: {
      submissions: activity.reduce((s, k) => s + k.count, 0),
      co2SavedKg: Math.round(activity.reduce((s, k) => s + (k.co2SavedKg || 0), 0) * 100) / 100,
      treesPlanted: forestation?.totalPlants ?? 0,
      tokensEarned: activity.reduce((s, k) => s + k.tokens, 0),
      tokensSpent: f.spent[0]?.tokens ?? 0,
      kmLogged: Math.round((trips[0]?.totalKm ?? 0) * 10) / 10,
      kmThisMonth: Math.round((trips[0]?.monthKm ?? 0) * 10) / 10,
    },
    monthlyTokens: lastMonths(12).map((month) => ({ month, tokens: monthlyMap[month] ?? 0 })),
    tokensByActivity: activity.map((k) => ({ kind: k._id, tokens: k.tokens, count: k.count })),
    electricity: { bills, flaggedCount: flagged },
  }, "Dashboard data fetched successfully"));
});

export const syncUser = asyncHandler(async (req, res) => {
  const clerkId = req.auth.userId;
  let user = await User.findOne({ clerkId });
  if (!user) {
    const email = toText(req.body?.email, "Email", { max: 120, pattern: /^[^\s@]+@[^\s@]+\.[^\s@]+$/ });
    const fullName = toText(req.body?.fullName, "Name", { required: false, max: 80 }) || "Eco Warrior";
    const avatarUrl = toText(req.body?.avatarUrl, "Avatar", { required: false, max: 300 }) || "";
    // no invented home profile: area and housing type stay empty until the user provides them
    const address = await Address.create({ address: "Update Address", city: "Update City", state: "Update State", pinCode: "000000" });
    try {
      user = await User.create({ clerkId, email, fullName, avatarUrl, addressId: address._id });
      await creditTokens({ userId: user._id, kind: "signup_bonus", tokens: SIGNUP_BONUS, idempotencyKey: `signup:${clerkId}` });
      user = await User.findById(user._id);
    } catch (err) {
      await Address.deleteOne({ _id: address._id });
      if (err.code !== 11000) throw err;
      user = await User.findOne({ clerkId }); // a concurrent sync created it first
      if (!user) throw err;
    }
  }
  return res.status(200).json(new ApiResponse(200, publicUser(user), "User synced successfully"));
});

/** The user's own redemptions, newest first, from the ledger (the source of truth for what was spent). */
export const listRedemptions = asyncHandler(async (req, res) => {
  const user = await User.findOne({ clerkId: req.auth.userId });
  if (!user) throw new ApiError(404, "User not found");
  const rows = await RewardLedger.find({ userID: user._id, kind: "redeem" }).sort({ createdAt: -1 }).limit(50)
    .select("tokens meta createdAt").lean();
  return res.status(200).json(new ApiResponse(200, rows.map((r) => ({
    id: r._id, createdAt: r.createdAt, tokensSpent: Math.abs(r.tokens),
    productId: r.meta?.productId, productName: r.meta?.name, quantity: r.meta?.quantity,
  })), "Redemptions fetched"));
});

/** The client names a product and quantity; the server owns the price. */
export const redeemTokens = asyncHandler(async (req, res) => {
  const productId = toNumber(req.body?.productId, "productId", { min: 1, max: 1000, integer: true });
  const quantity = toNumber(req.body?.quantity ?? 1, "quantity", { min: 1, max: MAX_QUANTITY, integer: true });
  const product = CATALOG[productId];
  if (!product) throw new ApiError(404, "Product not found.");
  const user = await User.findOne({ clerkId: req.auth.userId });
  if (!user) throw new ApiError(404, "User not found");

  const key = toKey(req.get("idempotency-key") || req.body?.idempotencyKey, "Idempotency key") || `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  const amount = product.price * quantity;
  const result = await debitTokens({ userId: user._id, amount, idempotencyKey: `redeem:${user._id}:${key}`, meta: { productId, quantity, name: product.name } });
  return res.status(200).json(new ApiResponse(200, {
    newTotalTokens: result.balance, productId, productName: product.name, quantity, amount, alreadyProcessed: result.duplicate,
  }, "Tokens redeemed successfully"));
});
