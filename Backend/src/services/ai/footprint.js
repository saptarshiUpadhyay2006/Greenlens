import crypto from "node:crypto";
import { Address, ElectricityUsage, Forestation, RewardLedger, Solar, TripLog } from "../../models/models.js";

/**
 * What the AI features know about a user: numbers and a few fixed labels (months, kinds, modes).
 * No name, email, address or anything the user typed.
 */
const r1 = (n) => (n == null ? null : Math.round(n * 10) / 10);
const median = (xs) => {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b), m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
export const currentMonth = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;

export async function buildFootprint(user) {
  const since30 = new Date(Date.now() - 30 * 864e5);
  const [address, bills, tripsAll, trips30, solar, forest, ledger] = await Promise.all([
    user.addressId ? Address.findById(user.addressId).select("homeType carpetArea").lean() : null,
    ElectricityUsage.find({ userID: user._id, billingMonth: { $type: "string" } }).sort({ billingMonth: -1 }).limit(12).lean(),
    TripLog.aggregate([{ $match: { userID: user._id } }, { $group: { _id: "$mode", trips: { $sum: 1 }, km: { $sum: "$distance" } } }]),
    TripLog.aggregate([{ $match: { userID: user._id, createdAt: { $gte: since30 } } }, { $group: { _id: "$mode", trips: { $sum: 1 }, km: { $sum: "$distance" } } }]),
    Solar.findOne({ userID: user._id }).select("totalSolarUnitsUsed").lean(),
    Forestation.findOne({ userID: user._id }).select("totalPlants").lean(),
    RewardLedger.aggregate([{ $match: { userID: user._id } }, { $group: { _id: { $cond: [{ $lt: ["$tokens", 0] }, "spent", "$kind"] },
      tokens: { $sum: { $abs: "$tokens" } }, count: { $sum: 1 } } }]),
  ]);

  const months = bills.slice().reverse().map((b) => ({
    month: b.billingMonth,
    netKwh: r1(b.netKwh ?? Math.max(0, (b.unitsUsed || 0) - (b.solarUsed || 0))),
    solarKwh: r1(b.solarUsed || 0),
    co2Kg: r1(b.co2Kg),
    vsReferenceRange: b.benchmark?.position ?? null,
    flaggedUnusual: b.anomaly?.flagged ? b.anomaly.status : null,
  }));
  const kwh = months.map((m) => m.netKwh).filter((x) => x != null);
  const last = months[months.length - 1] ?? null;
  const med = median(kwh);
  const latestBenchmark = bills[0]?.benchmark;

  const modes = (rows) => rows.map((t) => ({ mode: t._id, trips: t.trips, km: r1(t.km) })).sort((a, b) => b.km - a.km);
  const kmTotal = tripsAll.reduce((s, t) => s + t.km, 0);
  const earned = Object.fromEntries(ledger.filter((l) => !["spent", "signup_bonus"].includes(l._id)).map((l) => [l._id, { tokens: l.tokens, count: l.count }]));

  const gaps = [];
  if (!months.length) gaps.push("no electricity bills logged yet");
  else if (months.length < 3) gaps.push("fewer than 3 electricity bills, so trends are not reliable");
  if (!address?.homeType || !address?.carpetArea) gaps.push("home type / floor area not set, so no reference range was available");
  if (!tripsAll.length) gaps.push("no trips logged");
  if (!(forest?.totalPlants > 0)) gaps.push("no tree planting logged");
  if (!(solar?.totalSolarUnitsUsed > 0)) gaps.push("no solar generation logged");

  return {
    asOfMonth: currentMonth(),
    home: { type: address?.homeType ?? null, floorAreaSqft: address?.carpetArea ?? null },
    electricity: {
      billsOnRecord: months.length,
      months,
      medianMonthlyKwh: r1(med),
      latestKwh: last?.netKwh ?? null,
      latestVsOwnMedianPct: med && last?.netKwh != null ? Math.round(((last.netKwh - med) / med) * 100) : null,
      latestReferenceRangeKwh: latestBenchmark?.p50 != null ? { p10: r1(latestBenchmark.p10), p50: r1(latestBenchmark.p50), p90: r1(latestBenchmark.p90) } : null,
      flaggedMonths: months.filter((m) => m.flaggedUnusual).map((m) => m.month),
    },
    transport: { totalKm: r1(kmTotal), last30DaysKm: r1(trips30.reduce((s, t) => s + t.km, 0)), byMode: modes(tripsAll), last30DaysByMode: modes(trips30) },
    solar: { totalKwhLogged: r1(solar?.totalSolarUnitsUsed ?? 0) },
    plantation: { treesPlanted: forest?.totalPlants ?? 0 },
    tokens: { balance: user.greenTokens ?? 0, earnedByActivity: earned, spent: ledger.find((l) => l._id === "spent")?.tokens ?? 0 },
    dataGaps: gaps,
  };
}

/** Stable fingerprint of a footprint; the recommendation cache is keyed on it. */
export const footprintHash = (fp) => crypto.createHash("sha256").update(JSON.stringify(fp)).digest("hex");
