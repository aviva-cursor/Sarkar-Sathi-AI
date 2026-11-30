// SarkarSathi AI — eligibility matching engine.
// Rules mirror data/schemes.json "rules" text. Each rule returns:
//   { status: 'likely' | 'maybe' | 'no', reasons: [reasonKey...], missing: [slot...] }
// 'likely' never means approved — final decision is always the government's.

const REASONS = {
  age_ok:        { en: 'Age criterion met', hi: 'आयु की शर्त पूरी', mr: 'वयाची अट पूर्ण' },
  age_low_60:    { en: 'Minimum age is 60', hi: 'न्यूनतम आयु 60 है', mr: 'किमान वय 60 आहे' },
  age_low_65:    { en: 'Minimum age is 65', hi: 'न्यूनतम आयु 65 है', mr: 'किमान वय 65 आहे' },
  age_range_lb:  { en: 'Age must be 21–65', hi: 'आयु 21–65 होनी चाहिए', mr: 'वय 21–65 असावे' },
  age_adult:     { en: 'Must be 18 or older', hi: '18 या अधिक आयु ज़रूरी', mr: '18 किंवा अधिक वय आवश्यक' },
  bpl_yes:       { en: 'Household on BPL list', hi: 'परिवार BPL सूची में', mr: 'कुटुंब BPL यादीत' },
  bpl_no:        { en: 'Requires BPL list membership', hi: 'BPL सूची में नाम ज़रूरी', mr: 'BPL यादीत नाव आवश्यक' },
  mh_only:       { en: 'Only for Maharashtra residents', hi: 'केवल महाराष्ट्र निवासियों के लिए', mr: 'फक्त महाराष्ट्र रहिवाशांसाठी' },
  mh_ok:         { en: 'Maharashtra resident', hi: 'महाराष्ट्र निवासी', mr: 'महाराष्ट्र रहिवासी' },
  mh_15yrs:      { en: 'Must have lived in Maharashtra 15+ years (verify)', hi: '15+ साल से महाराष्ट्र में निवास ज़रूरी (जाँचें)', mr: '15+ वर्षे महाराष्ट्रात वास्तव्य आवश्यक (तपासा)' },
  inc_21k_ok:    { en: 'Income within ₹21,000/year', hi: 'आय ₹21,000/वर्ष के भीतर', mr: 'उत्पन्न ₹21,000/वर्षाच्या आत' },
  inc_21k_high:  { en: 'Income above ₹21,000/year and not BPL', hi: 'आय ₹21,000/वर्ष से अधिक और BPL नहीं', mr: 'उत्पन्न ₹21,000/वर्षापेक्षा जास्त आणि BPL नाही' },
  inc_25l_ok:    { en: 'Family income within ₹2.5 lakh', hi: 'पारिवारिक आय ₹2.5 लाख के भीतर', mr: 'कौटुंबिक उत्पन्न ₹2.5 लाखांच्या आत' },
  inc_25l_high:  { en: 'Family income above ₹2.5 lakh', hi: 'पारिवारिक आय ₹2.5 लाख से अधिक', mr: 'कौटुंबिक उत्पन्न ₹2.5 लाखांपेक्षा जास्त' },
  inc_9l_ok:     { en: 'Income within ₹9 lakh', hi: 'आय ₹9 लाख के भीतर', mr: 'उत्पन्न ₹9 लाखांच्या आत' },
  inc_9l_high:   { en: 'Income above ₹9 lakh', hi: 'आय ₹9 लाख से अधिक', mr: 'उत्पन्न ₹9 लाखांपेक्षा जास्त' },
  farmer_land:   { en: 'Farmer with land in family name', hi: 'परिवार के नाम पर खेती की ज़मीन', mr: 'कुटुंबाच्या नावावर शेतजमीन' },
  no_land:       { en: 'Requires cultivable land in family name', hi: 'परिवार के नाम पर खेती की ज़मीन ज़रूरी', mr: 'कुटुंबाच्या नावावर शेतजमीन आवश्यक' },
  not_farmer:    { en: 'For farmers only', hi: 'केवल किसानों के लिए', mr: 'फक्त शेतकऱ्यांसाठी' },
  farmer_any:    { en: 'Farmer (owner or tenant)', hi: 'किसान (मालिक या बटाईदार)', mr: 'शेतकरी (मालक किंवा कूळ)' },
  notified_crop: { en: 'Crop and area must be notified for the season (verify)', hi: 'फसल और क्षेत्र अधिसूचित होने चाहिए (जाँचें)', mr: 'पीक व क्षेत्र अधिसूचित असावे (तपासा)' },
  tax_excluded:  { en: 'Income-tax payer / government employee in family is excluded', hi: 'परिवार में आयकरदाता / सरकारी कर्मचारी हो तो पात्र नहीं', mr: 'कुटुंबात आयकरदाता / सरकारी कर्मचारी असल्यास अपात्र' },
  ekyc:          { en: 'e-KYC is mandatory', hi: 'e-KYC ज़रूरी है', mr: 'e-KYC आवश्यक आहे' },
  women_only:    { en: 'For women only', hi: 'केवल महिलाओं के लिए', mr: 'फक्त महिलांसाठी' },
  rural_only:    { en: 'For rural households', hi: 'ग्रामीण परिवारों के लिए', mr: 'ग्रामीण कुटुंबांसाठी' },
  urban_only:    { en: 'For urban households', hi: 'शहरी परिवारों के लिए', mr: 'शहरी कुटुंबांसाठी' },
  has_pucca:     { en: 'Family already owns a pucca house', hi: 'परिवार के पास पहले से पक्का घर है', mr: 'कुटुंबाकडे आधीच पक्के घर आहे' },
  no_pucca:      { en: 'No pucca house', hi: 'पक्का घर नहीं', mr: 'पक्के घर नाही' },
  survey_list:   { en: 'Selection only through the Awaas+ survey list', hi: 'चयन केवल आवास+ सर्वे सूची से', mr: 'निवड फक्त आवास+ सर्वेक्षण यादीतून' },
  has_lpg:       { en: 'Family already has an LPG connection', hi: 'परिवार के पास पहले से LPG कनेक्शन है', mr: 'कुटुंबाकडे आधीच LPG जोडणी आहे' },
  no_lpg:        { en: 'No LPG connection in family', hi: 'परिवार में LPG कनेक्शन नहीं', mr: 'कुटुंबात LPG जोडणी नाही' },
  poor_verify:   { en: 'Poor-household status verified by declaration / category', hi: 'गरीब परिवार की स्थिति घोषणा / श्रेणी से जाँची जाएगी', mr: 'गरीब कुटुंबाची स्थिती घोषणापत्र / प्रवर्गाने तपासली जाईल' },
  pregnant_yes:  { en: 'Pregnant or breastfeeding', hi: 'गर्भवती या स्तनपान करा रही हैं', mr: 'गर्भवती किंवा स्तनदा' },
  pregnant_no:   { en: 'Only for pregnant / breastfeeding women', hi: 'केवल गर्भवती / स्तनपान कराने वाली महिलाओं के लिए', mr: 'फक्त गर्भवती / स्तनदा मातांसाठी' },
  child_order:   { en: 'First child, or second child if a girl', hi: 'पहला बच्चा, या दूसरी संतान बेटी हो तो', mr: 'पहिले अपत्य, किंवा दुसरे अपत्य मुलगी असल्यास' }
};

