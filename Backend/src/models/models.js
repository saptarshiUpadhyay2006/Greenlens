import mongoose from "mongoose";

const { Schema } = mongoose;

// User
const userSchema = new Schema(
  {
    // ID from Clerk's database.
    clerkId: {
      type: String,
      required: true,
      unique: true,
    },

    // Get from Clerk
    email: { type: String, required: true, unique: true },
    fullName: { type: String, required: true },
    avatarUrl: { type: String },

    addressId: { type: Schema.Types.ObjectId, ref: "Address" },
    ph1: { type: String },
    ph2: { type: String },
    dob: { type: Date },
    gender: {
      type: String,
      enum: ["Male", "Female", "Other"],
    },
    greenTokens: { type: Number, default: 0 },
    badges: [{ type: String }],
    trustLvl: { type: Number, min: 0, max: 100, default: 0 },
    carbonFootprint: { type: Number, default: 0 },
  },
  { timestamps: true }
);

// Address
const addressSchema = new Schema(
  {
    address: { type: String, required: true },
    city: { type: String, required: true },
    state: { type: String, required: true },
    nationality: { type: String },
    pinCode: { type: String, required: true },
    carpetArea: { type: Number },
    homeType: {
      type: String,
      enum: ["House", "Apartment", "Bungalow", "Villa", "Independent House", "Farmhouse", "Other"],
    },
    tenure: {
      type: String,
      enum: ["Owned", "Rented"],
      default: "Owned",
    },
    storey: { type: Number },
    floorNo: { type: String },
  },
  { timestamps: true }
);

// Electricity usage (one validated bill per user per billing month)
const electricityUsageSchema = new Schema(
  {
    userID: { type: Schema.Types.ObjectId, ref: "User", required: true },
    billingMonth: { type: String, match: /^\d{4}-\d{2}$/ }, // "YYYY-MM"; absent only on legacy documents
    periodStart: { type: Date },
    periodEnd: { type: Date },
    customerId: { type: String },
    unitsUsed: { type: Number, required: true, min: 0 },
    solarUsed: { type: Number, default: 0, min: 0 },
    previousReading: { type: Number },
    currentReading: { type: Number },
    homeType: { type: String },
    carpetArea: { type: Number },
    netKwh: { type: Number },
    co2Kg: { type: Number },
    co2SavedKg: { type: Number, default: 0 },
    tokensAwarded: { type: Number, default: 0 },
    baseline: { source: String, expectedKwh: Number },
    benchmark: { p10: Number, p50: Number, p90: Number, position: String, modelVersion: String },
    anomaly: { type: Schema.Types.Mixed },
    // how the numbers got here: a scanned bill the user confirmed, or typed in by hand
    verification: { type: String, enum: ["bill_scanned", "self_reported"], default: "self_reported" },
    ocr: {
      scanId: { type: Schema.Types.ObjectId, ref: "BillScan" },
      fileHash: String,
      document: Schema.Types.Mixed,
      fields: Schema.Types.Mixed, // what the OCR engine read: value, status, confidence per field
      corrections: [{ _id: false, field: String, from: Schema.Types.Mixed, to: Schema.Types.Mixed }],
    },
    acknowledgedRules: [String],
    // legacy field from before billing months were tracked
    month: { type: String },
    bill: { type: Number },
  },
  { timestamps: true }
);
// partial indexes so legacy documents (no billingMonth) do not collide
electricityUsageSchema.index(
  { userID: 1, billingMonth: 1 },
  { unique: true, partialFilterExpression: { billingMonth: { $type: "string" } } }
);
electricityUsageSchema.index(
  { userID: 1, "ocr.fileHash": 1 },
  { unique: true, partialFilterExpression: { "ocr.fileHash": { $type: "string" } } }
);

// Bill scan (OCR result awaiting the user's review; expires so bills are not kept around)
const billScanSchema = new Schema(
  {
    userID: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    fileHash: { type: String, required: true },
    fileKind: String,
    fileSize: Number,
    document: Schema.Types.Mixed,
    fields: Schema.Types.Mixed,
    issues: Schema.Types.Mixed,
    status: { type: String, enum: ["pending", "used"], default: "pending" },
    createdAt: { type: Date, default: Date.now, expires: 60 * 60 * 24 * 7 },
  },
  { versionKey: false }
);

