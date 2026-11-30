// SarkarSathi AI — conversation manager.
// Asks one question at a time, remembers answers, confirms important ones,
// then asks the server's eligibility engine which schemes may fit.
(function () {
  const $ = (s) => document.querySelector(s);
  const chatEl = $('#chat'), chipsEl = $('#chips'), captionEl = $('#caption'), micBtn = $('#micBtn');
  const STORE_KEY = 'sarkarsathi:session', SESSIONS_KEY = 'sarkarsathi:sessions';

  // Slot plans per need. Extra slots are added based on earlier answers (see slotsFor).
  const PLANS = {
    pension: ['age', 'state', 'district', 'area', 'income', 'bpl'],
    farmer: ['age', 'state', 'district', 'area', 'ownsLand', 'taxOrGovt', 'income'],
    women: ['age', 'state', 'district', 'area', 'income', 'taxOrGovt', 'hasLpg', 'pregnant'],
    housing: ['state', 'district', 'area', 'income', 'ownsPucca'],
    general: ['age', 'gender', 'state', 'district', 'area', 'income', 'occupation']
  };
  const BOOL_SLOTS = ['bpl', 'ownsLand', 'taxOrGovt', 'hasLpg', 'pregnant', 'ownsPucca'];
  const CONFIRM_SLOTS = ['age', 'income'];

  const fresh = () => ({
    lang: 'hi', intent: null, profile: {}, unconfirmed: {}, current: null, pending: null,
    results: null, wantsApply: false, lastBot: '', notedOtherState: false, messages: [], started: Date.now()
  });
  let S = fresh();
  // Kiosk mode: shared public device, so nothing is saved between visitors.
  const KIOSK = Boolean(window.SARKARSATHI_KIOSK);
  let slow = false, aiEnabled = false, silenceTimer = null, reminded = false;

  const T = () => window.I18N[S.lang];
  const B = () => T().bot;

  // ---------- persistence ----------
  function save() { if (KIOSK) return; try { localStorage.setItem(STORE_KEY, JSON.stringify(S)); } catch {} }
  function load() {
    if (KIOSK) return;
    try { const raw = localStorage.getItem(STORE_KEY); if (raw) S = Object.assign(fresh(), JSON.parse(raw)); } catch {}
  }
  function archive() {
    if (KIOSK) return;
    if (!S.messages.some((m) => m.role === 'user')) return;
    try {
      const list = JSON.parse(localStorage.getItem(SESSIONS_KEY) || '[]');
      const found = (S.results || []).filter((r) => r.status === 'likely').map((r) => shortName(r.name));
      list.unshift({ date: S.started, intent: S.intent, lang: S.lang, found });
      localStorage.setItem(SESSIONS_KEY, JSON.stringify(list.slice(0, 10)));
    } catch {}
  }

  // ---------- rendering ----------
  function scroll() { requestAnimationFrame(() => { chatEl.scrollTop = chatEl.scrollHeight; }); }
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const shortName = (n) => n.split(/[(–]/)[0].trim();

  function renderMessage(m) {
    if (m.role === 'user' || m.role === 'bot') {
      const div = document.createElement('div');
      div.className = `msg ${m.role}`;
      div.textContent = m.text;
      if (m.role === 'bot') {
        const b = document.createElement('button');
        b.className = 'say';
        b.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9v6h4l5 4V5L8 9H4zM16 8.5a5 5 0 0 1 0 7"/></svg>${esc(T().repeat)}`;
        b.onclick = () => speak(m.text);
        div.appendChild(b);
      }
      chatEl.appendChild(div);
    } else if (m.role === 'note') {
      const p = document.createElement('p');
      p.className = 'note';
      p.textContent = m.text;
      chatEl.appendChild(p);
    } else if (m.role === 'card') {
      chatEl.appendChild(renderCard(m));
    }
  }

  function schemeCard(r, L) {
    const div = document.createElement('article');
    div.className = `card ${r.status}`;
    div.innerHTML = `
      <span class="status ${r.status}">${esc(L.status[r.status])}</span>
      <h3>${esc(r.name)}</h3>
      <span class="level">${esc(r.level === 'maharashtra' ? L.maharashtra : L.central)}</span>
      <dl>
        <dt>${esc(L.benefit)}</dt><dd>${esc(r.benefit)}</dd>
        ${r.reasons.length ? `<dt>${esc(L.why)}</dt><dd><ul>${r.reasons.map((x) => `<li>${esc(x)}</li>`).join('')}</ul></dd>` : ''}
        ${r.missing.length ? `<dt>${esc(L.needInfo)}</dt><dd>${esc(r.missing.map((k) => (L.bot.ask[k] || k)).join(' '))}</dd>` : ''}
        <dt>${esc(L.rules)}</dt><dd>${esc(r.rules)}</dd>
        <dt>${esc(L.docs)}</dt><dd><ul>${r.documents.map((d) => `<li>${esc(d)}</li>`).join('')}</ul></dd>
      </dl>
      <div class="links">
        <a class="primary" href="${esc(r.applyUrl)}" target="_blank" rel="noopener">${esc(L.applyBtn)}</a>
        <a href="${esc(r.trackUrl)}" target="_blank" rel="noopener">${esc(L.trackBtn)}</a>
      </div>`;
    return div;
  }

  function renderCard(m) {
    const L = window.I18N[m.lang || S.lang];
    const wrap = document.createDocumentFragment();
    if (m.type === 'results') {
      const shown = m.data.filter((r) => r.status !== 'no');
      const hidden = m.data.filter((r) => r.status === 'no');
      shown.forEach((r) => wrap.appendChild(schemeCard(r, L)));
      if (hidden.length) {
        const d = document.createElement('details');
        d.className = 'others';
        d.innerHTML = `<summary>${esc(L.showOthers)} (${hidden.length})</summary>`;
        hidden.forEach((r) => d.appendChild(schemeCard(r, L)));
        wrap.appendChild(d);
      }
      const n = document.createElement('p');
      n.className = 'note';
      n.textContent = `${L.demoData} · ${L.disclaimer.split('.')[0]}.`;
      wrap.appendChild(n);
    } else if (m.type === 'docs') {
      const a = document.createElement('article');
      a.className = 'card';
      a.innerHTML = `<h3>${esc(L.checklist)}</h3><ul class="checklist">${m.data.map((d, i) =>
        `<li><input type="checkbox" id="doc${m.id}_${i}"><label for="doc${m.id}_${i}">${esc(d)}</label></li>`).join('')}</ul>`;
      wrap.appendChild(a);
    } else if (m.type === 'apply') {
      const r = m.data;
      const a = document.createElement('article');
      a.className = 'card';
      a.innerHTML = `<h3>${esc(L.steps)}: ${esc(shortName(r.name))}</h3>
        <ol class="steps">${r.apply.map((s) => `<li>${esc(s)}</li>`).join('')}</ol>
        <div class="links"><a class="primary" href="${esc(r.applyUrl)}" target="_blank" rel="noopener">${esc(L.applyBtn)}</a></div>`;
      wrap.appendChild(a);
    } else if (m.type === 'track') {
      const a = document.createElement('article');
      a.className = 'card';
      a.innerHTML = `<h3>${esc(L.trackBtn)}</h3><div class="links">${m.data.map((r) =>
        `<a href="${esc(r.trackUrl)}" target="_blank" rel="noopener">${esc(shortName(r.name))}</a>`).join('')}</div>`;
      wrap.appendChild(a);
    }
    const holder = document.createElement('div');
    holder.style.display = 'contents';
    holder.appendChild(wrap);
    return holder;
  }

  function push(m) { S.messages.push(m); renderMessage(m); save(); scroll(); }

  function renderAll() {
    chatEl.innerHTML = '';
    S.messages.forEach(renderMessage);
    scroll();
  }

  // ---------- chips ----------
  function setChips(kind) {
    chipsEl.innerHTML = '';
    const L = T();
    const add = (label, cls, onClick) => {
      const b = document.createElement('button');
      b.className = `chip ${cls || ''}`;
      b.textContent = label;
      b.onclick = onClick;
      chipsEl.appendChild(b);
    };
    if (kind === 'yesno') {
      add(L.yes, 'yes', () => handleInput(L.yes, { chip: true }));
      add(L.no, 'no', () => handleInput(L.no, { chip: true }));
    } else if (kind === 'welcome') {
      L.journeys.forEach((j) => add(j.label, 'ask', () => handleInput(j.label, { chip: true })));
    } else if (kind === 'after') {
      L.chips.after.forEach((label) => add(label, '', () => handleInput(label, { chip: true })));
    } else if (L.chips[kind]) {
      L.chips[kind].forEach(([value, label]) => add(label, '', () => {
        push({ role: 'user', text: label });
        commitSlot(kind, kind === 'state' ? { state: value } : value);
      }));
    }
  }

  // ---------- speaking ----------
  function speak(text, expectAnswer) {
    clearTimeout(silenceTimer);
    window.Voice.speak(text, { lang: T().speechLang, slow });
    S._expect = Boolean(expectAnswer);
    if (!window.Voice.supported.tts && expectAnswer) armSilence();
  }
  function bot(text, { chips, expect = false, silent = false } = {}) {
    // An intro line queued by startIntent is spoken together with the next question.
    const spoken = S._prefix && !silent ? `${S._prefix} ${text}` : text;
    if (!silent) S._prefix = '';
    S.lastBot = spoken;
    push({ role: 'bot', text });
    if (chips !== undefined) setChips(chips);
    if (!silent) speak(spoken, expect);
  }
  function armSilence() {
    clearTimeout(silenceTimer);
    if (!S.current && !S.pending) return;
    silenceTimer = setTimeout(() => {
      if (reminded || window.Voice.listening) return;
      reminded = true;
      const q = S.pending ? confirmText(S.pending.slot, S.pending.value) : B().ask[S.current];
      bot(`${B().silence} ${q}`, { expect: true });
    }, 18000);
  }

  // ---------- dialog ----------
  function slotsFor() {
    const p = S.profile;
    let slots = [...(PLANS[S.intent] || PLANS.general)];
    if (S.intent === 'general') {
      if (p.age >= 60) slots.push('bpl');
      if (p.occupation === 'farmer') slots.push('ownsLand', 'taxOrGovt');
      if (p.gender === 'f') slots.push('taxOrGovt', 'hasLpg', 'pregnant');
      slots.push('ownsPucca');
    }
    return [...new Set(slots)].filter((s) => {
      if (s === 'pregnant') return p.gender === 'f' && p.age >= 18 && p.age <= 45;
      if (s === 'bpl' && S.intent === 'pension') return !(p.age < 60);
      if (s === 'income' && S.intent === 'pension') return p.state === 'maharashtra' && !(p.age < 65);
      if (s === 'taxOrGovt' && S.intent === 'women') return p.state === 'maharashtra' || (p.age >= 18 && p.age <= 45);
      return true;
    });
  }
  const nextSlot = () => slotsFor().find((s) => S.profile[s] === undefined);

  function confirmText(slot, value) {
    return slot === 'age' ? B().confirmAge(value) : B().confirmIncome(T().fmtMoney(value));
  }

  function askSlot(slot) {
    S.current = slot; reminded = false;
    const chips = BOOL_SLOTS.includes(slot) ? 'yesno' : (T().chips[slot] ? slot : null);
    bot(B().ask[slot], { chips, expect: true });
  }

  function askConfirm(slot, value) {
    S.pending = { slot, value }; reminded = false;
    bot(confirmText(slot, value), { chips: 'yesno', expect: true });
  }

  function advance() {
    const unconfirmed = Object.keys(S.unconfirmed)[0];
    if (unconfirmed) { const v = S.profile[unconfirmed]; delete S.unconfirmed[unconfirmed]; delete S.profile[unconfirmed]; return askConfirm(unconfirmed, v); }
    if (S.profile.state && S.profile.state !== 'maharashtra' && !S.notedOtherState) {
      S.notedOtherState = true;
      push({ role: 'note', text: B().otherState });
    }
    const slot = nextSlot();
    if (slot) return askSlot(slot);
    S.current = null;
    runMatch();
  }

  function commitSlot(slot, value) {
    if (slot === 'state') { Object.assign(S.profile, typeof value === 'object' ? value : { state: value }); }
    else S.profile[slot] = value;
    S.current = null;
    save();
    advance();
  }

  function parseSlot(slot, text) {
    const N = window.NLU;
    switch (slot) {
      case 'age': return N.parseAge(text);
      case 'income': { const r = N.parseIncome(text); return r ? r.amount : null; }
      case 'gender': return N.parseGender(text);
      case 'area': return N.parseArea(text);
      case 'occupation': return N.parseOccupation(text, true);
      case 'state': return N.parseState(text);
      case 'district': {
        const st = N.parseState(text);
        if (st?.district) return st.district;
        if (/pata nahi|पता नहीं|माहीत नाही|maahit nahi|don'?t know|not sure/i.test(text)) return '—';
        const clean = text.replace(/(जिला|ज़िला|जिल्हा|जिल्ह्यात|district|zila|jilla|mera|maza|माझा|मेरा|है|आहे|hai|aahe)/gi, '').trim();
        return clean && clean.length <= 40 ? clean : null;
      }
      default: return BOOL_SLOTS.includes(slot) ? N.parseYesNo(text) : null;
    }
  }

  function startIntent(intent) {
    S.intent = intent;
    if (intent === 'farmer' && !S.profile.occupation) S.profile.occupation = 'farmer';
    if (intent === 'women' && !S.profile.gender) S.profile.gender = 'f';
    bot(B().start[intent], { silent: true });
    S._prefix = B().start[intent];
    advance();
  }

  async function runMatch() {
    try {
      const r = await fetch('/api/match', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ profile: S.profile, intent: S.intent, lang: S.lang })
      });
      const { results } = await r.json();
      S.results = results;
      push({ role: 'card', type: 'results', data: results, lang: S.lang, id: Date.now() });
      const likely = results.filter((x) => x.status === 'likely').map((x) => shortName(x.name));
      const maybe = results.filter((x) => x.status === 'maybe').map((x) => shortName(x.name));
      if (likely.length) bot(B().found(likely.join(', ')), { chips: 'after' });
      else if (maybe.length) bot(B().maybeOnly(maybe.join(', ')), { chips: 'after' });
      else bot(B().none, { chips: 'after' });
      if (S.wantsApply && (likely.length || maybe.length)) { S.wantsApply = false; setTimeout(showApply, 400); }
      else if (S.wantsDocs && (likely.length || maybe.length)) { S.wantsDocs = false; setTimeout(showDocs, 400); }
    } catch {
      bot(S.lang === 'en' ? 'Could not reach the scheme database. Please check the server is running.' : 'योजना डेटाबेस से जुड़ नहीं पाए। सर्वर चालू है या नहीं, जाँचें।');
    }
  }

  const topResults = () => {
    const r = S.results || [];
    const likely = r.filter((x) => x.status === 'likely');
    return likely.length ? likely : r.filter((x) => x.status === 'maybe');
  };

  function showDocs() {
    const list = [...new Set(topResults().flatMap((r) => r.documents))];
    if (!list.length) return bot(B().noResultsYet);
    push({ role: 'card', type: 'docs', data: list, lang: S.lang, id: Date.now() });
    bot(B().docs(list.slice(0, 5).map((d) => d.split('(')[0].trim()).join(', ')), { chips: 'after' });
  }
  function showApply() {
    const r = topResults()[0];
    if (!r) return bot(B().noResultsYet);
    push({ role: 'card', type: 'apply', data: r, lang: S.lang, id: Date.now() });
    const text = `${B().apply(shortName(r.name))} ${r.apply.map((s, i) => `${i + 1}. ${s}`).join(' ')}`;
    S.lastBot = text;
    push({ role: 'bot', text: B().apply(shortName(r.name)) });
    setChips('after');
    speak(text);
  }
  function showTrack() {
    const list = topResults();
    if (!list.length) return bot(B().trackNone);
    push({ role: 'card', type: 'track', data: list, lang: S.lang, id: Date.now() });
    bot(B().track, { chips: 'after' });
  }

  async function askAI(text) {
    if (!aiEnabled) return bot(B().aiKeyNotSet, { chips: S.results ? 'after' : 'welcome' });
    push({ role: 'note', text: B().thinking });
    try {
      const r = await fetch('/api/ask', { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ question: text, lang: S.lang, profile: S.profile }) });
      const data = await r.json();
      if (data.answer) bot(data.answer, { chips: S.results ? 'after' : 'welcome' });
      else bot(B().aiKeyNotSet);
    } catch { bot(B().aiKeyNotSet); }
  }

  function handleInput(raw, opts = {}) {
    const text = String(raw || '').trim();
    if (!text) return;
    clearTimeout(silenceTimer);
    window.Voice.stopSpeaking();
    push({ role: 'user', text });
    const N = window.NLU;

    if (N.looksSensitive(text)) {
      const q = S.pending ? confirmText(S.pending.slot, S.pending.value) : (S.current ? B().ask[S.current] : '');
      return bot(`${B().privacy} ${q}`.trim(), { expect: Boolean(q) });
    }

    const cmd = N.detectCommand(text);
    if (cmd === 'restart') return restart();
    if (cmd === 'repeat') return speak(S.lastBot, Boolean(S.current || S.pending));

    // Waiting for yes/no on an important detail.
    if (S.pending) {
      const { slot, value } = S.pending;
      const yn = N.parseYesNo(text);
      const again = parseSlot(slot, text);
      if (again !== null && again !== value && yn !== true) { return askConfirm(slot, again); }
      if (yn === true) { S.pending = null; return commitSlot(slot, value); }
      if (yn === false) { S.pending = null; S.current = slot; return bot(`${B().reask} ${B().ask[slot]}`, { chips: T().chips[slot] ? slot : null, expect: true }); }
      return bot(`${B().unclear} ${confirmText(slot, value)}`, { chips: 'yesno', expect: true });
    }

    // Details volunteered in passing are remembered (age is confirmed before use).
    const vol = N.extractVolunteered(text);
    for (const [k, v] of Object.entries(vol)) {
      if (k === S.current || S.profile[k] !== undefined) continue;
      S.profile[k] = v;
      if (k === 'age') S.unconfirmed.age = true;
    }

    // Answering the current question.
    if (S.current) {
      const slot = S.current;
      const value = parseSlot(slot, text);
      if (value !== null && value !== undefined) {
        if (CONFIRM_SLOTS.includes(slot)) { S.current = null; return askConfirm(slot, value); }
        return commitSlot(slot, value);
      }
      if (cmd === 'docs' || cmd === 'apply' || cmd === 'track') {
        return bot(`${B().noResultsYet} ${B().ask[slot]}`, { expect: true });
      }
      if (Object.keys(vol).length) { S.current = null; return advance(); }
      return bot(`${B().unclear} ${B().ask[slot]}`, { chips: BOOL_SLOTS.includes(slot) ? 'yesno' : (T().chips[slot] ? slot : null), expect: true });
    }

    const intent = N.detectIntent(text);
    if (S.results) {
      if (cmd === 'docs') return showDocs();
      if (cmd === 'apply') return showApply();
      if (cmd === 'track') return showTrack();
      if (intent && intent !== S.intent) { S.results = null; return startIntent(intent); } // keeps earlier answers
      return askAI(text);
    }
    if (intent || Object.keys(vol).length) {
      if (cmd === 'apply') S.wantsApply = true;
      if (cmd === 'docs') S.wantsDocs = true;
      return startIntent(intent || 'general');
    }
    if (cmd === 'track') return bot(B().trackNone, { chips: 'welcome' });
    if (aiEnabled) return askAI(text);
    return bot(`${B().unclear} ${B().askNeed}`, { chips: 'welcome' });
  }

  function restart(quiet) {
    archive();
    window.Voice.stopSpeaking(); window.Voice.stopListening();
    const lang = S.lang;
    S = fresh(); S.lang = lang;
    chatEl.innerHTML = '';
    welcome(!quiet); // quiet = idle reset on a kiosk: don't talk to an empty room
  }

  function welcome(speakIt) {
    push({ role: 'note', text: T().disclaimer });
    bot(B().welcome, { chips: 'welcome', silent: !speakIt });
  }

  // ---------- language ----------
  function applyLang() {
    const L = T();
    document.documentElement.lang = S.lang;
    document.querySelectorAll('[data-i18n]').forEach((el) => { el.textContent = L[el.dataset.i18n]; });
    document.querySelectorAll('[data-i18n-placeholder]').forEach((el) => { el.placeholder = L[el.dataset.i18nPlaceholder]; });
    document.querySelectorAll('[data-i18n-title]').forEach((el) => { el.title = L[el.dataset.i18nTitle]; });
    document.querySelectorAll('.lang button').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.lang === S.lang)));
    $('#aiBadge').textContent = aiEnabled ? L.aiReady : L.keyNotSet;
  }
  function setLang(lang) {
    if (lang === S.lang) return;
    S.lang = lang;
    applyLang();
    const q = S.pending ? confirmText(S.pending.slot, S.pending.value) : (S.current ? B().ask[S.current] : B().askNeed);
    const chips = S.pending ? 'yesno' : S.current ? (BOOL_SLOTS.includes(S.current) ? 'yesno' : (T().chips[S.current] ? S.current : null)) : (S.results ? 'after' : 'welcome');
    bot(`${B().langSet} ${q}`, { chips, expect: Boolean(S.current || S.pending) });
  }

  // ---------- voice wiring ----------
  window.Voice.on({
    onListenStart() { micBtn.classList.add('listening'); captionEl.textContent = T().listening; clearTimeout(silenceTimer); },
    onListenEnd(gotFinal) {
      micBtn.classList.remove('listening');
      if (!gotFinal && captionEl.textContent === T().listening) captionEl.textContent = '';
    },
    onInterim(t) { captionEl.textContent = t; },
    onFinal(text, confidence) {
      captionEl.textContent = '';
      // Very low confidence on short input usually means noise — ask again instead of guessing.
      if (confidence > 0 && confidence < 0.35 && text.split(' ').length < 3) {
        push({ role: 'user', text });
        return bot(B().notHeard, { expect: true });
      }
      handleInput(text);
    },
    onError(err) {
      micBtn.classList.remove('listening');
      captionEl.textContent = '';
      if (err === 'no-speech') {
        if (!reminded && (S.current || S.pending)) {
          reminded = true;
          const q = S.pending ? confirmText(S.pending.slot, S.pending.value) : B().ask[S.current];
          bot(`${B().silence} ${q}`); // no auto-listen loop after a reminder
        }
      } else if (err === 'not-allowed' || err === 'service-not-allowed' || err === 'audio-capture') {
        // Say it once, then stop auto-listening so the message does not repeat every turn.
        if ($('#autoListen').checked || !S._micWarned) bot(B().micBlocked, { silent: true });
        $('#autoListen').checked = false;
        S._micWarned = true;
      }
      else if (err === 'network') bot(B().offline);
      else if (err === 'unsupported') bot(T().noSpeech);
    },
    onSpeakStart() { micBtn.classList.add('speaking'); micBtn.setAttribute('aria-label', T().speaking); },
    onSpeakEnd(finished) {
      micBtn.classList.remove('speaking');
      micBtn.removeAttribute('aria-label');
      if (finished && S._expect) {
        if ($('#autoListen').checked && window.Voice.supported.stt) setTimeout(() => window.Voice.listen(T().speechLang), 250);
        else armSilence();
      }
    }
  });

  micBtn.onclick = () => {
    if (!window.Voice.supported.stt) { bot(T().noSpeech); $('#textInput').focus(); return; }
    if (window.Voice.speaking) { window.Voice.stopSpeaking(); }
    window.Voice.listen(T().speechLang);
  };
  $('#repeatBtn').onclick = () => S.lastBot && speak(S.lastBot, Boolean(S.current || S.pending));
  $('#slowBtn').onclick = (e) => {
    slow = !slow;
    e.currentTarget.setAttribute('aria-pressed', String(slow));
    if (S.lastBot) speak(S.lastBot, Boolean(S.current || S.pending));
  };
  $('#restartBtn').onclick = () => restart();
  $('#textForm').onsubmit = (e) => {
    e.preventDefault();
    const v = $('#textInput').value;
    $('#textInput').value = '';
    handleInput(v);
  };
  document.querySelectorAll('.lang button').forEach((b) => { b.onclick = () => setLang(b.dataset.lang); });
  $('#historyBtn').onclick = () => {
    const list = JSON.parse(localStorage.getItem(SESSIONS_KEY) || '[]');
    const ul = $('#historyList');
    ul.innerHTML = list.length ? list.map((s) => `<li>${esc(s.found.join(', ') || '—')}<small>${new Date(s.date).toLocaleString('en-IN')} · ${esc(s.intent || '')} · ${esc(s.lang)}</small></li>`).join('')
      : `<li>${esc(T().noHistory)}</li>`;
    $('#historyDialog').showModal();
  };

  // ---------- boot ----------
  async function boot() {
    load();
    try { const c = await (await fetch('/api/config')).json(); aiEnabled = c.aiEnabled; } catch {}
    applyLang();
    if (!window.Voice.supported.stt) push({ role: 'note', text: T().noSpeech });
    if (S.messages.length) {
      renderAll();
      if (S.pending) setChips('yesno');
      else if (S.current) setChips(BOOL_SLOTS.includes(S.current) ? 'yesno' : (T().chips[S.current] ? S.current : null));
      else setChips(S.results ? 'after' : 'welcome');
    } else welcome(false); // browsers block speech before the first tap
  }
  boot();

  // Exposed for automated demo/testing in the console.
  // Tiles and side buttons start a topic directly, even mid-question, keeping answers already given.
  function startTopic(intent, label, preset) {
    clearTimeout(silenceTimer);
    window.Voice.stopSpeaking();
    push({ role: 'user', text: label });
    S.pending = null; S.current = null; S.results = null; S.wantsApply = false;
    if (preset) Object.assign(S.profile, preset);
    startIntent(intent);
  }

  window.SarkarSathi = { handleInput, startTopic, get state() { return S; }, restart };
})();
