// Lancer : node --test nos-comptes/tests/*.test.js
const test = require('node:test'), assert = require('node:assert/strict');
const L = require('../app/logic.js');
const today = '2026-03-18'; // un mercredi
const ctx = { me: 'a', names: { a: 'Sam', b: 'Léa' }, today };
const q = (t, c) => { const r = L.parseQuick(t, { ...ctx, ...c }); return r; };
const exp = o => ({ type: 'depense', split: 'pct', pctA: 50, payer: 'a', amount: 1000, date: today, cat: 'courses', ...o });

test('montants', () => {
  assert.equal(L.toCents('54,30'), 5430); assert.equal(L.toCents('1 234,5 €'), 123450); assert.equal(L.toCents('12€50'), 1250);
  assert.equal(L.toCents('1.234,50'), 123450); assert.equal(L.toCents('19.99'), 1999); assert.equal(L.toCents('abc'), null); assert.equal(L.toCents(''), null);
});
test('parts : la somme fait toujours le total, le centime va au payeur', () => {
  assert.equal(L.shareA(exp({ amount: 1001 })), 501); assert.equal(L.shareA(exp({ amount: 1001, payer: 'b' })), 500);
  assert.equal(L.shareA(exp({ split: 'a' })), 1000); assert.equal(L.shareA(exp({ split: 'b' })), 0);
  assert.equal(L.shareA(exp({ pctA: 60 })), 600); assert.equal(L.shareA(exp({ split: 'amt', shareA: 5000 })), 1000);
  assert.equal(L.shareA(exp({ amount: 2900, pctA: 7, payer: 'b' })), 203);
});
test('solde', () => {
  const l = [exp({}), exp({ payer: 'b', amount: 600 }), { type: 'remboursement', payer: 'b', amount: 100 }];
  assert.equal(L.balance(l), 500 - 300 - 100);
  assert.equal(L.balance([exp({ amount: 28100, payer: 'b', split: 'a' }), { type: 'remboursement', payer: 'a', amount: 28100 }]), 0);
  assert.equal(L.balance([{ type: 'solde', payer: 'b', amount: 4200 }]), -4200);
});
test('charges fixes : calculées, sans doublon, modifiables mois par mois', () => {
  const r = { id: 'x', label: 'Loyer', day: 31, from: '2026-01', payer: 'b', split: 'pct', pctA: 50, cat: 'logement', steps: [{ from: '2026-01', amount: 90000 }, { from: '2026-02', amount: 92000 }] };
  assert.deepEqual(L.occurrences(r, today).map(o => [o.date, o.amount]), [['2026-01-31', 90000], ['2026-02-28', 92000]]);
  assert.equal(L.occurrences({ ...r, to: '2026-01' }, today).length, 1);
  assert.equal(L.occurrences({ ...r, day: 5, every: 2 }, today).length, 2);
  const l = L.ledger([{ ...exp({}), id: 'r_x_2026-01', deleted: true }], [r], today);
  assert.deepEqual(l.map(e => e.id), ['r_x_2026-02']);
});
test('saisie libre : cas courants', () => {
  let r = q('courses carrefour 54,30'); assert.deepEqual([r.amount, r.cat, r.payer, r.label, r.date], [5430, 'courses', 'a', 'Courses carrefour', today]);
  r = q('38 resto hier payé par Léa'); assert.deepEqual([r.amount, r.cat, r.payer, r.label, r.date], [3800, 'resto', 'b', 'Resto', '2026-03-17']);
  r = q('Léa a payé 12€50 boulangerie'); assert.deepEqual([r.amount, r.payer, r.label], [1250, 'b', 'Boulangerie']);
  r = q('essence 62 € le 12'); assert.deepEqual([r.amount, r.date, r.cat], [6200, '2026-03-12', 'transport']);
  r = q('ikea 1 249,90 € 14/02'); assert.deepEqual([r.amount, r.date, r.label], [124990, '2026-02-14', 'Ikea']);
  r = q('hotel 180 70/30'); assert.deepEqual([r.amount, r.pctA, r.label], [18000, 70, 'Hotel']);
  assert.equal(q('hotel 180 70/30', { me: 'b' }).pctA, 30);
  r = q('coiffeur 45 pour Léa'); assert.deepEqual([r.split, r.payer, r.label], ['b', 'a', 'Coiffeur']);
  r = q('Netflix 13,49 chaque mois'); assert.deepEqual([r.monthly, r.amount, r.label], [true, 1349, 'Netflix']);
  assert.equal(q('ciné 24 lundi').date, '2026-03-16'); assert.equal(q('ciné 24 mercredi').date, '2026-03-11');
  assert.equal(q('ciné 24 30/12').date, '2025-12-30');
  assert.equal(q('bonjour').amount, 0); assert.equal(q('').amount, 0);
  assert.equal(q('ciné 24€ et pop corn 9€').many, true);
});
test('saisie libre : remboursements dans les deux sens', () => {
  assert.deepEqual([q('remboursé 40 à Léa').type, q('remboursé 40 à Léa').payer], ['remboursement', 'a']);
  assert.equal(q("Léa m'a remboursé 40").payer, 'b'); assert.equal(q('virement de Léa 40').payer, 'b');
  assert.equal(q('remboursement de Sam 40', { me: 'b' }).payer, 'a');
});
test('PocketSmith : lecture et nettoyage', () => {
  const r = L.readPocketSmith('Page 1 of 3 (58 total)\n\n[{"id":1}]'); assert.equal(r.pages, 3); assert.equal(r.rows.length, 1);
  assert.deepEqual(L.readPocketSmith('Page 1 of 1 (0 total)\n\n').rows, []);
  assert.equal(L.cleanLabel('CB CARREFOUR VILLE FACT 201226 123456******9'), 'Carrefour Ville');
  assert.equal(L.cleanLabel('VIR INST LEA MARTIN - VIR. DE SAM'), 'Lea Martin');
  const t = { id: 7, date: today, amount: -10.5, payee: 'CB CARREFOUR VILLE FACT 201226 123456******9', category: { title: 'Hyper/supermarché' } };
  const i = L.fromPocketSmith(t, 'Lea');
  assert.deepEqual([i.id, i.amount, i.out, i.cat, i.partner], ['7', 1050, true, 'courses', false]);
  assert.ok(!i.raw.includes('*'));
  assert.equal(L.fromPocketSmith({ ...t, is_transfer: true }, 'Lea'), null);
  assert.equal(L.fromPocketSmith({ ...t, amount: 1900, payee: 'SALAIRE' }, 'Lea'), null);
  assert.equal(L.fromPocketSmith({ ...t, payee: 'CLEARANCE SHOP' }, 'Lea').partner, false);
  assert.equal(L.suggest(L.fromPocketSmith({ ...t, payee: 'VIR INST LEA MARTIN' }, 'Léa'), {}).do, 'pay');
});
test('PocketSmith : une règle apprise passe avant la supposition, et les doublons sont vus', () => {
  const item = { id: '1', date: today, amount: 1000, out: true, label: 'Carrefour Ville', cat: 'courses' };
  assert.equal(L.suggest(item, {}).do, 'share');
  assert.equal(L.suggest(item, { [L.ruleKey('Carrefour Ville')]: { do: 'perso' } }).do, 'perso');
  assert.ok(L.twin(item, [exp({ date: '2026-03-15' })])); assert.equal(L.twin(item, [exp({ date: '2026-03-01' })]), null);
  assert.equal(L.twin(item, [exp({ ps: '9' })]), null);
});
test('ticket article par article', () => {
  assert.equal(L.ticketShareA([{ amount: 300, who: 'a' }, { amount: 200, who: 'b' }, { amount: 400, who: 'c' }], 1000, 50), 550);
});
test('bilan du mois et export', () => {
  const m = L.monthStats([exp({}), exp({ payer: 'b', amount: 600, cat: 'resto' }), exp({ date: '2026-02-01' })], '2026-03');
  assert.deepEqual([m.total, m.paid.a, m.paid.b, m.share.a, m.cats.resto.total], [1600, 1000, 600, 800, 600]);
  assert.ok(L.toCsv([exp({ label: '=1+1' })], ctx.names).includes("'=1+1"));
});

