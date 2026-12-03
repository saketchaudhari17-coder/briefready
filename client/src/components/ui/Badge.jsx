import { cn } from '../../lib/cn.js';

// Full class strings (not interpolated) so Tailwind can detect them.
export const STATUS_STYLES = {
  confirmed: { label: 'Confirmed', badge: 'bg-confirmed-bg text-confirmed border-confirmed-border', dot: 'bg-confirmed', mark: 'bg-confirmed-mark', rail: 'border-confirmed-border' },
  unclear: { label: 'Unclear', badge: 'bg-unclear-bg text-unclear border-unclear-border', dot: 'bg-unclear', mark: 'bg-unclear-mark', rail: 'border-unclear-border' },
  missing: { label: 'Missing', badge: 'bg-missing-bg text-missing border-missing-border', dot: 'bg-missing', mark: '', rail: 'border-missing-border' },
  needs_review: { label: 'Needs review', badge: 'bg-review-bg text-review border-review-border', dot: 'bg-review', mark: 'bg-review-mark', rail: 'border-review-border' },
  contradiction: { label: 'Contradiction', badge: 'bg-conflict-bg text-conflict border-conflict-border', dot: 'bg-conflict', mark: 'bg-conflict-mark', rail: 'border-conflict-border' },
};

export function Badge({ className, children }) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-sm border border-border bg-bg-subtle px-1.5 py-px text-2xs font-medium text-fg-muted',
        className,
      )}
    >
      {children}
    </span>
  );
}

/** Status is conveyed by dot + text label, never colour alone. */
export function StatusBadge({ status, className, children }) {
  const s = STATUS_STYLES[status] ?? STATUS_STYLES.missing;
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-sm border px-1.5 py-px text-2xs font-medium whitespace-nowrap',
        s.badge,
        className,
      )}
    >
      <span className={cn('h-1.5 w-1.5 rounded-full', s.dot)} aria-hidden />
      {children ?? s.label}
    </span>
  );
}
