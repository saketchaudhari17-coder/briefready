// Builds a standalone, deployable copy of the BriefReady AI engine in ../dist/briefready-engine/.
// Usage (from server/): node scripts/package-engine.js
// Never copies .env: the package contains no secrets.
import { cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';

const root = new URL('../', import.meta.url);
const out = new URL('../../dist/briefready-engine/', import.meta.url);

await rm(out, { recursive: true, force: true });
await mkdir(out, { recursive: true });

await cp(new URL('src/', root), new URL('src/', out), { recursive: true });
await cp(new URL('.env.example', root), new URL('.env.example', out));
await cp(new URL('public/', root), new URL('public/', out), { recursive: true });
await cp(new URL('scripts/list-models.js', root), new URL('scripts/list-models.js', out));
await cp(new URL('scripts/try-analysis.js', root), new URL('scripts/try-analysis.js', out));
await cp(new URL('test/fixtures/requests/', root), new URL('examples/requests/', out), { recursive: true });
await cp(new URL('scripts/engine-package/', root), out, { recursive: true });

const pkg = JSON.parse(await readFile(new URL('package.json', root), 'utf8'));
await writeFile(
  new URL('package.json', out),
  JSON.stringify(
    {
      name: 'briefready-engine',
      version: pkg.version,
      private: true,
      description: 'BriefReady AI engine: evidence-backed requirement analysis API',
      type: 'module',
      main: 'src/index.js',
      engines: pkg.engines,
      scripts: {
        start: 'node --env-file-if-exists=.env src/index.js',
        dev: 'node --watch --env-file-if-exists=.env src/index.js',
        models: 'node --env-file-if-exists=.env scripts/list-models.js',
        try: 'node --env-file-if-exists=.env scripts/try-analysis.js',
        local: 'node --env-file-if-exists=.env bridge/local.js',
      },
      dependencies: pkg.dependencies,
    },
    null,
    2,
  ) + '\n',
);
await writeFile(new URL('.gitignore', out), 'node_modules/\n.env\n.env.*\n!.env.example\n');
console.log(`Engine packaged in ${out.pathname}`);
