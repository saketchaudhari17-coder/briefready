// Firestore Security Rules tests for answer links, run on the Firebase emulator:
//   cd tests/firestore && npm test
// Every allow and every deny in firestore.rules has a case here.
import { test, before, after, beforeEach } from 'node:test';
import { readFileSync } from 'node:fs';
import { createHash, randomBytes } from 'node:crypto';
import { initializeTestEnvironment, assertSucceeds, assertFails } from '@firebase/rules-unit-testing';
import { doc, setDoc, getDoc, getDocs, updateDoc, deleteDoc, collection, query, where, serverTimestamp, Timestamp } from 'firebase/firestore';

let env;
const ID = 'AbCdEfGhIjKlMnOpQrStUv'; // 22 chars
const REVOKE_KEY = randomBytes(32).toString('base64url');
const REVOKE_HASH = createHash('sha256').update(REVOKE_KEY).digest('hex');
const days = (n) => Timestamp.fromMillis(Date.now() + n * 86400_000);

before(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-briefready',
    firestore: { rules: readFileSync(new URL('../../firestore.rules', import.meta.url), 'utf8'), host: '127.0.0.1', port: 8089 },
  });
});
after(async () => env?.cleanup());
beforeEach(async () => env.clearFirestore());

const db = () => env.unauthenticatedContext().firestore();
const ref = (id = ID) => doc(db(), 'answerLinks', id);
function fresh(over = {}) {
  return {
    v: 2,
    projectTitle: 'Bakery site',
    createdAt: serverTimestamp(),
    expiresAt: days(14),
    status: 'open',
    questionsJson: JSON.stringify([{ id: 'Q1', text: 'Which date?' }]),
    answersJson: '',
    clientName: '',
    clientNote: '',
    submittedAt: null,
    revoked: false,
    revokeHash: REVOKE_HASH,
    ...over,
  };
}
/** Seed a document directly (bypassing rules), e.g. an expired or legacy one. */
async function seed(data, id = ID) {
  await env.withSecurityRulesDisabled(async (ctx) => setDoc(doc(ctx.firestore(), 'answerLinks', id), data));
}
const stored = (over = {}) => ({ ...fresh(), createdAt: Timestamp.now(), ...over });
const answer = (over = {}) => ({ status: 'submitted', answersJson: JSON.stringify([{ questionId: 'Q1', text: '20 March' }]), clientName: 'Asha', clientNote: '', submittedAt: serverTimestamp(), ...over });

// ---- create -------------------------------------------------------------------------------------
test('create: a well-formed link is allowed', async () => {
  await assertSucceeds(setDoc(ref(), fresh()));
});

test('create: every malformed variant is denied', async () => {
  const bad = {
    extraField: fresh({ ownerEmail: 'x@y.z' }),
    missingField: (() => { const d = fresh(); delete d.revokeHash; return d; })(),
    clientCreatedAt: fresh({ createdAt: Timestamp.now() }),
    expiryTooFar: fresh({ expiresAt: days(31) }),
    expiryPast: fresh({ expiresAt: days(-1) }),
    expiryNotTimestamp: fresh({ expiresAt: '2099-01-01' }),
    alreadySubmitted: fresh({ status: 'submitted' }),
    answersPrefilled: fresh({ answersJson: '[{"text":"x"}]' }),
    revokedAtStart: fresh({ revoked: true }),
    badRevokeHash: fresh({ revokeHash: 'not-a-hash' }),
    titleTooLong: fresh({ projectTitle: 'x'.repeat(201) }),
    questionsTooBig: fresh({ questionsJson: 'x'.repeat(60001) }),
    wrongVersion: fresh({ v: 3 }),
    submittedAtSet: fresh({ submittedAt: serverTimestamp() }),
    questionsNotString: fresh({ questionsJson: [{ id: 'Q1' }] }),
  };
  for (const [name, data] of Object.entries(bad)) await assertFails(setDoc(ref(), data), name);
  await assertFails(setDoc(ref('short'), fresh()), 'id too short');
  await assertFails(setDoc(ref('AbCdEfGhIjKlMnOpQrStUv1'), fresh()), 'id too long');
});

test('create: a second create on an existing ID is an update and is denied', async () => {
  await seed(stored());
  await assertFails(setDoc(ref(), fresh()));
});

// ---- read ---------------------------------------------------------------------------------------
test('read: get by exact ID while live is allowed', async () => {
  await seed(stored());
  await assertSucceeds(getDoc(ref()));
});

