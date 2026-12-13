(function () {
  const events = [];
  const root = document.getElementById('arena');
  let queued = false;
  const draw = () => { if (queued) return; queued = true; setTimeout(() => { queued = false; window.ArenaView.render(root, events, { live: true }); }, 250); };
  const es = new EventSource('/events');
  es.onmessage = (m) => { try { events.push(JSON.parse(m.data)); draw(); } catch { /* skip a broken line */ } };
  draw();
})();
