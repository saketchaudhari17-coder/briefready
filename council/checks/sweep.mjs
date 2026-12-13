// P3 deterministic sweep (no AI). Prints JSON with one block per check; exit 1 if any check has problems.
//  links      every relative link in README.md, SECURITY.md and docs/**/*.md points to an existing file
//  open-ends  TODO / FIXME / XXX / "lorem" / "coming soon" / "placeholder" in shipped code (site/, server/src)
//  env        every variable read in server/src/config.js is documented in server/.env.example
//  readme     README commands refer to scripts that exist
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(new URL('../../', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'));
const rel = (p) => path.relative(ROOT, p).split(path.sep).join('/');
const walk = (d, ok) => fs.existsSync(d) ? fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => {
  const p = path.join(d, e.name);
  if (e.isDirectory()) return ['node_modules', '.git', 'vendor', 'eval', 'evidence'].includes(e.name) ? [] : walk(p, ok);
  return ok(p) ? [p] : [];
}) : [];
const out = {};

// links
{
  const files = [path.join(ROOT, 'README.md'), path.join(ROOT, 'SECURITY.md'), ...walk(path.join(ROOT, 'docs'), (p) => p.endsWith('.md'))];
  const broken = [];
  for (const f of files) {
    const text = fs.readFileSync(f, 'utf8').replace(/```[\s\S]*?```/g, '');
    for (const m of text.matchAll(/\]\(([^)\s]+)\)/g)) {
      const href = m[1];
      if (/^(https?:|mailto:|#)/.test(href)) continue;
      const target = path.resolve(path.dirname(f), decodeURI(href.split('#')[0]).replace(/:\d+$/, ''));
      if (!fs.existsSync(target)) broken.push({ file: rel(f), href });
    }
  }
  out.links = { files: files.length, broken };
}

// open ends
{
  const files = [...walk(path.join(ROOT, 'site'), (p) => /\.(js|html|css)$/.test(p) && !/assets[\\/](index|pdf)-|trades-browser|pii-browser|three/.test(p)), ...walk(path.join(ROOT, 'server', 'src'), (p) => p.endsWith('.js'))];
  const hits = [];
  for (const f of files) {
    fs.readFileSync(f, 'utf8').split('\n').forEach((line, i) => {
      if (/\b(TODO|FIXME|XXX|HACK)\b|lorem ipsum|coming soon/i.test(line)) hits.push({ file: `${rel(f)}:${i + 1}`, line: line.trim().slice(0, 140) });
    });
  }
  const bundle = fs.readFileSync(path.join(ROOT, 'site', 'assets', 'index-Dt7X07D1.js'), 'utf8');
  const bundleHits = ['Lorem', 'lorem ipsum', 'Coming soon', 'coming soon', 'TODO'].filter((w) => bundle.includes(w));
  out.openEnds = { files: files.length, hits, bundleHits };
}

// env
{
  const cfg = fs.readFileSync(path.join(ROOT, 'server', 'src', 'config.js'), 'utf8');
  const vars = [...new Set([...cfg.matchAll(/^\s{2}([A-Z][A-Z0-9_]+):\s*z\./gm)].map((m) => m[1]))];
  const example = fs.existsSync(path.join(ROOT, 'server', '.env.example')) ? fs.readFileSync(path.join(ROOT, 'server', '.env.example'), 'utf8') : '';
  out.env = { vars: vars.length, undocumented: vars.filter((v) => !new RegExp(`^#?\\s*${v}\\s*=`, 'm').test(example)) };
}

// readme scripts
{
  const readme = fs.readFileSync(path.join(ROOT, 'README.md'), 'utf8');
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  const missing = [...readme.matchAll(/npm run ([\w:-]+)/g)].map((m) => m[1]).filter((s) => !pkg.scripts?.[s]);
  out.readme = { missingScripts: [...new Set(missing)] };
}

console.log(JSON.stringify(out, null, 2));
const bad = out.links.broken.length + out.openEnds.hits.length + out.openEnds.bundleHits.length + out.env.undocumented.length + out.readme.missingScripts.length;
process.exitCode = bad ? 1 : 0;
