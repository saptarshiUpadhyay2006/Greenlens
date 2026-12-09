// GreenToken service (Sepolia testnet). A standalone server-to-server service: it is NOT called by the
// gateway's reward flow, which keeps balances in MongoDB. Run it with `npm run start:web3`.
// Every state-changing route requires WEB3_API_KEY, because this process holds a wallet that can mint.
import crypto from "node:crypto";
import express from "express";
import { ethers } from "ethers";
import dotenv from "dotenv";
import fs from "fs";

dotenv.config();
const { ALCHEMY_URL, PRIVATE_KEY, CONTRACT_ADDRESS, WEB3_API_KEY } = process.env;
const missing = ["ALCHEMY_URL", "PRIVATE_KEY", "CONTRACT_ADDRESS", "WEB3_API_KEY"].filter((k) => !process.env[k]);
if (missing.length) {
  console.error(`Missing required environment variables: ${missing.join(", ")}`);
  process.exit(1);
}

const app = express();
app.use(express.json({ limit: "4kb" }));
// no CORS headers on purpose: browsers must never call this directly

const ABI = JSON.parse(fs.readFileSync(new URL("./abi/GreenTokenABI.json", import.meta.url), "utf8"));
const provider = new ethers.JsonRpcProvider(ALCHEMY_URL);
const wallet = new ethers.Wallet(PRIVATE_KEY, provider);
const contract = new ethers.Contract(CONTRACT_ADDRESS, ABI, wallet);

const MAX_AMOUNT = 1_000_000;
const RECEIPT_TIMEOUT_MS = 120_000;

function requireKey(req, res, next) {
  const given = Buffer.from(String(req.get("x-api-key") || ""));
  const expected = Buffer.from(WEB3_API_KEY);
  if (given.length !== expected.length || !crypto.timingSafeEqual(given, expected)) {
    return res.status(401).json({ error: "Unauthorized" });
  }
  next();
}

const validAmount = (n) => Number.isInteger(n) && n > 0 && n <= MAX_AMOUNT;

async function confirmed(tx) {
  const receipt = await tx.wait(1, RECEIPT_TIMEOUT_MS);
  if (!receipt || receipt.status !== 1) throw new Error("transaction reverted");
  return receipt;
}

app.get("/", (req, res) => res.send("GreenToken backend is running!"));

app.post("/reward", requireKey, async (req, res) => {
  const { address, amount } = req.body ?? {};
  if (!ethers.isAddress(address)) return res.status(400).json({ error: "Invalid wallet address" });
  if (!validAmount(amount)) return res.status(400).json({ error: `amount must be a whole number between 1 and ${MAX_AMOUNT}` });
  try {
    const tx = await contract.mint(address, amount);
    const receipt = await confirmed(tx);
    res.json({ message: "Tokens rewarded successfully!", txHash: tx.hash, blockNumber: receipt.blockNumber });
  } catch (err) {
    console.error("Error rewarding user:", err.shortMessage || err.message);
    res.status(502).json({ error: "Reward failed" });
  }
});

app.get("/balance/:address", async (req, res) => {
  if (!ethers.isAddress(req.params.address)) return res.status(400).json({ error: "Invalid wallet address" });
  try {
    const balance = await contract.balanceOf(req.params.address);
    res.json({ address: req.params.address, balance: balance.toString() });
  } catch (err) {
    console.error("Error fetching balance:", err.shortMessage || err.message);
    res.status(502).json({ error: "Failed to get balance" });
  }
});

// Burns tokens held by THIS SERVICE'S wallet (the contract's burn(amount) acts on msg.sender).
app.post("/burn", requireKey, async (req, res) => {
  const { amount } = req.body ?? {};
  if (!validAmount(amount)) return res.status(400).json({ error: `amount must be a whole number between 1 and ${MAX_AMOUNT}` });
  try {
    const tx = await contract.burn(amount);
    const receipt = await confirmed(tx);
    res.json({ message: "Tokens burned successfully!", txHash: tx.hash, blockNumber: receipt.blockNumber });
  } catch (err) {
    console.error("Error burning tokens:", err.shortMessage || err.message);
    res.status(502).json({ error: "Burn failed" });
  }
});

const PORT = process.env.BLOCKCHAIN_PORT || 5000;
app.listen(PORT, () => console.log(`Blockchain server running at port ${PORT}`));
