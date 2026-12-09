'use client';
import React from 'react';
import Link from 'next/link';
import { useUser } from '@clerk/nextjs';
import { ArrowRight, ChevronsDown, ScanLine, Coins, ShieldCheck } from 'lucide-react';

const highlights = [
  { icon: ScanLine, label: 'Scan a bill, we read it' },
  { icon: Coins, label: 'Earn Green Tokens' },
  { icon: ShieldCheck, label: 'You confirm every value' },
];

function Hero() {
  const { isSignedIn } = useUser();

  return (
    <div className="relative isolate flex min-h-[100svh] w-full items-center overflow-hidden bg-gradient-to-br from-white via-[#f3faf5] to-[#dff3e4]">
      {/* soft decorative shapes */}
      <div aria-hidden="true" className="pointer-events-none absolute -left-32 -top-32 h-[28rem] w-[28rem] rounded-full bg-emerald-200/40 blur-3xl" />
      <div aria-hidden="true" className="pointer-events-none absolute -bottom-40 right-0 h-[32rem] w-[32rem] rounded-full bg-teal-200/40 blur-3xl" />

      <div className="mx-auto grid w-full max-w-7xl grid-cols-1 items-center gap-10 px-6 pb-24 pt-32 sm:px-8 lg:grid-cols-2 lg:gap-6 lg:px-12 lg:pb-16">
        {/* Copy */}
        <div className="text-center lg:text-left">
          <span className="inline-flex items-center gap-2 rounded-full border border-emerald-200 bg-white/70 px-4 py-1.5 text-xs font-bold uppercase tracking-wider text-emerald-800 backdrop-blur">
            <span className="h-2 w-2 rounded-full bg-emerald-500" aria-hidden="true" />
            Carbon tracking that rewards you
          </span>

          <h1 className="mt-6 text-4xl font-extrabold leading-[1.05] tracking-tight text-emerald-950 sm:text-5xl lg:text-5xl xl:text-6xl">
            Shrink your footprint,
            <span className="block bg-gradient-to-r from-emerald-600 to-teal-500 bg-clip-text text-transparent">grow your impact.</span>
          </h1>

          <p className="mx-auto mt-6 max-w-xl text-lg leading-relaxed text-slate-600 lg:mx-0">
            GreenLens measures your electricity, travel and green habits, compares them with your own history,
            and rewards every step towards a lighter footprint.
          </p>

          <div className="mt-8 flex flex-col items-center gap-3 sm:flex-row sm:justify-center lg:justify-start">
            <Link
              href={isSignedIn ? '/home' : '/auth'}
              className="group inline-flex items-center justify-center gap-2 rounded-full bg-emerald-800 px-7 py-3.5 text-base font-bold text-emerald-50 shadow-lg shadow-emerald-900/20 transition hover:-translate-y-0.5 hover:bg-emerald-700"
            >
              {isSignedIn ? 'Open dashboard' : 'Get started free'}
              <ArrowRight className="h-5 w-5 transition-transform group-hover:translate-x-1" aria-hidden="true" />
            </Link>
            <a
              href="#how-it-works"
              className="inline-flex items-center justify-center rounded-full border border-emerald-800/20 bg-white/70 px-7 py-3.5 text-base font-semibold text-emerald-900 backdrop-blur transition hover:bg-white"
            >
              See how it works
            </a>
          </div>

          <ul className="mt-10 flex flex-wrap items-center justify-center gap-x-6 gap-y-3 lg:justify-start">
            {highlights.map(({ icon: Icon, label }) => (
              <li key={label} className="flex items-center gap-2 text-sm font-medium text-slate-600">
                <span className="grid h-8 w-8 place-items-center rounded-full bg-emerald-100 text-emerald-700">
                  <Icon className="h-4 w-4" aria-hidden="true" />
                </span>
                {label}
              </li>
            ))}
          </ul>
        </div>

        {/* Illustration */}
        <div className="mx-auto w-full max-w-sm sm:max-w-md lg:max-w-none">
          <img
            src="/hero1.png"
            alt="Two people climbing a staircase of green bars, one helping the other up"
            className="mx-auto h-auto max-h-[42vh] w-full object-contain mix-blend-multiply [mask-image:radial-gradient(closest-side,#000_72%,transparent_100%)] lg:max-h-[70vh]"
            fetchPriority="high"
          />
        </div>
      </div>

      <a
        href="#features"
        aria-label="Scroll to features"
        className="absolute bottom-6 left-1/2 hidden -translate-x-1/2 animate-bounce text-emerald-700/70 hover:text-emerald-800 sm:block"
      >
        <ChevronsDown className="h-7 w-7" />
      </a>
    </div>
  );
}

export default Hero;
