import React from 'react';

function CarbonFootprint() {
  return (
    <div className="relative w-full overflow-hidden bg-[#A5D6A7]">
      <div className="mx-auto grid max-w-7xl grid-cols-1 items-center gap-12 px-6 py-20 sm:px-8 md:py-28 lg:grid-cols-2 lg:px-12">
        <div>
          <p className="mb-3 text-sm font-bold uppercase tracking-widest text-emerald-900/70">Why it matters</p>
          <h2 className="text-4xl font-extrabold leading-tight tracking-tight text-emerald-950 sm:text-5xl">
            Your footprint tells a story.
          </h2>
          <p className="mt-6 text-lg font-medium leading-relaxed text-emerald-950/80 sm:text-xl">
            Every meal, drive, flight and click releases carbon into the atmosphere. Your carbon footprint measures how
            much greenhouse gas you produce through daily life. Understanding it is the first step toward change,
            because what you can measure, you can improve.
          </p>
          <p className="mt-5 text-lg italic text-emerald-950/70">
            Let&apos;s discover where your emissions come from, and how you can balance them.
          </p>
        </div>

        <div className="relative mx-auto w-full max-w-lg">
          <div aria-hidden="true" className="absolute -bottom-4 -left-4 h-full w-full rounded-3xl bg-[#81C784]" />
          <img
            src="/plant.jpeg"
            alt="A young seedling growing from a fallen log"
            loading="lazy"
            className="relative aspect-[4/3] w-full rounded-3xl object-cover shadow-xl"
          />
        </div>
      </div>

      <div
        aria-hidden="true"
        className="h-20 w-full sm:h-28"
        style={{ backgroundImage: 'url(/wavesOpacity.svg)', backgroundSize: 'cover', backgroundPosition: 'center', transform: 'rotate(180deg)' }}
      />
    </div>
  );
}

export default CarbonFootprint;
