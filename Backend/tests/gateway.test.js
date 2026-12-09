import { after, afterEach, before, beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import { ELEC, makeApi, models as M, newUser, startMongo, stubMl } from "./helpers.js";
import { setUploader } from "../src/utils/cloudinary.js";

const PDF = Buffer.from("%PDF-1.4\n" + "x".repeat(200));
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.from("y".repeat(200))]);
const tok = async (as, id) => (await as(id).get("/api/v1/users/dashboard")).body.data.totalGreenTokens;

describe("gateway", () => {
  let mongo, ml, as, api;
  before(async () => {
    mongo = await startMongo();
    ml = stubMl();
    process.env.ML_API_URL = await ml.start();
    process.env.ML_INTERNAL_TOKEN = "t";
    ({ as, api } = makeApi());
    setUploader(async () => ({ secure_url: "https://files.example/proof.jpg" }));
  });
  after(async () => { await ml.stop(); await mongo.stop(); setUploader(null); });
  beforeEach(async () => { await mongo.clear(); ml.reset(); delete process.env.ML_TIMEOUT_MS; });
  afterEach(() => { delete process.env.ML_TIMEOUT_MS; });

  describe("auth & errors", () => {
    it("rejects missing and invalid tokens", async () => {
      assert.equal((await api.get("/api/v1/users/dashboard")).status, 401);
      assert.equal((await api.get("/api/v1/users/dashboard").set("Authorization", "Bearer bad")).status, 401);
    });
    it("uses one JSON error shape, never leaks internals, and 404s unknown routes", async () => {
      const r = await api.get("/nope"); assert.equal(r.status, 404); assert.equal(r.body.success, false);
      const bad = await as("u").post("/api/v1/form/electricity").set("Content-Type", "application/json").send("{oops");
      assert.equal(bad.status, 400); assert.match(bad.body.message, /Malformed JSON/);
    });
  });

  describe("sync", () => {
    it("creates one user and one welcome bonus even when called concurrently", async () => {
      const rs = await Promise.all(Array.from({ length: 6 }, () => as("u1").post("/api/v1/users/sync").send({ email: "a@example.test", fullName: "A" })));
      assert.ok(rs.every((r) => r.status === 200));
      assert.equal(await M.User.countDocuments(), 1);
      assert.equal(await M.RewardLedger.countDocuments({ kind: "signup_bonus" }), 1);
      assert.equal((await M.User.findOne()).greenTokens, 100);
    });
    it("does not invent a home profile and never stores or returns Aadhaar", async () => {
      await newUser(as, "u1");
      const a = await M.Address.findOne();
      assert.equal(a.carpetArea, undefined); assert.equal(a.homeType, undefined);
      assert.equal("adhaar" in M.User.schema.paths, false);
    });
  });

  describe("electricity submit", () => {
    it("saves the bill, credits tokens via the ledger, returns the explanation", async () => {
      await newUser(as, "u1");
      const r = await as("u1").post("/api/v1/form/electricity").send(ELEC());
      assert.equal(r.status, 201, JSON.stringify(r.body));
      const d = r.body.data;
      assert.equal(d.tokensEarned, 15); assert.equal(d.newTotalTokens, 115); assert.equal(d.verification, "self_reported");
      assert.ok(d.benchmark.available);
      const bill = await M.ElectricityUsage.findOne();
      assert.equal(bill.billingMonth, "2026-11"); assert.equal(bill.homeType, "Apartment"); assert.equal(bill.carpetArea, 950);
      assert.equal((await M.User.findOne()).carbonFootprint, bill.co2Kg);
      assert.equal(await M.RewardLedger.countDocuments({ kind: "electricity" }), 1);
      assert.equal((await M.Address.findOne()).homeType, "Apartment");
    });
    it("sends the user's history to the ML service", async () => {
      await newUser(as, "u1");
      for (const m of ["2026-07", "2026-08", "2026-09"]) {
        const r = await as("u1").post("/api/v1/form/electricity").send(ELEC({ values: { billing_month: m, period_start: null, period_end: null, previous_reading: null, current_reading: null, units_consumed: 300 } }));
        assert.equal(r.status, 201, JSON.stringify(r.body));
      }
      ml.calls.length = 0;
      await as("u1").post("/api/v1/form/electricity").send(ELEC({ values: { billing_month: "2026-10", period_start: null, period_end: null, previous_reading: null, current_reading: null, units_consumed: 320 } }));
      const calc = ml.calls.find((c) => c.route === "POST /calculate-electricity").body;
      assert.deepEqual(calc.history_units, [300, 300, 300]); assert.equal(calc.previous_billing_month, "2026-09");
      assert.equal(ml.calls.find((c) => c.route === "POST /anomaly-check").body.history.length, 3);
    });
    it("blocks on errors from the ML validator and writes nothing", async () => {
      await newUser(as, "u1");
      ml.routes["POST /validate-bill"] = () => ({ json: { issues: [{ rule: "UNITS_NEGATIVE", severity: "error", fields: ["units_consumed"], message: "no" }] } });
      const r = await as("u1").post("/api/v1/form/electricity").send(ELEC());
      assert.equal(r.status, 422); assert.equal(r.body.errors[0].rule, "UNITS_NEGATIVE");
      assert.equal(await M.ElectricityUsage.countDocuments(), 0); assert.equal(await tok(as, "u1"), 100);
    });
    it("requires the user to acknowledge review-level issues, then accepts", async () => {
      await newUser(as, "u1");
      ml.routes["POST /validate-bill"] = () => ({ json: { issues: [{ rule: "UNITS_HIGH", severity: "review", fields: ["units_consumed"], message: "high" }] } });
      assert.equal((await as("u1").post("/api/v1/form/electricity").send(ELEC())).status, 422);
      const ok = await as("u1").post("/api/v1/form/electricity").send(ELEC({ acknowledged: ["UNITS_HIGH"] }));
      assert.equal(ok.status, 201);
      assert.deepEqual((await M.ElectricityUsage.findOne()).acknowledgedRules, ["UNITS_HIGH"]);
    });
    it("rejects a second bill for the same month, even in a race", async () => {
      await newUser(as, "u1");
      const rs = await Promise.all([1, 2, 3, 4].map(() => as("u1").post("/api/v1/form/electricity").send(ELEC())));
      assert.deepEqual(rs.map((r) => r.status).sort(), [201, 409, 409, 409]);
      assert.equal(await M.ElectricityUsage.countDocuments(), 1); assert.equal(await tok(as, "u1"), 115);
    });
    it("shape-checks input before doing anything", async () => {
      await newUser(as, "u1");
      assert.equal((await as("u1").post("/api/v1/form/electricity").send({})).status, 400);
      assert.equal((await as("u1").post("/api/v1/form/electricity").send(ELEC({ values: { units_consumed: "abc" } }))).status, 400);
      assert.equal(ml.calls.length, 0);
    });
    it("fails cleanly, with no partial state, when the ML service is down", async () => {
      await newUser(as, "u1");
      ml.routes["POST /calculate-electricity"] = () => ({ status: 500, json: {} });
      const r = await as("u1").post("/api/v1/form/electricity").send(ELEC());
      assert.equal(r.status, 502); assert.equal(await M.ElectricityUsage.countDocuments(), 0); assert.equal(await tok(as, "u1"), 100);
    });
    it("retries a transient ML failure once", async () => {
      await newUser(as, "u1");
      const ok = ml.defaults["POST /calculate-electricity"]; let n = 0;
      ml.routes["POST /calculate-electricity"] = (b) => (n++ === 0 ? { status: 502, json: {} } : ok(b));
      assert.equal((await as("u1").post("/api/v1/form/electricity").send(ELEC())).status, 201); assert.equal(n, 2);
    });
    it("times out instead of hanging", async () => {
      await newUser(as, "u1");
      process.env.ML_TIMEOUT_MS = "150";
      ml.routes["POST /validate-bill"] = () => new Promise((r) => setTimeout(() => r({ json: { issues: [] } }), 1500));
      const r = await as("u1").post("/api/v1/form/electricity").send(ELEC());
      assert.equal(r.status, 504);
    });
    it("degrades if only the anomaly check is down", async () => {
      await newUser(as, "u1");
      ml.routes["POST /anomaly-check"] = () => ({ status: 500, json: {} });
      const r = await as("u1").post("/api/v1/form/electricity").send(ELEC());
      assert.equal(r.status, 201); assert.equal(r.body.data.anomaly.status, "unavailable");
    });
    it("sends the shared service token to the ML service", async () => {
      await newUser(as, "u1");
      await as("u1").post("/api/v1/form/electricity").send(ELEC());
      assert.ok(ml.calls.every((c) => c.headers["x-internal-token"] === "t"));
    });
  });

  describe("scan -> review -> submit", () => {
    const scan = (u, buf = PDF, name = "bill.pdf", type = "application/pdf") =>
      as(u).post("/api/v1/form/electricity/scan").attach("bill", buf, { filename: name, contentType: type });
    it("returns fields, stores the scan, and records what the user changed", async () => {
      await newUser(as, "u1");
      const s = await scan("u1");
      assert.equal(s.status, 200, JSON.stringify(s.body));
      assert.equal(s.body.data.fields.units_consumed.value, 412);
      const r = await as("u1").post("/api/v1/form/electricity").send(ELEC({ scanId: s.body.data.scanId, values: { units_consumed: 421, current_reading: 10671 } }));
      assert.equal(r.status, 201, JSON.stringify(r.body));
      const bill = await M.ElectricityUsage.findOne();
      assert.equal(bill.verification, "bill_scanned");
      const fields = bill.ocr.corrections.map((c) => c.field);
      assert.ok(fields.includes("units_consumed") && fields.includes("current_reading") && fields.includes("home_type"));
      assert.equal(bill.ocr.corrections.find((c) => c.field === "units_consumed").from, 412);
      assert.equal((await M.BillScan.findOne()).status, "used");
    });
    it("a scan can't be reused or resubmitted for another month", async () => {
      await newUser(as, "u1");
      const s = await scan("u1");
      assert.equal((await as("u1").post("/api/v1/form/electricity").send(ELEC({ scanId: s.body.data.scanId }))).status, 201);
      assert.equal((await as("u1").post("/api/v1/form/electricity").send(ELEC({ scanId: s.body.data.scanId, values: { billing_month: "2026-12" } }))).status, 409);
      assert.equal((await scan("u1")).status, 409);
    });
    it("users cannot use each other's scans", async () => {
      await newUser(as, "u1"); await newUser(as, "u2");
      const s = await scan("u1");
      assert.equal((await as("u2").post("/api/v1/form/electricity").send(ELEC({ scanId: s.body.data.scanId }))).status, 404);
    });
    it("rejects files whose bytes are not PDF/PNG/JPEG, and oversize files", async () => {
      await newUser(as, "u1");
      assert.equal((await scan("u1", Buffer.from("<html>not a bill</html>".repeat(5)), "bill.pdf")).status, 415);
      assert.equal((await scan("u1", Buffer.from("x"), "a.txt", "text/plain")).status, 415);
      assert.equal((await scan("u1", Buffer.concat([PDF, Buffer.alloc(9 * 1024 * 1024)]))).status, 413);
      assert.equal((await as("u1").post("/api/v1/form/electricity/scan")).status, 400);
    });
    it("passes an OCR-unavailable error through instead of inventing values", async () => {
      await newUser(as, "u1");
      ml.routes["POST /parse-bill"] = () => ({ status: 503, json: { detail: "Tesseract OCR is not installed on this service, so image bills cannot be read." } });
      const r = await scan("u1", PNG, "b.png", "image/png");
      assert.equal(r.status, 503); assert.match(r.body.message, /Tesseract/); assert.equal(await M.BillScan.countDocuments(), 0);
    });
    it("validate endpoint reports duplicates and previews anomalies without writing", async () => {
      await newUser(as, "u1");
      await as("u1").post("/api/v1/form/electricity").send(ELEC());
      const r = await as("u1").post("/api/v1/form/electricity/validate").send({ values: ELEC().values });
      assert.equal(r.status, 200); assert.equal(r.body.data.duplicate, true);
      assert.equal(await M.ElectricityUsage.countDocuments(), 1);
    });
  });

  describe("redeem (server-side prices, atomic)", () => {
    it("lists only the caller's own redemptions from the ledger", async () => {
      await newUser(as, "u1"); await newUser(as, "u2");
      await as("u1").post("/api/v1/users/redeem").set("Idempotency-Key", "hist-12345678").send({ productId: 14, quantity: 1 });
      const mine = await as("u1").get("/api/v1/users/redemptions");
      assert.equal(mine.status, 200);
      assert.equal(mine.body.data.length, 1);
      assert.deepEqual([mine.body.data[0].productId, mine.body.data[0].quantity, mine.body.data[0].tokensSpent], [14, 1, 80]);
      assert.equal((await as("u2").get("/api/v1/users/redemptions")).body.data.length, 0);
    });

    it("ignores a client-supplied amount and charges the catalog price", async () => {
      await newUser(as, "u1");
      const r = await as("u1").post("/api/v1/users/redeem").send({ productId: 14, amount: 1 });
      assert.equal(r.status, 200); assert.equal(r.body.data.newTotalTokens, 20); assert.equal(r.body.data.amount, 80);
    });
    it("cannot spend more than the balance, even in parallel", async () => {
      await newUser(as, "u1");
      const rs = await Promise.all(Array.from({ length: 10 }, () => as("u1").post("/api/v1/users/redeem").send({ productId: 14 })));
      assert.equal(rs.filter((r) => r.status === 200).length, 1);
      assert.equal(await tok(as, "u1"), 20);
      assert.equal(await M.RewardLedger.countDocuments({ kind: "redeem" }), 1);
    });
    it("a repeated idempotency key is charged once", async () => {
      await newUser(as, "u1");
      const send = () => as("u1").post("/api/v1/users/redeem").set("Idempotency-Key", "abc-12345678").send({ productId: 14 });
      const [a, b] = [await send(), await send()];
      assert.equal(a.status, 200); assert.equal(b.status, 200); assert.equal(b.body.data.alreadyProcessed, true);
      assert.equal(await tok(as, "u1"), 20);
    });
    it("rejects bad input", async () => {
      await newUser(as, "u1");
      for (const body of [{}, { productId: 999 }, { productId: 14, quantity: 0 }, { productId: 14, quantity: 99 }, { productId: "x" }]) {
        assert.ok([400, 404].includes((await as("u1").post("/api/v1/users/redeem").send(body)).status), JSON.stringify(body));
      }
      assert.equal((await as("u1").post("/api/v1/users/redeem").send({ productId: 11 })).status, 400); // 10000 > balance
      assert.equal(await tok(as, "u1"), 100);
    });
  });

  describe("other rewards", () => {
    it("purchase: validates, computes the reward itself, and can be claimed once", async () => {
      await newUser(as, "u1");
      assert.equal((await as("u1").post("/api/v1/form/purchase").send({})).status, 400);
      const body = { purchaseType: "solar", details: { solarCompany: "Tata", panelCapacity: 3, numberOfPanels: 4, installationDate: "2026-01-10" } };
      const a = await as("u1").post("/api/v1/form/purchase").send(body);
      assert.equal(a.status, 201); assert.equal(a.body.data.tokensEarned, 220);
      assert.equal((await as("u1").post("/api/v1/form/purchase").send(body)).status, 409);
      const ev = { purchaseType: "ev", details: { evBrand: "X", evModel: "Y", batteryCapacity: 30, purchaseDate: "2026-02-01", vehicleNumber: "WB 12 AB 1234" } };
      assert.equal((await as("u1").post("/api/v1/form/purchase").send(ev)).status, 201);
      await newUser(as, "u2");
      assert.equal((await as("u2").post("/api/v1/form/purchase").send(ev)).status, 409); // same registration, another account
      assert.equal((await as("u1").post("/api/v1/form/purchase").send({ ...body, details: { ...body.details, installationDate: "2999-01-01" } })).status, 400);
    });
    it("solar: proof file required, content-sniffed, and usable once", async () => {
      await newUser(as, "u1");
      const post = (buf) => { const r = as("u1").post("/api/v1/form/solar").field("solarCompany", "Tata").field("unitsGenerated", "120"); return buf ? r.attach("solarBillProof", buf, { filename: "p.pdf", contentType: "application/pdf" }) : r; };
      assert.equal((await post()).status, 400);
      assert.equal((await post(Buffer.from("not a pdf at all, just text"))).status, 415);
      const ok = await post(PDF);
      assert.equal(ok.status, 201, JSON.stringify(ok.body)); assert.equal(ok.body.data.tokensEarned, 60);
      assert.equal((await post(PDF)).status, 409);
      assert.equal(await tok(as, "u1"), 160);
    });
    it("plantation: uses the backend field names and one reward per photo", async () => {
      await newUser(as, "u1");
      const jpg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.from("z".repeat(100))]);
      const post = (n) => as("u1").post("/api/v1/form/plantation").field("plantCount", String(n)).field("plantationLocation", "Kolkata")
        .field("treeSpecies", "Neem").field("treeSpecies", "Mango").attach("plantImage", jpg, { filename: "t.jpg", contentType: "image/jpeg" });
      const r = await post(3);
      assert.equal(r.status, 201, JSON.stringify(r.body)); assert.equal(r.body.data.tokensEarned, 30);
      assert.deepEqual((await M.Forestation.findOne()).lastSpecies, ["Neem", "Mango"]);
      assert.equal((await post(3)).status, 409);
      assert.equal((await post(100000)).status, 400);
    });
    it("trip: validates mode/distance and a repeated idempotency key credits once", async () => {
      await newUser(as, "u1");
      assert.equal((await as("u1").post("/api/v1/form/transport").send({ mode: "teleport", distance: 5 })).status, 400);
      assert.equal((await as("u1").post("/api/v1/form/transport").send({ mode: "bicycle", distance: -5 })).status, 400);
      assert.equal((await as("u1").post("/api/v1/form/transport").send({ mode: "bicycle", distance: 1e9 })).status, 400);
      const go = () => as("u1").post("/api/v1/form/transport").set("Idempotency-Key", "trip-key-12345").send({ mode: "bicycle", distance: 5 });
      assert.equal((await go()).status, 201); assert.equal((await go()).status, 409);
      assert.equal(await tok(as, "u1"), 112);
    });
  });

  describe("dashboard & profile", () => {
    it("built from stored records; a new user sees zeros", async () => {
      await newUser(as, "u1");
      const d = (await as("u1").get("/api/v1/users/dashboard")).body.data;
      assert.equal(d.totals.submissions, 0); assert.equal(d.totals.co2SavedKg, 0); assert.equal(d.totals.treesPlanted, 0);
      assert.equal(d.monthlyTokens.length, 12); assert.ok(d.monthlyTokens.every((m) => m.tokens === 0));
      assert.deepEqual(d.electricity.bills, []);
    });
    it("reflects real activity and only the caller's data", async () => {
      await newUser(as, "u1"); await newUser(as, "u2");
      await as("u1").post("/api/v1/form/electricity").send(ELEC());
      await as("u1").post("/api/v1/users/redeem").send({ productId: 14 });
      const d = (await as("u1").get("/api/v1/users/dashboard")).body.data;
      assert.equal(d.totals.submissions, 1); assert.equal(d.totals.tokensEarned, 15); assert.equal(d.totals.tokensSpent, 80);
      assert.equal(d.totals.co2SavedKg, 12.5); assert.equal(d.electricity.bills.length, 1);
      assert.equal(d.monthlyTokens.at(-1).tokens, 15 + 0);
      const other = (await as("u2").get("/api/v1/users/dashboard")).body.data;
      assert.equal(other.electricity.bills.length, 0); assert.equal(other.totals.submissions, 0);
    });
    it("profile update validates housing type and ignores unknown/sensitive fields", async () => {
      await newUser(as, "u1");
      assert.equal((await as("u1").patch("/api/v1/users/profile").send({ homeType: "castle" })).status, 400);
      const ok = await as("u1").patch("/api/v1/users/profile").send({ homeType: "independent-house", carpetArea: 1200, adhaar: "123412341234" });
      assert.equal(ok.status, 200);
      const a = await M.Address.findOne(); assert.equal(a.homeType, "Independent House"); assert.equal(a.carpetArea, 1200);
      assert.equal((await M.User.findOne().lean()).adhaar, undefined);
    });
  });
});
