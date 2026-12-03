import { useEffect, useState } from 'react';
import { CheckCircle2, Loader2, Moon, Palette, Sun } from 'lucide-react';
import { getHealth } from './lib/api.js';
import { IconButton } from './components/ui/Button.jsx';
import { Banner } from './components/ui/Banner.jsx';
import { Card } from './components/ui/Card.jsx';
import DesignPreview from './dev/DesignPreview.jsx';

function useHash() {
  const [hash, setHash] = useState(() => window.location.hash);
  useEffect(() => {
    const on = () => setHash(window.location.hash);
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  return hash;
}

// Shell: verifies the client <-> server connection. Real screens arrive in Phase 4.
export default function App() {
  const hash = useHash();
  const [health, setHealth] = useState({ state: 'loading' });
  const [dark, setDark] = useState(() => document.documentElement.classList.contains('dark'));

  useEffect(() => {
    const ctrl = new AbortController();
    getHealth({ signal: ctrl.signal })
      .then((data) => setHealth({ state: 'ok', data }))
      .catch((err) => {
        if (err.name !== 'AbortError') setHealth({ state: 'error', message: err.message });
      });
    return () => ctrl.abort();
  }, []);

  function toggleTheme() {
    const next = !dark;
    setDark(next);
    document.documentElement.classList.toggle('dark', next);
    localStorage.setItem('briefready:theme', next ? 'dark' : 'light');
  }

  return (
    <div className="min-h-screen">
      <header className="border-b border-border bg-bg-subtle">
        <div className="mx-auto flex h-12 max-w-5xl items-center justify-between px-6">
          <a href="#" className="flex items-center gap-2 text-sm font-semibold tracking-tight">
            <img src="/favicon.svg" alt="" className="h-5 w-5" />
            BriefReady
          </a>
          <div className="flex items-center gap-1">
            <IconButton icon={Palette} label="Design system" size="sm" onClick={() => (window.location.hash = '#design')} />
            <IconButton icon={dark ? Sun : Moon} label="Toggle theme" size="sm" onClick={toggleTheme} />
          </div>
        </div>
      </header>

      {hash === '#design' ? (
        <DesignPreview />
      ) : (
        <main className="mx-auto max-w-5xl px-6 py-16">
          <h1 className="text-xl font-semibold tracking-tight">Turn unclear requests into crystal-clear project briefs.</h1>
          <p className="mt-1 max-w-xl text-fg-muted">Foundation build. This page checks that the client can reach the API.</p>

          <Card className="mt-8 max-w-md p-4">
            {health.state === 'loading' && (
              <div className="flex items-center gap-2 text-fg-muted">
                <Loader2 size={16} className="animate-spin" /> Connecting to API…
              </div>
            )}
            {health.state === 'error' && <Banner tone="error">{health.message}</Banner>}
            {health.state === 'ok' && (
              <div className="space-y-2">
                <div className="flex items-center gap-2 text-confirmed">
                  <CheckCircle2 size={16} /> API connected
                </div>
                {health.data.mode === 'development' ? (
                  <Banner tone="sample" title="Development mode">
                    No Gemini API key configured. Any analysis will be clearly labelled sample data.
                  </Banner>
                ) : (
                  <div className="text-fg-muted">
                    Live AI: {health.data.provider} · <span className="font-mono text-sm">{health.data.model}</span>
                  </div>
                )}
              </div>
            )}
          </Card>
        </main>
      )}
    </div>
  );
}
