'use client';
import { motion } from 'framer-motion';
import { Zap, Upload, CheckCircle, AlertTriangle, Info, FileText, PencilLine } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useAuth } from '@clerk/nextjs';
import { useRouter } from 'next/navigation';
import Footer from '../../components/Footer.jsx';
import { apiFetch, ApiError } from '../../../lib/api.js';

const HOME_TYPES = ['Apartment', 'Bungalow', 'Villa', 'Independent House', 'Farmhouse', 'House', 'Other'];

const EMPTY = {
  customer_id: '', billing_month: '', period_start: '', period_end: '',
  previous_reading: '', current_reading: '', units_consumed: '', solar_used: '0',
  carpet_area: '', home_type: '',
};

// Field label + input type, in review order.
const FIELD_DEFS = [
  { key: 'customer_id', label: 'Customer / consumer ID', type: 'text' },
  { key: 'billing_month', label: 'Billing month', type: 'month' },
  { key: 'period_start', label: 'Period start', type: 'date' },
  { key: 'period_end', label: 'Period end', type: 'date' },
  { key: 'previous_reading', label: 'Previous meter reading', type: 'number' },
  { key: 'current_reading', label: 'Current meter reading', type: 'number' },
  { key: 'units_consumed', label: 'Units consumed (kWh)', type: 'number' },
  { key: 'solar_used', label: 'Solar units you generated and used (kWh)', type: 'number', help: 'Leave 0 if you have no solar.' },
  { key: 'carpet_area', label: 'Carpet area (sq ft)', type: 'number' },
];

const toStr = (v) => (v === null || v === undefined ? '' : String(v));
const toNum = (s) => (s === '' || s === null || s === undefined || Number.isNaN(Number(s)) ? null : Number(s));

/** Browser form state -> the snake_case payload the gateway expects. */
function payloadFrom(f) {
  return {
    customer_id: f.customer_id.trim() || null,
    billing_month: f.billing_month || null,
    period_start: f.period_start || null,
    period_end: f.period_end || null,
    previous_reading: toNum(f.previous_reading),
    current_reading: toNum(f.current_reading),
    units_consumed: toNum(f.units_consumed),
    solar_used: toNum(f.solar_used) ?? 0,
    carpet_area: toNum(f.carpet_area),
    home_type: f.home_type || null,
  };
}

const STATUS_STYLE = {
  ok: 'bg-green-100 text-green-800',
  low_confidence: 'bg-orange-100 text-orange-800',
  ambiguous: 'bg-orange-100 text-orange-800',
  missing: 'bg-gray-200 text-gray-700',
};
const STATUS_LABEL = {
  ok: 'Read from bill',
  low_confidence: 'Low OCR confidence - check',
  ambiguous: 'Ambiguous - check',
  missing: 'Not found - enter it',
};

function FieldBadge({ scanField }) {
  if (!scanField) return null;
  const pct = typeof scanField.confidence === 'number' ? ` (${Math.round(scanField.confidence * 100)}% OCR score)` : '';
  return (
    <span className={`ml-2 px-2 py-0.5 rounded-full text-xs font-medium ${STATUS_STYLE[scanField.status] || STATUS_STYLE.missing}`}>
      {(STATUS_LABEL[scanField.status] || scanField.status) + (scanField.status === 'missing' ? '' : pct)}
    </span>
  );
}

const SEVERITY_STYLE = {
  error: 'border-red-300 bg-red-50 text-red-900',
  review: 'border-orange-300 bg-orange-50 text-orange-900',
  info: 'border-blue-200 bg-blue-50 text-blue-900',
};

