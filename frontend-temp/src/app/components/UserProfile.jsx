'use client';

import { useUser, useClerk } from '@clerk/nextjs';
import { Mail, Phone, Coins, Edit, TrendingUp, Award, Zap, Sun, Car, Trees, ShoppingCart, Leaf, ChevronRight, Sparkles } from 'lucide-react';
import { useDashboard } from '../../lib/useDashboard.js';
import GraphComponent from '../components/GraphComponent';
import Footer from './Footer';
import Link from 'next/link';


const ACTIVITIES = [
  { href: '/submit/electricity-form', title: 'Electricity bill', badge: 'Bill scan', blurb: 'Scan or enter a monthly bill', Icon: Zap, tone: 'amber' },
  { href: '/submit/solar-form', title: 'Solar power', badge: 'Proof upload', blurb: 'Log what your panels generate', Icon: Sun, tone: 'orange' },
  { href: '/submit/transport-form', title: 'Transport', badge: 'Eco travel', blurb: 'Log greener trips', Icon: Car, tone: 'sky' },
  { href: '/submit/plantation-form', title: 'Tree plantation', badge: 'Photo proof', blurb: 'Log trees you planted', Icon: Trees, tone: 'green' },
  { href: '/submit/purchase-form', title: 'Eco purchase', badge: 'Self-reported', blurb: 'Solar panels, EVs and other green buys', Icon: ShoppingCart, tone: 'violet' },
];

// Full class names (not built from strings) so Tailwind can see them.
const TONES = {
  amber: { border: 'border-amber-100 hover:border-amber-300', icon: 'border-amber-100 bg-amber-50 text-amber-600', badge: 'border-amber-200/60 bg-amber-100/60 text-amber-800' },
  orange: { border: 'border-orange-100 hover:border-orange-300', icon: 'border-orange-100 bg-orange-50 text-orange-600', badge: 'border-orange-200/60 bg-orange-100/60 text-orange-800' },
  sky: { border: 'border-sky-100 hover:border-sky-300', icon: 'border-sky-100 bg-sky-50 text-sky-600', badge: 'border-sky-200/60 bg-sky-100/60 text-sky-800' },
  green: { border: 'border-green-100 hover:border-green-300', icon: 'border-green-100 bg-green-50 text-green-700', badge: 'border-green-200/60 bg-green-100/60 text-green-800' },
  violet: { border: 'border-violet-100 hover:border-violet-300', icon: 'border-violet-100 bg-violet-50 text-violet-600', badge: 'border-violet-200/60 bg-violet-100/60 text-violet-800' },
};