const isMH = (p) => p.state === 'maharashtra';
const has = (p, k) => p[k] !== undefined && p[k] !== null;

function result(status, reasons = [], missing = []) {
  return { status, reasons, missing };
}

const RULES = {
  ignoaps(p) {
    if (!has(p, 'age')) return result('maybe', [], ['age']);
    const minAge = isMH(p) ? 65 : 60;
    if (p.age < minAge) return result('no', [minAge === 65 ? 'age_low_65' : 'age_low_60']);
    if (p.bpl === false) return result('no', ['age_ok', 'bpl_no']);
    if (p.bpl === true) return result('likely', ['age_ok', 'bpl_yes']);
    return result('maybe', ['age_ok'], ['bpl']);
  },

  shravanbal(p) {
    if (has(p, 'state') && !isMH(p)) return result('no', ['mh_only']);
    if (!has(p, 'age')) return result('maybe', [], ['age']);
    if (p.age < 65) return result('no', ['age_low_65']);
    const r = ['age_ok', 'mh_ok', 'mh_15yrs'];
    if (!has(p, 'state')) return result('maybe', ['age_ok'], ['state']);
    if (p.bpl === true) return result('likely', [...r, 'bpl_yes']);
    if (has(p, 'income')) {
      if (p.income <= 21000) return result('likely', [...r, 'inc_21k_ok']);
      if (p.bpl === false) return result('no', ['inc_21k_high']);
      return result('maybe', r, ['bpl']);
    }
    return result('maybe', r, ['income']);
  },

  pmkisan(p) {
    if (has(p, 'occupation') && p.occupation !== 'farmer') return result('no', ['not_farmer']);
    if (p.ownsLand === false) return result('no', ['no_land']);
    if (p.taxOrGovt === true) return result('no', ['tax_excluded']);
    const missing = ['occupation', 'ownsLand', 'taxOrGovt'].filter((k) => !has(p, k));
    if (missing.length) return result('maybe', p.ownsLand ? ['farmer_land'] : [], missing);
    return result('likely', ['farmer_land', 'ekyc']);
  },

  pmfby(p) {
    if (has(p, 'occupation') && p.occupation !== 'farmer') return result('no', ['not_farmer']);
    if (!has(p, 'occupation')) return result('maybe', [], ['occupation']);
    return result('likely', ['farmer_any', 'notified_crop']);
  },

  pmayg(p) {
    if (p.area === 'urban') return result('no', ['rural_only']);
    if (p.ownsPucca === true) return result('no', ['has_pucca']);
    const missing = ['area', 'ownsPucca'].filter((k) => !has(p, k));
    if (missing.length) return result('maybe', ['survey_list'], missing);
    // Even when criteria match, selection depends on the official survey list.
    return result('maybe', ['no_pucca', 'survey_list']);
  },

  pmayu(p) {
    if (p.area === 'rural') return result('no', ['urban_only']);
    if (p.ownsPucca === true) return result('no', ['has_pucca']);
    if (has(p, 'income') && p.income > 900000) return result('no', ['inc_9l_high']);
    const missing = ['area', 'ownsPucca', 'income'].filter((k) => !has(p, k));
    if (missing.length) return result('maybe', [], missing);
    return result('likely', ['no_pucca', 'inc_9l_ok']);
  },

  ladkibahin(p) {
    if (p.gender === 'm') return result('no', ['women_only']);
    if (has(p, 'state') && !isMH(p)) return result('no', ['mh_only']);
    if (has(p, 'age') && (p.age < 21 || p.age > 65)) return result('no', ['age_range_lb']);
    if (has(p, 'income') && p.income > 250000) return result('no', ['inc_25l_high']);
    if (p.taxOrGovt === true) return result('no', ['tax_excluded']);
    const missing = ['gender', 'state', 'age', 'income', 'taxOrGovt'].filter((k) => !has(p, k));
    if (missing.length) return result('maybe', [], missing);
    return result('likely', ['mh_ok', 'inc_25l_ok', 'ekyc']);
  },

  ujjwala(p) {
    if (p.gender === 'm') return result('no', ['women_only']);
    if (has(p, 'age') && p.age < 18) return result('no', ['age_adult']);
    if (p.hasLpg === true) return result('no', ['has_lpg']);
    const missing = ['gender', 'age', 'hasLpg'].filter((k) => !has(p, k));
    if (missing.length) return result('maybe', [], missing);
    if (p.bpl === true) return result('likely', ['no_lpg', 'bpl_yes']);
    return result('maybe', ['no_lpg', 'poor_verify']);
  },

  pmmvy(p) {
    if (p.gender === 'm') return result('no', ['women_only']);
    if (p.pregnant === false) return result('no', ['pregnant_no']);
    if (p.taxOrGovt === true) return result('maybe', ['pregnant_yes', 'tax_excluded']);
    const missing = ['gender', 'pregnant'].filter((k) => !has(p, k));
    if (missing.length) return result('maybe', [], missing);
    return result('likely', ['pregnant_yes', 'child_order']);
  }
};

