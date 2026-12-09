'use client';
import { motion } from 'framer-motion';
import { Sun, Upload, CheckCircle, Loader2 } from 'lucide-react';
import { useState } from 'react';
import { useAuth } from '@clerk/nextjs';
import { useRouter } from 'next/navigation';
import Footer from '../../components/Footer.jsx';
import { apiFetch } from '../../../lib/api.js';

export default function SolarForm() {
  const { getToken } = useAuth();
  const router = useRouter();
  const [formData, setFormData] = useState({
    company: '',
    unitsGenerated: '',
    billFile: null
  });
  const [submitted, setSubmitted] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState(null);

  const handleFileChange = (e) => {
    if (e.target.files && e.target.files[0]) {
      setFormData({ ...formData, billFile: e.target.files[0] });
    }
  };

  const handleSubmit = async () => {
    if (!formData.company.trim() || !formData.unitsGenerated) {
      setError('Please fill in the solar company and the units generated.');
      return;
    }
    if (!formData.billFile) {
      setError('Please attach your solar generation bill or report. It is required as proof.');
      return;
    }

    setIsSubmitting(true);
    setError('');
    try {
      const body = new FormData();
      body.append('solarCompany', formData.company.trim());
      body.append('unitsGenerated', formData.unitsGenerated);
      body.append('solarBillProof', formData.billFile);
      const data = await apiFetch(getToken, '/form/solar', { method: 'POST', formData: body });
      setResult(data);
      setSubmitted(true);
    } catch (err) {
      setError(err.message);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="min-h-[calc(100vh-4rem)] bg-slate-50 py-12 px-4 flex flex-col justify-between">
      <div className="flex-grow mb-12">
        <motion.div
          className="max-w-2xl mx-auto gl-card p-5 sm:p-8"
          initial={{ opacity: 0, y: 40 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6 }}
        >
        <div className="flex items-center gap-3 mb-6">
          <div className="w-12 h-12 bg-emerald-100 rounded-xl flex items-center justify-center shrink-0">
            <Sun className="w-6 h-6 text-emerald-700" />
          </div>
          <div>
            <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900">Solar Power</h1>
            <p className="text-slate-600">Earn tokens for renewable energy generation</p>
          </div>
        </div>

        <div className="space-y-6">
          <div>
            <label htmlFor="solarform-1" className="gl-label">
              Solar Company/Provider *
            </label>
            <input id="solarform-1"
              type="text"
              required
              value={formData.company}
              onChange={(e) => setFormData({ ...formData, company: e.target.value })}
              className="gl-input"
              placeholder="e.g., SunPower, Tesla Solar"
            />
          </div>

          <div>
            <label htmlFor="solarform-2" className="gl-label">
              Units Generated (kWh) *
            </label>
            <input id="solarform-2"
              type="number"
              required
              min="0"
              step="0.01"
              value={formData.unitsGenerated}
              onChange={(e) => setFormData({ ...formData, unitsGenerated: e.target.value })}
              className="gl-input"
              placeholder="e.g., 320"
            />
          </div>

          <div>
            <label htmlFor="solar-upload" className="gl-label">
              Upload Solar Generation Bill/Report *
            </label>
            <div className="relative">
              <input
                type="file"
                accept=".pdf,.jpg,.jpeg,.png"
                onChange={handleFileChange}
                className="hidden"
                id="solar-upload"
              />
              <label
                htmlFor="solar-upload"
                className="w-full px-4 py-6 border-2 border-dashed border-emerald-300 rounded-xl flex flex-col items-center justify-center cursor-pointer hover:border-emerald-700 transition-colors"
              >
                <Upload className="w-8 h-8 text-emerald-650 mb-2" />
                <span className="text-sm text-emerald-700">
                  {formData.billFile ? formData.billFile.name : 'Click to upload document (PDF, JPG, PNG)'}
                </span>
              </label>
              <p className="text-xs text-emerald-700 mt-2">
                Uploads may be checked automatically. The generated kWh on the document should match what you enter above.
              </p>
            </div>
          </div>

          {error && (
            <div role="alert" className="p-3 rounded-xl border border-red-300 bg-red-50 text-red-900 text-sm">{error}</div>
          )}
          {submitted && result && (
            <div className="p-4 rounded-xl bg-green-50 text-green-900 text-sm space-y-2">
              <p><strong>Saved.</strong> {result.co2AvoidedKg} kg CO2 avoided, {result.tokensEarned} tokens earned.</p>
              <button type="button" onClick={() => router.push('/home')} className="gl-btn gl-btn-secondary gl-btn-sm">Back to dashboard</button>
            </div>
          )}
          <motion.button
            type="button"
            onClick={handleSubmit}
            disabled={isSubmitting || submitted}
            className="gl-btn gl-btn-primary gl-btn-lg gl-btn-block"
          >
            {isSubmitting ? (
              <>
                <span className="gl-spinner" aria-hidden="true" />
                Submitting...
              </>
            ) : submitted ? (
              <>
                <CheckCircle className="w-5 h-5" />
                Submitted Successfully!
              </>
            ) : (
              'Submit & Earn Tokens'
            )}
          </motion.button>
        </div>

        <div className="mt-6 p-4 bg-emerald-50 rounded-xl">
          <p className="text-sm text-emerald-900">
            ☀️ <strong>Token Reward:</strong> Earn Green Tokens calculated dynamically based on your renewable energy generated.
          </p>
        </div>
      </motion.div>
      </div>
      <Footer />
    </div>
  );
}