test('read: listing and queries are denied (no enumeration)', async () => {
  await seed(stored());
  await assertFails(getDocs(collection(db(), 'answerLinks')));
  await assertFails(getDocs(query(collection(db(), 'answerLinks'), where('status', '==', 'open'))));
});

test('read: expired and revoked links are denied even before TTL cleanup', async () => {
  await seed(stored({ expiresAt: days(-0.01) }));
  await assertFails(getDoc(ref()));
  await seed(stored({ revoked: true }));
  await assertFails(getDoc(ref()));
});

// ---- submit -------------------------------------------------------------------------------------
test('submit: answers once, at server time; a second submission is denied', async () => {
  await seed(stored());
  await assertSucceeds(updateDoc(ref(), answer()));
  await assertFails(updateDoc(ref(), answer({ clientName: 'Someone else' })));
});

test('submit: questions and other fields can never change', async () => {
  await seed(stored());
  const bad = {
    questions: answer({ questionsJson: '[{"id":"Q1","text":"Changed?"}]' }),
    title: answer({ projectTitle: 'Other' }),
    expiry: answer({ expiresAt: days(29) }),
    revoked: answer({ revoked: true }),
    clientTime: answer({ submittedAt: Timestamp.now() }),
    statusOther: answer({ status: 'open' }),
    noteTooLong: answer({ clientNote: 'x'.repeat(1501) }),
    nameTooLong: answer({ clientName: 'x'.repeat(121) }),
    emptyAnswers: answer({ answersJson: '' }),
    newField: answer({ ip: '1.2.3.4' }),
  };
  for (const [name, data] of Object.entries(bad)) await assertFails(updateDoc(ref(), data), name);
});

test('submit: expired or revoked links cannot be answered', async () => {
  await seed(stored({ expiresAt: days(-0.01) }));
  await assertFails(updateDoc(ref(), answer()));
  await seed(stored({ revoked: true }));
  await assertFails(updateDoc(ref(), answer()));
});

// ---- revoke -------------------------------------------------------------------------------------
test('revoke: with the right secret the link is turned off and can no longer be read', async () => {
  await seed(stored());
  await assertSucceeds(updateDoc(ref(), { revoked: true, revokeKey: REVOKE_KEY }));
  await assertFails(getDoc(ref()));
});

test('revoke: a wrong secret, extra changes, or un-revoking are denied', async () => {
  await seed(stored());
  await assertFails(updateDoc(ref(), { revoked: true, revokeKey: randomBytes(32).toString('base64url') }), 'wrong key');
  await assertFails(updateDoc(ref(), { revoked: true }), 'no key');
  await assertFails(updateDoc(ref(), { revoked: true, revokeKey: REVOKE_KEY, expiresAt: days(29) }), 'extra change');
  await seed(stored({ revoked: true }));
  await assertFails(updateDoc(ref(), { revoked: false, revokeKey: REVOKE_KEY }), 'un-revoke');
});

test('revoke: a submitted link can still be turned off by its sender', async () => {
  await seed(stored({ status: 'submitted', answersJson: '[]', submittedAt: Timestamp.now() }));
  await assertSucceeds(updateDoc(ref(), { revoked: true, revokeKey: REVOKE_KEY }));
});

// ---- delete and everything else -----------------------------------------------------------------
test('delete is denied for every client', async () => {
  await seed(stored());
  await assertFails(deleteDoc(ref()));
});

test('other collections are closed', async () => {
  await assertFails(setDoc(doc(db(), 'users', 'u1'), { a: 1 }));
  await assertFails(getDoc(doc(db(), 'users', 'u1')));
});

// ---- legacy (v1) documents ----------------------------------------------------------------------
test('legacy v1 links stay readable and answerable until the cutoff, and cannot be revoked by hash', async () => {
  const legacy = { v: 1, projectTitle: 'Old', createdAt: '2026-12-10T00:00:00.000Z', expiresAt: '2026-12-24T00:00:00.000Z', status: 'open', questionsJson: '[]', answersJson: '', clientName: '', clientNote: '', submittedAt: '' };
  await seed(legacy);
  const before = Date.now() < Date.UTC(2026, 11, 28);
  if (before) {
    await assertSucceeds(getDoc(ref()));
    await assertSucceeds(updateDoc(ref(), answer()));
  } else {
    await assertFails(getDoc(ref()));
  }
  await assertFails(updateDoc(ref(), { revoked: true, revokeKey: REVOKE_KEY }));
});