export default function ElectricityForm() {
  const { getToken } = useAuth();
  const router = useRouter();
  const [step, setStep] = useState('input'); // input | review | result
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [file, setFile] = useState(null);
  const [scan, setScan] = useState(null); // { scanId, fields, issues, document, confidenceNote }
  const [form, setForm] = useState(EMPTY);
  const [profile, setProfile] = useState({ homeType: null, carpetArea: null });
  const [check, setCheck] = useState({ issues: [], duplicate: false, anomaly: null, pending: false });
  const [acknowledged, setAcknowledged] = useState([]);
  const [result, setResult] = useState(null);
  const submitKey = useRef(false);

  // Prefill home type / area from the saved profile so a manual entry starts from known values.
  useEffect(() => {
    let alive = true;
    apiFetch(getToken, '/form/electricity')
      .then((d) => {
        if (!alive || !d?.profile) return;
        setProfile(d.profile);
        setForm((f) => ({
          ...f,
          home_type: f.home_type || d.profile.homeType || '',
          carpet_area: f.carpet_area || toStr(d.profile.carpetArea),
        }));
      })
      .catch(() => {}); // prefill is a convenience; the form works without it
    return () => { alive = false; };
  }, [getToken]);

  const setField = (key, value) => setForm((f) => ({ ...f, [key]: value }));

  const scanFile = useCallback(async (chosen) => {
    setBusy(true);
    setError('');
    try {
      const fd = new FormData();
      fd.append('bill', chosen);
      const data = await apiFetch(getToken, '/form/electricity/scan', { method: 'POST', formData: fd });
      setScan(data);
      const v = (k) => toStr(data.fields?.[k]?.value);
      setForm({
        ...EMPTY,
        customer_id: v('customer_id'), billing_month: v('billing_month'),
        period_start: v('period_start'), period_end: v('period_end'),
        previous_reading: v('previous_reading'), current_reading: v('current_reading'),
        units_consumed: v('units_consumed'),
        carpet_area: v('carpet_area') || toStr(data.profile?.carpetArea),
        home_type: v('home_type') || data.profile?.homeType || '',
      });
      setAcknowledged([]);
      setStep('review');
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }, [getToken]);

  const onFile = (e) => {
    const chosen = e.target.files?.[0];
    if (!chosen) return;
    setFile(chosen);
    scanFile(chosen);
  };

  const startManual = () => {
    setScan(null);
    setFile(null);
    setError('');
    setForm((f) => ({
      ...EMPTY,
      home_type: f.home_type || profile.homeType || '',
      carpet_area: f.carpet_area || toStr(profile.carpetArea),
    }));
    setAcknowledged([]);
    setStep('review');
  };

  // Re-validate on the server (debounced) whenever the user edits a value.
  const payload = useMemo(() => payloadFrom(form), [form]);
  useEffect(() => {
    if (step !== 'review') return undefined;
    let alive = true;
    setCheck((c) => ({ ...c, pending: true }));
    const t = setTimeout(async () => {
      try {
        const d = await apiFetch(getToken, '/form/electricity/validate', { method: 'POST', json: { values: payload } });
        if (alive) setCheck({ issues: d.issues || [], duplicate: !!d.duplicate, anomaly: d.anomaly || null, pending: false });
      } catch (err) {
        if (alive) {
          setCheck({ issues: [], duplicate: false, anomaly: null, pending: false });
          setError(err.message);
        }
      }
    }, 600);
    return () => { alive = false; clearTimeout(t); };
  }, [payload, step, getToken]);

  const errors = check.issues.filter((i) => i.severity === 'error');
  const reviews = check.issues.filter((i) => i.severity === 'review');
  const infos = check.issues.filter((i) => i.severity === 'info');
  const unacknowledged = reviews.filter((i) => !acknowledged.includes(i.rule));
  const canSubmit = !busy && !check.pending && errors.length === 0 && unacknowledged.length === 0 && !check.duplicate;
  const toggleAck = (rule) => setAcknowledged((a) => (a.includes(rule) ? a.filter((r) => r !== rule) : [...a, rule]));

  const submit = async (e) => {
    e.preventDefault();
    if (!canSubmit || submitKey.current) return;
    submitKey.current = true; // guards against a double click while the request is in flight
    setBusy(true);
    setError('');
    try {
      const data = await apiFetch(getToken, '/form/electricity', {
        method: 'POST',
        json: { scanId: scan?.scanId, values: payload, acknowledged },
      });
      setResult(data);
      setStep('result');
    } catch (err) {
      if (err instanceof ApiError && err.status === 422 && err.issues?.length) {
        setCheck((c) => ({ ...c, issues: err.issues }));
      }
      setError(err.message);
    } finally {
      submitKey.current = false;
      setBusy(false);
    }
  };

  const shell = (children) => (
    <div className="min-h-screen bg-gradient-to-br from-[#f3f9f6] via-[#eef7f2] to-[#e6f4f1] py-12 px-4 flex flex-col justify-between">
      <div className="flex-grow mb-12">
        <motion.div
          className="max-w-2xl mx-auto bg-white/90 rounded-3xl border border-emerald-100 shadow-xl shadow-emerald-900/5 p-6 sm:p-8"
          initial={{ opacity: 0, y: 40 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6 }}
        >
          <div className="flex items-center gap-3 mb-6">
            <div className="w-12 h-12 bg-emerald-100 rounded-full flex items-center justify-center">
              <Zap className="w-6 h-6 text-emerald-600" />
            </div>
            <div>
              <h1 className="text-3xl font-bold text-emerald-900">Electricity Bill</h1>
              <p className="text-emerald-700">Log a bill, compare it with your own history, earn tokens</p>
            </div>
          </div>
          {children}
        </motion.div>
      </div>
      <Footer />
    </div>
  );

  const errorBox = error && (
    <div role="alert" className="mb-4 p-3 rounded-xl border border-red-300 bg-red-50 text-red-900 text-sm">{error}</div>
  );

  // ---------- Step 1: choose how to enter the bill ----------
  if (step === 'input') {
    return shell(
      <>
        {errorBox}
        <input type="file" accept=".pdf,.jpg,.jpeg,.png" onChange={onFile} className="hidden" id="bill-upload" disabled={busy} />
        <label
          htmlFor="bill-upload"
          className="w-full px-4 py-8 border-2 border-dashed border-emerald-300 rounded-xl flex flex-col items-center justify-center cursor-pointer hover:border-emerald-600 transition-colors"
        >
          <Upload className="w-8 h-8 text-emerald-600 mb-2" />
          <span className="text-sm text-emerald-800 text-center font-medium">
            {file ? file.name : 'Upload your bill (PDF, JPG or PNG)'}
          </span>
          <span className="text-xs text-emerald-700 mt-1 text-center">
            We read the values for you, then you check every one before anything is saved.
          </span>
        </label>
        {busy && (
          <div className="mt-3 flex items-center justify-center gap-2 text-emerald-800 text-sm font-medium">
            <div className="w-4 h-4 border-2 border-emerald-700 border-t-transparent rounded-full animate-spin" />
            Reading your bill...
          </div>
        )}
        <div className="my-4 text-center text-sm text-emerald-700">or</div>
        <button
          type="button"
          onClick={startManual}
          disabled={busy}
          className="w-full py-3 border-2 border-emerald-300 text-emerald-900 rounded-xl font-medium flex items-center justify-center gap-2 hover:border-emerald-600 disabled:opacity-50"
        >
          <PencilLine className="w-5 h-5" /> Enter the values manually
        </button>
        <p className="mt-4 text-xs text-emerald-800">
          Manual entries are marked <strong>self-reported</strong> because there is no bill to check them against.
        </p>
      </>
    );
  }

  // ---------- Step 3: result ----------
  if (step === 'result' && result) {
    const b = result.benchmark;
    return shell(
      <div className="space-y-5 text-emerald-900">
        <div className="flex items-center gap-2 text-green-700 font-semibold">
          <CheckCircle className="w-6 h-6" /> Bill for {result.billingMonth} saved
          <span className="ml-2 text-xs font-medium px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800">
            {result.verification === 'bill_scanned' ? 'from a scanned bill' : 'self-reported'}
          </span>
        </div>

        <div className="grid grid-cols-3 gap-3 text-center">
          <div className="p-3 rounded-xl bg-emerald-50"><div className="text-2xl font-bold">{result.netKwh}</div><div className="text-xs">net kWh</div></div>
          <div className="p-3 rounded-xl bg-emerald-50"><div className="text-2xl font-bold">{result.co2Kg}</div><div className="text-xs">kg CO2e</div></div>
          <div className="p-3 rounded-xl bg-emerald-50"><div className="text-2xl font-bold">{result.tokensEarned}</div><div className="text-xs">tokens earned</div></div>
        </div>
        <p className="text-sm">{result.tokensReason}</p>

        {result.change && (
          <div className="p-4 rounded-xl bg-emerald-50 text-sm">
            <strong>What changed since your last bill</strong>
            <p className="mt-1">{result.change.text}</p>
          </div>
        )}

        {result.anomaly && (
          <div className={`p-4 rounded-xl border text-sm ${result.anomaly.flagged ? SEVERITY_STYLE.review : SEVERITY_STYLE.info}`}>
            <strong>{result.anomaly.flagged ? 'Unusual reading flagged' : 'Compared with your history'}</strong>
            <p className="mt-1">{result.anomaly.message}</p>
            {result.anomaly.caveats?.map((c) => <p key={c} className="mt-1 text-xs">{c}</p>)}
          </div>
        )}

        {b?.available ? (
          <div className="p-4 rounded-xl bg-emerald-50 text-sm">
            <strong>Reference range for similar homes: {b.p10_kwh} - {b.p90_kwh} kWh (typical {b.p50_kwh})</strong>
            <p className="mt-1">{b.explanation.text}</p>
            <p className="mt-2 text-xs italic">{b.explanation.caveat}</p>
          </div>
        ) : b?.reason ? (
          <p className="text-sm text-emerald-800">{b.reason}</p>
        ) : null}

        <button
          onClick={() => router.push('/home')}
          className="w-full py-3 bg-gradient-to-r from-emerald-600 to-emerald-700 text-white rounded-xl font-semibold"
        >
          Back to dashboard
        </button>
      </div>
    );
  }

  // ---------- Step 2: review & confirm ----------
  return shell(
    <form onSubmit={submit} className="space-y-5">
      {errorBox}
      {scan && (
        <div className="p-3 rounded-xl bg-emerald-50 text-sm text-emerald-900 flex gap-2">
          <FileText className="w-5 h-5 shrink-0" />
          <span>
            {scan.confidenceNote} Values marked orange were read with low confidence or more than one candidate
            existed. Check every value against your bill; a wrong number can still be read confidently.
          </span>
        </div>
      )}
      {!scan && (
        <div className="p-3 rounded-xl bg-emerald-50 text-sm text-emerald-900 flex gap-2">
          <Info className="w-5 h-5 shrink-0" /> Manual entry: this bill will be recorded as self-reported.
        </div>
      )}

      {FIELD_DEFS.map((def) => {
        const scanField = scan?.fields?.[def.key];
        const flagged = scan && scanField && scanField.status !== 'ok';
        const related = check.issues.filter((i) => i.fields?.includes(def.key));
        return (
          <div key={def.key}>
            <label className="block text-sm font-medium text-emerald-900 mb-1" htmlFor={def.key}>
              {def.label}
              {scan && <FieldBadge scanField={scanField} />}
            </label>
            <input
              id={def.key}
              type={def.type}
              step={def.type === 'number' ? 'any' : undefined}
              value={form[def.key]}
              onChange={(e) => setField(def.key, e.target.value)}
              className={`w-full px-4 py-3 border-2 rounded-xl focus:outline-none text-emerald-900 transition-colors ${
                related.some((i) => i.severity === 'error') ? 'border-red-400'
                  : flagged || related.some((i) => i.severity === 'review') ? 'border-orange-400' : 'border-emerald-300 focus:border-emerald-600'
              }`}
            />
            {scanField?.alternatives?.length > 0 && (
              <p className="text-xs text-orange-800 mt-1">
                Other candidates read from the bill:{' '}
                {scanField.alternatives.map((a) => (
                  <button key={String(a)} type="button" className="underline mr-2" onClick={() => setField(def.key, String(a))}>
                    {String(a)}
                  </button>
                ))}
              </p>
            )}
            {def.help && <p className="text-xs text-emerald-700 mt-1">{def.help}</p>}
          </div>
        );
      })}

      <div>
        <label className="block text-sm font-medium text-emerald-900 mb-1" htmlFor="home_type">
          Home type
          {scan && <FieldBadge scanField={scan.fields?.home_type} />}
        </label>
        <select
          id="home_type"
          value={form.home_type}
          onChange={(e) => setField('home_type', e.target.value)}
          className="w-full px-4 py-3 border-2 border-emerald-300 rounded-xl focus:outline-none focus:border-emerald-600 text-emerald-900"
        >
          <option value="">Select home type</option>
          {HOME_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
        </select>
      </div>

      {/* Validation results from the server */}
      <div className="space-y-2" aria-live="polite">
        {check.pending && <p className="text-xs text-emerald-700">Checking values...</p>}
        {check.duplicate && (
          <div className={`p-3 rounded-xl border text-sm ${SEVERITY_STYLE.error}`}>
            A bill for {form.billing_month} was already submitted. Each month can be logged once.
          </div>
        )}
        {errors.map((i) => (
          <div key={i.rule} className={`p-3 rounded-xl border text-sm flex gap-2 ${SEVERITY_STYLE.error}`}>
            <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" /> {i.message}
          </div>
        ))}
        {reviews.map((i) => (
          <label key={i.rule} className={`p-3 rounded-xl border text-sm flex gap-2 cursor-pointer ${SEVERITY_STYLE.review}`}>
            <input type="checkbox" className="mt-1" checked={acknowledged.includes(i.rule)} onChange={() => toggleAck(i.rule)} />
            <span>{i.message} <strong>I checked this against my bill and it is correct.</strong></span>
          </label>
        ))}
        {infos.map((i) => (
          <div key={i.rule} className={`p-3 rounded-xl border text-sm flex gap-2 ${SEVERITY_STYLE.info}`}>
            <Info className="w-4 h-4 mt-0.5 shrink-0" /> {i.message}
          </div>
        ))}
        {check.anomaly && !errors.length && (
          <div className={`p-3 rounded-xl border text-sm ${check.anomaly.flagged ? SEVERITY_STYLE.review : SEVERITY_STYLE.info}`}>
            {check.anomaly.message}
          </div>
        )}
      </div>

      <div className="flex gap-3">
        <button
          type="button"
          onClick={() => { setStep('input'); setError(''); }}
          className="px-5 py-3 border-2 border-emerald-300 text-emerald-900 rounded-xl font-medium"
        >
          Back
        </button>
        <button
          type="submit"
          disabled={!canSubmit}
          className="flex-1 py-3 bg-gradient-to-r from-emerald-600 to-emerald-700 text-white rounded-xl font-semibold shadow-lg disabled:opacity-50 disabled:cursor-not-allowed"
        >
          {busy ? 'Saving...' : 'Confirm & save bill'}
        </button>
      </div>
      <p className="text-xs text-emerald-800">
        Tokens depend on how your use compares with your own past bills (or, for your first bills, with a reference range
        for similar homes). Nothing is saved until you confirm.
      </p>
    </form>
  );
}
