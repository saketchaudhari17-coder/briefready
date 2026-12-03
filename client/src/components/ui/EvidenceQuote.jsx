import { CornerDownRight } from 'lucide-react';
import { cn } from '../../lib/cn.js';
import { STATUS_STYLES } from './Badge.jsx';

/**
 * Clickable verified quotation. Clicking asks the source panel to scroll to and
 * pulse the matching highlight. The whole row is the target (min 28px tall,
 * full width), comfortably above the 24px minimum (WCAG 2.5.8).
 */
export function EvidenceQuote({ quote, status = 'confirmed', active = false, onSelect, className }) {
  const s = STATUS_STYLES[status] ?? STATUS_STYLES.confirmed;
  return (
    <button
      type="button"
      onClick={onSelect}
      aria-pressed={active}
      aria-label={`Show evidence in original request: ${quote}`}
      className={cn(
        'group -mx-1 flex min-h-7 w-[calc(100%+0.5rem)] items-center gap-2 rounded-md px-1 py-1 text-left transition-colors',
        'hover:bg-surface-hover',
        active && 'bg-surface-active',
        className,
      )}
    >
      <span className={cn('self-stretch border-l-2', s.rail)} aria-hidden />
      <span className="min-w-0 flex-1 text-sm text-fg-muted group-hover:text-fg">“{quote}”</span>
      <CornerDownRight
        size={14}
        className="shrink-0 text-fg-subtle opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100"
        aria-hidden
      />
    </button>
  );
}
