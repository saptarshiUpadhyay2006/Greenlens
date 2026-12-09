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
            <Trees className="w-6 h-6 text-emerald-700" />
          </div>
          <div>
            <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900">Tree Plantation</h1>
            <p className="text-slate-600">Earn tokens for growing our planet</p>
          </div>
        </div>

        <div className="space-y-6">
          <div>
            <label htmlFor="plantationform-1" className="gl-label">
              Number of Trees Planted *
            </label>
            <input id="plantationform-1"
              type="number"
              required
              min="1"
              value={formData.numberOfTrees}
              onChange={(e) => setFormData({ ...formData, numberOfTrees: e.target.value })}
              className="gl-input"
              placeholder="e.g., 5"
            />
          </div>

          <div>
            <label htmlFor="plantationform-2" className="gl-label">
              Plantation Location *
            </label>
            <input id="plantationform-2"
              type="text"
              required
              value={formData.location}
              onChange={(e) => setFormData({ ...formData, location: e.target.value })}
              className="gl-input"
              placeholder="e.g., Central Park, New Delhi"
            />
          </div>

          <div>
            <label htmlFor="plantationform-3" className="gl-label">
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
                    className="gl-input flex-1"
                    placeholder={`Tree type ${index + 1} (e.g., Neem, Mango, Oak)`}
                  />
                  {formData.treeTypes.length > 1 && (
                    <button
                      type="button"
                      onClick={() => removeTreeType(index)}
                      aria-label={`Remove tree type ${index + 1}`}
                      className="gl-btn gl-btn-icon h-11 w-11 shrink-0 bg-red-50 text-red-600 hover:bg-red-100"
                    >
                      <X className="w-5 h-5" />
                    </button>
                  )}
                </div>
              ))}
              <button
                type="button"
                onClick={addTreeType}
                className="gl-btn gl-btn-outline gl-btn-block border-dashed"
              >
                <Plus className="w-5 h-5" />
                Add Another Tree Type
              </button>
            </div>
          </div>

          <div>
            <label htmlFor="plantation-upload" className="gl-label">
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
            🌳 <strong>Token Reward:</strong> Tokens are awarded per tree planted. A clear photo of the plantation is required, and each photo can be used once.
          </p>
        </div>
      </motion.div>
      </div>
      <Footer />
    </div>
  );
}