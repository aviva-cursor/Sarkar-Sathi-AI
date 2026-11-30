// SarkarSathi AI — browser voice layer (Web Speech API). No API keys needed.
// Speech-to-text: SpeechRecognition (Chrome/Edge/Android Chrome, Safari partial).
// Text-to-speech: speechSynthesis with Indian-language voices where installed.
(function () {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  const synth = window.speechSynthesis;
  let rec = null, listening = false, speaking = false, voices = [];
  let handlers = {};

  function loadVoices() { voices = synth ? synth.getVoices() : []; }
  if (synth) { loadVoices(); synth.onvoiceschanged = loadVoices; }

  // Web Speech does not expose a standard voice-gender property in every browser.
  // Prefer explicitly female system voices by metadata/name, then prefer the
  // requested language. Keep this selection centralized so every assistant
  // response uses the same female-first policy.
  const FEMALE_VOICE_HINTS = /female|woman|girl|samantha|ava|sara|sarah|zira|heera|kalpana|lekha|aditi|raveena|priya|neerja|swara|kavya|pallavi|veena|sangeeta|meera|aarohi|isha|susan|jenny|aria|natasha|siri.*female/i;
  const MALE_VOICE_HINTS = /male|man|boy|david|mark|george|james|daniel|thomas|rishi|ravi|valluvar|hemant|madhur|alex/i;

  function voiceGender(v) {
    const meta = String(v.gender || v.voiceGender || '').toLowerCase();
    if (meta === 'female' || meta === 'f') return 'female';
    if (meta === 'male' || meta === 'm') return 'male';
    if (FEMALE_VOICE_HINTS.test(v.name || '')) return 'female';
    if (MALE_VOICE_HINTS.test(v.name || '')) return 'male';
    return 'unknown';
  }

  function pickVoice(lang) {
    const base = String(lang || 'hi-IN').split('-')[0].toLowerCase();
    const languageVoices = voices.filter((v) => v.lang && v.lang.toLowerCase().startsWith(base));
    const exactVoices = languageVoices.filter((v) => v.lang.toLowerCase() === String(lang || '').toLowerCase());
    const female = [...exactVoices, ...languageVoices]
      .filter((v, i, a) => a.indexOf(v) === i && voiceGender(v) === 'female');
    if (female.length) return female[0];

    // Marathi installations often expose only Hindi voices; use a known female
    // Hindi voice as a fallback when no Marathi female voice is installed.
    if (base === 'mr') {
      const hindiFemale = voices.find((v) => v.lang && v.lang.toLowerCase().startsWith('hi') && voiceGender(v) === 'female');
      if (hindiFemale) return hindiFemale;
    }

    // Unknown-gender voices are a last resort only when no female voice is exposed.
    const neutral = [...exactVoices, ...languageVoices].find((v) => voiceGender(v) === 'unknown');
    if (neutral) return neutral;
    return voices.find((v) => voiceGender(v) === 'female') || null;
  }

  // Ask once for the mic with noise suppression / echo cancellation. Browsers that support these
  // constraints apply them to the capture device; it also surfaces the permission prompt early.
  let primed = false;
  async function primeMic() {
    if (primed || !navigator.mediaDevices?.getUserMedia) return true;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { noiseSuppression: true, echoCancellation: true, autoGainControl: true } });
      stream.getTracks().forEach((t) => t.stop());
      primed = true;
      return true;
    } catch (e) {
      return false;
    }
  }

  function stopSpeaking() {
    if (synth && (synth.speaking || synth.pending)) synth.cancel();
    if (speaking) { speaking = false; handlers.onSpeakEnd?.(false); }
  }

  // Chrome cuts off long utterances, so speak sentence by sentence.
  function chunk(text) {
    return String(text)
      .replace(/https?:\/\/\S+/g, '')
      .split(/(?<=[।.?!])\s+/)
      .map((s) => s.trim())
      .filter(Boolean);
  }

  function speak(text, { lang, slow } = {}) {
    stopSpeaking();
    if (!synth || !text) { handlers.onSpeakEnd?.(true); return; }
    const parts = chunk(text);
    const voice = pickVoice(lang);
    speaking = true;
    handlers.onSpeakStart?.();
    parts.forEach((p, i) => {
      const u = new SpeechSynthesisUtterance(p);
      u.lang = voice?.lang || lang;
      if (voice) u.voice = voice;
      u.rate = slow ? 0.72 : 0.95;
      // A natural, slightly brighter pitch complements the female-first voice selection.
      u.pitch = 1.05;
      if (i === parts.length - 1) {
        u.onend = () => { if (speaking) { speaking = false; handlers.onSpeakEnd?.(true); } };
        u.onerror = () => { if (speaking) { speaking = false; handlers.onSpeakEnd?.(true); } };
      }
      synth.speak(u);
    });
  }

  async function listen(lang) {
    if (!SR) { handlers.onError?.('unsupported'); return; }
    stopSpeaking(); // user barge-in: interrupt the assistant
    if (listening) { try { rec.stop(); } catch {} return; }
    const ok = await primeMic();
    if (!ok) { handlers.onError?.('not-allowed'); return; }
    rec = new SR();
    rec.lang = lang;
    rec.interimResults = true;
    rec.maxAlternatives = 3;
    rec.continuous = false;
    let finalSent = false;
    rec.onstart = () => { listening = true; handlers.onListenStart?.(); };
    rec.onresult = (e) => {
      let interim = '';
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const r = e.results[i];
        if (r.isFinal && !finalSent) {
          finalSent = true;
          const best = r[0];
          handlers.onFinal?.(best.transcript.trim(), best.confidence);
        } else interim += r[0].transcript;
      }
      if (interim) handlers.onInterim?.(interim);
    };
    rec.onerror = (e) => { if (e.error !== 'aborted') handlers.onError?.(e.error); };
    rec.onend = () => { listening = false; handlers.onListenEnd?.(finalSent); };
    try { rec.start(); } catch (err) { listening = false; handlers.onError?.('start-failed'); }
  }

  function stopListening() { if (rec && listening) { try { rec.abort(); } catch {} } }

  window.Voice = {
    supported: { stt: Boolean(SR), tts: Boolean(synth) },
    on(h) { handlers = { ...handlers, ...h }; },
    speak, stopSpeaking, listen, stopListening,
    get listening() { return listening; },
    get speaking() { return speaking; }
  };
})();
