import { cn } from '../../lib/cn.js';

export function Card({ className, children, ...props }) {
  return (
    <div className={cn('rounded-lg border border-border bg-surface', className)} {...props}>
      {children}
    </div>
  );
}

export function CardHeader({ title, count, actions, className }) {
  return (
    <div className={cn('flex items-center justify-between gap-3 border-b border-border px-4 py-3', className)}>
      <h3 className="text-sm font-semibold tracking-tight">
        {title}
        {count != null && <span className="ml-1.5 font-normal text-fg-subtle">{count}</span>}
      </h3>
      {actions && <div className="flex items-center gap-1">{actions}</div>}
    </div>
  );
}
