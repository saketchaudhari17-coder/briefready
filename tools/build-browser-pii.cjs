// Builds site/pii-browser.js from server/src/ai/pii.js so the "Review what is sent to the AI" preview
// masks exactly what the server masks. Run: node tools/build-browser-pii.cjs (a test checks it is current).
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const src = fs.readFileSync(path.join(root, 'server/src/ai/pii.js'), 'utf8');
const body = src.replace(/^export /gm, '');
const out = `// GENERATED from server/src/ai/pii.js by tools/build-browser-pii.cjs. Do not edit by hand.
(function () {
  'use strict';
${body.split('\n').map((l) => (l ? '  ' + l : l)).join('\n')}
  window.BRPii = { findPii, maskText, describeMasked };
})();
`;
fs.writeFileSync(path.join(root, 'site/pii-browser.js'), out);
console.log('wrote site/pii-browser.js');
