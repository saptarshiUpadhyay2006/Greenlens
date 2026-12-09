'use client';
import { useEffect } from 'react';
import { TriangleAlert } from 'lucide-react';

export default function GlobalError({ error, reset }) {
  useEffect(() => { console.error(error); }, [error]);
  return (
    <main className="min-h-screen grid place-items-center px-6 bg-gradient-to-br from-[#f3f9f6] via-[#eef7f2] to-[#e6f4f1]">
      <div role="alert" className="text-center max-w-md">
        <div className="mx-auto mb-6 grid h-16 w-16 place-items-center rounded-2xl bg-amber-100 text-amber-700">
          <TriangleAlert className="h-8 w-8" aria-hidden="true" />
        </div>
        <h1 className="text-3xl font-extrabold text-emerald-950">Something went wrong</h1>
        <p className="mt-3 text-slate-600">An unexpected error stopped this page from loading. Your data is safe. Please try again.</p>
        <button onClick={() => reset()} className="mt-8 rounded-full bg-emerald-800 px-6 py-3 font-semibold text-emerald-50 shadow-md transition hover:bg-emerald-700">
          Try again
        </button>
      </div>
    </main>
  );
}
