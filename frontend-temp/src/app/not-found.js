import Link from 'next/link';
import { Leaf } from 'lucide-react';

export const metadata = { title: 'Page not found' };

export default function NotFound() {
  return (
    <main className="min-h-screen grid place-items-center px-6 bg-gradient-to-br from-[#f3f9f6] via-[#eef7f2] to-[#e6f4f1]">
      <div className="text-center max-w-md">
        <div className="mx-auto mb-6 grid h-16 w-16 place-items-center rounded-2xl bg-emerald-100 text-emerald-700">
          <Leaf className="h-8 w-8" aria-hidden="true" />
        </div>
        <p className="text-sm font-bold tracking-widest text-emerald-700">404</p>
        <h1 className="mt-2 text-3xl font-extrabold text-emerald-950">This page has gone off the grid</h1>
        <p className="mt-3 text-slate-600">The link may be old or mistyped. Head back and keep shrinking that footprint.</p>
        <Link href="/" className="mt-8 inline-flex items-center rounded-full bg-emerald-800 px-6 py-3 font-semibold text-emerald-50 shadow-md transition hover:bg-emerald-700">
          Back to GreenLens
        </Link>
      </div>
    </main>
  );
}