test('petit repas : proposé en perso, grand repas en commun, numéro de terminal retiré', () => {
  assert.equal(L.cleanLabel('CB 514002 BRIOCHE FACT 191226'), 'Brioche');
  assert.equal(L.suggest({ label: 'Brioche', cat: 'resto', amount: 1161 }, {}).do, 'perso');
  assert.equal(L.suggest({ label: 'Trattoria', cat: 'resto', amount: 4200 }, {}).do, 'share');
});
test('espaces : un solde chacun, rangement par catégorie, tout régler', () => {
  const spaces = [{ id: 'p1', name: 'Appart', cats: ['logement', 'factures'] }, { id: 'p2', name: 'Voyage', cats: ['voyage'], closed: true }];
  const l = [exp({}), exp({ project: 'p1', payer: 'b', amount: 90000 }), exp({ project: 'p2', amount: 2000 }), exp({ project: 'parti', amount: 400 })];
  assert.deepEqual(l.map(e => L.spaceOf(e, spaces)), ['', 'p1', 'p2', '']); // un espace supprimé retombe dans la base
  assert.deepEqual(L.balances(l, spaces), [{ id: '', n: 700 }, { id: 'p1', n: -45000 }, { id: 'p2', n: 1000 }]);
  assert.equal(L.balances(l, spaces).reduce((t, x) => t + x.n, 0), L.balance(l));
  assert.deepEqual(['factures', 'voyage', 'resto'].map(c => L.spaceFor(c, spaces)), ['p1', '', '']); // un espace fermé ne reçoit plus rien
  const r = L.settlements(l, spaces); assert.deepEqual(r.map(x => [x.project, x.payer, x.amount]), [['', 'b', 700], ['p1', 'a', 45000], ['p2', 'b', 1000]]);
  assert.ok(L.balances([...l, ...r], spaces).every(x => x.n === 0)); assert.deepEqual(L.settlements([...l, ...r], spaces), []);
  const csv = L.toCsv([l[1]], { a: 'Sam', b: 'Léa' }, () => 'Appart').trim().split(/\r?\n/); assert.match(csv[0], /Espace"?$/); assert.match(csv[1], /Appart"?$/);
});
test('catégorie bébé', () => {
  for (const t of ['couches', 'crèche', 'Vinted bb', 'poussette']) assert.equal(L.guessCat(t), 'bebe', t);
  assert.notEqual(L.guessCat('barbecue BBQ'), 'bebe');
});