export default function UserProfile() {
  const { isLoaded, isSignedIn, user } = useUser();
  const { openUserProfile } = useClerk();
  const { data: dashboard, loading: dashLoading, error: dashError, reload } = useDashboard();

  // Everything shown below comes from the stored dashboard; while it loads or fails we show that, not guesses.
  const totals = dashboard?.totals;
  const greenTokens = dashboard?.totalGreenTokens ?? 0;
  const stat = (v, fmt = (x) => x.toLocaleString()) => (dashLoading ? '…' : totals ? fmt(v) : '–');

  // Loading state
  if (!isLoaded) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-emerald-50 to-green-100">
        <div className="animate-pulse flex flex-col items-center gap-4">
          <div className="w-20 h-20 bg-emerald-300 rounded-full shadow-lg"></div>
          <div className="h-4 w-32 bg-emerald-300 rounded"></div>
        </div>
      </div>
    );
  }

  // Not signed in
  if (!isSignedIn || !user) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-emerald-50 to-green-100">
        <div className="text-center p-8 bg-emerald-50/80 backdrop-blur-md rounded-3xl border border-emerald-500/20 shadow-xl">
          <p className="text-xl font-bold text-gray-700">Please sign in to view your profile</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen w-full bg-gradient-to-br from-[#f5fbf8] via-[#eef7f2] to-[#e4f3f0] p-4 sm:p-8 font-sans relative overflow-hidden">
      {/* Premium Decorative Glow Blobs */}
      <div className="absolute top-[-20%] left-[-15%] w-[600px] h-[600px] bg-emerald-300/15 rounded-full blur-[130px] pointer-events-none" />
      <div className="absolute bottom-[10%] right-[-15%] w-[700px] h-[700px] bg-teal-300/15 rounded-full blur-[140px] pointer-events-none" />
      <div className="absolute top-[35%] left-[25%] w-[450px] h-[450px] bg-lime-300/80 rounded-full blur-[120px] pointer-events-none opacity-20" />

      <div className="w-full relative z-10">
        {/* Header */}
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-6 mb-8 bg-emerald-50/45 backdrop-blur-xl border border-emerald-500/20 p-6 sm:p-8 rounded-[2rem] shadow-[0_15px_50px_rgba(27,94,32,0.04)] relative overflow-hidden">
          <div className="absolute top-0 left-0 w-2 h-full bg-gradient-to-b from-emerald-500 to-teal-600" />
          <div>
            <h1 className="text-3xl sm:text-4xl font-black tracking-tight text-emerald-950 flex items-center gap-2">
              Welcome back, {user.firstName}! 🌿
            </h1>
            <p className="text-emerald-800/80 mt-1.5 font-semibold text-sm sm:text-base">Track your carbon footprint and earn Green Tokens for the activity you log.</p>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
          {/* Left Column - Profile Card */}
          <div className="lg:col-span-1 space-y-6">
            {/* Profile Info Card */}
            <div className="bg-emerald-50/45 backdrop-blur-xl rounded-[2rem] border border-emerald-500/20 p-6 shadow-[0_15px_50px_rgba(27,94,32,0.04)] transition-all duration-300 hover:shadow-[0_20px_60px_rgba(27,94,32,0.06)] relative overflow-hidden group">
              <div className="absolute top-[-50px] right-[-50px] w-28 h-28 bg-emerald-500/5 rounded-full blur-xl group-hover:bg-emerald-500/10 transition-all duration-500" />
              <div className="flex flex-col items-center">
                <div className="relative mb-5">
                  <img
                    src={user.imageUrl}
                    alt="Profile"
                    className="w-28 h-28 rounded-full border-4 border-white shadow-lg ring-4 ring-emerald-500/15 group-hover:ring-emerald-500/30 transition-all duration-300 object-cover"
                  />
                  <span className="absolute bottom-1 right-2 w-4.5 h-4.5 bg-emerald-500 border-3 border-white rounded-full shadow " />
                </div>

                <h2 className="text-xl font-black text-gray-900 text-center flex items-center gap-1.5 leading-tight">
                  {user.fullName || `${user.firstName || ''} ${user.lastName || ''}`.trim() || 'User'}
                  <span className="w-5 h-5 bg-emerald-100/80 border border-emerald-200/50 rounded-full flex items-center justify-center text-[9px] text-emerald-700 font-extrabold shadow-sm" title="Signed in">✓</span>
                </h2>

                {user.username && (
                  <p className="text-emerald-700/80 text-xs font-bold mt-1.5 bg-emerald-100/40 border border-emerald-200/30 px-3 py-0.5 rounded-full tracking-wide">@{user.username}</p>
                )}

                {/* Contact Info */}
                <div className="w-full mt-6 space-y-3.5 bg-emerald-50/20 p-4.5 rounded-2xl border border-emerald-500/10 shadow-inner">
                  <div className="flex items-center gap-3.5 text-sm">
                    <div className="w-8 h-8 rounded-lg bg-emerald-50 border border-emerald-100 flex items-center justify-center shrink-0">
                      <Mail className="w-4 h-4 text-emerald-600" />
                    </div>
                    <span className="text-gray-700 truncate font-semibold text-xs sm:text-sm">
                      {user.primaryEmailAddress?.emailAddress || 'No email'}
                    </span>
                  </div>
                  {user.primaryPhoneNumber && (
                    <div className="flex items-center gap-3.5 text-sm">
                      <div className="w-8 h-8 rounded-lg bg-emerald-50 border border-emerald-100 flex items-center justify-center shrink-0">
                        <Phone className="w-4 h-4 text-emerald-600" />
                      </div>
                      <span className="text-gray-700 font-semibold text-xs sm:text-sm">
                        {user.primaryPhoneNumber.phoneNumber}
                      </span>
                    </div>
                  )}
                </div>

                <div className="w-full border-t border-emerald-950/5 my-6" />

                {/* Eco Badge Panel */}
                <div className="w-full p-4.5 bg-gradient-to-r from-emerald-500/10 to-teal-500/10 border border-emerald-500/20 rounded-2xl shadow-inner relative overflow-hidden">
                  <div className="absolute top-[-30px] right-[-30px] w-20 h-20 bg-emerald-500/10 rounded-full blur-lg" />
                  <p className="text-[11px] uppercase font-black text-emerald-800 tracking-widest mb-2">Account</p>
                  <div className="flex items-center gap-2.5">
                    <div className="w-9 h-9 rounded-xl bg-emerald-500/20 border border-emerald-500/30 flex items-center justify-center shrink-0">
                      <Award className="w-5 h-5 text-emerald-700" />
                    </div>
                    <div>
                      <p className="text-sm font-bold text-emerald-950 leading-tight">GreenLens member</p>
                      <p className="text-xs text-emerald-700/80 font-semibold mt-0.5">Your numbers come from your saved activity</p>
                    </div>
                  </div>
                </div>

                {/* Edit Account Button */}
                <button 
                  onClick={() => openUserProfile()}
                  className="w-full mt-6 py-2.5 bg-white border border-emerald-600/30 hover:border-emerald-600 text-emerald-700 hover:bg-emerald-50/30 hover:shadow-sm rounded-2xl font-bold flex items-center justify-center gap-2 transition-all duration-300 text-xs sm:text-sm cursor-pointer"
                >
                  <Edit className="w-4 h-4" />
                  Edit Account Settings
                </button>
              </div>
            </div>

            {/* Green Tokens Card */}
            <div className="bg-gradient-to-br from-slate-900 via-emerald-950 to-teal-950 rounded-[2rem] shadow-xl p-6 text-white relative overflow-hidden border border-emerald-800/20 shadow-[0_20px_45px_rgba(6,78,59,0.2)]">
              <div className="absolute -right-8 -top-8 w-28 h-28 bg-emerald-500/10 rounded-full blur-2xl pointer-events-none" />
              <div className="absolute -left-8 -bottom-8 w-28 h-28 bg-teal-500/10 rounded-full blur-2xl pointer-events-none" />
              <div className="flex items-center justify-between mb-5 relative z-10">
                <h3 className="text-lg font-extrabold tracking-tight text-emerald-300">Green Tokens Ledger</h3>
                <div className="p-2 bg-white/5 rounded-xl border border-white/10 shadow-inner">
                  <Coins className="w-5 h-5 text-emerald-400" />
                </div>
              </div>

              <div className="relative z-10 mb-2">
                <div className="mb-4">
                  <div className="text-5xl font-black bg-clip-text text-transparent bg-gradient-to-r from-white via-emerald-100 to-teal-200 tracking-tight drop-shadow-sm">
                    {dashLoading ? '…' : dashboard ? greenTokens.toLocaleString(undefined, { maximumFractionDigits: 2 }) : '–'}
                  </div>
                  <p className="text-xs text-emerald-300/80 font-bold tracking-wide mt-2">
                    Green Tokens balance (from your saved activity)
                  </p>
                  {dashError && (
                    <p role="alert" className="text-xs text-red-300 mt-2">
                      Could not load your balance: {dashError}{' '}
                      <button onClick={reload} className="underline cursor-pointer">Retry</button>
                    </p>
                  )}
                </div>
              </div>

              <div className="relative z-10 mt-6 space-y-3">
                <Link href="/submit" className="flex w-full items-center justify-center gap-2 rounded-xl bg-white py-3 text-sm font-extrabold text-emerald-950 shadow-md transition hover:-translate-y-0.5 hover:bg-emerald-50 hover:shadow-lg">
                  <TrendingUp className="h-4 w-4 text-emerald-800" aria-hidden="true" />
                  Log activity
                </Link>
                <Link href="/prediction" className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-500 py-3 text-sm font-extrabold text-white shadow-md transition hover:-translate-y-0.5 hover:bg-emerald-400">
                  <Sparkles className="h-4 w-4" aria-hidden="true" />
                  Estimate token earnings
                </Link>
                <Link href="/store" className="flex w-full items-center justify-center gap-2 rounded-xl border border-white/15 bg-white/10 py-3 text-sm font-bold text-white backdrop-blur-sm transition hover:bg-white/20">
                  <Award className="h-4 w-4" aria-hidden="true" />
                  Redeem rewards
                </Link>
              </div>
            </div>
          </div>

          {/* Right Column - Main Content */}
          <div className="lg:col-span-2 space-y-6">
            {/* Earn Tokens Section */}
            <div className="bg-emerald-50/45 backdrop-blur-xl rounded-[2rem] border border-emerald-500/20 p-6 sm:p-8 shadow-[0_15px_50px_rgba(27,94,32,0.04)] transition-all duration-300 hover:shadow-[0_20px_60px_rgba(27,94,32,0.06)]">
              <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 mb-6">
                <div>
                  <h3 className="text-2xl font-black text-emerald-950 flex items-center gap-2">
                    <TrendingUp className="w-6 h-6 text-emerald-600" />
                    Earn Tokens
                  </h3>
                  <p className="text-gray-600 text-sm font-semibold mt-1">Log your activity to earn tokens</p>
                </div>
                <Link href="/prediction" className="flex items-center gap-1.5 rounded-xl border border-emerald-600/20 bg-emerald-600/10 px-4 py-2.5 text-sm font-bold text-emerald-800 shadow-sm transition hover:bg-emerald-600 hover:text-white">
                  <Sparkles className="h-4 w-4" aria-hidden="true" />
                  Try the estimator
                </Link>
              </div>

              <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                {ACTIVITIES.map(({ href, title, badge, blurb, Icon, tone }, i) => (
                  <li key={href} className={i === ACTIVITIES.length - 1 && ACTIVITIES.length % 2 ? 'sm:col-span-2' : ''}>
                    <Link
                      href={href}
                      className={`group flex h-full items-center justify-between gap-3 rounded-2xl border bg-white/70 p-4 shadow-sm transition duration-300 hover:-translate-y-0.5 hover:bg-white hover:shadow-md sm:p-5 ${TONES[tone].border}`}
                    >
                      <div className="flex min-w-0 items-center gap-4">
                        <div className={`grid h-12 w-12 shrink-0 place-items-center rounded-xl border transition-transform duration-300 group-hover:scale-105 ${TONES[tone].icon}`}>
                          <Icon className="h-5 w-5" aria-hidden="true" />
                        </div>
                        <div className="min-w-0 text-left">
                          <h4 className="text-base font-bold leading-tight text-gray-900">{title}</h4>
                          <span className={`mt-1 inline-block rounded-md border px-1.5 py-0.5 text-[11px] font-bold uppercase tracking-wide ${TONES[tone].badge}`}>{badge}</span>
                          <p className="mt-1 text-sm text-gray-500">{blurb}</p>
                        </div>
                      </div>
                      <ChevronRight className="h-5 w-5 shrink-0 text-gray-400 transition-transform duration-300 group-hover:translate-x-1" aria-hidden="true" />
                    </Link>
                  </li>
                ))}
              </ul>
            </div>

            {/* Impact Stats Card */}
            <div className="bg-emerald-50/45 backdrop-blur-xl rounded-[2rem] border border-emerald-500/20 p-6 sm:p-8 shadow-[0_15px_50px_rgba(27,94,32,0.04)] transition-all duration-300 hover:shadow-[0_20px_60px_rgba(27,94,32,0.06)]">
              <h3 className="text-2xl font-black text-emerald-950 mb-2 flex items-center gap-2">
                <Leaf className="w-6 h-6 text-emerald-600" />
                Your Environmental Impact
              </h3>
              <p className="text-gray-600 text-sm mb-6 font-semibold">Track your cumulative sustainability contributions</p>

              {/* Quick Stats */}
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                {[
                  { label: 'Submissions', value: stat(totals?.submissions), Icon: Award, box: 'border-emerald-100 from-emerald-50/70', icon: 'bg-emerald-100 text-emerald-700', num: 'text-emerald-800' },
                  { label: 'CO₂ saved', value: stat(totals?.co2SavedKg, (x) => `${x.toLocaleString()} kg`), Icon: Leaf, box: 'border-green-100 from-green-50/70', icon: 'bg-green-100 text-green-700', num: 'text-green-800' },
                  { label: 'Trees planted', value: stat(totals?.treesPlanted), Icon: Trees, box: 'border-teal-100 from-teal-50/70', icon: 'bg-teal-100 text-teal-700', num: 'text-teal-800' },
                ].map(({ label, value, Icon, box, icon, num }) => (
                  <div key={label} className={`flex flex-col items-center rounded-2xl border bg-gradient-to-br to-white/40 p-5 text-center transition duration-300 hover:-translate-y-1 hover:shadow-md ${box}`}>
                    <div className={`mb-3 grid h-10 w-10 place-items-center rounded-full ${icon}`}><Icon className="h-5 w-5" aria-hidden="true" /></div>
                    <p className={`text-3xl font-black tracking-tight ${num}`}>{value}</p>
                    <p className="mt-1 text-xs font-bold uppercase tracking-wider text-emerald-800">{label}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Analytics Charts Section */}
      <div className="relative z-10 w-full">
        <GraphComponent data={dashboard} loading={dashLoading} error={dashError} />
      </div>

      {/* Common Footer */}
      <Footer />
    </div>
  );
}