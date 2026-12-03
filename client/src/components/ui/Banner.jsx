import { CircleAlert, FlaskConical, Info, TriangleAlert } from 'lucide-react';
import { cn } from '../../lib/cn.js';

const TONES = {
  info: { icon: Info, cls: 'bg-missing-bg border-missing-border text-fg', iconCls: 'text-missing' },
  warning: { icon: TriangleAlert, cls: 'bg-unclear-bg border-unclear-border text-fg', iconCls: 'text-unclear' },
  error: { icon: CircleAlert, cls: 'bg-conflict-bg border-conflict-border text-fg', iconCls: 'text-conflict' },
  // Development-mode sample data. Always visible, never dismissible.
  sample: { icon: FlaskConical, cls: 'bg-unclear-bg border-unclear-border text-fg', iconCls: 'text-unclear' },
};

export function Banner({ tone = 'info', title, children, action, className }) {
  const t = TONES[tone];
  const Icon = t.icon;
  return (
    <div
      role={tone === 'error' ? 'alert' : 'status'}
      className={cn('flex items-start gap-2.5 rounded-lg border px-3 py-2.5 text-sm', t.cls, className)}
    >
      <Icon size={16} className={cn('mt-0.5 shrink-0', t.iconCls)} aria-hidden />
      <div className="min-w-0 flex-1">
        {title && <div className="font-medium">{title}</div>}
        {children && <div className="text-fg-muted">{children}</div>}
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}
