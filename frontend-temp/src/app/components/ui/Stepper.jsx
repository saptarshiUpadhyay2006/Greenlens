import { Check } from 'lucide-react';

/** Horizontal progress for multi-step flows. `current` is the index of the active step. */
export default function Stepper({ steps, current }) {
  return (
    <ol className="flex items-center gap-2" aria-label="Progress">
      {steps.map((label, i) => {
        const done = i < current;
        const active = i === current;
        return (
          <li key={label} className="flex min-w-0 flex-1 items-center gap-2" aria-current={active ? 'step' : undefined}>
            <span
              className={`grid h-7 w-7 shrink-0 place-items-center rounded-full text-xs font-bold transition-colors ${
                done ? 'bg-emerald-700 text-white' : active ? 'bg-emerald-100 text-emerald-800 ring-2 ring-emerald-600' : 'bg-slate-100 text-slate-500'
              }`}
            >
              {done ? <Check className="h-4 w-4" aria-hidden="true" /> : i + 1}
            </span>
            <span className={`hidden truncate text-sm font-semibold sm:block ${active ? 'text-slate-900' : done ? 'text-slate-700' : 'text-slate-400'}`}>{label}</span>
            {i < steps.length - 1 && <span aria-hidden="true" className={`h-px flex-1 ${done ? 'bg-emerald-600' : 'bg-slate-200'}`} />}
          </li>
        );
      })}
    </ol>
  );
}
