// Run: npm test — checks the three demo journeys and key edge cases against the rules.
const assert = require('assert');
const db = require('../data/schemes.json');
const { matchSchemes } = require('../src/engine');

const status = (profile, intent, id) => matchSchemes(db, profile, intent, 'en').find((s) => s.id === id)?.status;
let n = 0;
const t = (name, fn) => { fn(); n++; console.log('  ✓', name); };

console.log('Journey 1 — senior citizen (pension)');
t('68, Maharashtra, BPL → IGNOAPS + Shravanbal likely', () => {
  const p = { age: 68, state: 'maharashtra', area: 'rural', income: 18000, bpl: true };
  assert.equal(status(p, 'pension', 'ignoaps'), 'likely');
  assert.equal(status(p, 'pension', 'shravanbal'), 'likely');
});
t('62 in Maharashtra → below Shravanbal age 65', () => {
  assert.equal(status({ age: 62, state: 'maharashtra', bpl: true }, 'pension', 'shravanbal'), 'no');
});
t('62 in Uttar Pradesh, BPL → IGNOAPS likely (60+ nationally), Shravanbal not applicable', () => {
  assert.equal(status({ age: 62, state: 'uttar pradesh', bpl: true }, 'pension', 'ignoaps'), 'likely');
  assert.equal(status({ age: 62, state: 'uttar pradesh', bpl: true }, 'pension', 'shravanbal'), 'no');
});
t('70, MH, not BPL, income ₹60k → Shravanbal no', () => {
  assert.equal(status({ age: 70, state: 'maharashtra', bpl: false, income: 60000 }, 'pension', 'shravanbal'), 'no');
});

console.log('Journey 2 — farmer');
t('Farmer owning land, no tax/govt job → PM-KISAN likely', () => {
  assert.equal(status({ occupation: 'farmer', ownsLand: true, taxOrGovt: false }, 'farmer', 'pmkisan'), 'likely');
});
t('Income-tax payer in family → PM-KISAN excluded', () => {
  assert.equal(status({ occupation: 'farmer', ownsLand: true, taxOrGovt: true }, 'farmer', 'pmkisan'), 'no');
});
t('Tenant farmer → PM-KISAN no, crop insurance likely', () => {
  const p = { occupation: 'farmer', ownsLand: false, taxOrGovt: false };
  assert.equal(status(p, 'farmer', 'pmkisan'), 'no');
  assert.equal(status(p, 'farmer', 'pmfby'), 'likely');
});

console.log('Journey 3 — woman');
t('34, MH, income ₹1.2L, no LPG, not pregnant → Ladki Bahin likely, Ujjwala needs verification', () => {
  const p = { gender: 'f', age: 34, state: 'maharashtra', income: 120000, taxOrGovt: false, hasLpg: false, pregnant: false };
  assert.equal(status(p, 'women', 'ladkibahin'), 'likely');
  assert.equal(status(p, 'women', 'ujjwala'), 'maybe');
  assert.equal(status(p, 'women', 'pmmvy'), 'no');
});
t('Income ₹3L → Ladki Bahin no', () => {
  assert.equal(status({ gender: 'f', age: 30, state: 'maharashtra', income: 300000, taxOrGovt: false }, 'women', 'ladkibahin'), 'no');
});
t('Pregnant → PMMVY likely', () => {
  assert.equal(status({ gender: 'f', age: 25, pregnant: true, taxOrGovt: false }, 'women', 'pmmvy'), 'likely');
});

console.log('Safety');
t('Unknown details never produce "likely"', () => {
  matchSchemes(db, {}, 'general', 'en').forEach((s) => assert.notEqual(s.status, 'likely'));
});
t('PMAY-G never claims "likely" (survey-list selection)', () => {
  assert.equal(status({ area: 'rural', ownsPucca: false }, 'housing', 'pmayg'), 'maybe');
});
t('All schemes have official https links and localized text', () => {
  db.schemes.forEach((s) => {
    assert.ok(s.applyUrl.startsWith('https://'));
    ['en', 'hi', 'mr'].forEach((l) => { assert.ok(s.name[l]); assert.ok(s.apply[l].length); });
  });
});
console.log(`\n${n} tests passed`);
