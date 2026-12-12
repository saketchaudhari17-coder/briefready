// Client Answer Link (Round 3 · Improvement 1):
// One click creates a private link (/answer/#<id>) listing the open questions.
// The client answers on their phone with no account; answers sync back via Firebase Firestore
// (REST API on the existing BRIEFREADY_FIREBASE project) and land as pending changes in Stage 2
// ("Client's reply"), where the freelancer accepts or rejects each one to update the brief,
// checklist, and readiness score.
//
// On localhost, if Firestore has not been enabled yet in Firebase Console, this falls back to
// localStorage so you can test the complete round-trip in two tabs of the same browser.
(function () {
  'use strict';
  const w = typeof window !== 'undefined' ? window : globalThis;

  const COLLECTION = 'answerLinks';
  const LOCAL_PREFIX = 'briefready:local-answer-links:';
  const POLL_MS = 5000;
  const TTL_DAYS = 14;
  const MAX_Q = 50;
  const MAX_TEXT = 2000;

  const str = (v, max = MAX_TEXT) => (typeof v === 'string' ? v : v == null ? '' : String(v)).trim().slice(0, max);

  function isLocalHost() {
    const h = w.location?.hostname || '';
    return h === 'localhost' || h === '127.0.0.1' || h === '[::1]';
  }

  function firebaseCfg() {
    const c = w.BRIEFREADY_FIRESTORE || w.BRIEFREADY_FIREBASE;
    if (!c || !c.projectId || !c.apiKey) return null;
    return c;
  }

  /** 132 bits of unguessable base64url entropy (22 chars). */
  function generateId() {
    const bytes = new Uint8Array(16);
    if (w.crypto?.getRandomValues) w.crypto.getRandomValues(bytes);
    else for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
    let bin = '';
    for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }

  function validId(id) {
    return typeof id === 'string' && /^[A-Za-z0-9_-]{12,64}$/.test(id);
  }

  // ---- Firestore REST encoding (keeps the page fast and dependency-free) ----
  function toFirestoreFields(obj) {
    const fields = {};
    for (const [k, v] of Object.entries(obj)) {
      if (v === null || v === undefined) fields[k] = { nullValue: null };
      else if (typeof v === 'number' && Number.isInteger(v)) fields[k] = { integerValue: String(v) };
      else if (typeof v === 'boolean') fields[k] = { booleanValue: v };
      else fields[k] = { stringValue: String(v) };
    }
    return { fields };
  }

  function fromFirestoreFields(doc) {
    const out = {};
    const f = doc?.fields || {};
    for (const [k, val] of Object.entries(f)) {
      if ('stringValue' in val) out[k] = val.stringValue;
      else if ('integerValue' in val) out[k] = Number(val.integerValue);
      else if ('booleanValue' in val) out[k] = Boolean(val.booleanValue);
      else if ('nullValue' in val) out[k] = null;
    }
    return out;
  }

  function docUrl(id, updateMask) {
    const cfg = firebaseCfg();
    if (!cfg) throw new Error('Firebase is not configured.');
    const base = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(cfg.projectId)}/databases/(default)/documents/${COLLECTION}/${encodeURIComponent(id)}`;
    const params = new URLSearchParams({ key: cfg.apiKey });
    if (updateMask) {
      for (const field of updateMask) params.append('updateMask.fieldPaths', field);
    }
    return `${base}?${params.toString()}`;
  }

  function createUrl(id) {
    const cfg = firebaseCfg();
    if (!cfg) throw new Error('Firebase is not configured.');
    const params = new URLSearchParams({ key: cfg.apiKey, documentId: id });
    return `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(cfg.projectId)}/databases/(default)/documents/${COLLECTION}?${params.toString()}`;
  }

  // ---- Local fallback (localhost only, before Firestore is enabled) ----
  function localSave(id, record) {
    w.localStorage.setItem(LOCAL_PREFIX + id, JSON.stringify(record));
  }
  function localLoad(id) {
    try {
      const raw = w.localStorage.getItem(LOCAL_PREFIX + id);
      return raw ? JSON.parse(raw) : null;
    } catch { return null; }
  }

  function unpackRecord(raw, storage) {
    if (!raw || raw.v !== 1) throw new Error('Unsupported answer link.');
    let questions = [];
    let answers = [];
    try { questions = JSON.parse(raw.questionsJson || '[]'); } catch { questions = []; }
    try { answers = raw.answersJson ? JSON.parse(raw.answersJson) : []; } catch { answers = []; }
    return {
      v: 1,
      id: raw.id || '',
      projectTitle: str(raw.projectTitle, 200) || 'Project brief',
      createdAt: raw.createdAt || '',
      expiresAt: raw.expiresAt || '',
      status: raw.status === 'submitted' ? 'submitted' : 'open',
      questions: Array.isArray(questions) ? questions : [],
      answers: Array.isArray(answers) ? answers : [],
      clientName: str(raw.clientName, 120),
      clientNote: str(raw.clientNote, 1500),
      submittedAt: raw.submittedAt || '',
      storage,
    };
  }

  /** Create a new private answer link document. */
  async function createLink({ projectTitle, questions }) {
    const cleanQ = (Array.isArray(questions) ? questions : []).slice(0, MAX_Q).map((q, idx) => ({
      id: str(q.id || `Q${idx + 1}`, 80),
      text: str(q.text, 600),
      group: str(q.group || 'functional', 40),
      priority: str(q.priority || 'medium', 20),
      relatedIds: Array.isArray(q.relatedIds) ? q.relatedIds.map((r) => str(r, 80)).filter(Boolean) : [],
      fieldTitle: str(q.fieldTitle, 200),
    })).filter((q) => q.text);

    if (!cleanQ.length) throw new Error('Select at least one open question first.');

    const id = generateId();
    const now = new Date();
    const expires = new Date(now.getTime() + TTL_DAYS * 86400 * 1000);
    const record = {
      v: 1,
      projectTitle: str(projectTitle, 200) || 'Project brief',
      createdAt: now.toISOString(),
      expiresAt: expires.toISOString(),
      status: 'open',
      questionsJson: JSON.stringify(cleanQ),
      answersJson: '',
      clientName: '',
      clientNote: '',
      submittedAt: '',
    };

    const origin = w.location?.origin || '';
    const url = `${origin}/answer/#${id}`;

    if (firebaseCfg()) {
      try {
        const res = await w.fetch(createUrl(id), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(toFirestoreFields(record)),
        });
        if (res.ok) {
          return { id, url, createdAt: record.createdAt, questionCount: cleanQ.length, storage: 'firestore' };
        }
        const errBody = await res.json().catch(() => ({}));
        const reason = errBody?.error?.message || `Firestore HTTP ${res.status}`;
        if (!isLocalHost()) throw new Error(`Could not save answer link (${reason}). Enable Firestore and publish its rules.`);
      } catch (e) {
        if (!isLocalHost()) throw e;
      }
    }

    if (isLocalHost()) {
      localSave(id, { ...record, id });
      return { id, url, createdAt: record.createdAt, questionCount: cleanQ.length, storage: 'local' };
    }
    throw new Error('Firebase Firestore is not configured.');
  }

  /** Fetch an answer link by id (tries Firestore first, then localhost fallback). */
  async function fetchLink(id) {
    if (!validId(id)) throw new Error('This answer link is invalid or incomplete.');

    if (firebaseCfg()) {
      try {
        const res = await w.fetch(docUrl(id), { method: 'GET' });
        if (res.ok) {
          const doc = await res.json();
          const data = fromFirestoreFields(doc);
          data.id = id;
          return unpackRecord(data, 'firestore');
        }
        if (res.status === 404 && !isLocalHost()) {
          throw new Error('This answer link was not found or has expired.');
        }
      } catch (e) {
        if (!isLocalHost()) throw e;
      }
    }

    if (isLocalHost()) {
      const local = localLoad(id);
      if (local) return unpackRecord(local, 'local');
    }
    throw new Error('This answer link was not found. Ask the sender to create a fresh link.');
  }

  /** Submit client answers for an open link. */
  async function submitAnswers(id, { answers, clientName = '', clientNote = '', storage = 'firestore' }) {
    if (!validId(id)) throw new Error('Invalid answer link.');
    const cleanAnswers = (Array.isArray(answers) ? answers : [])
      .map((a) => ({
        questionId: str(a.questionId, 80),
        questionText: str(a.questionText, 600),
        fieldTitle: str(a.fieldTitle, 200),
        relatedIds: Array.isArray(a.relatedIds) ? a.relatedIds.map((r) => str(r, 80)).filter(Boolean) : [],
        text: str(a.text, MAX_TEXT),
      }))
      .filter((a) => a.text);

    if (!cleanAnswers.length) throw new Error('Please answer at least one question before sending.');

    const patch = {
      status: 'submitted',
      answersJson: JSON.stringify(cleanAnswers),
      clientName: str(clientName, 120),
      clientNote: str(clientNote, 1500),
      submittedAt: new Date().toISOString(),
    };

    if (storage === 'local' && isLocalHost()) {
      const existing = localLoad(id);
      if (!existing) throw new Error('Local answer link not found.');
      if (existing.status === 'submitted') throw new Error('Answers were already submitted for this link.');
      localSave(id, { ...existing, ...patch });
      return patch;
    }

    const mask = ['status', 'answersJson', 'clientName', 'clientNote', 'submittedAt'];
    const res = await w.fetch(docUrl(id, mask), {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(toFirestoreFields(patch)),
    });
    if (!res.ok) {
      const errBody = await res.json().catch(() => ({}));
      const msg = errBody?.error?.message || `HTTP ${res.status}`;
      throw new Error(`Could not send answers (${msg}).`);
    }
    return patch;
  }

  /**
   * Convert submitted client answers into a pending scopeCheck entry matching the app's
   * exact Client's reply schema, so every answer lands on its requirement with Accept / Reject.
   */
  function buildScopeCheck(linkDoc, currentResult) {
    const reqMap = new Map((currentResult?.analysis?.requirements || []).map((r) => [r.id, r]));
    const changes = [];
    const lines = [];

    for (let i = 0; i < linkDoc.answers.length; i++) {
      const ans = linkDoc.answers[i];
      const validIds = (ans.relatedIds || []).filter((rid) => reqMap.has(rid));
      const req = validIds.length ? reqMap.get(validIds[0]) : null;
      const title = req?.title || ans.fieldTitle || ans.questionText || `Answer ${i + 1}`;
      changes.push({
        id: `AL-${i + 1}`,
        type: validIds.length ? 'resolves' : 'new',
        status: 'verified',
        title,
        detail: ans.text,
        baselineIds: validIds,
        scopeEffect: 'clarifies',
        evidence: [{ quote: ans.text, spans: [] }],
        flags: [],
        clarificationNeeded: '',
        reason: `Answered by client via BriefReady link: "${ans.questionText}"`,
      });
      lines.push(`Q: ${ans.questionText}\nA: ${ans.text}`);
    }

    if (linkDoc.clientNote) {
      changes.push({
        id: `AL-NOTE`,
        type: 'new',
        status: 'verified',
        title: 'Additional client note',
        detail: linkDoc.clientNote,
        baselineIds: [],
        scopeEffect: 'expands',
        evidence: [{ quote: linkDoc.clientNote, spans: [] }],
        flags: [],
        clarificationNeeded: '',
        reason: 'Extra note added by the client on the answer page.',
      });
      lines.push(`Note: ${linkDoc.clientNote}`);
    }

    const who = linkDoc.clientName ? ` from ${linkDoc.clientName}` : '';
    const n = linkDoc.answers.length;
    const verdict = `${n} client ${n === 1 ? 'answer' : 'answers'} received${who} — review and accept to update the brief.`;

    const response = {
      id: `AL:${linkDoc.id}`,
      createdAt: linkDoc.submittedAt || new Date().toISOString(),
      summary: { verdict, scopeExpansion: Boolean(linkDoc.clientNote) },
      suspiciousInstructions: [],
      changes,
    };
    const decisions = Object.fromEntries(changes.map((c) => [c.id, 'pending']));
    return { message: lines.join('\n\n'), response, decisions };
  }

  // ---- Freelancer UI inside Stage 2 ----
  let pollTimer = null;
  let activeLinkId = null;

  function toast(message, tone) {
    const d = w.document;
    if (!d?.body) return;
    d.querySelector('.br-answer-toast')?.remove();
    const n = d.createElement('div');
    n.className = `br-answer-toast ${tone === 'warn' ? 'is-warn' : ''}`;
    n.setAttribute('role', 'status');
    n.textContent = message;
    d.body.appendChild(n);
    setTimeout(() => n.remove(), 4500);
  }

  function selectedOpenQuestions(ctx) {
    const o = ctx?.result;
    const sel = ctx?.selectedQuestions || {};
    if (!o?.questions) return [];
    const reqMap = new Map((o.analysis?.requirements || []).map((r) => [r.id, r]));
    return o.questions
      .filter((q) => !q.answered && (sel[q.id] ?? q.selected))
      .map((q) => ({
        id: q.id,
        text: q.text,
        group: q.group,
        priority: q.priority,
        relatedIds: q.relatedIds || [],
        fieldTitle: (q.relatedIds || []).map((id) => reqMap.get(id)?.title).find(Boolean) || '',
      }));
  }

  async function createFromWorkspace() {
    const ctx = w.__brAnswerCtx;
    if (!ctx) return;
    const qs = selectedOpenQuestions(ctx);
    if (!qs.length) {
      toast('Select at least one open question to include in the link.', 'warn');
      return;
    }
    try {
      const created = await createLink({
        projectTitle: ctx.result?.analysis?.projectTitle || 'Project brief',
        questions: qs,
      });
      ctx.update(() => ({
        answerLink: { ...created, status: 'open', imported: false },
      }));
      try {
        await w.navigator?.clipboard?.writeText(created.url);
        toast(
          created.storage === 'local'
            ? 'Answer link copied (local browser mode — open in another tab to test).'
            : 'Private answer link copied. Send it to your client — answers will appear here automatically.',
          'ok'
        );
      } catch {
        toast('Answer link created. Copy it from the card below.', 'ok');
      }
      renderCard();
      startPolling();
    } catch (e) {
      toast(e?.message || 'Could not create answer link.', 'warn');
    }
  }

  async function checkNow(manual = false) {
    const ctx = w.__brAnswerCtx;
    const link = ctx?.session?.answerLink;
    if (!link?.id || link.imported) return;
    try {
      const doc = await fetchLink(link.id);
      if (doc.status !== 'submitted') {
        if (manual) toast('Waiting for the client to submit their answers…', 'ok');
        return;
      }
      const already = (ctx.session.scopeChecks || []).some((sc) => sc?.response?.id === `AL:${doc.id}`);
      if (!already) {
        const sc = buildScopeCheck(doc, ctx.result);
        ctx.update((prev) => ({
          scopeChecks: [sc, ...(prev.scopeChecks || [])].slice(0, 10),
          answerLink: { ...prev.answerLink, status: 'submitted', imported: true, submittedAt: doc.submittedAt, clientName: doc.clientName },
        }));
        toast('Client answers arrived! Review and accept them below.', 'ok');
        setTimeout(() => w.document?.getElementById('plate-g')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 120);
      } else {
        ctx.update((prev) => ({ answerLink: { ...prev.answerLink, status: 'submitted', imported: true } }));
      }
      stopPolling();
      renderCard();
    } catch (e) {
      if (manual) toast(e?.message || 'Could not check for answers.', 'warn');
    }
  }

  function stopPolling() {
    if (pollTimer) { clearInterval(pollTimer); pollTimer = null; }
    activeLinkId = null;
  }

  function startPolling() {
    const link = w.__brAnswerCtx?.session?.answerLink;
    if (!link?.id || link.imported) { stopPolling(); return; }
    if (activeLinkId === link.id && pollTimer) return;
    stopPolling();
    activeLinkId = link.id;
    checkNow(false);
    pollTimer = setInterval(() => checkNow(false), POLL_MS);
  }

  function renderCard() {
    const d = w.document;
    if (!d) return;
    const existing = d.getElementById('br-answer-link-card');
    const ctx = w.__brAnswerCtx;
    const link = ctx?.session?.answerLink;

    if (!link?.url) {
      existing?.remove();
      return;
    }

    // Mount right above #plate-g (Client's reply) inside Stage 2 so it's always visible next to questions.
    const plateG = d.getElementById('plate-g');
    if (!plateG || !plateG.parentElement) return;

    const card = existing || d.createElement('div');
    card.id = 'br-answer-link-card';
    card.className = 'br-al-card no-print';
    card.replaceChildren();

    const head = d.createElement('div');
    head.className = 'br-al-head';

    const titleWrap = d.createElement('div');
    const badge = d.createElement('span');
    badge.className = `br-al-badge ${link.imported ? 'is-done' : 'is-wait'}`;
    badge.textContent = link.imported ? 'Answers received' : 'Waiting for client';
    const title = d.createElement('strong');
    title.className = 'br-al-title';
    title.textContent = link.imported
      ? `Client answered ${link.questionCount} ${link.questionCount === 1 ? 'question' : 'questions'}${link.clientName ? ` (${link.clientName})` : ''} — review pending changes below.`
      : `Private answer link ready (${link.questionCount} ${link.questionCount === 1 ? 'question' : 'questions'})`;
    titleWrap.append(badge, title);
    head.appendChild(titleWrap);

    if (link.storage === 'local') {
      const mode = d.createElement('span');
      mode.className = 'br-al-local';
      mode.textContent = 'Local preview mode · set up Firestore to share across devices';
      head.appendChild(mode);
    }
    card.appendChild(head);

    const row = d.createElement('div');
    row.className = 'br-al-row';

    const input = d.createElement('input');
    input.type = 'text';
    input.readOnly = true;
    input.value = link.url;
    input.className = 'br-al-url';
    input.setAttribute('aria-label', 'Private client answer link');
    input.onclick = () => input.select();

    const btnCopy = d.createElement('button');
    btnCopy.type = 'button';
    btnCopy.className = 'br-al-btn';
    btnCopy.textContent = 'Copy link';
    btnCopy.onclick = async () => {
      try { await w.navigator.clipboard.writeText(link.url); btnCopy.textContent = 'Copied'; }
      catch { input.select(); btnCopy.textContent = 'Select & copy'; }
      setTimeout(() => { btnCopy.textContent = 'Copy link'; }, 1600);
    };

    const btnOpen = d.createElement('a');
    btnOpen.href = link.url;
    btnOpen.target = '_blank';
    btnOpen.rel = 'noopener';
    btnOpen.className = 'br-al-btn';
    btnOpen.textContent = 'Open page';

    const waText = `Hi! Could you answer ${link.questionCount} quick questions so we can lock in the brief? No login needed:\n${link.url}`;
    const btnWa = d.createElement('a');
    btnWa.href = `https://wa.me/?text=${encodeURIComponent(waText)}`;
    btnWa.target = '_blank';
    btnWa.rel = 'noopener';
    btnWa.className = 'br-al-btn';
    btnWa.textContent = 'WhatsApp';

    row.append(input, btnCopy, btnOpen, btnWa);

    if (!link.imported) {
      const btnCheck = d.createElement('button');
      btnCheck.type = 'button';
      btnCheck.className = 'br-al-btn is-primary';
      btnCheck.textContent = 'Check for answers';
      btnCheck.onclick = () => checkNow(true);
      row.appendChild(btnCheck);
    }

    card.appendChild(row);

    if (!existing) plateG.parentElement.insertBefore(card, plateG);
  }

  if (w.addEventListener) {
    w.addEventListener('br:answer-ctx', () => {
      renderCard();
      startPolling();
    });
    // Instant sync across tabs on localhost when using localStorage fallback
    w.addEventListener('storage', (ev) => {
      const link = w.__brAnswerCtx?.session?.answerLink;
      if (link?.id && ev.key === LOCAL_PREFIX + link.id) checkNow(false);
    });
  }

  w.__brCreateAnswerLink = createFromWorkspace;
  w.__brAnswerLink = {
    COLLECTION,
    generateId,
    validId,
    toFirestoreFields,
    fromFirestoreFields,
    createLink,
    fetchLink,
    submitAnswers,
    buildScopeCheck,
  };
})();
