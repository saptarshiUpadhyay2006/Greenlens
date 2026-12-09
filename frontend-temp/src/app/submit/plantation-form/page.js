'use client';
import { motion } from 'framer-motion';
import { Trees, Upload, CheckCircle, Plus, X, Loader2 } from 'lucide-react';
import { useState } from 'react';
import { useAuth } from '@clerk/nextjs';
import { useRouter } from 'next/navigation';
import Footer from '../../components/Footer.jsx';
import { apiFetch } from '../../../lib/api.js';

export default function PlantationForm() {
  const { getToken } = useAuth();
  const router = useRouter();
  const [formData, setFormData] = useState({
    numberOfTrees: '',
    location: '',
    treeTypes: [''],
    imageFile: null
  });
  const [submitted, setSubmitted] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState(null);

  const handleFileChange = (e) => {
    if (e.target.files && e.target.files[0]) {
      setFormData({ ...formData, imageFile: e.target.files[0] });
    }
  };

  const addTreeType = () => {
    setFormData({ ...formData, treeTypes: [...formData.treeTypes, ''] });
  };

  const removeTreeType = (index) => {
    const newTypes = formData.treeTypes.filter((_, i) => i !== index);
    setFormData({ ...formData, treeTypes: newTypes.length ? newTypes : [''] });
  };

  const updateTreeType = (index, value) => {
    const newTypes = [...formData.treeTypes];
    newTypes[index] = value;
    setFormData({ ...formData, treeTypes: newTypes });
  };

  const handleSubmit = async () => {
    const species = formData.treeTypes.map((t) => t.trim());
    if (!formData.numberOfTrees || !formData.location.trim()) {
      setError('Please enter how many trees you planted and where.');
      return;
    }
    if (species.some((t) => !t)) {
      setError('Please fill in every tree type, or remove the empty ones.');
      return;
    }
    if (!formData.imageFile) {
      setError('Please attach a photo of the plantation. It is required for verification.');
      return;
    }

    setIsSubmitting(true);
    setError('');
    try {
      const body = new FormData();
      body.append('plantCount', formData.numberOfTrees);
      body.append('plantationLocation', formData.location.trim());
      species.forEach((t) => body.append('treeSpecies', t));
      body.append('plantImage', formData.imageFile);
      const data = await apiFetch(getToken, '/form/plantation', { method: 'POST', formData: body });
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
            <Trees className="w-6 h-6 text-emerald-700" />
          </div>
          <div>
            <h1 className="text-3xl font-bold text-emerald-900">Tree Plantation</h1>
            <p className="text-emerald-700">Earn tokens for growing our planet</p>
          </div>
        </div>

        <div className="space-y-6">
          <div>
            <label htmlFor="plantationform-1" className="block text-sm font-medium text-emerald-900 mb-2">
              Number of Trees Planted *
            </label>
            <input id="plantationform-1"
              type="number"
              required
              min="1"
              value={formData.numberOfTrees}
              onChange={(e) => setFormData({ ...formData, numberOfTrees: e.target.value })}
              className="w-full px-4 py-3 border-2 border-emerald-300 rounded-xl focus:outline-none focus:border-emerald-700 transition-colors"
              placeholder="e.g., 5"
            />
          </div>

          <div>
            <label htmlFor="plantationform-2" className="block text-sm font-medium text-emerald-900 mb-2">
              Plantation Location *
            </label>
            <input id="plantationform-2"
              type="text"
              required
              value={formData.location}
              onChange={(e) => setFormData({ ...formData, location: e.target.value })}
              className="w-full px-4 py-3 border-2 border-emerald-300 rounded-xl focus:outline-none focus:border-emerald-700 transition-colors"
              placeholder="e.g., Central Park, New Delhi"
            />
          </div>

          <div>
            <label htmlFor="plantationform-3" className="block text-sm font-medium text-emerald-900 mb-2">
              Tree Species/Types *
            </label>
            <div className="space-y-3">
              {formData.treeTypes.map((type, index) => (
                <div key={index} className="flex gap-2">
                  <input id="plantationform-3"
                    type="text"
                    required
                    value={type}
                    onChange={(e) => updateTreeType(index, e.target.value)}
                    className="flex-1 px-4 py-3 border-2 border-emerald-300 rounded-xl focus:outline-none focus:border-emerald-700 transition-colors"
                    placeholder={`Tree type ${index + 1} (e.g., Neem, Mango, Oak)`}
                  />
                  {formData.treeTypes.length > 1 && (
                    <button
                      type="button"
                      onClick={() => removeTreeType(index)}
                      className="w-12 h-12 bg-red-100 text-red-600 rounded-xl hover:bg-red-200 transition-colors flex items-center justify-center"
                    >
                      <X className="w-5 h-5" />
                    </button>
                  )}
                </div>
              ))}
              <button
                type="button"
                onClick={addTreeType}
                className="w-full py-3 border-2 border-dashed border-emerald-300 rounded-xl text-emerald-700 hover:border-emerald-700 hover:bg-emerald-50 transition-colors flex items-center justify-center gap-2"
              >
                <Plus className="w-5 h-5" />
                Add Another Tree Type
              </button>
            </div>
          </div>

          <div>
            <label htmlFor="plantation-upload" className="block text-sm font-medium text-emerald-900 mb-2">
              Upload Proof Image *
            </label>
            <div className="relative">
              <input
                type="file"
                accept=".jpg,.jpeg,.png,.webp"
                onChange={handleFileChange}
                className="hidden"
                id="plantation-upload"
              />
              <label
                htmlFor="plantation-upload"
                className="w-full px-4 py-6 border-2 border-dashed border-emerald-300 rounded-xl flex flex-col items-center justify-center cursor-pointer hover:border-emerald-700 transition-colors"
              >
                <Upload className="w-8 h-8 text-emerald-600 mb-2" />
                <span className="text-sm text-emerald-700 text-center">
                  {formData.imageFile 
                    ? formData.imageFile.name 
                    : 'Click to upload image proof (JPG, PNG, WebP)'}
                </span>
                <span className="text-xs text-emerald-600 mt-1">
                  Photo should show planted trees clearly
                </span>
              </label>
              <p className="text-xs text-emerald-600 mt-2">
                Photos may be checked automatically. Use your own, original photo; copies of photos already used are not accepted.
              </p>
            </div>
          </div>

          {error && (
            <div role="alert" className="p-3 rounded-xl border border-red-300 bg-red-50 text-red-900 text-sm">{error}</div>
          )}
          {submitted && result && (
            <div className="p-4 rounded-xl bg-emerald-50 text-emerald-900 text-sm space-y-2">
              <p><strong>Saved.</strong> {result.plantsAdded} plants added (total {result.totalPlants}), {result.tokensEarned} tokens earned.</p>
              <button type="button" onClick={() => router.push('/home')} className="underline">Back to dashboard</button>
            </div>
          )}
          <motion.button
            type="button"
            onClick={handleSubmit}
            disabled={isSubmitting || submitted}
            whileHover={{ scale: isSubmitting ? 1 : 1.02 }}
            whileTap={{ scale: isSubmitting ? 1 : 0.98 }}
            className="w-full py-4 bg-gradient-to-r from-emerald-700 to-emerald-800 text-white rounded-xl font-semibold shadow-lg flex items-center justify-center gap-2 disabled:opacity-70 disabled:cursor-not-allowed"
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
            🌳 <strong>Token Reward:</strong> Tokens are awarded per tree planted. A clear photo of the plantation is required, and each photo can be used once.
          </p>
        </div>
      </motion.div>
      </div>
      <Footer />
    </div>
  );
}