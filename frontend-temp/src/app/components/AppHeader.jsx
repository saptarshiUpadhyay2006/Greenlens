'use client';
import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useUser, UserButton } from '@clerk/nextjs';
import { LayoutDashboard, PlusCircle, Sparkles, Gift, Lightbulb, Menu, X } from 'lucide-react';

const LINKS = [
  { href: '/home', label: 'Dashboard', icon: LayoutDashboard },
  { href: '/submit', label: 'Log activity', icon: PlusCircle },
  { href: '/prediction', label: 'Estimator', icon: Sparkles },
  { href: '/store', label: 'Rewards', icon: Gift },
  { href: '/recomendation', label: 'Tips', icon: Lightbulb },
];

// Pages that get the app header. The landing page and the sign-in page have their own layout.
const APP_ROUTES = ['/home', '/submit', '/prediction', '/store', '/redeem', '/recomendation'];
export const usesAppHeader = (pathname) => APP_ROUTES.some((r) => pathname === r || pathname.startsWith(`${r}/`));

const isActive = (pathname, href) => {
  if (href === '/store') return pathname === '/store' || pathname.startsWith('/redeem');
  return pathname === href || pathname.startsWith(`${href}/`);
};

export default function AppHeader() {
  const pathname = usePathname();
  const { isSignedIn } = useUser();
  const [open, setOpen] = useState(false);

  useEffect(() => { setOpen(false); }, [pathname]);
  useEffect(() => {
    if (!open) return;
    const onKey = (e) => e.key === 'Escape' && setOpen(false);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  const linkClass = (href) =>
    `flex items-center gap-2 rounded-full px-3.5 py-2 text-sm font-semibold transition-colors ${
      isActive(pathname, href) ? 'bg-emerald-800 text-emerald-50 shadow-sm' : 'text-emerald-900/80 hover:bg-emerald-100/70 hover:text-emerald-950'
    }`;

  return (
    <header className="sticky top-0 z-40 border-b border-emerald-900/10 bg-white/80 backdrop-blur-xl">
      <div className="mx-auto flex h-16 max-w-[1400px] items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
        <Link href="/" aria-label="GreenLens home" className="flex shrink-0 items-center gap-2.5">
          <img src="/greenlens_logo.svg" alt="" className="h-9 w-9" />
          <span className="font-display text-lg font-extrabold tracking-tight text-emerald-950">GreenLens</span>
        </Link>

        <nav aria-label="App" className="hidden items-center gap-1 lg:flex">
          {LINKS.map(({ href, label, icon: Icon }) => (
            <Link key={href} href={href} aria-current={isActive(pathname, href) ? 'page' : undefined} className={linkClass(href)}>
              <Icon className="h-4 w-4" aria-hidden="true" />
              {label}
            </Link>
          ))}
        </nav>

        <div className="flex shrink-0 items-center gap-2">
          {isSignedIn ? (
            <UserButton afterSignOutUrl="/" appearance={{ elements: { avatarBox: 'h-9 w-9 border-2 border-emerald-500/40' } }} />
          ) : (
            <Link href="/auth" className="rounded-full bg-emerald-800 px-4 py-2 text-sm font-semibold text-emerald-50 hover:bg-emerald-700">Login</Link>
          )}
          <button
            type="button"
            onClick={() => setOpen((o) => !o)}
            aria-expanded={open}
            aria-controls="app-menu"
            aria-label={open ? 'Close menu' : 'Open menu'}
            className="grid h-10 w-10 place-items-center rounded-full border border-emerald-100 bg-emerald-50 text-emerald-900 hover:bg-emerald-100 lg:hidden"
          >
            {open ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>

      {open && (
        <nav id="app-menu" aria-label="App" className="border-t border-emerald-900/10 bg-white/95 px-4 py-3 lg:hidden">
          <ul className="mx-auto grid max-w-[1400px] gap-1 sm:grid-cols-2">
            {LINKS.map(({ href, label, icon: Icon }) => (
              <li key={href}>
                <Link href={href} aria-current={isActive(pathname, href) ? 'page' : undefined} className={`${linkClass(href)} !rounded-2xl !px-4 !py-3 text-base`}>
                  <Icon className="h-5 w-5" aria-hidden="true" />
                  {label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      )}
    </header>
  );
}
