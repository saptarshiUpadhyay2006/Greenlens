import mongoose from "mongoose";
import { asyncHandler } from "../utils/asyncHandler.js";
import { ApiError } from "../utils/apiError.js";
import { ApiResponse } from "../utils/apiResponse.js";
import { Address, BillScan, ElectricityUsage, User } from "../models/models.js";
import * as ml from "../services/mlClient.js";
import { creditTokens } from "../services/rewards.js";
import { normalizeHomeType } from "../utils/homeType.js";
import { sha256, sniff } from "../utils/file.js";
import { toNumber, toText } from "../utils/validate.js";

const FIELDS = ["customer_id", "units_consumed", "previous_reading", "current_reading",
  "period_start", "period_end", "billing_month", "carpet_area", "home_type"];
const WIDE = { min: -1e9, max: 1e9, required: false };

const currentUser = async (req) => {
  const user = await User.findOne({ clerkId: req.auth.userId });
  if (!user) throw new ApiError(404, "User not found. Open your profile once to finish setting up your account.");
  return user;
};

/** Shape-check client input only. Whether the numbers are plausible is decided by the ML service's rules. */
export function cleanValues(raw) {
  if (!raw || typeof raw !== "object") throw new ApiError(400, "values are required.");
  return {
    customer_id: toText(raw.customer_id, "Customer ID", { required: false, max: 40 }),
    units_consumed: toNumber(raw.units_consumed, "Units consumed", WIDE),
    previous_reading: toNumber(raw.previous_reading, "Previous reading", WIDE),
    current_reading: toNumber(raw.current_reading, "Current reading", WIDE),
    period_start: toText(raw.period_start, "Period start", { required: false, max: 10 }),
    period_end: toText(raw.period_end, "Period end", { required: false, max: 10 }),
    billing_month: toText(raw.billing_month, "Billing month", { required: false, max: 7 }),
    carpet_area: toNumber(raw.carpet_area, "Carpet area", WIDE),
    home_type: normalizeHomeType(raw.home_type),
    solar_used: toNumber(raw.solar_used, "Solar units", WIDE) ?? 0,
  };
}

const netOf = (v) => Math.max(0, (v.units_consumed ?? 0) - (v.solar_used ?? 0));

async function history(userId, billingMonth) {
  const rows = await ElectricityUsage.find({ userID: userId, billingMonth: { $type: "string", $ne: billingMonth } })
    .sort({ billingMonth: -1 }).limit(12).select("billingMonth netKwh unitsUsed solarUsed").lean();
  const asc = rows.reverse().map((r) => ({
    billing_month: r.billingMonth, units: r.netKwh ?? Math.max(0, r.unitsUsed - (r.solarUsed || 0)),
  }));
  const earlier = asc.filter((h) => h.billing_month < billingMonth);
  return { asc, previous: earlier.length ? earlier[earlier.length - 1] : null };
}

async function anomalyFor(userId, v) {
  if (!/^\d{4}-\d{2}$/.test(v.billing_month || "") || v.units_consumed == null || v.units_consumed < 0) return null;
  try {
    const { asc } = await history(userId, v.billing_month);
    return await ml.checkAnomaly(asc, { billing_month: v.billing_month, units: netOf(v) });
  } catch (err) {
    console.error("Anomaly check unavailable:", err.message);
    return { status: "unavailable", flagged: false, message: "The anomaly check is temporarily unavailable." };
  }
}

/** POST /form/electricity/scan  (multipart "bill") -> OCR fields with confidence + validation issues */
export const scanBill = asyncHandler(async (req, res) => {
  if (!req.file) throw new ApiError(400, "Attach a bill file (PDF, JPG or PNG).");
  const kind = sniff(req.file.buffer);
  if (!["pdf", "png", "jpeg"].includes(kind)) throw new ApiError(415, "That file does not look like a PDF, JPG or PNG.");
  const user = await currentUser(req);
  const fileHash = sha256(req.file.buffer);

  if (await ElectricityUsage.exists({ userID: user._id, "ocr.fileHash": fileHash })) {
    throw new ApiError(409, "This bill file was already submitted.");
  }
  const parsed = await ml.parseBill(req.file.buffer, req.file.originalname, req.file.mimetype);
  const scan = await BillScan.create({
    userID: user._id, fileHash, fileKind: kind, fileSize: req.file.size,
    document: parsed.document, fields: parsed.fields, issues: parsed.issues,
  });
  const address = user.addressId ? await Address.findById(user.addressId).lean() : null;
  return res.status(200).json(new ApiResponse(200, {
    scanId: scan._id, document: parsed.document, fields: parsed.fields, issues: parsed.issues,
    confidenceNote: parsed.confidence_note,
    profile: { homeType: address?.homeType ?? null, carpetArea: address?.carpetArea ?? null },
  }, "Bill scanned. Please review the extracted values."));
});

