/** Consistent page title block: small eyebrow, title, one-line description, optional right-hand action. */
export default function PageHeader({ eyebrow, title, description, action, icon: Icon, className = '' }) {
  return (
    <div className={`flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between ${className}`}>
      <div className="flex items-start gap-4">
        {Icon && (
          <span className="grid h-12 w-12 shrink-0 place-items-center rounded-xl bg-emerald-100 text-emerald-700">
            <Icon className="h-6 w-6" aria-hidden="true" />
          </span>
        )}
        <div>
          {eyebrow && <p className="mb-1 text-xs font-bold uppercase tracking-wider text-emerald-700">{eyebrow}</p>}
          <h1 className="text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl">{title}</h1>
          {description && <p className="mt-1.5 max-w-2xl text-sm text-slate-600 sm:text-base">{description}</p>}
        </div>
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}
