'use client';
import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import { motion } from 'framer-motion';
import { CheckCircle2, Leaf, Zap, Sun, Car, Trees, ShoppingCart } from 'lucide-react';
import Footer from '../components/Footer.jsx';

const METHODS = [
  { id: 'electricity', label: 'Electricity bill', hint: 'Scan or enter a monthly bill and compare it with your history', Icon: Zap },
  { id: 'solar', label: 'Solar power', hint: 'Log the energy your panels generate, with proof', Icon: Sun },
  { id: 'transport', label: 'Transport', hint: 'Log a trip and see its emissions', Icon: Car },
  { id: 'plantation', label: 'Tree plantation', hint: 'Log trees you planted, with a photo', Icon: Trees },
  { id: 'purchase', label: 'Eco-friendly purchase', hint: 'Solar panels, electric vehicles and similar buys', Icon: ShoppingCart },
];

export default function MethodSelection() {
  const [selected, setSelected] = useState('');
  const router = useRouter();

  const handleContinue = () => {
    if (selected) router.push(`/submit/${selected}-form`);
  };

  return (
    <div className="flex min-h-[calc(100vh-4rem)] flex-col justify-between bg-gradient-to-br from-[#f3f9f6] via-[#eef7f2] to-[#e6f4f1] px-4 py-10 sm:px-6 lg:px-8">
      <div className="mx-auto flex w-full max-w-3xl flex-grow flex-col justify-center py-4">
        <motion.div
          className="flex w-full flex-col gap-7 rounded-[2rem] border border-emerald-500/20 bg-white/70 p-6 shadow-xl shadow-emerald-900/5 backdrop-blur-md sm:p-10"
          initial={{ opacity: 0, y: 24 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5, ease: 'easeOut' }}
        >
          <div className="text-center">
            <h1 className="text-3xl font-black tracking-tight text-emerald-950 sm:text-4xl md:text-5xl">
              Log your <span className="bg-gradient-to-r from-emerald-600 to-teal-600 bg-clip-text text-transparent">green activity</span>
            </h1>
            <p className="mx-auto mt-3 max-w-xl text-base text-slate-600">
              Pick what you want to log. We calculate the emissions, you confirm the details, and tokens are awarded for verified activity.
            </p>
          </div>

          <fieldset>
            <legend className="sr-only">Activity type</legend>
            <div className="grid grid-cols-1 gap-3">
              {METHODS.map(({ id, label, hint, Icon }) => {
                const on = selected === id;
                return (
                  <label
                    key={id}
                    className={`flex cursor-pointer items-center gap-4 rounded-2xl border-2 p-4 transition-all duration-200 focus-within:ring-2 focus-within:ring-emerald-600 focus-within:ring-offset-2 ${
                      on ? 'border-emerald-500 bg-emerald-50 shadow-md shadow-emerald-500/10' : 'border-transparent bg-white/80 shadow-sm hover:border-emerald-300 hover:bg-white'
                    }`}
                  >
                    <input type="radio" name="method" value={id} checked={on} onChange={() => setSelected(id)} className="sr-only" />
                    <span className={`grid h-12 w-12 shrink-0 place-items-center rounded-xl transition-colors ${on ? 'bg-emerald-600 text-white' : 'bg-emerald-100 text-emerald-700'}`}>
                      <Icon className="h-6 w-6" aria-hidden="true" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-base font-bold text-emerald-950">{label}</span>
                      <span className="block text-sm text-slate-500">{hint}</span>
                    </span>
                    <CheckCircle2 className={`h-6 w-6 shrink-0 transition-opacity ${on ? 'text-emerald-600 opacity-100' : 'opacity-0'}`} aria-hidden="true" />
                  </label>
                );
              })}
            </div>
          </fieldset>

          <button
            type="button"
            onClick={handleContinue}
            disabled={!selected}
            className="flex h-14 w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-emerald-600 to-teal-500 font-extrabold text-white shadow-lg shadow-emerald-600/20 transition hover:from-emerald-700 hover:to-teal-600 disabled:cursor-not-allowed disabled:from-slate-200 disabled:to-slate-200 disabled:text-slate-500 disabled:shadow-none"
          >
            <Leaf className="h-5 w-5" aria-hidden="true" />
            {selected ? 'Continue' : 'Choose an activity to continue'}
          </button>
        </motion.div>
      </div>
      <Footer />
    </div>
  );
}
