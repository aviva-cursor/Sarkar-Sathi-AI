// SarkarSathi AI — zero-dependency Node.js server.
// Starts without any API keys. The optional AI answer feature reports "key not set".
const http = require('http');
const fs = require('fs');
const path = require('path');
const { matchSchemes } = require('./src/engine');

const PORT = Number(process.env.PORT) || 3000;
const PUBLIC_DIR = path.join(__dirname, 'public');
const DB = JSON.parse(fs.readFileSync(path.join(__dirname, 'data', 'schemes.json'), 'utf8'));

const AI_KEY = process.env.ANTHROPIC_API_KEY || '';
const AI_MODEL = process.env.AI_MODEL || 'claude-sonnet-5-5';

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.webmanifest': 'application/manifest+json'
};

function sendJSON(res, code, body) {
  res.writeHead(code, { 'Content-Type': MIME['.json'], 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(body));
}

function readBody(req, limit = 64 * 1024) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (c) => {
      size += c.length;
      if (size > limit) { reject(new Error('too_large')); req.destroy(); return; }
      chunks.push(c);
    });
    req.on('end', () => {
      try { resolve(chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : {}); }
      catch { reject(new Error('bad_json')); }
    });
    req.on('error', reject);
  });
}

// Keep only known profile fields with safe types — never store identifiers.
const PROFILE_FIELDS = {
  age: 'number', income: 'number', gender: 'string', state: 'string', district: 'string',
  area: 'string', occupation: 'string', bpl: 'boolean', ownsLand: 'boolean', taxOrGovt: 'boolean',
  hasLpg: 'boolean', pregnant: 'boolean', ownsPucca: 'boolean'
};
function cleanProfile(p = {}) {
  const out = {};
  for (const [k, t] of Object.entries(PROFILE_FIELDS)) {
    if (typeof p[k] === t) out[k] = t === 'string' ? p[k].slice(0, 60) : p[k];
  }
  return out;
}

function schemeContext(lang) {
  return DB.schemes.map((s) =>
    `- ${s.name.en}: ${s.rules.en} Benefit: ${s.benefit.en} Apply: ${s.applyUrl}`).join('\n');
}

async function askAI({ question, lang, profile }) {
  const langName = { hi: 'Hindi (Devanagari script)', mr: 'Marathi (Devanagari script)', kn: 'Kannada', ta: 'Tamil', en: 'simple English' }[lang] || 'Hindi';
  const system = [
    'You are SarkarSathi AI, a guide that helps Indian citizens understand government welfare schemes.',
    `Reply in ${langName}, in at most 4 short, simple sentences suitable for reading aloud to someone with limited literacy.`,
    'Use ONLY the scheme facts below. If the answer is not in them, say you are not sure and suggest the official portal or the nearest Tehsil / Gram Panchayat / CSC centre.',
    'Never guarantee approval. Never ask for Aadhaar numbers, OTPs, passwords or bank account numbers.',
    'Never invent application statuses, amounts, deadlines or eligibility rules.',
    '', 'Scheme facts:', schemeContext(lang),
    '', `Known user details (may be partial): ${JSON.stringify(profile)}`
  ].join('\n');

  const r = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-api-key': AI_KEY,
      'anthropic-version': '2023-06-01'
    },
    body: JSON.stringify({
      model: AI_MODEL,
      max_tokens: 400,
      system,
      messages: [{ role: 'user', content: String(question).slice(0, 800) }]
    })
  });
  if (!r.ok) throw new Error(`ai_http_${r.status}`);
  const data = await r.json();
  return (data.content || []).filter((b) => b.type === 'text').map((b) => b.text).join('\n').trim();
}

function serveStatic(req, res) {
  const urlPath = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  // The kiosk is the main screen; the phone layout stays available at /mobile.
  const routes = { '/': 'kiosk.html', '/kiosk': 'kiosk.html', '/kiosk/': 'kiosk.html', '/mobile': 'index.html', '/mobile/': 'index.html' };
  let filePath = path.normalize(path.join(PUBLIC_DIR, routes[urlPath] || urlPath));
  if (!filePath.startsWith(PUBLIC_DIR)) { res.writeHead(403); res.end('Forbidden'); return; }
  fs.stat(filePath, (err, st) => {
    if (err || !st.isFile()) filePath = path.join(PUBLIC_DIR, 'kiosk.html'); // fallback to the main screen
    fs.readFile(filePath, (e, buf) => {
      if (e) { res.writeHead(500); res.end('Server error'); return; }
      res.writeHead(200, { 'Content-Type': MIME[path.extname(filePath)] || 'application/octet-stream' });
      res.end(buf);
    });
  });
}

const server = http.createServer(async (req, res) => {
  const { pathname, searchParams } = new URL(req.url, 'http://x');
  try {
    if (pathname === '/api/health') return sendJSON(res, 200, { ok: true });

    if (pathname === '/api/config') {
      return sendJSON(res, 200, {
        aiEnabled: Boolean(AI_KEY),
        aiStatus: AI_KEY ? 'ready' : 'key_not_set',
        dataReviewed: DB.meta.lastReviewed,
        dataNote: DB.meta.note
      });
    }

    if (pathname === '/api/schemes' && req.method === 'GET') {
      const lang = searchParams.get('lang') || 'hi';
      return sendJSON(res, 200, { schemes: matchSchemes(DB, {}, 'general', lang).length, meta: DB.meta });
    }

    if (pathname === '/api/catalog' && req.method === 'GET') {
      const requestedLang = searchParams.get('lang');
      const L = ['en', 'hi', 'mr'].includes(requestedLang) ? requestedLang : 'hi';
      const schemes = DB.schemes.map((s) => ({
        id: s.id, level: s.level, intents: s.intents, name: s.name[L], benefit: s.benefit[L], rules: s.rules[L],
        applyUrl: s.applyUrl, sourceUrl: s.sourceUrl
      }));
      return sendJSON(res, 200, { schemes, reviewed: DB.meta.lastReviewed });
    }

    if (pathname === '/api/match' && req.method === 'POST') {
      const body = await readBody(req);
      const results = matchSchemes(DB, cleanProfile(body.profile), body.intent || 'general', body.lang || 'hi');
      return sendJSON(res, 200, { results, reviewed: DB.meta.lastReviewed });
    }

    if (pathname === '/api/ask' && req.method === 'POST') {
      if (!AI_KEY) return sendJSON(res, 200, { error: 'key_not_set' });
      const body = await readBody(req);
      if (!body.question) return sendJSON(res, 400, { error: 'no_question' });
      const answer = await askAI({ question: body.question, lang: body.lang || 'hi', profile: cleanProfile(body.profile) });
      return sendJSON(res, 200, { answer });
    }

    if (pathname.startsWith('/api/')) return sendJSON(res, 404, { error: 'not_found' });
    return serveStatic(req, res);
  } catch (err) {
    console.error(err.message);
    return sendJSON(res, 500, { error: 'server_error' });
  }
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`SarkarSathi AI running on http://localhost:${PORT}`);
  console.log(`AI answers: ${AI_KEY ? 'enabled' : 'key not set — built-in rule engine only'}`);
});
