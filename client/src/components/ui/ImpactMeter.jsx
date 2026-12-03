import { cn } from '../../lib/cn.js';

/**
 * Impact is NOT a requirement status, so it never uses status hues
 * (rose/amber would collide with "contradiction"/"unclear").
 * Level is carried by filled-bar count + ink strength + label weight.
 * `impact-high` is its own token so High can be re-tinted without touching status colours.
 */
const LEVELS = {
  high: { filled: 3, bar: 'bg-impact-high', text: 'text-impact-high font-semibold', label: 'High' },
  medium: { filled: 2, bar: 'bg-fg-muted', text: 'text-fg-muted font-medium', label: 'Medium' },
  low: { filled: 1, bar: 'bg-fg-subtle', text: 'text-fg-subtle font-medium', label: 'Low' },
};

export function ImpactMeter({ level = 'low', score, showLabel = true, className }) {
  const l = LEVELS[level] ?? LEVELS.low;
  return (
    <span
      className={cn('inline-flex items-center gap-1.5', className)}
      aria-label={`${l.label} impact${score != null ? `, score ${score} of 3` : ''}`}
    >
      <span className="flex items-end gap-0.5" aria-hidden>
        {[0, 1, 2].map((i) => (
          <span
            key={i}
            className={cn('w-1 rounded-[1px]', i < l.filled ? l.bar : 'bg-border-strong')}
            style={{ height: 6 + i * 2 }}
          />
        ))}
      </span>
      {showLabel && <span className={cn('text-2xs', l.text)}>{l.label}</span>}
    </span>
  );
}
