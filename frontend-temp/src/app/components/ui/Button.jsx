'use client';
import Link from 'next/link';

const VARIANTS = {
  primary: 'gl-btn-primary',
  secondary: 'gl-btn-secondary',
  outline: 'gl-btn-outline',
  danger: 'gl-btn-danger',
  ghost: 'gl-btn-ghost',
};
const SIZES = { sm: 'gl-btn-sm', md: '', lg: 'gl-btn-lg', icon: 'gl-btn-icon' };

/**
 * The one button for the whole app (styles live in globals.css as `gl-btn*`).
 * - `loading` keeps the label in place (hidden) and overlays a spinner, so the button never changes width.
 * - Pass `href` to render a link that looks like a button.
 */
export default function Button({
  variant = 'primary', size = 'md', block = false, loading = false, disabled = false,
  href, type = 'button', className = '', children, ...rest
}) {
  const cls = ['gl-btn', VARIANTS[variant], SIZES[size], block ? 'gl-btn-block' : '', 'relative', className].filter(Boolean).join(' ');
  const content = (
    <>
      <span className={`inline-flex items-center gap-2 ${loading ? 'invisible' : ''}`}>{children}</span>
      {loading && (
        <span className="absolute inset-0 grid place-items-center" aria-hidden="true">
          <span className="gl-spinner" />
        </span>
      )}
    </>
  );
  if (href && !disabled) return <Link href={href} className={cls} {...rest}>{content}</Link>;
  return (
    <button type={type} disabled={disabled || loading} aria-busy={loading || undefined} className={cls} {...rest}>
      {content}
    </button>
  );
}
