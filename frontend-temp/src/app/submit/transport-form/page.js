'use client';
import { motion } from 'framer-motion';
import { Car, Bike, Bus, CheckCircle, Loader2 } from 'lucide-react';
import { useState } from 'react';
import { useAuth } from '@clerk/nextjs';
import { useRouter } from 'next/navigation';
import Footer from '../../components/Footer.jsx';
import { apiFetch, newIdempotencyKey } from '../../../lib/api.js';

export default function TransportForm() {
  const { getToken } = useAuth();
  const router = useRouter();
  const [isEV, setIsEV] = useState(null);
  const [vehicleType, setVehicleType] = useState('');
  const [distance, setDistance] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState(null);
  // One key per attempt: a double click or a retry after a timeout is applied by the server once.
  const [attemptKey, setAttemptKey] = useState(() => newIdempotencyKey());

  const MODE_FOR = {
    '4-wheeler': 'four wheeler',
    '2-wheeler': 'two wheeler',
    cycle: 'bicycle',
    'public-transport': 'public transport',
  };

  const handleSubmit = async () => {
    const km = parseFloat(distance);
    if (isEV === null) return setError('Please say whether your vehicle is electric.');
    if (!vehicleType) return setError('Please select a vehicle type.');
    if (!Number.isFinite(km) || km < 0.1 || km > 2000) return setError('Enter the distance travelled, between 0.1 and 2000 km.');

    setIsSubmitting(true);
    setError('');
    try {
      const data = await apiFetch(getToken, '/form/transport', {
        method: 'POST',
        headers: { 'Idempotency-Key': attemptKey },
        json: { mode: MODE_FOR[vehicleType], distance: km, isEV: !!isEV },
      });
      setResult(data);
      setSubmitted(true);
    } catch (err) {
      setError(err.message);
      // A network failure may still have been applied; keep the key so a retry is not counted twice.
      // A definite rejection (4xx) means nothing was saved, so a corrected form gets a fresh key.
      if (err.status >= 400 && err.status < 500) setAttemptKey(newIdempotencyKey());
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="min-h-[calc(100vh-4rem)] bg-slate-50 py-12 px-4 text-emerald-700 flex flex-col justify-between">
      <div className="flex-grow mb-12">
        <motion.div
          className="max-w-2xl mx-auto gl-card p-5 sm:p-8"
          initial={{ opacity: 0, y: 40 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6 }}
        >
        <div className="flex items-center gap-3 mb-6">
          <div className="w-12 h-12 bg-emerald-100 rounded-xl flex items-center justify-center shrink-0">
            <Car className="w-6 h-6 text-emerald-700" />
          </div>
          <div>
            <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900">Transport Mode</h1>
            <p className="text-slate-600">Earn tokens for sustainable commuting</p>
          </div>
        </div>

        <div className="space-y-6">
          {/* EV or Not */}
          <div>
            <label className="gl-label">
              Is your vehicle Electric? *
            </label>
            <div className="flex gap-4">
              <button
                type="button"
                aria-pressed={isEV === true}
                onClick={() => setIsEV(true)}
                className={`flex-1 min-h-11 rounded-xl border px-3 py-2.5 text-sm font-semibold transition-colors ${
                  isEV === true
                    ? 'border-emerald-700 bg-emerald-700 text-white'
                    : 'border-slate-300 bg-white text-slate-700 hover:border-emerald-500 hover:bg-emerald-50'
                }`}
              >
                Yes, EV
              </button>
              <button
                type="button"
                aria-pressed={isEV === false}
                onClick={() => setIsEV(false)}
                className={`flex-1 min-h-11 rounded-xl border px-3 py-2.5 text-sm font-semibold transition-colors ${
                  isEV === false
                    ? 'border-emerald-700 bg-emerald-700 text-white'
                    : 'border-slate-300 bg-white text-slate-700 hover:border-emerald-500 hover:bg-emerald-50'
                }`}
              >
                No, Non-EV
              </button>
            </div>
          </div>

          {/* Vehicle Type */}
          {isEV !== null && (
            <motion.div
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              transition={{ duration: 0.3 }}
            >
              <label className="gl-label">
                Vehicle Type *
              </label>
              <div className="grid grid-cols-2 gap-3">
                {['4-wheeler', '2-wheeler', 'cycle', 'public-transport'].map((type) => (
                  <button
                    key={type}
                    type="button"
                    aria-pressed={vehicleType === type}
                    onClick={() => setVehicleType(type)}
                    className={`min-h-11 rounded-xl border px-3 py-2.5 text-sm font-semibold transition-colors ${
                      vehicleType === type
                        ? 'border-emerald-700 bg-emerald-700 text-white'
                        : 'border-slate-300 bg-white text-slate-700 hover:border-emerald-500 hover:bg-emerald-50'
                    }`}
                  >
                    <div className="text-sm capitalize">{type.replace('-', ' ')}</div>
                  </button>
                ))}
              </div>
            </motion.div>
          )}

          {/* Distance */}
          {vehicleType && (
            <motion.div
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              transition={{ duration: 0.3 }}
              className="space-y-2 p-5 bg-emerald-50/50 rounded-2xl border border-emerald-200"
            >
              <label className="block text-sm font-medium text-emerald-900" htmlFor="trip-distance">
                Distance travelled (km) *
              </label>
              <input
                id="trip-distance"
                type="number"
                min="0.1"
                max="2000"
                step="0.1"
                value={distance}
                onChange={(e) => setDistance(e.target.value)}
                className="gl-input"
                placeholder="e.g., 12.5"
              />
              <p className="text-xs text-emerald-800">
                Trips are self-reported: enter the distance from your odometer, a maps app or a ticket. Each submission
                logs one trip.
              </p>
            </motion.div>
          )}

          {/* Public Transport/Cycle Info */}
          {vehicleType && ['cycle', 'public-transport'].includes(vehicleType) && (
            <motion.div
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              transition={{ duration: 0.3 }}
              className="p-4 bg-emerald-50 rounded-xl"
            >
              <p className="text-sm text-emerald-900">
                🎉 Excellent choice! {vehicleType === 'cycle' ? 'Cycling' : 'Public transport'} is 
                one of the most sustainable ways to travel. The reward is calculated from the emissions of the mode you chose.
              </p>
            </motion.div>
          )}

          {error && (
            <div role="alert" className="p-3 rounded-xl border border-red-300 bg-red-50 text-red-900 text-sm">{error}</div>
          )}
          {submitted && result && (
            <div className="p-4 rounded-xl bg-green-50 text-green-900 text-sm space-y-2">
              <p><strong>Trip saved.</strong> Estimated {result.co2Footprint} kg CO2 for this trip, {result.tokensEarned} tokens earned.</p>
              <button type="button" onClick={() => router.push('/home')} className="gl-btn gl-btn-secondary gl-btn-sm">Back to dashboard</button>
            </div>
          )}
          <motion.button
            type="button"
            onClick={handleSubmit}
            disabled={!vehicleType || isSubmitting || submitted}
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
            🚗 <strong>Token Reward:</strong> Tokens come from the estimated emissions of your trip for the mode you chose. Trips are self-reported and are not verified.
          </p>
        </div>
      </motion.div>
      </div>
      <Footer />
    </div>
  );
}