# Sarkar-Sathi-AI
Scaler Wispr Flow Hackathon

# SarkarSathi AI — आपकी भाषा, आपका अधिकार

A voice-first assistant that helps Indian citizens find government welfare schemes, check likely eligibility, see which documents to keep ready and learn how to apply — by speaking Hindi, Marathi, English, Hinglish or Marathi-English.

> SarkarSathi AI gives guidance, not official government approval. Scheme data in this prototype is summarised from official sources (reviewed 29 Nov 2026) and must be verified on the official portal before applying.

## Run it (one command)

```bash
docker compose up --build
```

Open **http://localhost:3000** for the **kiosk screen** (landscape touchscreen, as installed at a Jan Seva Kendra / CSC). The phone layout is at **http://localhost:3000/mobile**. No API keys and no `.env` file are needed.

### Kiosk screen
- Home: village family illustration, the big mic, a rotating example question, five action buttons (talk in your language, eligibility, documents, how to apply, application status) and six scheme tiles (pension, farmer, women, worker, financial support, all schemes).
- During a conversation the illustration is replaced by a **"your details" panel** showing exactly what the assistant understood, so mistakes are easy to spot.
- Tiles and action buttons switch topic at any time and keep answers already given.
- **Shared-device privacy**: nothing is saved in the browser; after 75 seconds of inactivity a "Are you still there?" countdown appears and the conversation is erased after 15 more seconds.
- Scales from 1366×768 to 1920×1080 kiosk screens; full-screen button included. It uses no Government of India emblem or "Government of India" label, because the State Emblem's use is legally restricted and the app gives guidance, not official approval.

Without Docker: `node server.js` (Node 18+, no `npm install` needed — zero dependencies).

Voice works best in **Chrome or Edge** (desktop or Android). The browser asks for microphone permission on the first tap. Firefox has no speech recognition, so the app falls back to typing and tap-buttons.

## Kiosk mode — http://localhost:3000/kiosk

A full-screen layout for touchscreen kiosks at Gram Panchayats, CSC centres and Jan Seva Kendras (designed for landscape 1366×768 to 1920×1080; stacks on portrait screens). It runs the same conversation engine as the mobile app.

- **Home screen**: large breathing mic, a rotating example question you can tap, five "what you can do" tiles (language, eligibility, documents, application help, status) and six scheme categories (pension, farmer, women, worker, financial support, view all).
- **Conversation screen**: the chat takes the centre; a **"your details" panel** on the left shows exactly what the assistant understood (age, district, income…) so a visitor can spot a mishearing immediately.
- **Scheme catalogue** ("View all schemes") lists every scheme with benefits, rules and the official link.
- **Built for a shared device**: nothing is saved in the browser and no history is shown. After 75 seconds without activity a countdown appears; 15 seconds later the conversation and details are erased and the kiosk returns home silently. A stuck voice can delay this by at most 60 seconds.
- **Full-screen button**; for a locked-down kiosk, launch Chrome with `--kiosk http://localhost:3000/kiosk`.
- The "Worker schemes" and "Financial support" tiles run the general eligibility check (occupation pre-filled for workers); dedicated schemes such as e-Shram, PM-SYM or Mudra are not in the database yet.
- The Government of India emblem is deliberately not used: its use is restricted by law, and SarkarSathi AI is a guidance tool, not an official government service.

## What works in this prototype

- **Voice in, voice out**: tap the mic, speak naturally; the assistant replies aloud and on screen. Speech recognition uses `hi-IN`, `mr-IN` or `en-IN`; replies use the female Indian voice where installed (Marathi falls back to a Hindi female voice when available). The assistant also uses feminine first-person grammar in Hindi and Marathi.
- **One question at a time** with memory: age, state, district, village/town, family income, occupation and scheme-specific questions (BPL card, land ownership, LPG, pregnancy, pucca house). Details said in passing ("main 62 saal ka kisan hoon, Nashik se") are captured and not asked again. Naming a district such as Pune or Nashik fills the state automatically.
- **Confirmation of important details**: "मैंने समझा आपकी उम्र 68 साल है। क्या ये सही है?" with Yes / No buttons. Saying "नहीं, 50 हज़ार" corrects the value directly.
- **Understands how people actually speak**: "डेढ़ लाख", "50 hazaar", "5000 mahina" (converted to yearly), "300 रुपये रोज", "बासठ", "हो / होय / नाही", Devanagari digits.
- **Eligibility matching** against 9 schemes: IGNOAPS, Shravanbal (Maharashtra), PM-KISAN, PM Fasal Bima, PMAY-Gramin, PMAY-Urban 2.0, Majhi Ladki Bahin (Maharashtra), PM Ujjwala, PM Matru Vandana. Each result is labelled **Likely eligible / Need more information / Does not meet known criteria**, with the reasons, benefits, rules, documents and official links. Nothing is ever shown as approved.
- **Document checklist** ("कौनसे documents चाहिए?") with tick-boxes, **application steps** ("अप्लाई कैसे करें") including where to get the acknowledgement number, and **status tracking** guidance to the official tracking portals. The prototype never invents an application status.
- **Voice problems handled**: low-confidence recognition → "माफ़ कीजिए, आपकी आवाज़ साफ़ नहीं आई"; silence → one gentle reminder and the question repeated; unclear answers → re-ask with tap-buttons; tap the mic while it is speaking to interrupt; noise suppression and echo cancellation requested from the mic where the browser supports it.
- **Accessibility**: large buttons (46px+), high contrast, light/dark mode, on-screen transcript, repeat button on every reply, slow-speech mode, auto-listen toggle, minimal typing.
- **Privacy**: never asks for Aadhaar, OTP, passwords or bank account numbers. If a user starts saying a long number or "OTP", the assistant stops them. The server keeps only a whitelist of non-identifying profile fields and stores nothing; conversation history lives only in the user's own browser.
- **Optional AI answers**: set `ANTHROPIC_API_KEY` to let Claude answer free-form questions, restricted to the scheme facts in the database. Without a key the badge shows "AI answers: key not set" and the rule engine handles everything.

