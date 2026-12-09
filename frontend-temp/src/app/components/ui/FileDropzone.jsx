'use client';
import { useRef, useState } from 'react';
import { UploadCloud, FileText, X } from 'lucide-react';

const prettySize = (n) => (n > 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);

/**
 * Click-or-drop file picker with clear states: idle, dragging over, busy, chosen file.
 * `accept` is a list of extensions/mime types (same format as <input accept>); dropped files are checked against it.
 */
export default function FileDropzone({ id, file, onFile, onClear, accept, hint, busy = false, busyLabel = 'Working…', disabled = false }) {
  const [drag, setDrag] = useState(false);
  const [rejected, setRejected] = useState('');
  const inputRef = useRef(null);
  const allowed = accept.split(',').map((a) => a.trim().toLowerCase());

  const ok = (f) => {
    const ext = `.${f.name.split('.').pop().toLowerCase()}`;
    return allowed.some((a) => a === ext || a === f.type.toLowerCase() || (a.endsWith('/*') && f.type.startsWith(a.slice(0, -1))));
  };
  const take = (f) => {
    if (!f) return;
    if (!ok(f)) { setRejected(`"${f.name}" is not a supported file type.`); return; }
    setRejected('');
    onFile(f);
  };

  return (
    <div>
      <input ref={inputRef} id={id} type="file" accept={accept} className="sr-only" disabled={disabled || busy}
        onChange={(e) => { take(e.target.files?.[0]); e.target.value = ''; }} />
      <label
        htmlFor={id}
        onDragOver={(e) => { e.preventDefault(); if (!disabled && !busy) setDrag(true); }}
        onDragLeave={() => setDrag(false)}
        onDrop={(e) => { e.preventDefault(); setDrag(false); if (!disabled && !busy) take(e.dataTransfer.files?.[0]); }}
        className={`flex min-h-40 w-full flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed px-4 py-8 text-center transition-colors focus-within:ring-2 focus-within:ring-emerald-600/30 ${
          busy || disabled ? 'cursor-not-allowed border-slate-200 bg-slate-50'
            : drag ? 'cursor-pointer border-emerald-600 bg-emerald-50'
            : 'cursor-pointer border-slate-300 bg-white hover:border-emerald-500 hover:bg-emerald-50/40'
        }`}
      >
        {busy ? (
          <>
            <span className="gl-spinner !h-7 !w-7 text-emerald-700" aria-hidden="true" />
            <span role="status" className="text-sm font-semibold text-slate-800">{busyLabel}</span>
          </>
        ) : file ? (
          <span className="flex max-w-full items-center gap-3 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-left">
            <FileText className="h-5 w-5 shrink-0 text-emerald-700" aria-hidden="true" />
            <span className="min-w-0">
              <span className="block truncate text-sm font-semibold text-slate-800">{file.name}</span>
              <span className="block text-xs text-slate-500">{prettySize(file.size)} · click or drop to replace</span>
            </span>
            {onClear && (
              <button type="button" onClick={(e) => { e.preventDefault(); onClear(); }} aria-label="Remove file"
                className="ml-1 grid h-7 w-7 shrink-0 place-items-center rounded-md text-slate-500 hover:bg-slate-200"><X className="h-4 w-4" /></button>
            )}
          </span>
        ) : (
          <>
            <span className="grid h-11 w-11 place-items-center rounded-full bg-emerald-100 text-emerald-700"><UploadCloud className="h-6 w-6" aria-hidden="true" /></span>
            <span className="text-sm font-semibold text-slate-800"><span className="text-emerald-700 underline">Choose a file</span> or drag it here</span>
            {hint && <span className="max-w-sm text-xs text-slate-500">{hint}</span>}
          </>
        )}
      </label>
      {rejected && <p role="alert" className="mt-2 text-sm text-red-700">{rejected}</p>}
    </div>
  );
}
