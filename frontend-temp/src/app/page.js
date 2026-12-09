'use client';
import React, { useEffect } from 'react';
import MouseFollower from './components/MouseFollower';
import Navbar from './components/Navbar';
import Hero from './components/Hero';
import FeaturesShowcase from './components/FeaturesShowcase';
import CarbonFootprint from './components/CarbonFootprint';
import WhatWeDo from './components/WhatWeDo';
import HowItWorks from './components/HowItWorks';
import NGOPartnership from './components/NGOPartnership';
import Footer from './components/Footer';
import Lenis from 'lenis';

export default function Page() {
  useEffect(() => {
    // Smooth scrolling, skipped entirely for people who ask their OS for reduced motion.
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    const lenis = new Lenis({
      duration: 1.1,
      easing: (t) => Math.min(1, 1.001 - Math.pow(2, -10 * t)),
    });
    let frame;
    const raf = (time) => {
      lenis.raf(time);
      frame = requestAnimationFrame(raf);
    };
    frame = requestAnimationFrame(raf);

    // In-page anchors (#about, #impact, ...) glide instead of jumping. Works for clicks on child elements too.
    const onClick = (e) => {
      const link = e.target.closest?.('a[href^="#"]');
      if (!link) return;
      const target = document.querySelector(link.getAttribute('href'));
      if (target) {
        e.preventDefault();
        lenis.scrollTo(target, { offset: -16 });
      }
    };
    document.addEventListener('click', onClick);

    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener('click', onClick);
      lenis.destroy();
    };
  }, []);

  return (
    <main className="relative overflow-x-clip">
      <MouseFollower />
      <Navbar />

      <section id="hero" className="relative w-full">
        <Hero />
      </section>

      <section id="features" className="relative w-full">
        <FeaturesShowcase />
      </section>

      <section id="about" className="relative w-full">
        <CarbonFootprint />
      </section>

      <section id="impact" className="relative">
        <WhatWeDo />
      </section>

      <section id="how-it-works" className="relative">
        <HowItWorks />
      </section>

      <section id="connect" className="relative">
        <NGOPartnership />
      </section>

      <Footer />
    </main>
  );
}