/** POST /form/electricity/validate  { values } -> issues + duplicate flag + anomaly preview (no writes) */
export const validateElectricity = asyncHandler(async (req, res) => {
  const v = cleanValues(req.body?.values);
  const user = await currentUser(req);
  const { issues } = await ml.validateBill(v);
  const duplicate = /^\d{4}-\d{2}$/.test(v.billing_month || "")
    ? Boolean(await ElectricityUsage.exists({ userID: user._id, billingMonth: v.billing_month })) : false;
  const hasErrors = issues.some((i) => i.severity === "error");
  const anomaly = hasErrors ? null : await anomalyFor(user._id, v);
  return res.status(200).json(new ApiResponse(200, { issues, duplicate, anomaly }, "Checked."));
});

function diffAgainstScan(scan, v) {
  const out = [];
  for (const k of FIELDS) {
    const read = scan.fields?.[k]?.value ?? null;
    const final = v[k] ?? null;
    const same = typeof read === "string" || typeof final === "string"
      ? String(read ?? "").toLowerCase() === String(final ?? "").toLowerCase() : read === final;
    if (!same) out.push({ field: k, from: read, to: final });
  }
  return out;
}

/** POST /form/electricity  { scanId?, values, acknowledged: [ruleIds] } */
export const submitElectricity = asyncHandler(async (req, res) => {
  const body = req.body ?? {};
  const v = cleanValues(body.values);
  const acknowledged = Array.isArray(body.acknowledged) ? body.acknowledged.filter((x) => typeof x === "string").slice(0, 50) : [];
  const user = await currentUser(req);

  let scan = null;
  if (body.scanId) {
    if (!mongoose.isValidObjectId(body.scanId)) throw new ApiError(400, "Invalid scanId.");
    scan = await BillScan.findOne({ _id: body.scanId, userID: user._id });
    if (!scan) throw new ApiError(404, "That scan was not found or has expired. Please upload the bill again.");
    if (scan.status === "used") throw new ApiError(409, "That bill scan was already submitted.");
  }

  // 1. Authoritative validation, re-run here on the final values (never trust the browser's copy of the checks)
  const { issues } = await ml.validateBill(v);
  if (issues.some((i) => i.severity === "error")) throw new ApiError(422, "Please fix the highlighted values.", issues);
  const pending = issues.filter((i) => i.severity === "review" && !acknowledged.includes(i.rule));
  if (pending.length) throw new ApiError(422, "Please confirm the flagged values against your bill.", issues);

  // 2. Duplicates
  if (await ElectricityUsage.exists({ userID: user._id, billingMonth: v.billing_month })) {
    throw new ApiError(409, `A bill for ${v.billing_month} was already submitted.`);
  }
  if (scan && (await ElectricityUsage.exists({ userID: user._id, "ocr.fileHash": scan.fileHash }))) {
    throw new ApiError(409, "This bill file was already submitted.");
  }

  // 3. All ML work first; nothing is written until every call has succeeded
  const { asc, previous } = await history(user._id, v.billing_month);
  const calc = await ml.calculateElectricity({
    homeType: v.home_type, carpetArea_sqft: v.carpet_area,
    monthly_unitsUsed_kwh: v.units_consumed, monthly_solarUsed_kwh: v.solar_used,
    previous_net_units: previous?.units ?? null, previous_billing_month: previous?.billing_month ?? null,
    history_units: asc.map((h) => h.units),
  });
  const anomaly = await anomalyFor(user._id, v);

  // 4. Persist
  const corrections = scan ? diffAgainstScan(scan, v) : [];
  let usage;
  try {
    usage = await ElectricityUsage.create({
      userID: user._id, billingMonth: v.billing_month,
      periodStart: v.period_start ? new Date(v.period_start) : undefined,
      periodEnd: v.period_end ? new Date(v.period_end) : undefined,
      customerId: v.customer_id ?? undefined, unitsUsed: v.units_consumed, solarUsed: v.solar_used,
      previousReading: v.previous_reading ?? undefined, currentReading: v.current_reading ?? undefined,
      homeType: v.home_type, carpetArea: v.carpet_area,
      netKwh: calc.net_kwh, co2Kg: calc.user_co2_footprint_kg, co2SavedKg: calc.co2_saved_kg,
      tokensAwarded: calc.tokens_awarded,
      baseline: calc.baseline ? { source: calc.baseline.source, expectedKwh: calc.baseline.expected_kwh } : undefined,
      benchmark: calc.benchmark.available ? {
        p10: calc.benchmark.p10_kwh, p50: calc.benchmark.p50_kwh, p90: calc.benchmark.p90_kwh,
        position: calc.benchmark.position, modelVersion: calc.benchmark.explanation.model_version } : undefined,
      anomaly, verification: scan ? "bill_scanned" : "self_reported", acknowledgedRules: acknowledged,
      ocr: scan ? {
        scanId: scan._id, fileHash: scan.fileHash, document: scan.document, corrections,
        fields: Object.fromEntries(Object.entries(scan.fields || {}).map(([k, f]) =>
          [k, { value: f.value, status: f.status, confidence: f.confidence }])),
      } : undefined,
    });
  } catch (err) {
    if (err.code === 11000) throw new ApiError(409, `A bill for ${v.billing_month} was already submitted.`);
    throw err;
  }

  let credit = { balance: user.greenTokens, duplicate: false };
  try {
    credit = await creditTokens({
      userId: user._id, kind: "electricity", tokens: calc.tokens_awarded, co2Kg: calc.co2_saved_kg,
      idempotencyKey: `electricity:${user._id}:${v.billing_month}`,
      meta: { billingMonth: v.billing_month, usageId: usage._id, baseline: calc.baseline?.source },
    });
  } catch (err) {
    await ElectricityUsage.deleteOne({ _id: usage._id }); // compensate so the month can be resubmitted
    throw err;
  }

  await Promise.all([
    Address.updateOne({ _id: user.addressId }, { $set: { homeType: v.home_type, carpetArea: v.carpet_area } }),
    User.updateOne({ _id: user._id }, { $set: { carbonFootprint: calc.user_co2_footprint_kg } }),
    scan ? BillScan.updateOne({ _id: scan._id }, { $set: { status: "used" } }) : null,
  ]);

  return res.status(201).json(new ApiResponse(201, {
    billId: usage._id, billingMonth: v.billing_month, verification: usage.verification,
    co2Kg: calc.user_co2_footprint_kg, netKwh: calc.net_kwh, co2SavedKg: calc.co2_saved_kg,
    tokensEarned: calc.tokens_awarded, tokensReason: calc.tokens_reason, newTotalTokens: credit.balance,
    baseline: calc.baseline, benchmark: calc.benchmark, change: calc.change, anomaly,
    corrections: corrections.length,
  }, "Electricity bill logged successfully"));
});

/** GET /form/electricity -> saved bills (newest first) + the profile used to prefill the form */
export const listElectricity = asyncHandler(async (req, res) => {
  const user = await currentUser(req);
  const bills = await ElectricityUsage.find({ userID: user._id, billingMonth: { $type: "string" } })
    .sort({ billingMonth: -1 }).limit(24)
    .select("billingMonth unitsUsed solarUsed netKwh co2Kg tokensAwarded benchmark baseline anomaly verification ocr.corrections ocr.fields periodStart periodEnd customerId")
    .lean();
  const address = user.addressId ? await Address.findById(user.addressId).lean() : null;
  return res.status(200).json(new ApiResponse(200, {
    bills, profile: { homeType: address?.homeType ?? null, carpetArea: address?.carpetArea ?? null },
  }, "Bills fetched"));
});
