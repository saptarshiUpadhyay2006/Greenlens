'use client';
import React, { useEffect, useRef, useState } from 'react';

// The artwork already carries its own headline, so the readable caption sits under it
// instead of being painted on top (which produced overlapping text).
const cards = [
  {
    src: '/carousel1.png',
    alt: 'Track smartly',
    title: 'Track Smartly',
    text: 'Measure your daily, weekly and monthly emissions through simple logs and bill scans.',
  },
  {
    src: '/carousel2.png',
    alt: 'Get personalized insights',
    title: 'Get Personalized Insights',
    text: 'Learn which habits have the biggest impact and get science-backed suggestions to improve them.',
  },
  {
    src: '/carousel3.png',
    alt: 'Earn and redeem green tokens',
    title: 'Earn & Redeem Green Tokens',
    text: 'Every eco-friendly action earns Green Tokens, redeemable for eco products and rewards.',
  },
];

function WhatWeDo() {
  const [visible, setVisible] = useState(false);
  const ref = useRef(null);

  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    const io = new IntersectionObserver(([entry]) => entry.isIntersecting && setVisible(true), { threshold: 0.1 });
    io.observe(node);
    return () => io.disconnect();
  }, []);

  const reveal = (delay = 0) => ({
    opacity: visible ? 1 : 0,
    transform: visible ? 'translateY(0)' : 'translateY(32px)',
    transition: `opacity 0.8s ease-out ${delay}s, transform 0.8s ease-out ${delay}s`,
  });

  return (
    <div ref={ref} className="relative overflow-hidden bg-gradient-to-b from-[#A5D6A7] to-[#E8F5E9] py-20 md:py-28">
      <div aria-hidden="true" className="pointer-events-none absolute -left-24 top-1/3 hidden h-96 w-96 rounded-full bg-emerald-400/20 blur-3xl md:block" />
      <div aria-hidden="true" className="pointer-events-none absolute -right-24 bottom-10 hidden h-[28rem] w-[28rem] rounded-full bg-teal-300/20 blur-3xl md:block" />

      <div className="relative mx-auto max-w-7xl px-6 sm:px-8 lg:px-12">
        <h2 style={reveal()} className="mx-auto max-w-4xl text-center text-4xl font-extrabold leading-tight tracking-tight text-emerald-950 sm:text-5xl lg:text-6xl">
          We don&apos;t just track. <span className="text-emerald-700">We transform.</span>
        </h2>

        <ul className="mt-14 grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3 lg:gap-8">
          {cards.map((c, i) => (
            <li
              key={c.title}
              style={reveal(0.15 + i * 0.12)}
              className="group overflow-hidden rounded-3xl border border-white/60 bg-white/80 shadow-lg shadow-emerald-900/10 backdrop-blur transition-transform duration-300 hover:-translate-y-1.5"
            >
              <img src={c.src} alt={c.alt} loading="lazy" className="aspect-[4/5] w-full object-cover" />
              <div className="p-6">
                <h3 className="text-xl font-bold text-emerald-950">{c.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-slate-600">{c.text}</p>
              </div>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

export default WhatWeDo;
