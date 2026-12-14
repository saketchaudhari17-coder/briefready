// Review-council fixes applied to the pre-built app bundle (in place, like tools/plain-copy.cjs).
// Usage: node tools/council-patches.cjs site/assets/index-Dt7X07D1.js
// Each "from" must occur exactly once, or nothing is written. Run after plain-copy.cjs.
const fs = require('fs');
const file = process.argv[2];
let s = fs.readFileSync(file, 'utf8');

const reps = [
  // U1: remember "Continue without signing in" across visits (cleared on sign-out).
  ['let[t,n]=(0,v.useState)(void 0),[r,i]=(0,v.useState)(!1);',
    'let[t,n]=(0,v.useState)(void 0),[r,i]=(0,v.useState)(()=>{try{return yl&&localStorage.getItem(`briefready:guest`)===`1`}catch{return!1}});'],
  ['enterPreview:()=>yl&&i(!0),signOut:async()=>{i(!1),await gl()}',
    'enterPreview:()=>{if(yl){try{localStorage.setItem(`briefready:guest`,`1`)}catch{}i(!0)}},signOut:async()=>{try{localStorage.removeItem(`briefready:guest`)}catch{}i(!1),await gl()}'],
  // D2: Missing is rust everywhere (oxblood is the Conflict colour).
  ['[`oxblood`,`Missing decisions become questions you can send`]', '[`rust`,`Missing decisions become questions you can send`]'],
  // D5: "5 of 12 decisions confirmed (39% brief readiness)" read as a wrong sum; the score is shown elsewhere.
  ['children:[n,` of `,r,` decisions confirmed `,(0,x.jsxs)(`span`,{className:`font-normal text-muted`,children:[`(`,i,`% brief readiness)`]})]}',
    'children:[n,` of `,r,` decisions confirmed`]}'],
  // D7 / U6: the seconds counter is not read out every second by screen readers.
  ['(0,x.jsxs)(`span`,{className:`readout ml-1 !py-0.5 text-[12px]`,children:[Math.floor(a),` s`]})',
    '(0,x.jsxs)(`span`,{"aria-hidden":!0,className:`readout ml-1 !py-0.5 text-[12px]`,children:[Math.floor(a),` s`]})'],
  // D10: example buttons in the body font.
  ['className:`btn-glass px-3 py-1.5 font-mono !text-[12px] tracking-wide`', 'className:`btn-glass px-3 py-1.5 !text-[13px]`'],
  // U4: Stage 1 lists show the client's own words when there is a quote, not the AI's paraphrase.
  ['e.detail&&e.detail!==e.title&&(0,x.jsxs)(`span`,{className:`text-muted`,children:[`: `,e.detail]})]})]},e.id))})}',
    '(e.evidence?.[0]?.quote?(0,x.jsxs)(`span`,{className:`text-muted`,children:[`: “`,e.evidence[0].quote,`”`]}):e.detail&&e.detail!==e.title&&(0,x.jsxs)(`span`,{className:`text-muted`,children:[`: `,e.detail]}))]})]},e.id))})}'],
  ['children:`In the client’s own terms: `', 'children:`Summary (written by BriefReady): `'],
  // F1: the quick check (mode "rules") shows its notice like the sample did.
  ['m&&(0,x.jsxs)(`div`,{role:`note`,', '(m||o.mode===`rules`)&&(0,x.jsxs)(`div`,{role:`note`,'],
  ['children:`This is the engine’s built-in sample, not an analysis of your text.`', 'children:o.mode===`rules`?`Quick check only: the AI was unavailable`:`This is the engine’s built-in sample, not an analysis of your text.`'],
  // U2 / E7: questions copy as a ready-to-send message (email by default; WhatsApp or plain list via council-fixes.js).
  ['function Sn(e,t){return e.questions.filter(e=>!e.answered&&(t[e.id]??e.selected)).map((e,t)=>`${t+1}. ${e.text}`).join(`\n\n`)}',
    'function Sn(e,t){let n=e.questions.filter(e=>!e.answered&&(t[e.id]??e.selected)).map((e,t)=>`${t+1}. ${e.text}`),r=window.__brCopyFormat,i=(e.analysis?.projectTitle||``).trim();if(r===`plain`)return n.join(`\\n\\n`);if(r===`whatsapp`)return[`Hi! A few quick questions before I start${i?` on *${i}*`:``}:`,``,...n,``,`Thanks!`].join(`\\n`);return[`Hi,`,``,`Thank you for the details${i?` about ${i}`:``}. Before I start, could you help me with a few questions?`,``,...n.flatMap(e=>[e,``]),`Thank you,`].join(`\\n`)}'],
  // U1 / U5: the sign-in dialog leads with trying the app (no account needed); Google sign-in comes second.
  ['children:`Sign in`}),(0,x.jsx)(`p`,{className:`mt-3 text-[14.5px] text-muted`,children:`Your request text stays where you left it. Analyses and history are kept in this browser.`})',
    'children:`Try it now, or sign in`}),(0,x.jsx)(`p`,{className:`mt-3 text-[14.5px] text-muted`,children:`No account is needed to review a request. Your request text stays where you left it, and analyses and history are kept in this browser.`})'],
  ['className:`mt-7 space-y-3`,children:[(0,x.jsxs)(`button`,{type:`button`,onClick:c,',
    'className:`mt-7 space-y-3`,children:[yl&&(0,x.jsxs)(`button`,{type:`button`,onClick:r,"data-br-guest":`1`,className:`btn-glass w-full justify-center gap-2 rounded-2xl py-3 text-[15.5px] font-semibold`,children:[(0,x.jsx)(Ye,{className:`h-4 w-4`}),`Continue without signing in`]}),(0,x.jsxs)(`button`,{type:`button`,onClick:c,'],
  ['yl&&(0,x.jsxs)(`button`,{type:`button`,onClick:r,className:`btn-quiet w-full justify-center py-2`,children:[(0,x.jsx)(Ye,{className:`h-4 w-4`}),`Continue without signing in`]}),', null],
  // U7 (round 2): Clarify gets the green "done" check only when no point there is still open.
  ['children:Vd.map(n=>{let r=n.n===e,i=n.n<e;', 'children:Vd.map(n=>{let r=n.n===e,i=n.n<e&&!(n.n===2&&a>0);'],
  // Request timeline: each new client reply is compared with the brief as it stands now (accepted
  // answers and additions included, removed points left out), not with the first request only.
  // ... and its "Previously" column reads the brief as it stood before that reply, so a point added by
  // an earlier reply shows its text instead of "Not in the analysis".
  ['y=fn(e.result),{accepted:b', 'y=fn(wd(e.result,g.slice(1),e.suggestions)),{accepted:b'],
  // Reviewing dialog: five steps that match the engine's order and the workbench's step bar (reviewing.js).
  ['dd=[{at:0,label:`Reading the request`},{at:3,label:`Finding what the client stated`},{at:12,label:`Checking each quote against the original text`},{at:17,label:`Listing vague and missing decisions`},{at:22,label:`Writing questions for the client`},{at:30,label:`Drafting the brief and readiness score`}]',
   'dd=[{at:0,label:`Masking personal details`},{at:2,label:`Extracting explicit statements`},{at:12,label:`Verifying quotes word for word`},{at:18,label:`Flagging missing decisions`},{at:26,label:`Drafting the brief and readiness score`}]'],
  // Share sends a read-only brief link (site/brief-link.js -> /brief/#...); copying the text stays as the fallback.
  ['async function me(){let e=yn(re);if(navigator.share)',
   'async function me(){if(window.__brShareBrief)try{if(await window.__brShareBrief(re,{readiness:o.readiness,projectTitle:o.analysis?.projectTitle}))return}catch{}let e=yn(re);if(navigator.share)'],
  // Q&A fix: a client's non-answer (answerQuality 'unusable', set by site/answer-link.js) has no Accept
  // button, its reject button reads "Ask again", it carries its own badge, and the revision never applies
  // it even if it was accepted before this fix, so it cannot confirm a point or raise readiness.
  ['n===`pending`?(0,x.jsxs)(`div`,{className:`no-print flex flex-wrap gap-2`,children:[(0,x.jsxs)(`button`,{type:`button`,onClick:()=>r(`accepted`)',
   'n===`pending`?(0,x.jsxs)(`div`,{className:`no-print flex flex-wrap gap-2`,children:[e.answerQuality!==`unusable`&&(0,x.jsxs)(`button`,{type:`button`,onClick:()=>r(`accepted`)'],
  ['(0,x.jsx)(j,{className:`h-4 w-4`}),`Reject / keep unresolved`]',
   '(0,x.jsx)(j,{className:`h-4 w-4`}),e.answerQuality===`unusable`?`Ask again`:`Reject / keep unresolved`]'],
  ['let i=un[e.type]??{label:e.type,tone:`brass`}',
   'let i=e.answerQuality===`unusable`?{label:`Doesn’t answer the question`,tone:`rust`}:un[e.type]??{label:e.type,tone:`brass`}'],
  ['e.status===`needs_review`&&(0,x.jsx)(An,{tone:`slate`,children:`Not verified against the reply`})',
   'e.status===`needs_review`&&e.answerQuality!==`unusable`&&(0,x.jsx)(An,{tone:`slate`,children:`Not verified against the reply`})'],
  ['(r===`accepted`||r===`rejected`)&&t.push(', '(r===`accepted`&&n.answerQuality!==`unusable`||r===`rejected`)&&t.push('],
  // ... and its right-hand box reads "The client wrote" in a neutral colour, not a green "Proposed" value.
  ['(0,x.jsxs)(`div`,{className:`rounded-lg border border-patina/25 bg-[rgb(30_44_22/0.25)] px-3 py-2`,children:[(0,x.jsx)(`p`,{className:`select-none font-mono text-[10.5px] font-bold uppercase tracking-wider text-patina/80`,children:`Proposed`})',
   '(0,x.jsxs)(`div`,{className:e.answerQuality===`unusable`?`rounded-lg border border-brass/15 bg-black/30 px-3 py-2`:`rounded-lg border border-patina/25 bg-[rgb(30_44_22/0.25)] px-3 py-2`,children:[(0,x.jsx)(`p`,{className:`select-none font-mono text-[10.5px] font-bold uppercase tracking-wider ${e.answerQuality===`unusable`?`text-faint`:`text-patina/80`}`,children:e.answerQuality===`unusable`?`The client wrote`:`Proposed`})'],
  // Round 3 · Improvement 1 (Client Answer Link): expose active report context to site/answer-link.js, add the
  // "Create answer link" button in Stage 2, and add newly resolved deliverable/feature items to the checklist.
  ['(0,v.useEffect)(()=>{window.scrollTo({top:0})},[e.id]);async function me()',
   '(0,v.useEffect)(()=>{window.scrollTo({top:0})},[e.id]);(0,v.useEffect)(()=>{window.__brAnswerCtx={session:e,result:o,selectedQuestions:ue,update:t};window.dispatchEvent(new CustomEvent(`br:answer-ctx`));return()=>{if(window.__brAnswerCtx?.session===e)window.__brAnswerCtx=null}},[e,o,ue,t]);async function me()'],
  ['(0,x.jsx)(kn,{label:`Copy Questions`,getText:()=>Sn(o,ue)})]}),children:',
   '(0,x.jsx)(kn,{label:`Copy Questions`,getText:()=>Sn(o,ue)}),(0,x.jsx)(`button`,{type:`button`,onClick:()=>window.__brCreateAnswerLink?.(),disabled:le.length===0,className:`btn-brass no-print px-3.5 py-1.5 text-[13px]`,children:`Create answer link`})]}),children:'],
  ['g=[...e.checklist.filter(e=>!e.sourceId||!l.has(e.sourceId)),...[...c,...d].map(e=>{let t=o.get(e);return{id:`T:${e}`,description:t.title,detail:t.detail,sourceQuote:t.evidence[0]?.quote??``,fromReply:!t.addedFromSuggestion,fromSuggestion:!!t.addedFromSuggestion}})]',
   'g=[...e.checklist.filter(e=>!e.sourceId||!l.has(e.sourceId)),...[...c,...d,...[...s].filter(z=>{let q=o.get(z);return q&&[`objective`,`feature`,`page`,`deliverable`].includes(q.category)&&!e.checklist.some(k=>k.sourceId===z)})].map(e=>{let t=o.get(e);return{id:`T:${e}`,sourceId:e,description:t.title,detail:t.detail,sourceQuote:t.evidence[0]?.quote??``,fromReply:!t.addedFromSuggestion,fromSuggestion:!!t.addedFromSuggestion}})]'],
  // Clean up vague/missing titles in Stage 4 Final Brief once a client answer confirms them (e.g. "Target timeline: Launch by Jan 20").
  ['i&&(i.status=`confirmed`,i.detail=xd(t),i.evidence=[...i.evidence,...r],i.clarificationNeeded=``,',
   'i&&(i.status=`confirmed`,t.cleanTitle&&(i.title=t.cleanTitle),i.detail=xd(t),i.evidence=[...i.evidence,...r],i.clarificationNeeded=``,'],
  ['...r.map(e=>({id:`rev-${e}`,text:gn({text:t.get(e).title,detail:t.get(e).detail}),fromReply:!0}))',
   '...r.map(e=>{let q=t.get(e);return{id:`rev-${e}`,text:q.detail&&q.detail!==q.title?`${q.title}: ${q.detail}`:q.title,fromReply:!0}})'],
  // Stage 3: hide the italicized source quote when it repeats the summary line verbatim.
  ['e.sourceQuote&&(0,x.jsxs)(`span`,{className:`mt-0.5 block text-[12.5px] italic text-faint`,children:[`“`,e.sourceQuote,`”`]})',
   'e.sourceQuote&&((a,b)=>a.trim().toLowerCase().replace(/[\\s.!?]+$/g,``)!==b.trim().toLowerCase().replace(/[\\s.!?]+$/g,``))(e.sourceQuote,e.detail||e.description||``)&&(0,x.jsxs)(`span`,{className:`mt-0.5 block text-[12.5px] italic text-faint`,children:[`“`,e.sourceQuote,`”`]})'],
  // Stage 4: show a clear "Client reply" pill badge instead of only a tiny dot on items confirmed from a later client reply.
  ['e.fromReply&&(0,x.jsx)(`span`,{className:`mt-1.5 shrink-0 select-none`,title:`Confirmed from a client reply`,children:(0,x.jsx)(T,{tone:`patina`,size:`sm`})})',
   'e.fromReply&&(0,x.jsxs)(`span`,{className:`mt-0.5 inline-flex shrink-0 select-none items-center gap-1.5 rounded-full border border-patina/40 bg-patina/15 px-2 py-0.5 text-[11px] font-semibold text-patina`,title:`Confirmed from a later client reply`,children:[(0,x.jsx)(T,{tone:`patina`,size:`sm`}),`Client reply`]})'],
  // Round 3 · reply check: show the scope tag (added / removed / moved / clarified) on every Stage 2 change card (tag from reply-review.js).
  ['(0,x.jsx)(An,{tone:i.tone,children:i.label}),e.status===`needs_review`',
   '(0,x.jsx)(An,{tone:i.tone,children:i.label}),(()=>{let q=window.__brReplyReview?.tagOf?.(e)||e.scopeTag;return q?(0,x.jsx)(`span`,{className:`brw-tag brr-tag brr-tag-${q}`,children:`${q} scope`.replace(`clarified scope`,`clarified`)}):null})(),e.status===`needs_review`'],
  // History index: compute live revised readiness score (after accepted client replies) instead of initial score, and track sessionState (saved/ended).
  ['listSessions(){return a()},getSession(e){return Mu(r(e))},saveSession(e){let t={...e,updatedAt:new Date().toISOString()},i=Nu(r(e.id),t),o=a().filter(t=>t.id!==e.id);o.unshift({id:e.id,title:e.result?.analysis?.projectTitle??`Untitled request`,preview:e.requestText.slice(0,140),createdAt:e.createdAt,updatedAt:t.updatedAt,mode:e.result?.mode??null,readiness:e.result?.readiness?.score??null});',
   'listSessions(){return a().map(e=>{let t=Mu(r(e.id));return t?.result?{...e,readiness:wd(t.result,t.scopeChecks,t.suggestions).readiness?.score??e.readiness,sessionState:t.sessionState??e.sessionState??null}:e})},getSession(e){return Mu(r(e))},saveSession(e){let t={...e,updatedAt:new Date().toISOString()},i=Nu(r(e.id),t),o=a().filter(t=>t.id!==e.id);o.unshift({id:e.id,title:e.result?.analysis?.projectTitle??`Untitled request`,preview:e.requestText.slice(0,140),createdAt:e.createdAt,updatedAt:t.updatedAt,mode:e.result?.mode??null,readiness:(e.result?wd(e.result,e.scopeChecks,e.suggestions).readiness?.score:null)??e.result?.readiness?.score??null,sessionState:e.sessionState??null});'],
  // History drawer: show Saved / Completed badge when user explicitly saved or ended the session.
  ['$d(e.updatedAt),e.mode===`sample`&&(0,x.jsx)(`span`,{className:`text-ochre`,children:` (sample, not your text)`})',
   '$d(e.updatedAt),e.sessionState===`ended`&&(0,x.jsx)(`span`,{className:`ml-1.5 inline-block rounded-full bg-patina/15 px-2 py-0.5 text-[10.5px] font-semibold text-patina`,children:`Ended`}),e.sessionState===`saved`&&(0,x.jsx)(`span`,{className:`ml-1.5 inline-block rounded-full bg-brass/15 px-2 py-0.5 text-[10.5px] font-semibold text-brass`,children:`Saved`}),e.mode===`sample`&&(0,x.jsx)(`span`,{className:`text-ochre`,children:` (sample, not your text)`})'],
  // Readiness Score card (sticky right sidebar on all stages): add prominent "Save session" and "End session" buttons right under the score.
  ['children:(0,x.jsx)(ld,{readiness:o.readiness,baseScore:o.revision?.changed?o.revision.baseScore:null})}),(0,x.jsx)(w,{label:`Original request`',
   'children:[(0,x.jsx)(ld,{readiness:o.readiness,baseScore:o.revision?.changed?o.revision.baseScore:null}),(0,x.jsxs)(`div`,{className:`no-print mt-5 flex flex-wrap gap-2 border-t border-brass/20 pt-4`,children:[(0,x.jsx)(`button`,{type:`button`,onClick:()=>{t(()=>({sessionState:`saved`,savedAt:new Date().toISOString()})),uu(`Session saved to History (${o.readiness.score}/100).`,{tone:`ok`})},className:`btn-glass flex-1 justify-center px-3 py-2 text-[13px] font-semibold`,children:e.sessionState===`saved`?`✓ Saved`:`Save session`}),(0,x.jsx)(`button`,{type:`button`,onClick:()=>{t(()=>({sessionState:`ended`,endedAt:new Date().toISOString()})),uu(`Session ended & saved (${o.readiness.score}/100). Ready for a new request.`,{tone:`ok`}),i()},className:`btn-brass flex-1 justify-center px-3 py-2 text-[13px] font-semibold`,children:`End session`})]})]}),(0,x.jsx)(w,{label:`Original request`'],
  ['Ml.compareScope(e.result,t,', 'Ml.compareScope((q=>({...q,analysis:{...q.analysis,requirements:q.analysis.requirements.filter(z=>!q.revision.removedIds.has(z.id))}}))(wd(e.result,e.scopeChecks,e.suggestions)),t,'],
  // Round 3 · extra improvement (scope changes across replies): send the client's earlier messages (first request, then
  // earlier replies, oldest first) so a reply contradiction can be quoted on both sides. Masked on the server.
  ['compareScope:(e,t,{token:n,signal:r}={})=>jl(`/compare-scope`,{method:`POST`,body:{baseline:{requirements:e.analysis.requirements.map(({id:e,title:t,status:n,category:r,detail:i})=>({id:e,title:t,status:n,category:r,detail:i}))},text:t}',
   'compareScope:(e,t,{token:n,signal:r,priorText:o}={})=>jl(`/compare-scope`,{method:`POST`,body:{baseline:{requirements:e.analysis.requirements.map(({id:e,title:t,status:n,category:r,detail:i})=>({id:e,title:t,status:n,category:r,detail:i}))},text:t,priorText:o}'],
  ['(wd(e.result,e.scopeChecks,e.suggestions)),t,{token:n,signal:h.current.signal});',
   '(wd(e.result,e.scopeChecks,e.suggestions)),t,{token:n,signal:h.current.signal,priorText:[e.analysedText??e.requestText,...[...g].reverse().map(c=>c.message)].filter(z=>typeof z===`string`&&z.trim())});'],
  // F-0001 (Council R3): a double-click on Review must not open and instantly close the sign-in choice; the second click (detail 2) on the backdrop is ignored.
  ["\"aria-label\":`Sign in`,onClick:e=>e.target===e.currentTarget&&o(!1)",
   "\"aria-label\":`Sign in`,onClick:e=>e.target===e.currentTarget&&e.detail<2&&o(!1)"],
  // F-0002 (Council R4): icon-only section copy buttons get a name ("Copy section: <title>").
  ["function kn({getText:e,label:t=`Copy`,copiedLabel:n=`Copied`,className:r=`btn-quiet`}){",
   "function kn({getText:e,label:t=`Copy`,copiedLabel:n=`Copied`,className:r=`btn-quiet`,ariaLabel:u}){"],
  ["return(0,x.jsxs)(`button`,{type:`button`,onClick:s,className:`${r} no-print`,\"aria-live\":`polite`,children:",
   "return(0,x.jsxs)(`button`,{type:`button`,onClick:s,className:`${r} no-print`,\"aria-live\":`polite`,\"aria-label\":u?(i===`done`?`Copied: ${u}`:i===`fail`?`Copy failed: ${u}`:`Copy ${u}`):void 0,title:u?`Copy ${u}`:void 0,children:"],
  [".join(`\n`),label:``,copiedLabel:``})",
   ".join(`\n`),label:``,copiedLabel:``,ariaLabel:`section: ${e.title}`})"],
  // F-0003 (Council R4): the closed history drawer is inert (not only aria-hidden), and closing it returns focus to the element that opened it.
  ["if(!e)return;o.current?.focus();let t=e=>e.key===`Escape`&&a();return window.addEventListener(`keydown`,t),()=>window.removeEventListener(`keydown`,t)},[e,a]),(0,x.jsxs)(`div`,{className:`no-print fixed inset-0 z-50 ${e?``:`pointer-events-none`}`,\"aria-hidden\":!e,",
   "if(!e)return;let pf=document.activeElement;o.current?.focus();let t=e=>e.key===`Escape`&&a();return window.addEventListener(`keydown`,t),()=>{window.removeEventListener(`keydown`,t);pf&&pf.isConnected&&pf.focus?.()}},[e,a]),(0,x.jsxs)(`div`,{className:`no-print fixed inset-0 z-50 ${e?``:`pointer-events-none`}`,\"aria-hidden\":!e,inert:!e,"],
  // F-0005 (Council R4): the History button's accessible name contains its visible word (WCAG 2.5.3).
  ["className:`btn-glass px-3 py-1.5 text-[13px]`,\"aria-label\":`Previous requests`,",
   "className:`btn-glass px-3 py-1.5 text-[13px]`,\"aria-label\":`History (previous requests)`,"],
  // F-0010 (Council R1): without an AI key the engine runs the labelled quick check on the user's own text; say so (it was described as a built-in sample).
  ["`The server has no AI key configured, so it will return its built-in sample analysis instead of analysing your text. Add `,(0,x.jsx)(`code`,{children:`GEMINI_API_KEY`}),` to the engine to analyse real requests.`",
   "`The server has no AI key configured, so every review is a quick check of your own text with fixed rules: vague wording and missing decisions are listed, and nothing is marked Confirmed. Add `,(0,x.jsx)(`code`,{children:`GEMINI_API_KEY`}),` to the engine for the full analysis.`"],
  ["`Online${e.mode===`sample`?` (sample mode)`:``}`",
   "`Online${e.mode===`sample`?` (quick check only)`:``}`"],
  ["e.mode===`live`?`Online`:`Sample mode`",
   "e.mode===`live`?`Online`:`Quick check only`"],
  // F-0011 (Council R4): a file the browser cannot read gets a plain message instead of the library's exception text; messages from our API (which carry a code) are kept.
  ["catch(e){t(t=>t.map(t=>t.id===i[r].id?{...t,status:`error`,error:e.message}:t))}",
   "catch(e){t(t=>t.map(t=>t.id===i[r].id?{...t,status:`error`,error:e?.code||e?.status?e.message:`This file could not be read. It may be damaged, password-protected or not really the type its name says. Open it and paste the text into the box instead.`}:t))}"],
];

// A patch whose result is already in the file (and whose source is gone) was applied on an earlier run.
// A null "to" deletes its "from".
const problems = [];
const todo = [];
for (const [from, to] of reps) {
  const count = s.split(from).length - 1;
  if (count === 1) todo.push([from, to ?? '']);
  else if (count === 0 && (to === null || s.includes(to))) continue;
  else problems.push(`${count}x (want 1): ${from.slice(0, 90)}`);
}
if (problems.length) {
  console.error('Nothing written. Mismatches:\n' + problems.join('\n'));
  process.exit(1);
}
for (const [from, to] of todo) s = s.split(from).join(to);
fs.writeFileSync(file, s);
console.log(`${todo.length} council patches applied (${reps.length - todo.length} already in place)`);