## Architecture

```
Browser (public/)                                 Node server (server.js, zero deps)
┌───────────────────────────────────────┐        ┌─────────────────────────────────┐
│ voice.js  Web Speech API: STT + TTS   │        │ GET  /api/config  key status    │
│ nlu.js    Hindi/Marathi/English parser│  JSON  │ POST /api/match   eligibility   │
│ app.js    dialog manager, slots,      │ ─────▶ │ POST /api/ask     optional LLM  │
│           confirmations, cards        │        │ src/engine.js     rule engine   │
│ i18n.js   all text in hi / mr / en    │        │ data/schemes.json scheme DB     │
└───────────────────────────────────────┘        └─────────────────────────────────┘
```

- `data/schemes.json` — structured scheme database: names, benefits, rules, documents and application steps in three languages, plus official apply / track / source URLs.
- `src/engine.js` — one rule function per scheme returning `likely | maybe | no`, reasons and missing details. Unknown details never yield "likely".
- `test/engine.test.js` — 13 tests covering the three required journeys and safety cases (`npm test`).

## Environment variables

All optional (see `.env.example`):

| Variable | Purpose |
|---|---|
| `PORT` | Port to serve on (default 3000) |
| `ANTHROPIC_API_KEY` | Enables free-form AI answers. Leave empty to run without |
| `AI_MODEL` | Claude model id (default `claude-sonnet-5-5`) |

## Demo script (≤ 3 minutes)

Use Chrome. Tap the mic and speak each user line.

**Journey 1 — senior citizen (Hindi, ~60s)**
"मुझे सरकारी पेंशन कैसे मिलेगी?" → "अड़सठ साल" → "हाँ" → "नाशिक" → "गाँव में" → "अठारह हज़ार" → "हाँ" → "हाँ, पीला राशन कार्ड है" → results: IGNOAPS and Shravanbal likely → "कौनसे documents चाहिए?" → "अप्लाई कैसे करें?"
(Shravanbal needs age 65+, so use 68 for this demo; try 62 afterwards to show "does not meet known criteria" with the reason.)

**Journey 2 — farmer (Marathi, ~50s)**
Switch to मराठी. "शेतकरी योजनेसाठी अर्ज कसा करू?" → "पंचेचाळीस" → "हो" → "लातूर" → "गावात" → "हो, जमीन माझ्या नावावर आहे" → "नाही" → "दीड लाख" → "हो" → PM-KISAN and crop insurance likely, application steps shown automatically.

**Journey 3 — woman (Hinglish, ~50s)**
Back to हिंदी. "Mahilaon ke liye kaun si yojana hai?" → "34" → "haan" → "Pune" → "shahar" → "1 lakh 20 hazaar" → "haan" → "nahi" → "nahi" → "nahi" → Ladki Bahin likely, Ujjwala needs verification → "kaagaz kaun se chahiye".

**Show the voice safeguards (~20s)**: stay silent to trigger the reminder; say "mera aadhaar 1234 5678 9012" to show the privacy stop; tap the mic mid-reply to interrupt; tap "धीरे बोलें".

## Deploying a live link (optional)

Any Docker host works. On Render: New → Web Service → connect this repo → runtime Docker → port 3000. Speech recognition needs HTTPS (or localhost), which Render provides.

## Limits of this prototype

- Speech recognition relies on the browser's built-in engine (Chrome sends audio to Google's speech service). Production plan: Bhashini / AI4Bharat models for more Indian languages and on-premise control.
- State-specific schemes are included for Maharashtra only; other states get central schemes.
- No official application-status APIs are integrated; the assistant links to official tracking portals instead.

## License

MIT
