import { after, before, beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { ELEC, makeApi, models as M, newUser, startMongo, stubMl, aiText, fakeAi } from "./helpers.js";
import { setUploader } from "../src/utils/cloudinary.js";
import { setAiClient } from "../src/services/ai/claude.js";
import { setGeminiFetch } from "../src/services/ai/gemini.js";
import { providerName } from "../src/services/ai/llm.js";

const KEY = "test-gemini-key-do-not-leak";
const PNG = (n) => Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.from(String(n).repeat(200))]);
const PDF = Buffer.from("%PDF-1.4\n" + "x".repeat(200));
const REC = { headline: "Doing fine.", recommendations: [{ title: "Check March", why: "High.", action: "Compare.", category: "electricity", impact: "high", evidence: ["412 kWh"] }] };
const reply = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const textResp = (text, extra = {}) => ({ modelVersion: "gemini-test-1", candidates: [{ finishReason: "STOP", content: { role: "model", parts: [{ text }] } }], usageMetadata: { promptTokenCount: 1, candidatesTokenCount: 1 }, ...extra });
const jsonResp = (o) => textResp(JSON.stringify(o));
const verdict = (o = {}) => jsonResp({ verdict: "consistent", confidence: 0.9, document_kind: "young_plants_or_trees", observations: ["saplings"], problem: null, visible_units_kwh: null, ...o });

/** Fake fetch that records every request and answers from `respond(callIndex, body)`. */
function fakeFetch(respond) {
  const calls = [];
  const f = async (url, init) => { const body = JSON.parse(init.body); calls.push({ url, headers: init.headers, body, raw: init.body });
    const r = await respond(calls.length - 1, body); if (r instanceof Error) throw r; return r; };
  f.calls = calls;
  return f;
}

