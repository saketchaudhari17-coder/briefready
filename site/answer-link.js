// Client Answer Link (Round 3 · Improvement 1):
// One click creates an answer link (/answer/#<id>) listing the open questions. It is a bearer link:
// anyone who has it can open it, until it expires or the sender turns it off.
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
  // How long a new link stays open. The sender can choose 1-30 days (Firestore rules allow at most 30).
  const TTL_CHOICES = [1, 3, 7, 14, 30];
  const TTL_KEY = 'br-answer-ttl-days';
  const MAX_Q = 50;
  const MAX_TEXT = 2000;

  const str = (v, max = MAX_TEXT) => (typeof v === 'string' ? v : v == null ? '' : String(v)).trim().slice(0, max);

  function ttlDays() {
    let n = 14;
    try { n = Number(w.localStorage.getItem(TTL_KEY)) || 14; } catch { /* storage blocked */ }
    return TTL_CHOICES.includes(n) ? n : 14;
  }
  function setTtlDays(n) {
    try { w.localStorage.setItem(TTL_KEY, String(n)); } catch { /* storage blocked */ }
  }

  function isLocalHost() {
    const h = w.location?.hostname || '';
    return h === 'localhost' || h === '127.0.0.1' || h === '[::1]';
  }

  function firebaseCfg() {
    const c = w.BRIEFREADY_FIRESTORE || w.BRIEFREADY_FIREBASE;
    if (!c || !c.projectId || !c.apiKey) return null;
    return c;
  }

  const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
  function randomBytes(n) {
    if (!w.crypto?.getRandomValues) throw new Error('This browser cannot create secure links (no Web Crypto).');
    return w.crypto.getRandomValues(new Uint8Array(n));
  }
  /**
   * 22 characters from the URL-safe alphabet, each from 6 random bits (16 random bytes = 128 bits;
   * 64 symbols means no modulo bias). Never falls back to Math.random.
   */
  function generateId() {
    const bytes = randomBytes(17);
    let bits = 0;
    let acc = 0;
    let out = '';
    for (let i = 0; i < bytes.length && out.length < 22; i++) {
      acc = (acc << 8) | bytes[i];
      bits += 8;
      while (bits >= 6 && out.length < 22) {
        bits -= 6;
        out += B64[(acc >> bits) & 63];
      }
      acc &= (1 << bits) - 1;
    }
    return out;
  }

  function validId(id) {
    return typeof id === 'string' && /^[A-Za-z0-9_-]{22}$/.test(id);
  }

  async function sha256Hex(text) {
    const buf = await w.crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
    return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
  }

  // ---- Firestore REST encoding (keeps the page fast and dependency-free) ----
  function toFirestoreFields(obj) {
    const fields = {};
    for (const [k, v] of Object.entries(obj)) {
      if (v === null || v === undefined) fields[k] = { nullValue: null };
      else if (v instanceof Date) fields[k] = { timestampValue: v.toISOString() };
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
      else if ('timestampValue' in val) out[k] = val.timestampValue;
      else if ('nullValue' in val) out[k] = null;
    }
    return out;
  }

  function apiBase() {
    const cfg = firebaseCfg();
    if (!cfg) throw new Error('Firebase is not configured.');
    // cfg.host is only set for the local emulator in tests.
    return { cfg, root: `${cfg.host || 'https://firestore.googleapis.com'}/v1/projects/${encodeURIComponent(cfg.projectId)}/databases/(default)/documents` };
  }
  const docName = (cfg, id) => `projects/${cfg.projectId}/databases/(default)/documents/${COLLECTION}/${id}`;

  function docUrl(id, updateMask) {
    const { cfg, root } = apiBase();
    const params = new URLSearchParams({ key: cfg.apiKey });
    if (updateMask) for (const field of updateMask) params.append('updateMask.fieldPaths', field);
    return `${root}/${COLLECTION}/${encodeURIComponent(id)}?${params.toString()}`;
  }

  /** One atomic write with a server timestamp and a precondition (documents:commit). */
  async function commit(write) {
    const { cfg, root } = apiBase();
    const res = await w.fetch(`${root}:commit?${new URLSearchParams({ key: cfg.apiKey })}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      referrerPolicy: 'no-referrer',
      body: JSON.stringify({ writes: [write] }),
    });
    return res;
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
    if (!raw || (raw.v !== 1 && raw.v !== 2)) throw new Error('Unsupported answer link.');
    let questions = [];
    let answers = [];
    try { questions = JSON.parse(raw.questionsJson || '[]'); } catch { questions = []; }
    try { answers = raw.answersJson ? JSON.parse(raw.answersJson) : []; } catch { answers = []; }
    return {
      v: raw.v,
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

  /** Create a new answer link document. Returns the revoke secret, which only the sender keeps. */
  async function createLink({ projectTitle, questions, days = ttlDays() }) {
    const cleanQ = (Array.isArray(questions) ? questions : []).slice(0, MAX_Q).map((q, idx) => ({
      id: str(q.id || `Q${idx + 1}`, 80),
      text: str(q.text, 600),
      group: str(q.group || 'functional', 40),
      priority: str(q.priority || 'medium', 20),
      relatedIds: Array.isArray(q.relatedIds) ? q.relatedIds.map((r) => str(r, 80)).filter(Boolean) : [],
      fieldTitle: str(q.fieldTitle, 200),
      previousAnswer: str(q.previousAnswer, 600),
      isFollowUp: Boolean(q.isFollowUp),
    })).filter((q) => q.text);

    if (!cleanQ.length) throw new Error('Select at least one open question first.');

    const id = generateId();
    const lifetime = TTL_CHOICES.includes(Number(days)) ? Number(days) : 14;
    const now = new Date();
    const expires = new Date(now.getTime() + lifetime * 86400 * 1000);
    const revokeKey = [...randomBytes(32)].map((b) => B64[b & 63]).join('') + generateId();
    const record = {
      v: 2,
      projectTitle: str(projectTitle, 200) || 'Project brief',
      expiresAt: expires,
      status: 'open',
      questionsJson: JSON.stringify(cleanQ),
      answersJson: '',
      clientName: '',
      clientNote: '',
      submittedAt: null,
      revoked: false,
      revokeHash: await sha256Hex(revokeKey),
    };

    const origin = w.location?.origin || '';
    const url = `${origin}/answer/#${id}`;
    const out = { id, url, createdAt: now.toISOString(), expiresAt: expires.toISOString(), questionCount: cleanQ.length, revokeKey };

    if (firebaseCfg()) {
      try {
        const { cfg } = apiBase();
        const res = await commit({
          update: { name: docName(cfg, id), ...toFirestoreFields(record) },
          currentDocument: { exists: false },
          updateTransforms: [{ fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' }],
        });
        if (res.ok) return { ...out, storage: 'firestore' };
        if (!isLocalHost()) throw new Error(`Could not save the answer link (HTTP ${res.status}). Please try again.`);
      } catch (e) {
        if (!isLocalHost()) throw e;
      }
    }

    if (isLocalHost()) {
      localSave(id, { ...record, expiresAt: out.expiresAt, createdAt: out.createdAt, submittedAt: '', id });
      return { ...out, storage: 'local' };
    }
    throw new Error('Firebase Firestore is not configured.');
  }

  const GONE = 'This link has expired, was turned off by the sender, or does not exist. Ask the sender for a fresh link.';

  /** Fetch an answer link by id (tries Firestore first, then localhost fallback). */
  async function fetchLink(id) {
    if (!validId(id)) throw new Error('This answer link is invalid or incomplete.');

    if (firebaseCfg()) {
      try {
        const res = await w.fetch(docUrl(id), { method: 'GET', referrerPolicy: 'no-referrer', cache: 'no-store' });
        if (res.ok) {
          const doc = await res.json();
          const data = fromFirestoreFields(doc);
          data.id = id;
          return unpackRecord(data, 'firestore');
        }
        // Rules refuse expired and revoked links (403); a missing one is 404. Same message for both.
        if ((res.status === 403 || res.status === 404) && !isLocalHost()) throw new Error(GONE);
      } catch (e) {
        if (!isLocalHost()) throw e;
      }
    }

    if (isLocalHost()) {
      const local = localLoad(id);
      if (local && !local.revoked && Date.parse(local.expiresAt) > Date.now()) return unpackRecord(local, 'local');
    }
    throw new Error(GONE);
  }

  /** Submit client answers for an open link, once (Firestore rules refuse a second submission). */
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
    };

    if (storage === 'local' && isLocalHost()) {
      const existing = localLoad(id);
      if (!existing) throw new Error('Local answer link not found.');
      if (existing.status === 'submitted') throw new Error('Answers were already submitted for this link.');
      const done = { ...patch, submittedAt: new Date().toISOString() };
      localSave(id, { ...existing, ...done });
      return done;
    }

    const { cfg } = apiBase();
    const res = await commit({
      update: { name: docName(cfg, id), ...toFirestoreFields(patch) },
      updateMask: { fieldPaths: Object.keys(patch) },
      updateTransforms: [{ fieldPath: 'submittedAt', setToServerValue: 'REQUEST_TIME' }],
      currentDocument: { exists: true },
    });
    if (!res.ok) {
      throw new Error(res.status === 403
        ? 'These answers could not be sent: the link was already answered, has expired, or was turned off.'
        : `Could not send answers (HTTP ${res.status}). Please try again.`);
    }
    return { ...patch, submittedAt: new Date().toISOString() };
  }

  /** Turn a link off for good (needs the revoke secret kept by the sender). */
  async function revokeLink(id, revokeKey, storage = 'firestore') {
    if (!validId(id) || !revokeKey) throw new Error('This link cannot be turned off from here.');
    if (storage === 'local' && isLocalHost()) {
      const existing = localLoad(id);
      if (existing) localSave(id, { ...existing, revoked: true });
      return true;
    }
    const res = await w.fetch(docUrl(id, ['revoked', 'revokeKey']), {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      referrerPolicy: 'no-referrer',
      body: JSON.stringify(toFirestoreFields({ revoked: true, revokeKey })),
    });
    if (res.ok) return true;
    // 403: already off or expired, or a wrong secret. Check that the link really is gone.
    const still = res.status === 403 ? await w.fetch(docUrl(id), { method: 'GET', cache: 'no-store', referrerPolicy: 'no-referrer' }) : null;
    if (still && !still.ok) return true;
    throw new Error('Could not turn off the link. Please try again.');
  }

  const CATEGORY_LABELS = {
    timeline: 'Target timeline',
    budget: 'Budget',
    design: 'Design direction',
    content: 'Content and assets',
    technical: 'Technical setup',
    acceptance: 'Sign-off and revisions',
    deliverable: 'Deliverables',
    feature: 'Key features',
    page: 'Pages and structure',
    objective: 'Project goal',
    constraint: 'Constraints',
    client_responsibility: 'Client provides',
    developer_responsibility: 'Builder provides',
  };

  /**
   * Turn an unclear/missing requirement title (e.g. '“quickly” needs a definition') into a clean,
   * readable brief label (e.g. 'Target timeline') so Stage 4 reads clearly once answered.
   */
  function cleanBriefLabel(rawTitle, category) {
    const t = str(rawTitle, 200);
    const catLabel = CATEGORY_LABELS[String(category || '').toLowerCase()];
    const looksLikeProblem = /needs a definition|needs a clear meaning|needs clear|needs clarification|needs examples|is vague|vague|missing|unclear|to be confirmed|not stated|unspecified/i.test(t)
      || /^[“"'‘]/.test(t);
    if (!t || looksLikeProblem) {
      if (catLabel) return catLabel;
      const stripped = t
        .replace(/^(?:missing|unclear|vague)(?:\s+(?:decision|detail|term))?:\s*/i, '')
        .replace(/\s*(?:needs a definition|needs clarification|needs examples|is vague|is unclear)$/i, '')
        .replace(/^[“"'‘]+|[”"'’]+$/g, '')
        .trim();
      return stripped ? stripped.charAt(0).toUpperCase() + stripped.slice(1) : 'Confirmed detail';
    }
    return t;
  }

  /** Tidy whitespace/capitalisation of a client's answer without changing their meaning. */
  function formatBriefAnswer(rawAnswer) {
    const s = str(rawAnswer, MAX_TEXT).replace(/\s+/g, ' ');
    if (!s) return '';
    return /^[a-z]/.test(s) ? s.charAt(0).toUpperCase() + s.slice(1) : s;
  }

  /**
   * Convert submitted client answers into a pending scopeCheck entry matching the app's
   * exact Client's reply schema, so every answer lands on its requirement with Accept / Reject.
   */
  function buildScopeCheck(linkDoc, currentResult) {
    const reqMap = new Map((currentResult?.analysis?.requirements || []).map((r) => [r.id, r]));
    const changes = [];
    const lines = [];

    // Trust the link's own questions (written by the freelancer, immutable in firestore.rules), never the ids,
    // question text or field title the client sends back: a forged answer could otherwise confirm every point.
    const asked = Array.isArray(linkDoc.questions) ? new Map(linkDoc.questions.map((q) => [q.id, q])) : null;
    const QA = w.__brAnswerQuality;
    const judge = (text, cats, questionText) => {
      if (!QA) return { ok: false, unchecked: true, reason: 'The answer check did not load, so read this answer yourself before accepting it.' };
      return QA.assessAnswer(text, { categories: cats, questionText });
    };
    let n = 0;

    for (const ans of linkDoc.answers || []) {
      const q = asked ? asked.get(ans.questionId) : null;
      if (asked && !q) continue; // an answer to a question that was never asked
      const questionText = q ? q.text : ans.questionText;
      const ids = (q ? q.relatedIds : ans.relatedIds) || [];
      const validIds = ids.filter((rid) => reqMap.has(rid));
      const reqs = validIds.map((rid) => reqMap.get(rid));
      const req = reqs[0] || null;
      // Every point the question covers counts, and an unlinked question is judged by its wording.
      const cats = [...reqs.map((r) => r.category), ...(QA?.categoryHint(questionText) || [])];
      const cleanTitle = cleanBriefLabel(req?.title || q?.fieldTitle || ans.fieldTitle || questionText, req?.category);
      const formattedAns = formatBriefAnswer(ans.text);
      // A non-answer ("idk", "asdf", "ASAP" for a date) must not confirm the point or raise readiness.
      // The bundle hides Accept for answerQuality 'unusable' and never applies it (tools/council-patches.cjs).
      const v = judge(ans.text, cats, questionText);
      n++;
      changes.push({
        id: `AL-${n}`,
        type: validIds.length ? 'resolves' : 'new',
        status: v.ok ? 'verified' : 'needs_review',
        answerQuality: v.ok ? 'ok' : v.unchecked ? 'unchecked' : 'unusable',
        title: cleanTitle,
        cleanTitle,
        detail: formattedAns,
        baselineIds: validIds,
        scopeEffect: 'clarifies',
        evidence: [{ quote: ans.text, spans: [] }],
        flags: v.ok ? [] : v.unchecked ? [v.reason] : [`${v.reason} It can’t confirm this point or change the readiness score.`],
        clarificationNeeded: v.ok || v.unchecked ? '' : QA.askInstead(v.code, cleanTitle),
        reason: `Answered by client via BriefReady link: "${questionText}"`,
      });
      lines.push(`Q: ${questionText}\nA: ${ans.text}`);
    }

    if (linkDoc.clientNote) {
      const v = judge(linkDoc.clientNote, [], '');
      changes.push({
        id: `AL-NOTE`,
        type: 'new',
        status: v.ok ? 'verified' : 'needs_review',
        answerQuality: v.ok ? 'ok' : v.unchecked ? 'unchecked' : 'unusable',
        title: 'Additional client note',
        detail: linkDoc.clientNote,
        baselineIds: [],
        scopeEffect: 'expands',
        evidence: [{ quote: linkDoc.clientNote, spans: [] }],
        flags: v.ok ? [] : [v.unchecked ? v.reason : `${v.reason} It can’t be added to the brief.`],
        clarificationNeeded: '',
        reason: 'Extra note added by the client on the answer page.',
      });
      lines.push(`Note: ${linkDoc.clientNote}`);
    }

    const who = linkDoc.clientName ? ` from ${linkDoc.clientName}` : '';
    const unusable = changes.filter((c) => c.answerQuality === 'unusable').length;
    const verdict = `${n} client ${n === 1 ? 'answer' : 'answers'} received${who} — review and accept to update the brief.`
      + (unusable ? ` ${unusable} ${unusable === 1 ? 'doesn’t answer its question and needs' : 'don’t answer their questions and need'} asking again.` : '');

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
            : 'Answer link copied. Anyone with it can open the questions, so send it only to your client. Answers appear here automatically.',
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
    if (!link?.id || link.imported || link.revoked) { stopPolling(); return; }
    if (activeLinkId === link.id && pollTimer) return;
    stopPolling();
    activeLinkId = link.id;
    checkNow(false);
    pollTimer = setInterval(() => checkNow(false), POLL_MS);
  }

  // Keep freelancer's in-progress follow-up edits across React re-renders (keyed by change key).
  const followUpDrafts = new Map();

  const VAGUE_RE = /\b(soon|asap|quick(?:ly)?|jaldi|maybe|not sure|flexible|approx|around|roughly|modern|simple|basic|clean|nice|good|few|some|several|etc\.?|later|depends|whatever|cheap|affordable)\b/i;

  /** Build a detailed, category-aware follow-up question based on the rejected answer and requirement. */
  function buildDetailedFollowUp({ fieldTitle, prevAns, category, clarificationNeeded, reason }) {
    const quote = prevAns ? `Earlier you wrote “${prevAns}” for ${fieldTitle}.` : `Regarding ${fieldTitle}:`;
    const vagueHit = prevAns ? VAGUE_RE.exec(prevAns)?.[0] : null;
    const vagueNote = vagueHit ? ` “${vagueHit}” is still too open to lock into the brief.` : '';

    if (reason === 'scope') {
      return `${quote} This expands the original scope. Please confirm: (1) whether you want to adjust the budget or deadline to include it, (2) if something else should be moved to Phase 2 instead, and (3) the exact details if we keep it.`;
    }
    if (reason === 'numbers') {
      return `${quote}${vagueNote} Please share exact numbers or dates: (1) how many items/pages/units in total, (2) the exact target date, and (3) any hard limit or budget ceiling we must respect.`;
    }
    if (reason === 'examples') {
      return `${quote}${vagueNote} Please share: (1) 2–3 links, screenshots, or reference examples you like, (2) what specifically you like about them (layout, colours, or features), and (3) anything you definitely want to avoid.`;
    }

    const cat = String(category || '').toLowerCase();
    const titleLow = String(fieldTitle || '').toLowerCase();
    const isTimeline = cat === 'timeline' || /\b(date|deadline|launch|timeline|schedule|turnaround|week|month|quick|asap)\b/.test(titleLow);
    const isBudget = cat === 'budget' || /\b(budget|price|cost|fee|payment|advance|pay)\b/.test(titleLow);
    const isDesign = cat === 'design' || /\b(design|look|style|brand|logo|colour|color|modern|aesthetic|theme)\b/.test(titleLow);
    const isContent = cat === 'content' || cat === 'client_responsibility' || /\b(content|copy|photo|image|text|asset|media|footage)\b/.test(titleLow);
    const isTech = cat === 'technical' || /\b(host|domain|login|auth|stack|platform|integrat|api|cms|database)\b/.test(titleLow);
    const isAccept = cat === 'acceptance' || /\b(revision|approval|sign[- ]?off|done|criteria|test)\b/.test(titleLow);

    if (isTimeline) {
      return `${quote}${vagueNote} To lock the schedule, please confirm: (1) the exact target date you need this ready, (2) whether that date is a hard deadline or flexible, and (3) when you can send any materials we depend on.`;
    }
    if (isBudget) {
      return `${quote}${vagueNote} To avoid surprises, please confirm: (1) your exact budget or range, (2) whether third-party costs (hosting, domain, paid tools) are separate, and (3) how payment milestones/advance should work.`;
    }
    if (isDesign) {
      return `${quote}${vagueNote} To match what you picture, please share: (1) 2–3 example links or screenshots you like (and why), (2) any existing logo, colours, or fonts we must use, and (3) any style you want to avoid.`;
    }
    if (isContent) {
      return `${quote}${vagueNote} Please confirm: (1) who is providing the text, photos, and assets, (2) whether they are ready now or the exact date you'll send them, and (3) whether we should write or source anything ourselves.`;
    }
    if (isTech) {
      return `${quote}${vagueNote} Please confirm: (1) any specific platform, hosting, or existing system this must work with, (2) whether users need logins or accounts, and (3) who owns the domain and hosting accounts.`;
    }
    if (isAccept) {
      return `${quote}${vagueNote} Please confirm: (1) what must be working for you to sign off as complete, (2) how many revision rounds are expected, and (3) who gives final approval.`;
    }
    if (clarificationNeeded) {
      return `${quote}${vagueNote} Specifically: ${clarificationNeeded} Please include concrete details (exact count, scope, or examples) so we can mark this Confirmed.`;
    }
    return `${quote}${vagueNote} Before we start, please specify: (1) the exact deliverables or user actions required, (2) what is must-have for v1 vs. can wait for later, and (3) any example or constraint we should follow.`;
  }

  /** Rejected changes in the latest scopeCheck that need a follow-up question. */
  function getRejectedItems(ctx) {
    const sc = ctx?.session?.scopeChecks?.[0];
    if (!sc?.response?.changes) return [];
    const reqMap = new Map((ctx.result?.analysis?.requirements || []).map((r) => [r.id, r]));
    const out = [];
    for (const ch of sc.response.changes) {
      if (sc.decisions?.[ch.id] !== 'rejected') continue;
      const key = `${sc.response.id}:${ch.id}`;
      const req = (ch.baselineIds || []).map((id) => reqMap.get(id)).find(Boolean);
      const fieldTitle = req?.title || ch.title || 'Open decision';
      const prevAns = ch.detail || ch.evidence?.[0]?.quote || '';
      const defaultText = buildDetailedFollowUp({
        fieldTitle,
        prevAns,
        category: req?.category,
        clarificationNeeded: req?.clarificationNeeded,
      });
      out.push({
        key,
        id: `FU-${ch.id}`,
        fieldTitle,
        category: req?.category || '',
        clarificationNeeded: req?.clarificationNeeded || '',
        previousAnswer: prevAns,
        relatedIds: ch.baselineIds || [],
        defaultText,
      });
    }
    return out;
  }

  async function createFollowUpLink(items) {
    const ctx = w.__brAnswerCtx;
    if (!ctx || !items.length) return;
    const qs = items.map((it) => ({
      id: it.id,
      text: (followUpDrafts.get(it.key) ?? it.defaultText).trim(),
      group: 'critical',
      priority: 'high',
      relatedIds: it.relatedIds,
      fieldTitle: it.fieldTitle,
      previousAnswer: it.previousAnswer,
      isFollowUp: true,
    })).filter((q) => q.text);

    if (!qs.length) {
      toast('Enter at least one follow-up question first.', 'warn');
      return;
    }

    const prevRound = Number(ctx.session?.answerLink?.round || 1);
    const nextRound = prevRound + 1;
    try {
      const created = await createLink({
        projectTitle: ctx.result?.analysis?.projectTitle || 'Project brief',
        questions: qs,
      });
      ctx.update(() => ({
        answerLink: { ...created, status: 'open', imported: false, round: nextRound, isFollowUp: true },
      }));
      try {
        await w.navigator?.clipboard?.writeText(created.url);
        toast(`Follow-up link (Round ${nextRound}) copied! Send it to your client — answers will appear here automatically.`, 'ok');
      } catch {
        toast(`Follow-up link (Round ${nextRound}) created. Copy it from the card below.`, 'ok');
      }
      renderCard();
      startPolling();
    } catch (e) {
      toast(e?.message || 'Could not create follow-up link.', 'warn');
    }
  }

  function renderCard() {
    const d = w.document;
    if (!d) return;
    const existing = d.getElementById('br-answer-link-card');
    const ctx = w.__brAnswerCtx;
    const link = ctx?.session?.answerLink;
    const rejected = getRejectedItems(ctx);

    if (!link?.url && rejected.length === 0) {
      existing?.remove();
      return;
    }

    // Mount right above #plate-g (Client's reply) inside Stage 2 so it's always visible next to questions.
    const plateG = d.getElementById('plate-g');
    if (!plateG || !plateG.parentElement) return;

    // Avoid wiping an actively focused follow-up textarea while the user is typing.
    if (existing && d.activeElement && existing.contains(d.activeElement) && d.activeElement.classList?.contains('br-al-fu-input')) {
      return;
    }

    const card = existing || d.createElement('div');
    card.id = 'br-answer-link-card';
    card.className = 'br-al-card no-print';
    card.replaceChildren();

    if (link?.url) {
      const roundLabel = link.round > 1 ? ` · Follow-up #${link.round - 1}` : '';
      const head = d.createElement('div');
      head.className = 'br-al-head';

      const titleWrap = d.createElement('div');
      const badge = d.createElement('span');
      badge.className = `br-al-badge ${link.imported ? 'is-done' : 'is-wait'}`;
      badge.textContent = link.imported ? `Answers received${roundLabel}` : `Waiting for client${roundLabel}`;
      const title = d.createElement('strong');
      title.className = 'br-al-title';
      title.textContent = link.imported
        ? `Client answered ${link.questionCount} ${link.questionCount === 1 ? 'question' : 'questions'}${link.clientName ? ` (${link.clientName})` : ''} — review pending changes below.`
        : `Answer link ready (${link.questionCount} ${link.questionCount === 1 ? 'question' : 'questions'})`;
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
      input.setAttribute('aria-label', 'Client answer link');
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

      const waText = link.isFollowUp
        ? `Hi! Quick follow-up on ${link.questionCount} ${link.questionCount === 1 ? 'point' : 'points'} so we can finalise the brief:\n${link.url}`
        : `Hi! Could you answer ${link.questionCount} quick questions so we can lock in the brief? No login needed:\n${link.url}`;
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

      // Bearer-link notice, expiry, turn-off, and how long the next link lasts.
      const meta = d.createElement('div');
      meta.className = 'br-al-meta';
      const notice = d.createElement('span');
      notice.className = 'br-al-local';
      const exp = link.expiresAt ? new Date(link.expiresAt) : null;
      notice.textContent = link.revoked
        ? 'This link is turned off. Nobody can open it any more.'
        : `Anyone with this link can read these questions.${exp && !Number.isNaN(+exp) ? ` It stops working on ${exp.toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}.` : ''}`;
      meta.appendChild(notice);
      if (link.revokeKey && !link.revoked) {
        const off = d.createElement('button');
        off.type = 'button';
        off.className = 'br-al-btn';
        off.textContent = 'Turn off link';
        off.onclick = async () => {
          if (!w.confirm('Turn off this link? The client will no longer be able to open it or send answers. This cannot be undone.')) return;
          try {
            await revokeLink(link.id, link.revokeKey, link.storage);
            stopPolling();
            ctx.update((prev) => ({ answerLink: { ...prev.answerLink, revoked: true, revokeKey: '' } }));
            toast('Link turned off.', 'ok');
            renderCard();
          } catch (e) {
            toast(e?.message || 'Could not turn off the link.', 'warn');
          }
        };
        meta.appendChild(off);
      }
      const ttlLabel = d.createElement('label');
      ttlLabel.className = 'br-al-local';
      ttlLabel.textContent = 'New links last ';
      const ttlSel = d.createElement('select');
      ttlSel.className = 'br-al-ttl';
      for (const n of TTL_CHOICES) {
        const o = d.createElement('option');
        o.value = String(n);
        o.textContent = `${n} ${n === 1 ? 'day' : 'days'}`;
        ttlSel.appendChild(o);
      }
      ttlSel.value = String(ttlDays());
      ttlSel.onchange = () => setTtlDays(Number(ttlSel.value));
      ttlLabel.appendChild(ttlSel);
      meta.appendChild(ttlLabel);
      card.appendChild(meta);
    }

    // Follow-up composer: appears whenever the freelancer has rejected one or more answers
    // (and hasn't already sent a waiting follow-up link for them).
    if (rejected.length > 0 && (!link || link.imported)) {
      const fu = d.createElement('div');
      fu.className = 'br-al-fu';

      const fuHead = d.createElement('div');
      fuHead.className = 'br-al-fu-head';
      const fuTitle = d.createElement('strong');
      fuTitle.textContent = `Follow-up questions (${rejected.length} rejected ${rejected.length === 1 ? 'answer' : 'answers'})`;
      const fuHint = d.createElement('span');
      fuHint.className = 'br-al-local';
      fuHint.textContent = 'Edit what you want to ask, then send a fresh follow-up link to the client.';
      fuHead.append(fuTitle, fuHint);
      fu.appendChild(fuHead);

      const list = d.createElement('div');
      list.className = 'br-al-fu-list';

      for (const it of rejected) {
        const item = d.createElement('div');
        item.className = 'br-al-fu-item';

        const meta = d.createElement('div');
        meta.className = 'br-al-fu-meta';
        meta.textContent = `${it.fieldTitle} · Client answered: “${it.previousAnswer}”`;

        const ta = d.createElement('textarea');
        ta.className = 'br-al-fu-input';
        ta.rows = 3;
        ta.value = followUpDrafts.has(it.key) ? followUpDrafts.get(it.key) : it.defaultText;
        ta.setAttribute('aria-label', `Follow-up question for ${it.fieldTitle}`);
        ta.addEventListener('input', () => followUpDrafts.set(it.key, ta.value));

        const chips = d.createElement('div');
        chips.className = 'br-al-fu-chips';
        const presets = [
          ['Detailed default', null],
          ['Ask for exact dates / numbers', 'numbers'],
          ['Ask for examples', 'examples'],
          ['Flag scope / budget impact', 'scope'],
        ];
        for (const [label, reason] of presets) {
          const chip = d.createElement('button');
          chip.type = 'button';
          chip.className = 'br-al-chip';
          chip.textContent = label;
          chip.onclick = () => {
            const next = buildDetailedFollowUp({
              fieldTitle: it.fieldTitle,
              prevAns: it.previousAnswer,
              category: it.category,
              clarificationNeeded: it.clarificationNeeded,
              reason,
            });
            followUpDrafts.set(it.key, next);
            ta.value = next;
          };
          chips.appendChild(chip);
        }

        item.append(meta, chips, ta);
        list.appendChild(item);
      }
      fu.appendChild(list);

      const actions = d.createElement('div');
      actions.className = 'br-al-row';
      const btnSend = d.createElement('button');
      btnSend.type = 'button';
      btnSend.className = 'br-al-btn is-primary';
      btnSend.textContent = `Create follow-up link (${rejected.length})`;
      btnSend.onclick = () => createFollowUpLink(rejected);
      actions.appendChild(btnSend);
      fu.appendChild(actions);

      card.appendChild(fu);
    }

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
    revokeLink,
    ttlDays,
    setTtlDays,
    TTL_CHOICES,
    buildScopeCheck,
    getRejectedItems,
    buildDetailedFollowUp,
    cleanBriefLabel,
  };
})();
