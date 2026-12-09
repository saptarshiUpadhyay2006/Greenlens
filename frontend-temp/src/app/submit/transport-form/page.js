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
            <Car className="w-6 h-6 text-emerald-700" />
          </div>
          <div>
            <h1 className="text-3xl font-bold text-emerald-900">Transport Mode</h1>
            <p className="text-emerald-700">Earn tokens for sustainable commuting</p>
          </div>
        </div>

        <div className="space-y-6">
          {/* EV or Not */}
          <div>
            <label className="block text-sm font-medium text-emerald-900 mb-3">
              Is your vehicle Electric? *
            </label>
            <div className="flex gap-4">
              <button
                type="button"
                onClick={() => setIsEV(true)}
                className={`flex-1 py-3 rounded-xl font-medium transition-all cursor-pointer ${
                  isEV === true
                    ? 'bg-emerald-700 text-white shadow-lg'
                    : 'bg-emerald-100 text-emerald-700 hover:bg-emerald-200'
                }`}
              >
                Yes, EV
              </button>
              <button
                type="button"
                onClick={() => setIsEV(false)}
                className={`flex-1 py-3 rounded-xl font-medium transition-all cursor-pointer ${
                  isEV === false
                    ? 'bg-emerald-700 text-white shadow-lg'
                    : 'bg-emerald-100 text-emerald-700 hover:bg-emerald-200'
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
              <label className="block text-sm font-medium text-emerald-900 mb-3">
                Vehicle Type *
              </label>
              <div className="grid grid-cols-2 gap-3">
                {['4-wheeler', '2-wheeler', 'cycle', 'public-transport'].map((type) => (
                  <button
                    key={type}
                    type="button"
                    onClick={() => setVehicleType(type)}
                    className={`py-3 rounded-xl font-medium transition-all cursor-pointer ${
                      vehicleType === type
                        ? 'bg-emerald-700 text-white shadow-lg'
                        : 'bg-emerald-100 text-emerald-700 hover:bg-emerald-200'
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
                className="w-full px-4 py-3 border-2 border-emerald-300 rounded-xl focus:outline-none focus:border-emerald-700 bg-white transition-colors text-emerald-800"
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
              <button type="button" onClick={() => router.push('/home')} className="underline">Back to dashboard</button>
            </div>
          )}
          <motion.button
            type="button"
            onClick={handleSubmit}
            disabled={!vehicleType || isSubmitting || submitted}
            whileHover={{ scale: vehicleType && !isSubmitting ? 1.02 : 1 }}
            whileTap={{ scale: vehicleType && !isSubmitting ? 0.98 : 1 }}
            className={`w-full py-4 rounded-xl font-semibold shadow-lg flex items-center justify-center gap-2 transition-all ${
              vehicleType && !isSubmitting && !submitted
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
            🚗 <strong>Token Reward:</strong> Tokens come from the estimated emissions of your trip for the mode you chose. Trips are self-reported and are not verified.
          </p>
        </div>
      </motion.div>
      </div>
      <Footer />
    </div>
  );
}