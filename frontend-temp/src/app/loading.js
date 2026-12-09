export default function Loading() {
  return (
    <div role="status" aria-live="polite" className="min-h-screen grid place-items-center bg-gradient-to-br from-[#f3f9f6] via-[#eef7f2] to-[#e6f4f1]">
      <div className="flex flex-col items-center gap-4">
        <div className="h-10 w-10 animate-spin rounded-full border-4 border-emerald-200 border-t-emerald-600" />
        <span className="text-sm font-medium text-emerald-900">Loading GreenLens…</span>
      </div>
    </div>
  );
}
