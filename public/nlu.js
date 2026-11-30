// SarkarSathi AI — lightweight understanding of Hindi, Marathi, English, Hinglish and
// Marathi-English speech transcripts. Works fully offline; no AI key required.
(function (root) {
  const DEV_DIGITS = { '०': 0, '१': 1, '२': 2, '३': 3, '४': 4, '५': 5, '६': 6, '७': 7, '८': 8, '९': 9 };

  function normalize(text) {
    return String(text || '')
      .normalize('NFC')
      .toLowerCase()
      .replace(/[०-९]/g, (d) => DEV_DIGITS[d])
      .replace(/(\d),(?=\d)/g, '$1')          // 1,20,000 → 120000
      .replace(/₹|rs\.?|rupaye|rupaiye|rupees?|रुपये|रुपए|रुपया/g, ' ')
      .replace(/[,!?।॥"'():;]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }
  const tokens = (t) => normalize(t).split(' ').filter(Boolean);
  // Keyword lists are compared in NFC too, so nukta letters (ज़, ड़) match however they were typed.
  const nf = (w) => w.normalize('NFC');
  const hasExact = (toks, list) => toks.some((t) => list.some((w) => nf(w) === t));
  const hasPrefix = (toks, list) => toks.some((t) => list.some((w) => t.startsWith(nf(w))));
  const hasPhrase = (text, list) => { const n = ' ' + normalize(text) + ' '; return list.some((p) => n.includes(' ' + nf(p) + ' ')); };

  const NUMBER_WORDS = {
    // small numbers (used with lakh / hazaar)
    ek: 1, one: 1, 'एक': 1, do: 2, two: 2, 'दो': 2, 'दोन': 2, teen: 3, three: 3, 'तीन': 3,
    char: 4, chaar: 4, four: 4, 'चार': 4, paanch: 5, panch: 5, five: 5, 'पाँच': 5, 'पांच': 5, 'पाच': 5,
    das: 10, ten: 10, 'दस': 10, 'दहा': 10, six: 6, seven: 7, eight: 8, nine: 9,
    twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90,
    dedh: 1.5, 'डेढ़': 1.5, 'डेढ': 1.5, 'दीड': 1.5, dhai: 2.5, 'ढाई': 2.5, 'अडीच': 2.5, adha: 0.5, 'आधा': 0.5, 'अर्धा': 0.5,
    // tens and common ages (Hinglish)
    bees: 20, tees: 30, chalis: 40, chaalis: 40, pachas: 50, pachaas: 50, saath: 60, sath: 60,
    iksath: 61, ikasath: 61, basath: 62, baasath: 62, tirsath: 63, tiresath: 63, chausath: 64, chaunsath: 64,
    painsath: 65, pensath: 65, chhiyasath: 66, sarsath: 67, adsath: 68, unhattar: 69, sattar: 70,
    ikhattar: 71, bahattar: 72, pachattar: 75, assi: 80, assee: 80, nabbe: 90,
    // Hindi Devanagari
    'बीस': 20, 'तीस': 30, 'चालीस': 40, 'पचास': 50, 'साठ': 60, 'इकसठ': 61, 'बासठ': 62, 'तिरसठ': 63, 'चौंसठ': 64,
    'पैंसठ': 65, 'छियासठ': 66, 'सड़सठ': 67, 'अड़सठ': 68, 'उनहत्तर': 69, 'सत्तर': 70, 'इकहत्तर': 71, 'बहत्तर': 72,
    'पचहत्तर': 75, 'अस्सी': 80, 'नब्बे': 90,
    // Marathi Devanagari
    'वीस': 20, 'चाळीस': 40, 'पन्नास': 50, 'एकसष्ट': 61, 'बासष्ट': 62, 'त्रेसष्ट': 63, 'चौसष्ट': 64, 'पासष्ट': 65,
    'सहासष्ट': 66, 'पंचाहत्तर': 75, 'ऐंशी': 80, 'नव्वद': 90,
    // teens and mid-tens (Hindi / Marathi / Hinglish)
    gyarah: 11, barah: 12, terah: 13, chaudah: 14, pandrah: 15, solah: 16, satrah: 17, atharah: 18, unnis: 19,
    pachees: 25, paintees: 35, chautees: 34, paintalis: 45, pachpan: 55,
    'ग्यारह': 11, 'बारह': 12, 'तेरह': 13, 'चौदह': 14, 'पंद्रह': 15, 'सोलह': 16, 'सत्रह': 17, 'अठारह': 18, 'उन्नीस': 19,
    'पच्चीस': 25, 'चौंतीस': 34, 'पैंतीस': 35, 'पैंतालीस': 45, 'पचपन': 55,
    'अकरा': 11, 'बारा': 12, 'तेरा': 13, 'चौदा': 14, 'पंधरा': 15, 'सोळा': 16, 'सतरा': 17, 'अठरा': 18, 'एकोणीस': 19,
    'पंचवीस': 25, 'चौतीस': 34, 'पस्तीस': 35, 'पंचेचाळीस': 45, 'पंचावन्न': 55
  };
  // Speech engines encode nukta letters (ड़, ज़) either precomposed or as two code points — compare in NFC.
  for (const k of Object.keys(NUMBER_WORDS)) NUMBER_WORDS[k.normalize('NFC')] = NUMBER_WORDS[k];
  const MULTIPLIERS = {
    hazar: 1000, hazaar: 1000, hajar: 1000, hajaar: 1000, thousand: 1000, k: 1000, 'हजार': 1000, 'हज़ार': 1000,
    lakh: 100000, lakhs: 100000, lac: 100000, lacs: 100000, laakh: 100000, 'लाख': 100000
  };

  for (const k of Object.keys(MULTIPLIERS)) MULTIPLIERS[k.normalize('NFC')] = MULTIPLIERS[k];

  // Returns the first number expressed in the text, combining "1.5 lakh", "dedh lakh", "50 hazaar".
  function parseNumber(text) {
    let total = 0, cur = null, found = false;
    for (const raw of tokens(text)) {
      const t = raw.replace(/[^0-9.a-z\u0900-\u097F]/g, '');
      const num = /^\d+(\.\d+)?$/.test(t) ? parseFloat(t) : (/^\d+/.test(t) ? parseFloat(t) : NUMBER_WORDS[t]);
      if (num !== undefined && !Number.isNaN(num)) {
        if (cur !== null && found && cur % 10 === 0 && cur >= 20 && cur < 100 && num < 10) { cur += num; continue; } // "sixty two"
        if (cur !== null && found && !MULTIPLIERS[t]) break; // second separate number — stop
        cur = num; found = true;
        const suffix = t.replace(/^[\d.]+/, '');               // "50k", "2lakh"
        if (MULTIPLIERS[suffix]) { total += cur * MULTIPLIERS[suffix]; cur = null; }
        continue;
      }
      if (MULTIPLIERS[t] && found) { total += (cur ?? 1) * MULTIPLIERS[t]; cur = null; continue; }
      if (MULTIPLIERS[t] && !found) { total += MULTIPLIERS[t]; found = true; continue; }
      if (found && cur === null) break;
    }
    if (!found) return null;
    return Math.round(total + (cur ?? 0));
  }

  function parseAge(text) {
    const n = parseNumber(text);
    return n !== null && n >= 1 && n <= 120 ? n : null;
  }

  const ZERO_INCOME = ['kuch nahi', 'kuchh nahi', 'koi nahi', 'kuch bhi nahi', 'no income', 'zero', 'nothing',
    'कुछ नहीं', 'कुछ भी नहीं', 'कोई नहीं', 'काही नाही', 'काहीच नाही', 'शून्य'];
  const MONTHLY = ['mahina', 'mahine', 'mahinā', 'mahinay', 'month', 'monthly', 'mahinyala', 'महीना', 'महीने', 'महिना', 'महिन्याला', 'महिन्याचे', 'दरमहा', 'मासिक', 'har'];
  const DAILY = ['roz', 'rozana', 'din', 'daily', 'day', 'रोज़', 'रोज', 'रोजाना', 'दिन', 'दिवसाला', 'दररोज'];

  // Returns { amount (yearly), basis: 'year'|'month'|'day' } or null.
  function parseIncome(text) {
    if (hasPhrase(text, ZERO_INCOME)) return { amount: 0, basis: 'year' };
    const n = parseNumber(text);
    if (n === null) return null;
    const toks = tokens(text);
    if (hasPrefix(toks, MONTHLY.filter((w) => w !== 'har'))) return { amount: n * 12, basis: 'month' };
    if (hasPrefix(toks, DAILY)) return { amount: n * 300, basis: 'day' }; // ~300 working days, confirmed with user
    return { amount: n, basis: 'year' };
  }

  const YES = ['haan', 'han', 'ha', 'haa', 'haanji', 'hanji', 'ji', 'jee', 'yes', 'yeah', 'yep', 'sahi', 'theek', 'thik',
    'bilkul', 'correct', 'right', 'ok', 'okay', 'ho', 'hoy', 'barobar', 'हाँ', 'हां', 'हा', 'जी', 'हो', 'होय', 'बरोबर',
    'सही', 'ठीक', 'बिलकुल', 'बिल्कुल', 'है', 'आहे', 'hai', 'aahe', 'ahe'];
  const NO = ['nahi', 'nahin', 'nai', 'na', 'no', 'nope', 'galat', 'wrong', 'nako', 'nahi.', 'नहीं', 'नही', 'ना', 'नाही',
    'नको', 'गलत', 'चूक', 'nahi hai'];
  function parseYesNo(text) {
    const toks = tokens(text);
    if (hasExact(toks, NO)) return false;
    if (hasExact(toks, YES)) return true;
    return null;
  }

  const GENDER = {
    f: ['mahila', 'aurat', 'stree', 'stri', 'istri', 'female', 'woman', 'lady', 'bai', 'महिला', 'औरत', 'स्त्री', 'बाई'],
    m: ['purush', 'aadmi', 'admi', 'male', 'man', 'mard', 'gents', 'पुरुष', 'आदमी', 'मर्द', 'पुरूष']
  };
  function parseGender(text) {
    const toks = tokens(text);
    if (hasExact(toks, GENDER.f) || hasPrefix(toks, ['महिला', 'स्त्री'])) return 'f';
    if (hasExact(toks, GENDER.m) || hasPrefix(toks, ['पुरुष'])) return 'm';
    return null;
  }

  const AREA = {
    rural: ['gaon', 'gaav', 'gav', 'gaanv', 'gao', 'village', 'rural', 'gramin', 'dehat', 'गाँव', 'गांव', 'गाव', 'ग्रामीण', 'देहात', 'खेड'],
    urban: ['shahar', 'sheher', 'shehar', 'city', 'town', 'urban', 'nagar', 'शहर', 'शहरी', 'नगर']
  };
  function parseArea(text) {
    const toks = tokens(text);
    if (hasPrefix(toks, AREA.rural)) return 'rural';
    if (hasPrefix(toks, AREA.urban)) return 'urban';
    return null;
  }

  // Districts / big towns imply the state and fill the district too.
  const MH_PLACES = {
    mumbai: 'Mumbai', pune: 'Pune', thane: 'Thane', nashik: 'Nashik', nagpur: 'Nagpur', aurangabad: 'Chhatrapati Sambhajinagar',
    sambhajinagar: 'Chhatrapati Sambhajinagar', kolhapur: 'Kolhapur', solapur: 'Solapur', satara: 'Satara', sangli: 'Sangli',
    latur: 'Latur', nanded: 'Nanded', ahmednagar: 'Ahilyanagar', ahilyanagar: 'Ahilyanagar', ratnagiri: 'Ratnagiri', palghar: 'Palghar',
    raigad: 'Raigad', jalgaon: 'Jalgaon', amravati: 'Amravati', akola: 'Akola', beed: 'Beed', dhule: 'Dhule', wardha: 'Wardha',
    yavatmal: 'Yavatmal', chandrapur: 'Chandrapur', osmanabad: 'Dharashiv', dharashiv: 'Dharashiv', parbhani: 'Parbhani',
    'मुंबई': 'Mumbai', 'पुणे': 'Pune', 'ठाणे': 'Thane', 'नाशिक': 'Nashik', 'नागपूर': 'Nagpur', 'नागपुर': 'Nagpur',
    'कोल्हापूर': 'Kolhapur', 'सोलापूर': 'Solapur', 'सातारा': 'Satara', 'लातूर': 'Latur', 'नांदेड': 'Nanded', 'जळगाव': 'Jalgaon',
    'अमरावती': 'Amravati', 'पालघर': 'Palghar', 'रायगड': 'Raigad', 'रत्नागिरी': 'Ratnagiri', 'बीड': 'Beed', 'सांगली': 'Sangli',
    'अहिल्यानगर': 'Ahilyanagar', 'अहमदनगर': 'Ahilyanagar', 'यवतमाळ': 'Yavatmal', 'चंद्रपूर': 'Chandrapur', 'धुळे': 'Dhule'
  };
  const STATES = {
    maharashtra: ['maharashtra', 'maharastra', 'maharashtr', 'maharashtra.', 'महाराष्ट्र'],
    'uttar pradesh': ['uttar pradesh', 'uttarpradesh', 'उत्तर प्रदेश', 'यूपी'],
    bihar: ['bihar', 'बिहार'], 'madhya pradesh': ['madhya pradesh', 'मध्य प्रदेश'], rajasthan: ['rajasthan', 'राजस्थान'],
    gujarat: ['gujarat', 'gujrat', 'गुजरात'], karnataka: ['karnataka', 'कर्नाटक'], telangana: ['telangana', 'तेलंगाना'],
    'andhra pradesh': ['andhra', 'आंध्र'], 'tamil nadu': ['tamil nadu', 'tamilnadu', 'तमिलनाडु'], kerala: ['kerala', 'केरल', 'केरळ'],
    'west bengal': ['bengal', 'बंगाल'], odisha: ['odisha', 'orissa', 'ओडिशा'], punjab: ['punjab', 'पंजाब'], haryana: ['haryana', 'हरियाणा'],
    delhi: ['delhi', 'दिल्ली'], jharkhand: ['jharkhand', 'झारखंड'], chhattisgarh: ['chhattisgarh', 'छत्तीसगढ़'], assam: ['assam', 'असम'],
    goa: ['goa', 'गोवा'], uttarakhand: ['uttarakhand', 'उत्तराखंड'], 'himachal pradesh': ['himachal', 'हिमाचल']
  };
  function parseState(text) {
    const n = ' ' + normalize(text) + ' ';
    const toks = tokens(text);
    for (const [key, aliases] of Object.entries(STATES)) {
      if (aliases.some((a) => n.includes(' ' + a) )) return { state: key };
    }
    for (const t of toks) {
      const hit = Object.keys(MH_PLACES).find((p) => t.startsWith(p));
      if (hit) return { state: 'maharashtra', district: MH_PLACES[hit] };
    }
    return null;
  }

  const OCC = {
    farmer: ['kisan', 'kisaan', 'kheti', 'farmer', 'farming', 'shetkari', 'sheti', 'agricultur', 'krishi', 'किसान', 'खेती', 'शेतकरी', 'शेती', 'कृषि', 'कृषी'],
    labour: ['mazdoor', 'majdoor', 'mazdoori', 'majdoori', 'labour', 'labor', 'worker', 'majuri', 'majur', 'dihadi', 'kamgar',
      'मज़दूर', 'मजदूर', 'मजदूरी', 'मज़दूरी', 'मजूर', 'मजुरी', 'दिहाड़ी', 'कामगार'],
    home: ['grihini', 'housewife', 'homemaker', 'gharkam', 'गृहिणी', 'घरकाम', 'गृहिणी'],
    none: ['retired', 'berozgar', 'unemployed', 'सेवानिवृत्त', 'बेरोजगार', 'रिटायर']
  };
  function parseOccupation(text, strict) {
    const toks = tokens(text);
    for (const [k, list] of Object.entries(OCC)) if (hasPrefix(toks, list)) return k;
    if (hasPhrase(text, ['ghar ka kaam', 'घर का काम', 'घर काम'])) return 'home';
    if (strict && hasPhrase(text, ZERO_INCOME)) return 'none';
    return strict && toks.length ? 'other' : null;
  }

  const INTENTS = {
    pension: ['pension', 'penshan', 'pension.', 'पेंशन', 'पेन्शन', 'निवृत्तीवेतन', 'निवृत्तिवेतन', 'budhapa', 'बुढ़ापा', 'वृद्धावस्था', 'वृद्धापकाळ', 'shravanbal', 'श्रावणबाळ', 'senior'],
    farmer: ['kisan', 'kisaan', 'किसान', 'farmer', 'kheti', 'खेती', 'शेतकरी', 'शेती', 'fasal', 'फसल', 'पीक', 'crop', 'shetkari'],
    women: ['mahila', 'महिला', 'महिलां', 'women', 'woman', 'ladki', 'लाडकी', 'बहीण', 'ujjwala', 'उज्ज्वला', 'gas', 'गैस', 'गॅस', 'matru', 'मातृ', 'pregnant', 'गर्भवती', 'aurat', 'औरत', 'स्त्री', 'striyon'],
    housing: ['ghar', 'घर', 'awas', 'aawas', 'आवास', 'house', 'housing', 'makaan', 'makan', 'मकान', 'pakka', 'पक्का', 'पक्के']
  };
  function detectIntent(text) {
    const toks = tokens(text);
    if (hasPhrase(text, ['old age'])) return 'pension';
    if (hasPhrase(text, ['ghar ka kaam', 'घर का काम'])) return null;
    for (const [k, list] of Object.entries(INTENTS)) if (hasPrefix(toks, list)) return k;
    if (hasPrefix(toks, ['yojan', 'yojn', 'योजन', 'scheme', 'सरकारी', 'sarkari'])) return 'general'; // योजना, योजनाएँ, योजनेसाठी
    return null;
  }

  const COMMANDS = {
    docs: ['document', 'documents', 'dastavej', 'dastavez', 'दस्तावेज़', 'दस्तावेज', 'kagaz', 'kaagaz', 'kagad', 'कागज़', 'कागज', 'कागदपत्र', 'papers'],
    apply: ['apply', 'aavedan', 'avedan', 'आवेदन', 'अर्ज', 'अप्लाई', 'form', 'फॉर्म', 'फॉर्म'],
    track: ['status', 'sthiti', 'स्थिति', 'स्थिती', 'track', 'ट्रैक', 'ट्रॅक', 'स्टेटस'],
    repeat: ['repeat', 'dobara', 'दोबारा', 'पुन्हा', 'again'],
    restart: ['restart', 'नई बातचीत', 'नवीन संवाद', 'new conversation', 'shuru se', 'शुरू से', 'start over']
  };
  function detectCommand(text) {
    const toks = tokens(text);
    if (hasPhrase(text, COMMANDS.restart)) return 'restart';
    if (hasPhrase(text, ['phir se', 'फिर से', 'fir se']) || hasExact(toks, COMMANDS.repeat)) return 'repeat';
    if (hasPrefix(toks, COMMANDS.docs)) return 'docs';
    if (hasPrefix(toks, COMMANDS.track) || hasPhrase(text, ['kahan tak', 'कहाँ तक', 'कुठपर्यंत'])) return 'track';
    if (hasPrefix(toks, COMMANDS.apply) || hasPhrase(text, ['kaise bhare', 'kaise kare', 'कसा करायचा', 'कैसे करें'])) return 'apply';
    return null;
  }

  // Flags things the assistant must never collect: Aadhaar-like 12 digits, OTPs, passwords, account numbers.
  function looksSensitive(text) {
    const digitsOnly = String(text).replace(/[०-९]/g, (d) => DEV_DIGITS[d]).replace(/[\s-]/g, '');
    if (/\d{9,}/.test(digitsOnly)) return true;
    return hasPhrase(text, ['otp', 'password', 'पासवर्ड', 'pin', 'cvv', 'ओटीपी', 'account number', 'खाता नंबर', 'खाते क्रमांक']);
  }

  // Pulls details volunteered in passing ("main 62 saal ka kisan hoon, Nashik se").
  function extractVolunteered(text) {
    const out = {};
    const st = parseState(text);
    if (st) Object.assign(out, st);
    const area = parseArea(text);
    if (area) out.area = area;
    const g = parseGender(text);
    if (g) out.gender = g;
    const occ = parseOccupation(text, false);
    if (occ) out.occupation = occ;
    const ageMatch = normalize(text).match(/(\d{1,3})\s*(saal|sal|years?|yrs|varsh|साल|वर्ष|वर्षे|वर्षांचा|वर्षांची)/);
    if (ageMatch && +ageMatch[1] > 0 && +ageMatch[1] <= 120) out.age = +ageMatch[1];
    return out;
  }

  const api = { normalize, parseNumber, parseAge, parseIncome, parseYesNo, parseGender, parseArea, parseState,
    parseOccupation, detectIntent, detectCommand, looksSensitive, extractVolunteered };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.NLU = api;
})(typeof window !== 'undefined' ? window : globalThis);
