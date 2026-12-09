'use client';
import { motion } from 'framer-motion';
import { ShoppingCart, Upload, CheckCircle, Loader2 } from 'lucide-react';
import { useState } from 'react';
import { useAuth } from '@clerk/nextjs';
import { useRouter } from 'next/navigation';
import Footer from '../../components/Footer.jsx';
import { apiFetch } from '../../../lib/api.js';

export default function PurchaseForm() {
  const { getToken } = useAuth();
  const router = useRouter();
  const [purchaseType, setPurchaseType] = useState('');
  const [formData, setFormData] = useState({
    // Solar Panel fields
    solarCompany: '',
    panelCapacity: '',
    numberOfPanels: '',
    installationDate: '',
    
    // EV fields
    evBrand: '',
    evModel: '',
    batteryCapacity: '',
    purchaseDate: '',
    vehicleNumber: ''
  });
  const [submitted, setSubmitted] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState(null);

  const validateForm = () => {
    if (!purchaseType) return 'Please select a purchase type.';
    if (purchaseType === 'solar') {
      if (!formData.solarCompany.trim() || !formData.panelCapacity || !formData.numberOfPanels || !formData.installationDate) {
        return 'Please fill in all solar panel fields.';
      }
    }
    if (purchaseType === 'ev') {
      if (!formData.evBrand.trim() || !formData.evModel.trim() || !formData.batteryCapacity ||
          !formData.purchaseDate || !formData.vehicleNumber.trim()) {
        return 'Please fill in all EV fields.';
      }
    }
    return '';
  };

  const handleSubmit = async () => {
    const problem = validateForm();
    if (problem) {
      setError(problem);
      return;
    }
    setIsSubmitting(true);
    setError('');
    try {
      // Send only the fields for the chosen type; the server validates them and computes the reward itself.
      const details = purchaseType === 'solar'
        ? {
            solarCompany: formData.solarCompany.trim(), panelCapacity: formData.panelCapacity,
            numberOfPanels: formData.numberOfPanels, installationDate: formData.installationDate,
          }
        : {
            evBrand: formData.evBrand.trim(), evModel: formData.evModel.trim(), batteryCapacity: formData.batteryCapacity,
            purchaseDate: formData.purchaseDate, vehicleNumber: formData.vehicleNumber.trim(),
          };
      const data = await apiFetch(getToken, '/form/purchase', { method: 'POST', json: { purchaseType, details } });
      setResult(data);
      setSubmitted(true);
    } catch (err) {
      setError(err.message);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-[#f3f9f6] via-[#eef7f2] to-[#e6f4f1] py-12 px-4 text-emerald-700 flex flex-col justify-between">
      <div className="flex-grow mb-12">
        <motion.div
          className="max-w-2xl mx-auto bg-white/90 rounded-3xl border border-emerald-100 shadow-xl shadow-emerald-900/5 p-6 sm:p-8"
          initial={{ opacity: 0, y: 40 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6 }}
        >
        <div className="flex items-center gap-3 mb-6">
          <div className="w-12 h-12 bg-emerald-100 rounded-full flex items-center justify-center">
            <ShoppingCart className="w-6 h-6 text-emerald-700" />
          </div>
          <div>
            <h1 className="text-3xl font-bold text-emerald-900">Eco Purchase</h1>
            <p className="text-emerald-700">Earn tokens for sustainable purchases</p>
          </div>
        </div>

        <div className="space-y-6">
          {/* Purchase Type Selection */}
          <div>
            <label className="block text-sm font-medium text-emerald-900 mb-3">
              Purchase Type *
            </label>
            <div className="grid grid-cols-1 gap-3 min-[430px]:grid-cols-2">
              <button
                type="button"
                aria-pressed={purchaseType === 'solar'}
                onClick={() => setPurchaseType('solar')}
                className={`py-4 rounded-xl font-medium transition-all cursor-pointer ${
                  purchaseType === 'solar'
                    ? 'bg-emerald-700 text-white shadow-lg'
                    : 'bg-emerald-100 text-emerald-700 hover:bg-emerald-200'
                }`}
              >
                ☀️ Solar Panel
              </button>
              <button
                type="button"
                aria-pressed={purchaseType === 'ev'}
                onClick={() => setPurchaseType('ev')}
                className={`py-4 rounded-xl font-medium transition-all cursor-pointer ${
                  purchaseType === 'ev'
                    ? 'bg-emerald-700 text-white shadow-lg'
                    : 'bg-emerald-100 text-emerald-700 hover:bg-emerald-200'
                }`}
              >
                🚗 Electric Vehicle
              </button>
            </div>
          </div>

          {/* Solar Panel Form */}
          {purchaseType === 'solar' && (
            <motion.div
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              transition={{ duration: 0.3 }}
              className="space-y-4"
            >
              <div>
                <label htmlFor="purchaseform-1" className="block text-sm font-medium text-emerald-900 mb-2">
                  Solar Company/Brand *
                </label>
                <input id="purchaseform-1"
                  type="text"
                  required
                  value={formData.solarCompany}
                  onChange={(e) => setFormData({ ...formData, solarCompany: e.target.value })}
                  className="w-full px-4 py-3 border-2 border-emerald-300 rounded-xl focus:outline-none focus:border-emerald-700 transition-colors"
                  placeholder="e.g., Tata Solar, Adani Solar"
                />
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label htmlFor="purchaseform-2" className="block text-sm font-medium text-emerald-900 mb-2">
                    Panel Capacity (kW) *
                  </label>
                  <input id="purchaseform-2"
                    type="number"
                    required
                    min="0"
                    step="0.1"
                    value={formData.panelCapacity}
                    onChange={(e) => setFormData({ ...formData, panelCapacity: e.target.value })}
                    className="w-full px-4 py-3 border-2 border-emerald-300 rounded-xl focus:outline-none focus:border-emerald-700 transition-colors"
                    placeholder="e.g., 5.5"
                  />
                </div>

                <div>
                  <label htmlFor="purchaseform-3" className="block text-sm font-medium text-emerald-900 mb-2">
                    Number of Panels *
                  </label>
                  <input id="purchaseform-3"
                    type="number"
                    required
                    min="1"
                    value={formData.numberOfPanels}
                    onChange={(e) => setFormData({ ...formData, numberOfPanels: e.target.value })}
                    className="w-full px-4 py-3 border-2 border-emerald-300 rounded-xl focus:outline-none focus:border-emerald-700 transition-colors"
                    placeholder="e.g., 12"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="purchaseform-4" className="block text-sm font-medium text-emerald-900 mb-2">
                  Installation Date *
                </label>
                <input id="purchaseform-4"
                  type="date"
                  required
                  value={formData.installationDate}
                  onChange={(e) => setFormData({ ...formData, installationDate: e.target.value })}
                  className="w-full px-4 py-3 border-2 border-emerald-300 rounded-xl focus:outline-none focus:border-emerald-700 transition-colors"
                />
              </div>
            </motion.div>
          )}

          {/* EV Form */}
          {purchaseType === 'ev' && (
            <motion.div
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              transition={{ duration: 0.3 }}
              className="space-y-4"
            >
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label htmlFor="purchaseform-5" className="block text-sm font-medium text-emerald-900 mb-2">
                    EV Brand *
                  </label>
                  <input id="purchaseform-5"
                    type="text"
                    required
                    value={formData.evBrand}
                    onChange={(e) => setFormData({ ...formData, evBrand: e.target.value })}
                    className="w-full px-4 py-3 border-2 border-emerald-300 rounded-xl focus:outline-none focus:border-emerald-700 transition-colors"
                    placeholder="e.g., Tesla, Tata"
                  />
                </div>

                <div>
                  <label htmlFor="purchaseform-6" className="block text-sm font-medium text-emerald-900 mb-2">
                    Model *
                  </label>
                  <input id="purchaseform-6"
                    type="text"
                    required
                    value={formData.evModel}
                    onChange={(e) => setFormData({ ...formData, evModel: e.target.value })}
                    className="w-full px-4 py-3 border-2 border-emerald-300 rounded-xl focus:outline-none focus:border-emerald-700 transition-colors"
                    placeholder="e.g., Model 3, Nexon EV"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="purchaseform-7" className="block text-sm font-medium text-emerald-900 mb-2">
                  Battery Capacity (kWh) *
                </label>
                <input id="purchaseform-7"
                  type="number"
                  required
                  min="0"
                  step="0.1"
                  value={formData.batteryCapacity}
                  onChange={(e) => setFormData({ ...formData, batteryCapacity: e.target.value })}
                  className="w-full px-4 py-3 border-2 border-emerald-300 rounded-xl focus:outline-none focus:border-emerald-700 transition-colors"
                  placeholder="e.g., 40.5"
                />
              </div>

              <div>
                <label htmlFor="purchaseform-8" className="block text-sm font-medium text-emerald-900 mb-2">
                  Vehicle Number *
                </label>
                <input id="purchaseform-8"
                  type="text"
                  required
                  value={formData.vehicleNumber}
                  onChange={(e) => setFormData({ ...formData, vehicleNumber: e.target.value })}
                  className="w-full px-4 py-3 border-2 border-emerald-300 rounded-xl focus:outline-none focus:border-emerald-700 transition-colors"
                  placeholder="e.g., MH12AB1234"
                />
              </div>

              <div>
                <label htmlFor="purchaseform-9" className="block text-sm font-medium text-emerald-900 mb-2">
                  Purchase Date *
                </label>
                <input id="purchaseform-9"
                  type="date"
                  required
                  value={formData.purchaseDate}
                  onChange={(e) => setFormData({ ...formData, purchaseDate: e.target.value })}
                  className="w-full px-4 py-3 border-2 border-emerald-300 rounded-xl focus:outline-none focus:border-emerald-700 transition-colors"
                />
              </div>
            </motion.div>
          )}

          {purchaseType && (
            <div className="p-3 rounded-xl bg-emerald-50 text-sm text-emerald-900">
              This claim is recorded as <strong>self-reported</strong>: no invoice or photo is collected, so it is not
              verified. Each solar installation, and each EV registration number, can be claimed once.
            </div>
          )}

          {error && (
            <div role="alert" className="p-3 rounded-xl border border-red-300 bg-red-50 text-red-900 text-sm">{error}</div>
          )}
          {submitted && result && (
            <div className="p-4 rounded-xl bg-green-50 text-green-900 text-sm space-y-2">
              <p><strong>Saved.</strong> {result.tokensEarned} tokens earned.</p>
              <button type="button" onClick={() => router.push('/home')} className="underline">Back to dashboard</button>
            </div>
          )}

          <motion.button
            type="button"
            onClick={handleSubmit}
            disabled={!purchaseType || isSubmitting || submitted}
            whileHover={{ scale: purchaseType && !isSubmitting ? 1.02 : 1 }}
            whileTap={{ scale: purchaseType && !isSubmitting ? 0.98 : 1 }}
            className={`w-full py-4 rounded-xl font-semibold shadow-lg flex items-center justify-center gap-2 transition-all ${
              purchaseType && !isSubmitting && !submitted
                ? 'bg-gradient-to-r from-emerald-700 to-emerald-800 text-white cursor-pointer'
                : 'bg-gray-300 text-gray-500 cursor-not-allowed'
            }`}
          >
            {isSubmitting ? (
              <>
                <Loader2 className="w-5 h-5 animate-spin" />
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
            🎁 <strong>Token Reward:</strong> Tokens are set by the server from the capacity or battery size you report.
          </p>
        </div>
      </motion.div>
      </div>
      <Footer />
    </div>
  );
}