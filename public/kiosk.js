// SarkarSathi AI — kiosk shell. The conversation itself runs in app.js (shared with the mobile app);
// this file adds the kiosk home screen, tiles, live details panel, scheme catalogue and idle reset.
(function () {
  const $ = (s) => document.querySelector(s);
  const app = window.SarkarSathi;
  const chat = $('#chat');
  const L = () => window.I18N[app.state.lang];
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  // ---------- home ↔ conversation ----------
  function inConversation() {
    return chat.querySelector('.msg.user') !== null || chat.querySelectorAll('.msg.bot').length > 1;
  }
  function updateMode() {
    const convo = inConversation();
    document.body.classList.toggle('is-home', !convo);
    document.body.classList.toggle('is-convo', convo);
  }

  // ---------- "your details" panel: shows exactly what the assistant understood ----------
  const ORDER = ['age', 'gender', 'state', 'district', 'area', 'income', 'occupation', 'bpl', 'ownsLand', 'taxOrGovt', 'hasLpg', 'pregnant', 'ownsPucca'];
  function fmt(key, v) {
    const T = L();
    if (typeof v === 'boolean') return v ? T.yes : T.no;
    if (key === 'age') return `${v} ${T.k_v.yrs}`;
    if (key === 'income') return T.fmtMoney(v);
    if (key === 'state') {
      const own = T.chips.state.find(([val]) => val === v);
      return own ? own[1] : v.replace(/\b\w/g, (c) => c.toUpperCase());
    }
    return T.k_v[v] || v;
  }
  function renderProfile() {
    const p = app.state.profile || {};
    const T = L();
    const keys = ORDER.filter((k) => p[k] !== undefined && p[k] !== '—');
    $('#profileList').innerHTML = keys.map((k) => `<div><dt>${esc(T.k_p[k])}</dt><dd>${esc(fmt(k, p[k]))}</dd></div>`).join('');
    document.querySelector('.k-profile-empty').hidden = keys.length > 0;
  }

  // ---------- tiles ----------
  // Topic buttons switch topic directly (even mid-question); docs / apply / status are follow-up commands.
  const TOPICS = {
    pension: ['pension'], farmer: ['farmer', { occupation: 'farmer' }], women: ['women', { gender: 'f' }],
    worker: ['general', { occupation: 'labour' }], finance: ['general'], elig: ['general'], housing: ['housing']
  };
  function say(key) {
    const t = TOPICS[key];
    if (t) app.startTopic(t[0], L().k_u[key], t[1]);
    else app.handleInput(L().k_u[key]);
  }
  function openCatalog() {
    const lang = app.state.lang;
    fetch(`/api/catalog?lang=${lang}`).then((r) => r.json()).then(({ schemes }) => {
      const T = L();
      const intentKey = { pension: 'pension', farmer: 'farmer', women: 'women', housing: 'elig' };
      $('#catalogList').innerHTML = schemes.map((s) => `
        <article class="card">
          <span class="level">${esc(s.level === 'maharashtra' ? T.maharashtra : T.central)}</span>
          <h3>${esc(s.name)}</h3>
          <p>${esc(s.benefit)}</p>
          <p class="k-cat-rules">${esc(s.rules)}</p>
          <div class="links">
            <button class="chip" data-ask="${esc(intentKey[s.intents[0]] || 'elig')}">${esc(T.k_askAbout)}</button>
            <a href="${esc(s.applyUrl)}" target="_blank" rel="noopener">${esc(T.applyBtn)}</a>
          </div>
        </article>`).join('');
      $('#catalogDialog').showModal();
    }).catch(() => {});
  }
  $('#catalogList').addEventListener('click', (e) => {
    const b = e.target.closest('[data-ask]');
    if (!b) return;
    $('#catalogDialog').close();
    say(b.dataset.ask);
  });

  const langMenu = $('.k-lang-menu'), langToggle = $('#langToggle');
  function toggleLangMenu(open) {
    const show = open ?? langMenu.hidden;
    langMenu.hidden = !show;
    langToggle.setAttribute('aria-expanded', String(show));
  }
  langToggle.onclick = (e) => { e.stopPropagation(); toggleLangMenu(); };
  langMenu.querySelectorAll('button').forEach((b) => b.addEventListener('click', () => toggleLangMenu(false)));
  document.addEventListener('click', (e) => { if (!e.target.closest('.k-lang')) toggleLangMenu(false); });

  document.querySelectorAll('[data-action]').forEach((el) => {
    el.addEventListener('click', (e) => {
      const a = el.dataset.action;
      if (a === 'lang') { e.stopPropagation(); return toggleLangMenu(true); }
      if (a === 'all') return openCatalog();
      say(a);
    });
  });

  // ---------- rotating example question ----------
  let exIdx = 0;
  function showExample() {
    const list = L().k_examples;
    $('#exampleText').textContent = list[exIdx % list.length];
  }
  setInterval(() => { if (document.body.classList.contains('is-home')) { exIdx++; showExample(); } }, 4500);
  $('#exampleBtn').onclick = () => app.handleInput($('#exampleText').textContent.replace(/[“”"]/g, ''));

  // ---------- full screen (kiosk browsers usually start in it anyway) ----------
  $('#fullscreenBtn').onclick = () => {
    if (document.fullscreenElement) document.exitFullscreen?.();
    else document.documentElement.requestFullscreen?.().catch(() => {});
  };

  // ---------- idle reset: a shared device must forget the last visitor ----------
  const IDLE_WARN = 75, IDLE_GRACE = 15;
  let idleSecs = 0, countdown = null;
  const overlay = $('#idleOverlay');
  function activity() {
    idleSecs = 0;
    if (!overlay.hidden) hideIdle();
  }
  function hideIdle() { overlay.hidden = true; clearInterval(countdown); countdown = null; }
  function resetKiosk() {
    hideIdle();
    document.querySelectorAll('dialog[open]').forEach((d) => d.close());
    app.restart(true);
    idleSecs = 0;
  }
  function showIdle() {
    let left = IDLE_GRACE;
    overlay.hidden = false;
    $('#idleCount').textContent = L().k_idleCount(left);
    countdown = setInterval(() => {
      left--;
      $('#idleCount').textContent = L().k_idleCount(left);
      if (left <= 0) resetKiosk();
    }, 1000);
  }
  // Listening or speaking pauses the timer, but never for more than 60 s: if a browser fails to
  // report that speech ended, the kiosk must still forget the visitor.
  let busySecs = 0;
  setInterval(() => {
    const busy = window.Voice.listening || Boolean(window.speechSynthesis && window.speechSynthesis.speaking);
    busySecs = busy ? busySecs + 1 : 0;
    if (!document.body.classList.contains('is-convo')) { idleSecs = 0; return; }
    if (busy && busySecs < 60) { idleSecs = 0; return; }
    idleSecs++;
    if (idleSecs >= IDLE_WARN && overlay.hidden) showIdle();
  }, 1000);
  ['pointerdown', 'keydown', 'touchstart'].forEach((ev) => document.addEventListener(ev, (e) => {
    if (e.target.closest('#idleEnd')) return;
    activity();
  }, { passive: true }));
  $('#idleContinue').onclick = activity;
  $('#idleEnd').onclick = resetKiosk;

  // ---------- react to the conversation and language changes ----------
  new MutationObserver(() => { updateMode(); renderProfile(); activity(); }).observe(chat, { childList: true });
  new MutationObserver(() => { showExample(); renderProfile(); })
    .observe(document.documentElement, { attributes: true, attributeFilter: ['lang'] });

  updateMode(); renderProfile(); showExample();
})();
