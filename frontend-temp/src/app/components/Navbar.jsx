'use client'
import React, { useState, useEffect } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import Link from 'next/link'
import { useUser } from '@clerk/nextjs'
import { Menu, X } from 'lucide-react'

const leftNavItems = [
  { name: 'About', href: '#about' },
  { name: 'Our Impact', href: '#impact' },
]
const rightNavItems = [
  { name: 'How It Works', href: '#how-it-works' },
  { name: 'Connect', href: '#connect' },
]

export default function Navbar() {
  const { isSignedIn } = useUser()
  const [activeSection, setActiveSection] = useState('#hero')
  const [isOpen, setIsOpen] = useState(false)

  // Highlight the link of the section in the middle of the screen.
  useEffect(() => {
    const handleScroll = () => {
      const scrollPos = window.scrollY + window.innerHeight / 2
      let current = '#hero'
      document.querySelectorAll('section[id]').forEach((section) => {
        if (scrollPos >= section.offsetTop && scrollPos < section.offsetTop + section.offsetHeight) {
          current = `#${section.id}`
        }
      })
      setActiveSection(current)
    }
    window.addEventListener('scroll', handleScroll, { passive: true })
    handleScroll()
    return () => window.removeEventListener('scroll', handleScroll)
  }, [])

  // Close the mobile menu with Escape.
  useEffect(() => {
    if (!isOpen) return
    const onKey = (e) => e.key === 'Escape' && setIsOpen(false)
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [isOpen])

  // The page's smooth-scroll handler (page.js) animates every #anchor click; this only closes the menu.
  const linkClass = (href) =>
    `rounded-full px-3 py-1.5 text-[15px] font-semibold transition-colors ${
      activeSection === href ? 'bg-emerald-100 text-emerald-900' : 'text-emerald-950/80 hover:bg-emerald-50 hover:text-emerald-900'
    }`

  const cta = isSignedIn ? { href: '/home', label: 'Dashboard' } : { href: '/auth', label: 'Login' }

  return (
    <header>
      {/* Desktop */}
      <motion.nav
        aria-label="Main"
        initial={{ opacity: 0, y: -20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.6 }}
        className="fixed left-1/2 top-4 z-50 hidden -translate-x-1/2 items-center gap-2 rounded-full border border-emerald-900/10 bg-white/85 px-4 py-2 shadow-lg shadow-emerald-900/10 backdrop-blur-xl md:flex"
      >
        {leftNavItems.map((item) => (
          <a key={item.href} href={item.href} aria-current={activeSection === item.href ? 'true' : undefined} className={linkClass(item.href)}>
            {item.name}
          </a>
        ))}

        <Link href="/home" aria-label="GreenLens home" className="mx-3 shrink-0">
          <img src="/greenlens_logo.svg" alt="" className="h-11 w-11 transition-transform duration-300 hover:scale-110" />
        </Link>

        {rightNavItems.map((item) => (
          <a key={item.href} href={item.href} aria-current={activeSection === item.href ? 'true' : undefined} className={linkClass(item.href)}>
            {item.name}
          </a>
        ))}

        <Link href={cta.href} className="ml-2 shrink-0 rounded-full bg-emerald-800 px-5 py-2 text-[15px] font-semibold text-emerald-50 shadow-md transition hover:bg-emerald-700">
          {cta.label}
        </Link>
      </motion.nav>

      {/* Mobile */}
      <motion.nav
        aria-label="Main"
        initial={{ opacity: 0, y: -20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.6 }}
        className="fixed inset-x-3 top-3 z-50 flex items-center justify-between rounded-full border border-emerald-900/10 bg-white/90 px-4 py-2 shadow-lg shadow-emerald-900/10 backdrop-blur-xl md:hidden"
      >
        <Link href="/home" className="flex min-w-0 items-center gap-2">
          <img src="/greenlens_logo.svg" alt="" className="h-9 w-9 shrink-0" />
          <span className="truncate text-base font-extrabold tracking-tight text-emerald-950">GreenLens</span>
        </Link>

        <div className="flex shrink-0 items-center gap-2">
          <Link href={cta.href} className="rounded-full bg-emerald-800 px-4 py-2 text-sm font-bold text-emerald-50 shadow-md hover:bg-emerald-700">
            {cta.label}
          </Link>
          <button
            type="button"
            onClick={() => setIsOpen((o) => !o)}
            aria-expanded={isOpen}
            aria-controls="mobile-menu"
            aria-label={isOpen ? 'Close menu' : 'Open menu'}
            className="grid h-10 w-10 place-items-center rounded-full border border-emerald-100 bg-emerald-50 text-emerald-900 transition-colors hover:bg-emerald-100"
          >
            {isOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </motion.nav>

      <AnimatePresence>
        {isOpen && (
          <motion.div
            id="mobile-menu"
            initial={{ opacity: 0, y: -10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            transition={{ duration: 0.2 }}
            className="fixed inset-x-3 top-[4.5rem] z-40 flex flex-col rounded-3xl border border-emerald-100 bg-white/95 p-3 shadow-xl backdrop-blur-2xl md:hidden"
          >
            {[...leftNavItems, ...rightNavItems].map((item) => (
              <a
                key={item.href}
                href={item.href}
                onClick={() => setIsOpen(false)}
                aria-current={activeSection === item.href ? 'true' : undefined}
                className={`rounded-2xl px-4 py-3 text-lg font-semibold ${activeSection === item.href ? 'bg-emerald-100 text-emerald-900' : 'text-emerald-950/85 hover:bg-emerald-50'}`}
              >
                {item.name}
              </a>
            ))}
          </motion.div>
        )}
      </AnimatePresence>
    </header>
  )
}
