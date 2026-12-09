// End-to-end against the REAL FastAPI service. Skipped unless ML_PYTHON is set, e.g.
//   ML_PYTHON=/path/to/venv/bin/python MONGOMS_VERSION=... npm test
// (image tests additionally need Tesseract: TESSERACT_CMD / TESSDATA_PREFIX if it is not on PATH)
import { after, before, beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { ELEC, makeApi, models as M, newUser, startMongo, startRealMl } from "./helpers.js";

const fixture = (n) => fs.readFileSync(new URL(`./fixtures/${n}`, import.meta.url));
const enabled = Boolean(process.env.ML_PYTHON);

describe("end-to-end with the real ML service", { skip: !enabled && "set ML_PYTHON to run" }, () => {
  let mongo, ml, as, health;
  before(async () => {
    mongo = await startMongo();
    ml = await startRealMl();
    process.env.ML_API_URL = ml.url; process.env.ML_INTERNAL_TOKEN = "e2e-token";
    ({ as } = makeApi());
    health = await (await fetch(`${ml.url}/health`)).json();
  });
  after(async () => { ml?.stop(); await mongo?.stop(); });
  beforeEach(() => mongo.clear());

  const scan = (u, name, type) => as(u).post("/api/v1/form/electricity/scan").attach("bill", fixture(name), { filename: name, contentType: type });

  it("reads a text PDF, missing fields stay missing", async () => {
    await newUser(as, "u1");
    const r = await scan("u1", "sample_bill.pdf", "application/pdf");
    assert.equal(r.status, 200, JSON.stringify(r.body));
    const f = r.body.data.fields;
    assert.equal(f.units_consumed.value, 1357); assert.equal(f.customer_id.value, "100245879");
    assert.equal(f.carpet_area.value, 1450); assert.equal(f.billing_month.value, "2026-09");
    assert.equal(f.units_consumed.confidence, null); assert.equal(f.units_consumed.confidence_kind, "not_applicable_text_layer");
    assert.equal(f.home_type.status, "missing"); assert.equal(f.home_type.value, null);
    assert.ok(r.body.data.issues.some((i) => i.rule === "HOME_TYPE_REQUIRED"));
  });

  it("reads an image with real OCR scores", { skip: !process.env.TESSERACT_CMD && "needs Tesseract" }, async () => {
    await newUser(as, "u1");
    const r = await scan("u1", "sample_bill.png", "image/png");
    assert.equal(r.status, 200, JSON.stringify(r.body));
    const f = r.body.data.fields;
    assert.equal(f.units_consumed.value, 1357);
    assert.ok(f.units_consumed.confidence > 0.5 && f.units_consumed.confidence <= 1);
    assert.equal(f.units_consumed.confidence_kind, "ocr_word_score_min");
    assert.equal(r.body.data.document.source, "ocr");
  });

  it("returns an error, not fake data, for files that are not bills", async () => {
    await newUser(as, "u1");
    const r = await as("u1").post("/api/v1/form/electricity/scan").attach("bill", Buffer.from("%PDF-1.4 not really a pdf"), { filename: "x.pdf", contentType: "application/pdf" });
    assert.ok([415, 422].includes(r.status), String(r.status)); assert.equal(await M.BillScan.countDocuments(), 0);
  });

  it("scan, correct, submit: benchmark, tokens, correction trail", async () => {
    await newUser(as, "u1");
    const s = await scan("u1", "sample_bill.pdf", "application/pdf");
    const v = Object.fromEntries(Object.entries(s.body.data.fields).map(([k, x]) => [k, x.value]));
    const r = await as("u1").post("/api/v1/form/electricity").send({ scanId: s.body.data.scanId, values: { ...v, home_type: "Apartment", units_consumed: 1000, current_reading: 61294 }, acknowledged: [] });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    const d = r.body.data;
    assert.ok(d.benchmark.available && d.benchmark.p10_kwh > 0 && d.benchmark.p50_kwh > d.benchmark.p10_kwh && d.benchmark.p90_kwh > d.benchmark.p50_kwh);
    assert.ok(d.benchmark.explanation.text.includes("1450") && d.benchmark.explanation.caveat.includes("U.S."));
    assert.equal(d.co2Kg, 384); // 1000 kWh x 0.384
    assert.ok(d.tokensEarned <= 100);
    const bill = await M.ElectricityUsage.findOne();
    assert.deepEqual(bill.ocr.corrections.map((c) => c.field).sort(), ["current_reading", "home_type", "units_consumed"]);
  });

  it("regression: a 900 sq ft apartment no longer gets a negative benchmark", async () => {
    await newUser(as, "u1");
    const r = await as("u1").post("/api/v1/form/electricity").send(ELEC({ values: { carpet_area: 900, home_type: "apartment", units_consumed: 200, previous_reading: null, current_reading: null, period_start: null, period_end: null } }));
    assert.equal(r.status, 201, JSON.stringify(r.body));
    assert.ok(r.body.data.benchmark.p10_kwh > 0 && r.body.data.benchmark.p50_kwh > 0 && r.body.data.tokensEarned > 0);
  });

  it("validation: impossible values blocked, odd ones need confirmation", async () => {
    await newUser(as, "u1");
    const bad = await as("u1").post("/api/v1/form/electricity").send(ELEC({ values: { units_consumed: -5 } }));
    assert.equal(bad.status, 422); assert.ok(bad.body.errors.some((i) => i.rule === "UNITS_NEGATIVE"));
    const mismatch = ELEC({ values: { units_consumed: 300 } }); // readings say 412
    const need = await as("u1").post("/api/v1/form/electricity").send(mismatch);
    assert.equal(need.status, 422); assert.ok(need.body.errors.some((i) => i.rule === "READINGS_MISMATCH"));
    assert.equal(await M.ElectricityUsage.countDocuments(), 0);
    const ok = await as("u1").post("/api/v1/form/electricity").send({ ...mismatch, acknowledged: ["READINGS_MISMATCH"] });
    assert.equal(ok.status, 201, JSON.stringify(ok.body));
    const fut = await as("u1").post("/api/v1/form/electricity").send(ELEC({ values: { billing_month: "2999-01", period_start: null, period_end: null } }));
    assert.equal(fut.status, 422); assert.ok(fut.body.errors.some((i) => i.rule === "BILLING_MONTH_FUTURE"));
  });

  it("anomaly: no flag without history, flag after a big jump", async () => {
    await newUser(as, "u1");
    const sub = (month, units) => as("u1").post("/api/v1/form/electricity").send(ELEC({ values: { billing_month: month, units_consumed: units, previous_reading: null, current_reading: null, period_start: null, period_end: null } }));
    const first = await sub("2026-06", 300);
    assert.equal(first.body.data.anomaly.status, "insufficient_history"); assert.equal(first.body.data.anomaly.flagged, false);
    for (const [m, u] of [["2026-07", 310], ["2026-08", 295], ["2026-09", 305]]) assert.equal((await sub(m, u)).status, 201);
    const spike = await sub("2026-10", 900);
    assert.equal(spike.status, 201, JSON.stringify(spike.body));
    assert.equal(spike.body.data.anomaly.status, "unusual_high");
    assert.match(spike.body.data.anomaly.message, /median/); assert.ok(spike.body.data.anomaly.caveats.length);
    assert.equal(spike.body.data.baseline.source, "personal_history");
    assert.match(spike.body.data.change.text, /higher/);
    const stored = (await M.ElectricityUsage.findOne({ billingMonth: "2026-10" })).anomaly;
    assert.equal(stored.flagged, true);
  });

  it("the ML service itself refuses internal calls without the service token", async () => {
    const r = await fetch(`${ml.url}/validate-bill`, { method: "POST", headers: { "content-type": "application/json" }, body: "{}" });
    assert.equal(r.status, 401);
    assert.equal(typeof health.ocr_available, "boolean");
  });
});
