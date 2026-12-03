import { cn } from '../../lib/cn.js';

/** Visibly unfinished placeholder for a brief section with no confirmed content. */
export function TbcField({ pending = [], onSelectPending, className }) {
  return (
    <div className={cn('rounded-md border border-dashed border-border-strong px-3 py-2.5', className)}>
      <div className="text-2xs font-semibold tracking-wide text-fg-subtle">TO BE CONFIRMED</div>
      {pending.length > 0 && (
        <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-sm text-fg-muted">
          <span>Waiting on</span>
          {pending.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => onSelectPending?.(p.id)}
              className="inline-flex min-h-6 items-center gap-1.5 rounded-sm border border-border bg-bg-subtle px-1.5 transition-colors hover:border-border-strong hover:bg-surface-hover"
            >
              <span className="font-mono text-2xs text-fg-subtle">{p.id}</span>
              {p.title && <span className="text-sm text-fg">{p.title}</span>}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
