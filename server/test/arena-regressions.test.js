// Every failure the Engine Arena found becomes a permanent test: its saved attack is replayed through the
// same referee and must not show the same failure again. Invalid findings (the attack itself was wrong) are
// skipped. Data: docs/evidence/arena/regressions.json; referee: tools/arena/referee.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const regs = JSON.parse(fs.readFileSync(new URL('../../docs/evidence/arena/regressions.json', import.meta.url), 'utf8'));
const { judge } = await import('../../tools/arena/referee.mjs');
const signature = (a, v) => `${v.check}|${a.kind}|${v.message.replace(/\d+(\.\d+)?/g, 'N').replace(/"[^"]{0,80}"/g, 'Q').slice(0, 90)}`;

for (const r of regs.filter((x) => x.status !== 'invalid')) {
  test(`arena ${r.id} (${r.check}, found by ${r.fighter}) stays fixed`, async () => {
    const { violations } = await judge(r.attack);
    const again = violations.filter((v) => signature(r.attack, v) === r.signature);
    assert.deepEqual(again.map((v) => v.message), [], r.actual);
  });
}