describe("Gemini provider", () => {
  let mongo, ml, as;
  before(async () => {
    mongo = await startMongo();
    ml = stubMl(); process.env.ML_API_URL = await ml.start(); process.env.ML_INTERNAL_TOKEN = "t";
    ({ as } = makeApi());
    process.env.AI_RETRY_DELAY_MS = "0";
  });
  after(async () => { await ml.stop(); await mongo.stop(); setUploader(null); setGeminiFetch(null); delete process.env.GEMINI_API_KEY; delete process.env.AI_RETRY_DELAY_MS; });
  beforeEach(async () => {
    await mongo.clear(); ml.reset();
    setUploader(async () => ({ secure_url: "https://files.example/proof.jpg" }));
    setAiClient(null); setGeminiFetch(null);
    for (const k of ["ANTHROPIC_API_KEY", "AI_PROVIDER", "GEMINI_MODEL", "PROOF_AI_MODE"]) delete process.env[k];
    process.env.GEMINI_API_KEY = KEY;
  });

  it("provider selection", () => {
    assert.equal(providerName(), "gemini");
    setAiClient(fakeAi(() => aiText("x")));
    assert.equal(providerName(), "anthropic");
    process.env.AI_PROVIDER = "gemini";
    assert.equal(providerName(), "gemini");
    setAiClient(null); delete process.env.GEMINI_API_KEY; delete process.env.AI_PROVIDER;
    assert.equal(providerName(), null);
  });

  it("recommendations: request shape, key only in header, cached", async () => {
    await newUser(as, "u1");
    await as("u1").post("/api/v1/form/electricity").send(ELEC());
    const f = fakeFetch(() => reply(jsonResp(REC))); setGeminiFetch(f);
    const r = await as("u1").get("/api/v1/ai/recommendations");
    assert.equal(r.body.data.source, "ai"); assert.equal(r.body.data.model, "gemini-test-1");
    const c = f.calls[0];
    assert.match(c.url, /models\/gemini-flash-lite-latest:generateContent$/);
    assert.equal(c.headers["x-goog-api-key"], KEY);
    assert.ok(!c.url.includes(KEY) && !c.raw.includes(KEY));
    assert.equal(c.body.generationConfig.responseMimeType, "application/json");
    assert.equal(c.body.generationConfig.responseJsonSchema.required[0], "headline");
    assert.match(c.body.systemInstruction.parts[0].text, /footprint/);
    const prompt = c.body.contents[0].parts[0].text;
    assert.match(prompt, /"netKwh":412/); assert.doesNotMatch(prompt, /u1@example\.test|fullName|email/i);
    assert.equal((await as("u1").get("/api/v1/ai/recommendations")).body.data.cached, true);
    assert.equal(f.calls.length, 1);
  });

  it("GEMINI_MODEL selects the model", async () => {
    await newUser(as, "u1"); process.env.GEMINI_MODEL = "gemini-flash-latest";
    const f = fakeFetch(() => reply(jsonResp(REC))); setGeminiFetch(f);
    await as("u1").get("/api/v1/ai/recommendations");
    assert.match(f.calls[0].url, /models\/gemini-flash-latest:generateContent$/);
  });

  describe("assistant", () => {
    const ask = (messages) => as("alice").post("/api/v1/ai/chat").send({ messages });
    it("tool loop echoes the model turn and returns results in one turn", async () => {
      await newUser(as, "alice"); await newUser(as, "bob");
      await as("alice").post("/api/v1/form/electricity").send(ELEC());
      await as("bob").post("/api/v1/form/electricity").send(ELEC({ values: { units_consumed: 777, previous_reading: 100, current_reading: 877 } }));
      const modelTurn = [{ functionCall: { name: "get_electricity_bills", args: { months: 6 } }, thoughtSignature: "SIG-1" }, { functionCall: { name: "get_reward_catalog", args: {} } }];
      const f = fakeFetch((i) => reply(i === 0 ? { candidates: [{ finishReason: "STOP", content: { role: "model", parts: modelTurn } }] } : textResp("Your bill was 412 kWh.")));
      setGeminiFetch(f);
      const r = await ask([{ role: "user", content: "How was my bill?" }]);
      assert.equal(r.status, 200, JSON.stringify(r.body));
      assert.equal(r.body.data.reply, "Your bill was 412 kWh."); assert.deepEqual(r.body.data.toolsUsed.sort(), ["get_electricity_bills", "get_reward_catalog"]);
      const first = f.calls[0].body, second = f.calls[1].body;
      const decls = first.tools[0].functionDeclarations;
      assert.ok(!JSON.stringify(decls).includes("additionalProperties"));
      assert.equal(decls.find((d) => d.name === "get_reward_catalog").parameters, undefined); // no-argument tool
      assert.deepEqual(second.contents[1], { role: "model", parts: modelTurn }); // verbatim, signature included
      const results = second.contents[2];
      assert.equal(results.role, "user"); assert.equal(results.parts.length, 2);
      const blob = JSON.stringify(results); assert.match(blob, /412/); assert.doesNotMatch(blob, /777/);
      assert.equal(second.contents[0].role, "user"); assert.equal(first.contents[0].parts[0].text, "How was my bill?");
    });

    it("unknown tool is an error result; runaway loop gives 502", async () => {
      await newUser(as, "alice");
      const f = fakeFetch((i) => reply(i === 0 ? { candidates: [{ finishReason: "STOP", content: { role: "model", parts: [{ functionCall: { name: "drop_database", args: {} } }] } }] }
        : textResp("done")));
      setGeminiFetch(f);
      assert.equal((await ask([{ role: "user", content: "x" }])).status, 200);
      assert.match(JSON.stringify(f.calls[1].body.contents[2]), /"error"/);
      setGeminiFetch(fakeFetch(() => reply({ candidates: [{ finishReason: "STOP", content: { role: "model", parts: [{ functionCall: { name: "get_reward_catalog", args: {} } }] } }] })));
      assert.equal((await ask([{ role: "user", content: "x" }])).status, 502);
    });
  });

  describe("proof checks", () => {
    const plant = (img = PNG(1)) => as("u1").post("/api/v1/form/plantation").field("plantCount", "3").field("plantationLocation", "Park").field("treeSpecies", "Neem").attach("plantImage", img, "t.png");
    const solar = (file, units = "100") => as("u1").post("/api/v1/form/solar").field("solarCompany", "SunCo").field("unitsGenerated", units).attach("solarBillProof", file, "b.png");

    it("sends the image inline and credits a consistent photo", async () => {
      await newUser(as, "u1");
      const f = fakeFetch(() => reply(verdict())); setGeminiFetch(f);
      assert.equal((await plant()).status, 201);
      const parts = f.calls[0].body.contents[0].parts;
      assert.deepEqual(parts[0], { inlineData: { mimeType: "image/jpeg", data: "QUJD" } });
      assert.match(parts[1].text, /<claim>.*"treesPlanted":3/);
      assert.match(f.calls[0].body.systemInstruction.parts[0].text, /untrusted/);
      assert.equal((await M.ProofCheck.findOne()).model, "gemini-test-1");
    });

    it("blocks a clear mismatch before upload or payment", async () => {
      await newUser(as, "u1"); let uploads = 0; setUploader(async () => { uploads++; return { secure_url: "https://x/y.jpg" }; });
      setGeminiFetch(fakeFetch(() => reply(verdict({ verdict: "inconsistent", confidence: 0.95, problem: "This is a screenshot." }))));
      const r = await plant();
      assert.equal(r.status, 422); assert.match(r.body.message, /screenshot/); assert.equal(uploads, 0);
    });

    it("sends PDFs inline; rejects solar claim above visible kWh", async () => {
      await newUser(as, "u1");
      const f = fakeFetch(() => reply(verdict({ document_kind: "solar_bill_or_report", visible_units_kwh: 100 }))); setGeminiFetch(f);
      assert.equal((await solar(PDF, "500")).status, 422);
      assert.equal(f.calls[0].body.contents[0].parts[0].inlineData.mimeType, "application/pdf");
      assert.equal((await solar(PDF, "100")).status, 201);
    });

    it("passes as unverified when Gemini blocks, truncates or fails", async () => {
      await newUser(as, "u1");
      for (const [i, resp] of [reply({ promptFeedback: { blockReason: "SAFETY" }, candidates: [] }), reply({ candidates: [{ finishReason: "MAX_TOKENS", content: { parts: [{ text: "{" }] } }] }), reply({ error: { message: "boom" } }, 400)].entries()) {
        setGeminiFetch(fakeFetch(() => resp.clone()));
        assert.equal((await plant(PNG(i + 10))).status, 201);
      }
      const verdicts = (await M.RewardLedger.find({ kind: "plantation" })).map((l) => l.meta.aiCheck.verdict);
      assert.deepEqual(verdicts, ["unverified", "unverified", "unverified"]);
    });
  });

  describe("failures", () => {
    const ask = () => as("u1").post("/api/v1/ai/chat").send({ messages: [{ role: "user", content: "hi" }] });
    const quiet = async (fn) => { const logs = []; const orig = console.error; console.error = (...a) => logs.push(a.join(" ")); try { return [await fn(), logs.join("\n")]; } finally { console.error = orig; } };

    it("error mapping: safety block, rate limit, bad key, timeout", async () => {
      await newUser(as, "u1");
      setGeminiFetch(fakeFetch(() => reply({ promptFeedback: { blockReason: "PROHIBITED_CONTENT" } })));
      assert.equal((await ask()).status, 422);

      const busy = fakeFetch(() => reply({ error: { message: "quota" } }, 429)); setGeminiFetch(busy);
      assert.equal((await ask()).status, 503); assert.equal(busy.calls.length, 3); // first try + 2 retries

      setGeminiFetch(fakeFetch(() => reply({ error: { message: `API key not valid: ${KEY}` } }, 400)));
      const [r, logs] = await quiet(ask);
      assert.equal(r.status, 503); assert.doesNotMatch(JSON.stringify(r.body) + logs, new RegExp(KEY));

      setGeminiFetch(fakeFetch(() => Object.assign(new Error("The operation was aborted due to timeout"), { name: "TimeoutError" })));
      assert.equal((await ask()).status, 504);
    });

    it("retries a temporary overload", async () => {
      await newUser(as, "u1");
      const f = fakeFetch((i) => (i < 2 ? reply({ error: { message: "high demand" } }, 503) : reply(textResp("back"))));
      setGeminiFetch(f);
      const r = await ask();
      assert.equal(r.status, 200); assert.equal(r.body.data.reply, "back"); assert.equal(f.calls.length, 3);
    });

    it("recommendations fall back to rules when Gemini is down", async () => {
      await newUser(as, "u1");
      setGeminiFetch(fakeFetch(() => reply({ error: { message: "high demand" } }, 503)));
      const [r] = await quiet(() => as("u1").get("/api/v1/ai/recommendations"));
      assert.equal(r.status, 200); assert.equal(r.body.data.source, "rules"); assert.equal(r.body.data.aiUnavailable, true);
    });
  });
});
