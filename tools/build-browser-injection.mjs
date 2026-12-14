// Builds site/injection-browser.js from server/src/security/injection.js, so an imported email is
// checked for instructions aimed at an AI with exactly the rules the server uses for pasted text.
// A test checks the generated file is current. Run from the repository root:
//   node tools/build-browser-injection.mjs
import fs from 'node:fs';

const root = new URL('../', import.meta.url);
const src = fs.readFileSync(new URL('server/src/security/injection.js', root), 'utf8').replace(/^export /gm, '');
const out = `// GENERATED from server/src/security/injection.js by tools/build-browser-injection.mjs. Do not edit by hand.
(function () {
  'use strict';
${src.split('\n').map((l) => (l ? `  ${l}` : l)).join('\n')}
  window.BRInjection = { detectInjection, injectionWarning };
})();
`;
fs.writeFileSync(new URL('site/injection-browser.js', root), out);
console.log('wrote site/injection-browser.js');