// Reward ledger (every token movement; the idempotency key makes each reward claimable once)
const rewardLedgerSchema = new Schema(
  {
    userID: { type: Schema.Types.ObjectId, ref: "User", required: true },
    kind: {
      type: String, required: true,
      enum: ["electricity", "solar", "plantation", "purchase", "trip", "signup_bonus", "redeem"],
    },
    tokens: { type: Number, required: true }, // positive = credit, negative = spend
    co2Kg: { type: Number, default: 0 },
    idempotencyKey: { type: String, required: true, unique: true },
    meta: { type: Schema.Types.Mixed },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);
rewardLedgerSchema.index({ userID: 1, createdAt: -1 });

// Ai insight (cached model output, keyed on a hash of the data it was generated from)
const aiInsightSchema = new Schema(
  {
    userID: { type: Schema.Types.ObjectId, ref: "User", required: true },
    kind: { type: String, enum: ["recommendations"], required: true },
    inputHash: { type: String, required: true },
    payload: Schema.Types.Mixed,
    model: String,
    createdAt: { type: Date, default: Date.now, expires: 60 * 60 * 24 },
  },
  { versionKey: false }
);
aiInsightSchema.index({ userID: 1, kind: 1 }, { unique: true });

// Proof check (what the photo/document check saw, kept so decisions can be audited and duplicates found)
const proofCheckSchema = new Schema(
  {
    userID: { type: Schema.Types.ObjectId, ref: "User", required: true },
    kind: { type: String, enum: ["plantation", "solar"], required: true },
    fileHash: { type: String, required: true },
    dhash: String, // 64-bit perceptual hash (hex); images only
    mode: { type: String, enum: ["shadow", "enforce"], required: true },
    verdict: { type: String, enum: ["consistent", "inconsistent", "unclear", "unverified"], required: true },
    confidence: Number, // the model's self-reported number, not a calibrated probability
    documentKind: String,
    observations: [String],
    problem: String,
    visibleUnitsKwh: Number,
    unverifiedReason: String,
    nearDuplicateOf: Schema.Types.ObjectId,
    wouldReject: { type: Boolean, default: false },
    outcome: { type: String, enum: ["credited", "rejected_inconsistent", "rejected_duplicate"], required: true },
    imageUrl: String,
    model: String,
    createdAt: { type: Date, default: Date.now },
  },
  { versionKey: false }
);
proofCheckSchema.index({ kind: 1, outcome: 1, dhash: 1 });
proofCheckSchema.index({ userID: 1, createdAt: -1 });

// Solar
const solarSchema = new Schema(
  {
    userID: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    purchaseBill: { type: Number }, 
    modelName: { type: String }, 
    powerRating: { type: Number }, 
    totalSolarUnitsUsed: { type: Number, default: 0 },
    
    lastGenerationBill: { type: String }, 
  },
  { timestamps: true }
);

// Vehicle
const vehicleSchema = new Schema(
  {
    userID: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    isEV: {
      type: Boolean,
      required: true,
    },
    batteryCapacity: { type: Number, default: 0 },
    verificationDocs: { type: String },
    modelName: { type: String },
    company: { type: String },
    type: {
      type: String,
      enum: [
        "Car",
        "Scooter",
        "Motorcycle",
        "E-Bike",
        "Bicycle",
        "Three-Wheeler",
        "Other",
      ],
    },
  },
  { timestamps: true }
);

// Vehicle run
const vehicleRunSchema = new Schema(
  {
    vehicleID: {
      type: Schema.Types.ObjectId,
      ref: "Vehicle",
      required: true,
      unique: true,
    },
    lastOdometer: { type: Number, default: 0 },
    currentMonthKMCover: { type: Number, default: 0 },
    currentMonthStartDate: { type: Date, default: () => new Date() },
    pastMonthKMCover: { type: Number, default: 0 },
    totalKMCovered: { type: Number, default: 0 },
  },
  {
    timestamps: true,
  }
);

// Forestation
const forestationSchema = new Schema(
  {
    userID: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
      unique: true,
    },
    totalPlants: { type: Number, default: 0 },

    // --- Details of the *last* planting event ---
    lastPic: { type: String },
    lastLocation: { type: String },
    lastSpecies: { type: [String] }, 
  },
  {
    timestamps: true,
  }
);

// Trip log
const tripLogSchema = new Schema(
  {
    userID: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    mode: { type: String, required: true },
    distance: { type: Number, required: true },
    isEV: { type: Boolean, default: false },
  },
  { timestamps: true }
);

export const User = mongoose.models.User || mongoose.model("User", userSchema);
export const Address =
  mongoose.models.Address || mongoose.model("Address", addressSchema);
export const ElectricityUsage =
  mongoose.models.ElectricityUsage ||
  mongoose.model("ElectricityUsage", electricityUsageSchema);
export const BillScan = mongoose.models.BillScan || mongoose.model("BillScan", billScanSchema);
export const RewardLedger =
  mongoose.models.RewardLedger || mongoose.model("RewardLedger", rewardLedgerSchema);
export const AiInsight =
  mongoose.models.AiInsight || mongoose.model("AiInsight", aiInsightSchema);
export const ProofCheck =
  mongoose.models.ProofCheck || mongoose.model("ProofCheck", proofCheckSchema);
export const Vehicle =
  mongoose.models.Vehicle || mongoose.model("Vehicle", vehicleSchema);
export const Solar =
  mongoose.models.Solar || mongoose.model("Solar", solarSchema);
export const VehicleRun =
  mongoose.models.VehicleRun || mongoose.model("VehicleRun", vehicleRunSchema);
export const Forestation =
  mongoose.models.Forestation ||
  mongoose.model("Forestation", forestationSchema);
export const TripLog =
  mongoose.models.TripLog || mongoose.model("TripLog", tripLogSchema);
