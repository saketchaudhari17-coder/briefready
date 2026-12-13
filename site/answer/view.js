// Client-facing mobile answer page (/answer/#<id>).
// Renders all text via textContent (never innerHTML) and submits directly via window.__brAnswerLink.
(function () {
  'use strict';
  const root = document.getElementById('app');
  const progress = document.getElementById('progress');

  const el = (tag, cls, text) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  };

  function showError(title, msg) {
    progress.hidden = true;
    root.replaceChildren(
      el('p', 'eyebrow', 'BriefReady'),
      el('h1', null, title),
      el('p', 'muted', msg),
      el('p', 'note', 'Ask the person who sent this link to create a fresh answer link from BriefReady.')
    );
  }

  function showDone(doc, answers, clientName, clientNote, justSent) {
    progress.hidden = false;
    progress.textContent = 'Sent';
    root.replaceChildren();
    root.appendChild(el('p', 'eyebrow', justSent ? 'Answers sent' : 'Already answered'));
    root.appendChild(el('h1', null, doc.projectTitle));
    root.appendChild(el(
      'p',
      'sub',
      justSent
        ? 'Thank you! Your answers have been sent straight back to your freelancer’s brief — nothing else to copy or paste.'
        : 'Answers have already been submitted for this link. If anything needs to change, reply to your freelancer directly.'
    ));

    // A reopened link shows only that it was answered: no questions, no answers (anyone with the link
    // could be reading). The answers are listed only right after sending, on the sender's own screen.
    if (justSent && answers.length) {
      const ul = el('ul', 'done-list');
      for (const a of answers) {
        const li = el('li');
        li.appendChild(el('p', 'q', a.questionText || a.fieldTitle || 'Question'));
        li.appendChild(el('p', 'a', a.text));
        ul.appendChild(li);
      }
      if (clientNote) {
        const li = el('li');
        li.appendChild(el('p', 'q', 'Additional note'));
        li.appendChild(el('p', 'a', clientNote));
        ul.appendChild(li);
      }
      root.appendChild(ul);
    }

    if (justSent && clientName) {
      root.appendChild(el('p', 'note', `Submitted by ${clientName}`));
    }
  }

  function renderForm(doc) {
    document.title = `${doc.projectTitle} · Answer questions · BriefReady`;
    root.replaceChildren();

    const isFollowUp = doc.questions.some((q) => q.isFollowUp);
    const mins = Math.max(1, Math.min(3, Math.ceil(doc.questions.length * 0.5)));
    root.appendChild(el('p', 'eyebrow', isFollowUp ? 'Quick follow-up · no account needed' : 'Quick questions · no account needed'));
    root.appendChild(el('h1', null, doc.projectTitle));
    root.appendChild(el('p', 'sub', `${doc.questions.length} ${doc.questions.length === 1 ? 'question' : 'questions'} · takes about ${mins} ${mins === 1 ? 'minute' : 'minutes'}. Your answers go straight back to the brief.`));
    root.appendChild(el('p', 'note', 'You can send answers once. Anyone with this link can read these questions, so do not include passwords or bank details.'));

    const form = el('form');
    const boxes = [];

    const updateProgress = () => {
      const filled = boxes.filter((b) => b.input.value.trim().length > 0).length;
      progress.hidden = false;
      progress.textContent = `${filled} of ${boxes.length} answered`;
    };

    doc.questions.forEach((q, idx) => {
      const card = el('div', 'q-card');
      const num = el('span', 'q-num', `${q.isFollowUp ? 'Follow-up' : 'Question'} ${idx + 1} of ${doc.questions.length}`);
      const label = el('label', 'q-label', q.text);
      const id = `q-${idx}`;
      label.setAttribute('for', id);

      card.append(num, label);
      if (q.previousAnswer) {
        card.appendChild(el('p', 'muted', `Your earlier answer: “${q.previousAnswer}”`));
      }

      const ta = el('textarea');
      ta.id = id;
      ta.name = q.id;
      ta.placeholder = 'Type your answer here…';
      ta.rows = 3;
      ta.addEventListener('input', updateProgress);

      card.appendChild(ta);
      form.appendChild(card);
      boxes.push({ q, input: ta });
    });

    const extras = el('div', 'extras');

    const nameField = el('div', 'field');
    const nameLabel = el('label', null, 'Your name (optional)');
    nameLabel.setAttribute('for', 'client-name');
    const nameInput = el('input');
    nameInput.type = 'text';
    nameInput.id = 'client-name';
    nameInput.placeholder = 'e.g. Priya';
    nameField.append(nameLabel, nameInput);

    const noteField = el('div', 'field');
    const noteLabel = el('label', null, 'Anything else to add? (optional)');
    noteLabel.setAttribute('for', 'client-note');
    const noteInput = el('textarea');
    noteInput.id = 'client-note';
    noteInput.rows = 2;
    noteInput.placeholder = 'Extra preferences, links, or deadlines…';
    noteField.append(noteLabel, noteInput);

    extras.append(nameField, noteField);
    form.appendChild(extras);

    const errBox = el('p', 'err');
    errBox.hidden = true;
    errBox.setAttribute('role', 'alert');
    form.appendChild(errBox);

    const btn = el('button', 'submit', 'Send answers');
    btn.type = 'submit';
    form.appendChild(btn);

    form.addEventListener('submit', async (ev) => {
      ev.preventDefault();
      errBox.hidden = true;
      const answers = boxes
        .map(({ q, input }) => ({
          questionId: q.id,
          questionText: q.text,
          fieldTitle: q.fieldTitle || '',
          relatedIds: q.relatedIds || [],
          text: input.value.trim(),
        }))
        .filter((a) => a.text.length > 0);

      if (!answers.length) {
        errBox.textContent = 'Please answer at least one question before sending.';
        errBox.hidden = false;
        boxes[0]?.input.focus();
        return;
      }

      btn.disabled = true;
      btn.textContent = 'Sending…';
      try {
        await window.__brAnswerLink.submitAnswers(doc.id, {
          answers,
          clientName: nameInput.value.trim(),
          clientNote: noteInput.value.trim(),
          storage: doc.storage,
        });
        showDone(doc, answers, nameInput.value.trim(), noteInput.value.trim(), true);
        window.scrollTo({ top: 0, behavior: 'smooth' });
      } catch (e) {
        errBox.textContent = e?.message || 'Could not send answers. Please try again.';
        errBox.hidden = false;
        btn.disabled = false;
        btn.textContent = 'Send answers';
      }
    });

    root.appendChild(form);
    updateProgress();
  }

  async function init() {
    const id = (location.hash.slice(1) || new URLSearchParams(location.search).get('id') || '').trim();
    if (!id) {
      showError('Missing answer link', 'This page needs a BriefReady question link to open.');
      return;
    }
    try {
      const doc = await window.__brAnswerLink.fetchLink(id);
      if (doc.status === 'submitted') {
        showDone(doc, doc.answers, doc.clientName, doc.clientNote, false);
      } else {
        renderForm(doc);
      }
    } catch (e) {
      showError('This link cannot be opened', e?.message || 'The link has expired, was turned off, or does not exist.');
    }
  }

  window.addEventListener('hashchange', init);
  init();
})();