const ORDER = { likely: 0, maybe: 1, no: 2 };

function matchSchemes(db, profile = {}, intent = 'general', lang = 'hi') {
  const L = ['en', 'hi', 'mr'].includes(lang) ? lang : 'hi';
  const out = db.schemes.map((s) => {
    const rule = RULES[s.id];
    const r = rule ? rule(profile) : result('maybe');
    return {
      id: s.id,
      level: s.level,
      relevant: intent === 'general' || s.intents.includes(intent),
      status: r.status,
      reasons: r.reasons.map((k) => (REASONS[k] ? REASONS[k][L] : k)),
      missing: r.missing,
      name: s.name[L],
      benefit: s.benefit[L],
      rules: s.rules[L],
      documents: s.documents.map((d) => (db.documents[d] ? db.documents[d][L] : d)),
      apply: s.apply[L],
      applyUrl: s.applyUrl,
      trackUrl: s.trackUrl,
      sourceUrl: s.sourceUrl
    };
  });
  // Show schemes relevant to the request, plus any other scheme the person likely qualifies for.
  return out
    .filter((s) => s.relevant || s.status === 'likely')
    .sort((a, b) => ORDER[a.status] - ORDER[b.status] || Number(b.relevant) - Number(a.relevant));
}

module.exports = { matchSchemes, RULES, REASONS };
