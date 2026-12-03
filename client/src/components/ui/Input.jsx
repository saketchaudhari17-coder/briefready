import { forwardRef } from 'react';
import { cn } from '../../lib/cn.js';

// `border-input-border` is >= 3:1 against surface in both themes (WCAG 1.4.11).
const FIELD =
  'w-full rounded-md border border-input-border bg-surface text-fg placeholder:text-fg-subtle transition-colors ' +
  'hover:border-fg-subtle focus:border-ring focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-0 focus-visible:outline-ring ' +
  'disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-conflict';

export const Input = forwardRef(function Input({ className, ...props }, ref) {
  return <input ref={ref} className={cn(FIELD, 'h-8 px-2.5 text-base', className)} {...props} />;
});

/**
 * Multi-line field. Pass `maxLength` + `showCount` for a live character count
 * that turns to the conflict colour over the limit.
 */
export const Textarea = forwardRef(function Textarea(
  { className, showCount = false, value = '', maxLength, id, ...props },
  ref,
) {
  const over = maxLength != null && value.length > maxLength;
  const countId = id ? `${id}-count` : undefined;
  return (
    <div className="relative">
      <textarea
        ref={ref}
        id={id}
        value={value}
        aria-invalid={over || undefined}
        aria-describedby={showCount ? countId : undefined}
        className={cn(FIELD, 'block min-h-32 resize-y px-3 py-2.5 text-md leading-relaxed', className)}
        {...props}
      />
      {showCount && maxLength != null && (
        <div
          id={countId}
          className={cn('mt-1 text-right font-mono text-2xs', over ? 'text-conflict' : 'text-fg-subtle')}
          aria-live="polite"
        >
          {value.length.toLocaleString()} / {maxLength.toLocaleString()}
        </div>
      )}
    </div>
  );
});
