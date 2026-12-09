'use client';
import React, { useState, useEffect } from "react";
import { products } from "../data/product.js";
import { useRouter } from "next/navigation";
import { useAuth } from "@clerk/nextjs";
import {
  ArrowLeft, User, Mail, Phone, Package, ListOrdered,
  MapPin, UploadCloud, FileText, CheckCircle, Trash2,
  Coins, Wallet, ReceiptText
} from "lucide-react";
import Footer from "../components/Footer.jsx";
import { apiFetch, newIdempotencyKey } from "../../lib/api.js";

const initialForm = { productId: products[0]?.id ?? "", quantity: 1, agree: false };

const SubmitPage = () => {
  const router = useRouter();
  const { getToken } = useAuth();
  const [form, setForm] = useState(initialForm);
  const [errors, setErrors] = useState({});
  const [loading, setLoading] = useState(false);
  const [done, setDone] = useState(null); // server confirmation
  const [serverError, setServerError] = useState("");
  const [walletBalance, setWalletBalance] = useState(null); // null = not loaded
  const [history, setHistory] = useState({ items: [], loading: true, error: "" });
  // one key per attempt, so a double click or a retry after a timeout is charged once
  const [attemptKey, setAttemptKey] = useState(() => newIdempotencyKey());

  const selectedProduct = products.find((p) => p.id === Number(form.productId)) || products[0];
  const quantity = Math.max(1, Math.min(10, Math.floor(Number(form.quantity) || 1)));
  const totalCost = selectedProduct ? Number(selectedProduct.price) * quantity : 0;
  const balanceKnown = walletBalance !== null;

  const refresh = async () => {
    try {
      const d = await apiFetch(getToken, "/users/dashboard");
      setWalletBalance(d.totalGreenTokens ?? 0);
    } catch (err) {
      setServerError(err.message);
    }
    try {
      const items = await apiFetch(getToken, "/users/redemptions");
      setHistory({ items, loading: false, error: "" });
    } catch (err) {
      setHistory({ items: [], loading: false, error: err.message });
    }
  };

  useEffect(() => {
    const queryProductId = new URLSearchParams(window.location.search).get("productId");
    if (queryProductId && products.some((p) => p.id === Number(queryProductId))) {
      setForm((f) => ({ ...f, productId: Number(queryProductId) }));
    }
    refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleChange = (e) => {
    const { name, value, type, checked } = e.target;
    setForm((f) => ({ ...f, [name]: type === "checkbox" ? checked : value }));
  };

  const validate = () => {
    const errs = {};
    if (!form.agree) errs.agree = "You must confirm before submitting";
    if (!form.productId) errs.productId = "Select a product";
    if (!form.quantity || Number(form.quantity) < 1 || Number(form.quantity) > 10) errs.quantity = "Quantity must be between 1 and 10";
    if (balanceKnown && walletBalance < totalCost) errs.balance = "Your balance is too low for this order";
    return errs;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (loading) return;
    setServerError("");
    setDone(null);
    const errs = validate();
    setErrors(errs);
    if (Object.keys(errs).length) return;

    setLoading(true);
    try {
      // the client names a product and quantity; the server looks up the price and does the debit
      const data = await apiFetch(getToken, "/users/redeem", {
        method: "POST",
        headers: { "Idempotency-Key": attemptKey },
        json: { productId: Number(form.productId), quantity },
      });
      setDone(data);
      setWalletBalance(data.newTotalTokens);
      setAttemptKey(newIdempotencyKey());
      setForm((f) => ({ ...f, quantity: 1, agree: false }));
      refresh();
    } catch (err) {
      setServerError(err.message);
      // a definite rejection means nothing was charged, so a corrected order gets a fresh key;
      // after a network failure keep the key so a retry cannot charge twice
      if (err.status >= 400 && err.status < 500) setAttemptKey(newIdempotencyKey());
    } finally {
      setLoading(false);
    }
  };

  const handleReset = () => {
    setForm(initialForm);
    setErrors({});
    setDone(null);
    setServerError("");
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-[#f3f9f6] via-[#eef7f2] to-[#e6f4f1] py-12 px-4 sm:px-6 lg:px-8 font-sans flex flex-col justify-between">
      <div className="max-w-7xl mx-auto flex-grow">

        {/* Navigation & Header */}
        <div className="flex justify-between items-center mb-10">
          <button
            onClick={() => router.push("/store")}
            className="group flex items-center gap-2 text-sm font-bold text-emerald-900 bg-white/60 hover:bg-white border border-white/80 hover:border-emerald-500/20 px-4 py-2.5 rounded-2xl shadow-sm hover:shadow transition-all duration-300"
          >
            <ArrowLeft className="w-4 h-4 transition-transform duration-300 group-hover:-translate-x-1" />
            Back to Store
          </button>
        </div>

        <div className="text-center max-w-2xl mx-auto mb-12">
          <h1 className="text-3xl sm:text-4xl md:text-5xl font-black text-emerald-950 mb-3">
            Redeem Your Rewards
          </h1>
          <p className="text-sm sm:text-base text-emerald-900/70 font-semibold leading-relaxed">
            Choose a reward and spend your Green Tokens on it. The price is set by the server.
          </p>
        </div>

        {/* Split Grid Layout */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8 items-start mb-12">

          {/* Left Column: Form (2/3 width) */}
          <div className="lg:col-span-2 bg-emerald-50/40 border border-emerald-500/20 rounded-[2rem] shadow-[0_20px_45px_rgba(11,61,46,0.04)] p-6 sm:p-10">
            <h2 className="text-xl font-extrabold text-emerald-950 mb-6 flex items-center gap-2">
              <span className="p-1.5 bg-emerald-100 rounded-xl text-emerald-700">
                <User className="w-5 h-5" />
              </span>
              Redeem Tokens
            </h2>

            <form onSubmit={handleSubmit} className="space-y-6">
              {Object.keys(errors).length > 0 && (
                <div className="p-4 bg-rose-50 border border-rose-100 rounded-2xl text-xs sm:text-sm text-rose-800 font-semibold flex items-center gap-2">
                  <span className="w-1.5 h-1.5 rounded-full bg-rose-600 animate-ping" />
                  Please fix the validation errors before submitting.
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
                {/* Select Product */}
                <div className="flex flex-col gap-1.5">
                  <label htmlFor="redeem-1" className="text-xs font-extrabold text-emerald-950 uppercase tracking-wider">Select Product *</label>
                  <div className="relative">
                    <select id="redeem-1"
                      name="productId"
                      value={form.productId}
                      onChange={handleChange}
                      className={`select select-bordered w-full pl-10 rounded-xl bg-white text-slate-900 border-slate-300 focus:border-emerald-500 focus:ring-emerald-500/20 ${errors.productId ? "border-rose-450" : ""}`}
                    >
                      {products.map((p) => (
                        <option key={p.id} value={p.id} className="text-slate-900 bg-white">
                          {p.name}
                        </option>
                      ))}
                    </select>
                    <Package className="absolute left-3.5 top-3.5 w-4 h-4 text-emerald-700/50" />
                  </div>
                </div>

                {/* Quantity */}
                <div className="flex flex-col gap-1.5">
                  <label htmlFor="redeem-2" className="text-xs font-extrabold text-emerald-950 uppercase tracking-wider">Quantity *</label>
                  <div className="relative">
                    <input id="redeem-2"
                      name="quantity"
                      type="number"
                      min="1"
                      value={form.quantity}
                      onChange={handleChange}
                      className={`input input-bordered w-full pl-10 rounded-xl bg-white text-slate-900 placeholder:text-slate-400 border-slate-300 focus:border-emerald-500 focus:ring-emerald-500/20 ${errors.quantity ? "border-rose-450" : ""}`}
                    />
                    <ListOrdered className="absolute left-3.5 top-3.5 w-4 h-4 text-emerald-700/50" />
                  </div>
                  {errors.quantity && <p className="text-xs text-rose-600 font-semibold mt-1">{errors.quantity}</p>}
                </div>
              </div>

              <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200 text-amber-900 text-sm font-semibold">
                This store is a demonstration. Your tokens really are deducted, but no shipping details are collected
                and no physical item is sent.
              </div>

              {/* Checkbox confirmation */}
              <div className="flex items-start gap-3 bg-emerald-50 border border-emerald-200/50 p-4 rounded-2xl">
                <input
                  type="checkbox"
                  id="agree"
                  name="agree"
                  checked={form.agree}
                  onChange={handleChange}
                  className="checkbox checkbox-emerald rounded-lg border-2 border-emerald-600 checked:bg-emerald-600"
                />
                <label htmlFor="agree" className="text-xs sm:text-sm font-bold text-emerald-950">
                  I authorize GreenLens to spend {totalCost} GT from my balance on this order. *
                </label>
              </div>
              {errors.agree && <p className="text-xs text-rose-600 font-semibold">{errors.agree}</p>}

              {/* Form Actions */}
              <div className="flex items-center gap-3 pt-2">
                <button
                  type="submit"
                  disabled={loading}
                  className="flex-1 bg-gradient-to-r from-emerald-600 to-teal-500 hover:from-emerald-700 hover:to-teal-600 text-white font-extrabold py-4 px-6 rounded-2xl shadow-md hover:shadow-[0_8px_25px_rgba(16,185,129,0.2)] active:scale-[0.98] transition-all duration-300 disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2"
                >
                  {loading ? (
                    <>
                      <span className="loading loading-spinner loading-sm" />
                      Processing...
                    </>
                  ) : (
                    <>
                      <Coins className="w-5 h-5" />
                      Spend Tokens
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={handleReset}
                  disabled={loading}
                  className="bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold px-6 py-4 rounded-2xl transition-all duration-300 disabled:opacity-50"
                >
                  Reset
                </button>
              </div>

              {errors.balance && <p className="text-xs text-rose-600 font-semibold">{errors.balance}</p>}
              {serverError && (
                <div role="alert" className="p-4 bg-rose-50 border border-rose-200 text-rose-800 font-semibold rounded-2xl text-sm">
                  {serverError}
                </div>
              )}
              {done && (
                <div className="p-4 bg-emerald-100 border border-emerald-200/50 text-emerald-800 font-bold rounded-2xl text-sm flex items-center gap-2 shadow-sm">
                  <CheckCircle className="w-5 h-5 text-emerald-600" />
                  {done.alreadyProcessed ? "This order was already processed. " : ""}
                  Spent {done.amount} GT on {done.quantity} x {done.productName}. New balance: {done.newTotalTokens} GT.
                </div>
              )}
            </form>
          </div>

          {/* Right Column: Order Preview Sidebar (1/3 width) */}
          <div className="bg-emerald-50/40 border border-emerald-500/20 rounded-[2rem] shadow-[0_20px_45px_rgba(11,61,46,0.04)] p-6 sm:p-8 flex flex-col gap-6">
            <h3 className="text-lg font-black text-emerald-950 flex items-center gap-2 pb-4 border-b border-slate-100">
              <ReceiptText className="w-5 h-5 text-emerald-600" />
              Order Summary
            </h3>

            {/* Selected Product Card Preview */}
            <div className="bg-white/90 border border-slate-100 rounded-2xl overflow-hidden shadow-sm">
              <div className="aspect-video relative overflow-hidden bg-slate-50 border-b">
                <img
                  src={selectedProduct?.image}
                  alt={selectedProduct?.name}
                  className="w-full h-full object-cover"
                />
              </div>
              <div className="p-4">
                <span className="text-[10px] font-extrabold uppercase tracking-widest text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-md border border-emerald-100">
                  NGO: {selectedProduct?.ngo}
                </span>
                <h4 className="text-base font-extrabold text-emerald-950 mt-2">
                  {selectedProduct?.name}
                </h4>
                <p className="text-xs text-slate-500 font-semibold mt-1">
                  {selectedProduct?.description}
                </p>
              </div>
            </div>

            {/* Checkout pricing details */}
            <div className="space-y-3 pt-2">
              <div className="flex justify-between items-center text-xs font-bold text-slate-400 uppercase tracking-wider">
                <span>Reward Unit Price</span>
                <span className="text-emerald-950 font-extrabold">{selectedProduct?.price} GT</span>
              </div>
              <div className="flex justify-between items-center text-xs font-bold text-slate-400 uppercase tracking-wider">
                <span>Quantity Requested</span>
                <span className="text-emerald-950 font-extrabold">× {form.quantity}</span>
              </div>
              <div className="h-px bg-slate-100 my-2" />
              <div className="flex justify-between items-center">
                <span className="text-sm font-black text-emerald-950">Total Cost</span>
                <span className="text-xl font-black bg-clip-text text-transparent bg-gradient-to-r from-emerald-700 to-teal-600">
                  {totalCost} GT
                </span>
              </div>
            </div>

            {/* Green Tokens balance status preview */}
            <div className="mt-4 border border-slate-100 bg-slate-50/50 p-4 rounded-2xl flex flex-col gap-3">
              <div className="flex items-center gap-2">
                <Wallet className="w-4 h-4 text-emerald-700" />
                <span className="text-xs font-bold text-emerald-950">Ecosystem Balance Status</span>
              </div>
              <div className="space-y-1.5">
                <div className="flex justify-between text-[11px] font-semibold text-slate-500">
                  <span>Balance Type</span>
                  <span className="font-bold text-slate-700">ML Calculated Tokens</span>
                </div>
                <div className="flex justify-between text-[11px] font-semibold text-slate-500">
                  <span>Available Balance</span>
                  <span className="font-extrabold text-emerald-700">{balanceKnown ? `${walletBalance.toLocaleString(undefined, { maximumFractionDigits: 2 })} GT` : "…"}</span>
                </div>
                {balanceKnown && walletBalance < totalCost ? (
                  <p className="text-[10px] text-rose-600 font-bold bg-rose-50 p-1.5 rounded-lg border border-rose-100 mt-2">
                    ⚠️ Insufficient tokens to complete purchase.
                  </p>
                ) : (
                  <p className="text-[10px] text-emerald-700 font-bold bg-emerald-50 p-1.5 rounded-lg border border-emerald-100 mt-2">
                    ✓ Balance verified. Ready to redeem.
                  </p>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Submissions Section */}
        <div className="mt-12">
          <SubmissionsList history={history} />
        </div>
      </div>
      <Footer />
    </div>
  );
};

function SubmissionsList({ history }) {
  const { items, loading, error } = history;
  return (
    <div className="bg-emerald-50/40 border border-emerald-500/20 rounded-[2rem] shadow-[0_20px_45px_rgba(11,61,46,0.04)] p-6 sm:p-8">
      <div className="flex items-center gap-2 pb-4 border-b border-slate-100 mb-6">
        <span className="p-1.5 bg-slate-100 rounded-xl text-slate-700"><ReceiptText className="w-5 h-5" /></span>
        <h3 className="text-lg font-black text-emerald-950">Redemption History</h3>
      </div>
      {loading ? (
        <p className="text-sm text-slate-500">Loading...</p>
      ) : error ? (
        <p role="alert" className="text-sm text-rose-700">Could not load your history: {error}</p>
      ) : items.length === 0 ? (
        <div className="text-center py-12 bg-white/40 border border-dashed border-slate-200 rounded-2xl">
          <ReceiptText className="w-10 h-10 text-slate-300 mx-auto mb-3" />
          <p className="text-sm text-slate-500 font-bold">No redemptions yet.</p>
        </div>
      ) : (
        <ul className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {items.map((r) => {
            const product = products.find((p) => p.id === r.productId);
            return (
              <li key={r.id} className="bg-white border border-slate-100 p-4 rounded-2xl flex gap-4 items-center">
                {product?.image && (
                  <img src={product.image} alt={product.name} className="w-14 h-14 rounded-xl object-cover border bg-slate-50" />
                )}
                <div className="flex-1">
                  <div className="text-sm font-extrabold text-emerald-950">
                    {r.productName || product?.name} <span className="text-slate-500 font-semibold">({r.quantity}x)</span>
                  </div>
                  <div className="flex items-center gap-1 text-emerald-700 font-black text-sm mt-0.5">
                    <Coins className="w-3.5 h-3.5" />-{r.tokensSpent} GT
                  </div>
                  <div className="text-[10px] font-semibold text-slate-400 mt-1">{new Date(r.createdAt).toLocaleString()}</div>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

export default SubmitPage;
