import { Copy, Download, Plus, Sparkles, Trash2, X } from 'lucide-react';
import { Button, IconButton } from '../components/ui/Button.jsx';
import { Badge, StatusBadge, STATUS_STYLES } from '../components/ui/Badge.jsx';
import { ImpactMeter } from '../components/ui/ImpactMeter.jsx';
import { Card, CardHeader } from '../components/ui/Card.jsx';
import { Banner } from '../components/ui/Banner.jsx';
import { TbcField } from '../components/ui/TbcField.jsx';

/**
 * Living style guide (open /#design). Static demo content only: it renders the
 * design-system primitives and never presents itself as analysis output.
 */

const SWATCHES = [
  ['bg', 'bg-bg'], ['bg-subtle', 'bg-bg-subtle'], ['surface', 'bg-surface'], ['surface-hover', 'bg-surface-hover'],
  ['border', 'bg-border'], ['border-strong', 'bg-border-strong'], ['fg-subtle', 'bg-fg-subtle'], ['fg-muted', 'bg-fg-muted'],
  ['fg', 'bg-fg'], ['accent', 'bg-accent'], ['accent-bg', 'bg-accent-bg'],
];

const TYPE = [
  ['text-2xl', 'Page hero · 30'], ['text-xl', 'Page title · 22'], ['text-lg', 'Section heading · 18'],
  ['text-md', 'Card title / source text · 16'], ['text-base', 'Body · 14'], ['text-sm', 'Dense list · 13'],
  ['text-xs', 'Label · 12'], ['text-2xs', 'Badge / meta · 11'],
];

function Section({ title, children }) {
  return (
    <section className="space-y-3">
      <h2 className="text-xs font-medium tracking-wide text-fg-subtle uppercase">{title}</h2>
      {children}
    </section>
  );
}

export default function DesignPreview() {
  return (
    <div className="mx-auto max-w-5xl space-y-10 px-6 py-10">
      <div>
        <h1 className="text-xl font-semibold tracking-tight">Design system</h1>
        <p className="mt-1 text-fg-muted">BriefReady tokens and primitives. Toggle the theme in the header to compare.</p>
      </div>

      <Section title="Neutral & accent tokens">
        <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
          {SWATCHES.map(([name, cls]) => (
            <div key={name} className="overflow-hidden rounded-md border border-border">
              <div className={`h-10 ${cls}`} />
              <div className="px-2 py-1 font-mono text-2xs text-fg-muted">{name}</div>
            </div>
          ))}
        </div>
      </Section>

      <Section title="Requirement status">
        <div className="grid gap-2 sm:grid-cols-5">
          {Object.entries(STATUS_STYLES).map(([key, s]) => (
            <div key={key} className={`rounded-md border p-3 ${s.badge}`}>
              <StatusBadge status={key} />
              <div className="mt-2 text-sm text-fg">
                Source text with{' '}
                {s.mark ? <mark className={`rounded-sm px-0.5 text-fg ${s.mark}`}>highlighted evidence</mark> : <span className="text-fg-subtle italic">no evidence</span>}
              </div>
            </div>
          ))}
        </div>
      </Section>

      <Section title="Typography (Inter / JetBrains Mono)">
        <Card className="divide-y divide-border">
          {TYPE.map(([cls, label]) => (
            <div key={cls} className="flex items-baseline justify-between gap-4 px-4 py-2">
              <span className={`${cls} font-semibold tracking-tight`}>Understand before you build</span>
              <span className="font-mono text-2xs text-fg-subtle">{cls} · {label}</span>
            </div>
          ))}
          <div className="px-4 py-2 font-mono text-2xs text-fg-subtle">R4 · C1 · Q12 · score 2.15</div>
        </Card>
      </Section>

      <Section title="Buttons">
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="primary" icon={Sparkles}>Analyse request</Button>
          <Button icon={Copy}>Copy brief</Button>
          <Button variant="ghost" icon={Download}>Export</Button>
          <Button variant="danger" icon={Trash2}>Delete</Button>
          <Button variant="primary" loading>Analysing</Button>
          <Button disabled>Disabled</Button>
          <Button size="sm" icon={Plus}>Small</Button>
          <IconButton icon={X} label="Close" />
          <IconButton icon={Copy} label="Copy" variant="secondary" size="sm" />
        </div>
      </Section>

      <Section title="Badges & impact">
        <div className="flex flex-wrap items-center gap-3">
          <Badge>12 items</Badge>
          <Badge className="font-mono">R4</Badge>
          <ImpactMeter level="high" score={2.6} />
          <ImpactMeter level="medium" score={1.4} />
          <ImpactMeter level="low" score={0.6} />
        </div>
      </Section>

      <Section title="Banners">
        <div className="space-y-2">
          <Banner tone="sample" title="Development mode: sample data">
            No AI key is configured. This is a pre-written example, not an analysis of your text.
          </Banner>
          <Banner tone="error" title="The AI provider is temporarily unavailable." action={<Button size="sm">Retry</Button>}>
            Your request text is preserved.
          </Banner>
          <Banner tone="warning">2 items could not be backed by exact evidence and were moved to Needs review.</Banner>
          <Banner tone="info">Re-analysing will replace edits you made to this brief.</Banner>
        </div>
      </Section>

      <Section title="Card, row & TBC">
        <div className="grid gap-4 md:grid-cols-2">
          <Card>
            <CardHeader title="Unclear" count={3} actions={<IconButton icon={Copy} label="Copy" size="sm" />} />
            <div className="space-y-2 px-4 py-3">
              <div className="flex items-center gap-2">
                <StatusBadge status="unclear" />
                <span className="font-medium">Design direction</span>
                <span className="font-mono text-2xs text-fg-subtle">R11</span>
                <ImpactMeter level="medium" className="ml-auto" />
              </div>
              <button type="button" className={`block border-l-2 pl-2 text-left text-sm text-fg-muted hover:text-fg ${STATUS_STYLES.unclear.rail}`}>
                “modern website”
              </button>
              <p className="text-sm text-fg-muted">Which visual style and reference sites represent “modern” for the client?</p>
            </div>
          </Card>
          <Card>
            <CardHeader title="Timeline" />
            <div className="px-4 py-3">
              <TbcField pending={[{ id: 'R7', title: 'Specific deadline' }]} />
            </div>
          </Card>
        </div>
      </Section>
    </div>
  );
}
