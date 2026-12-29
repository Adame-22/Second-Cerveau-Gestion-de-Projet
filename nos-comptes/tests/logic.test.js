// Lancer : node --test nos-comptes/tests/*.test.js
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('fs'), path = require('path');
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
test('noms de magasin : le jargon de la banque est retiré', () => {
  assert.equal(L.cleanLabel('CB CARREFOUR VILLE FACT 201226 123456******9'), 'Carrefour Ville');
  assert.equal(L.cleanLabel('VIR INST LEA MARTIN - VIR. DE SAM'), 'Lea Martin');
  assert.equal(L.suggest({ label: 'Virement à Léa', cat: 'autre', amount: 1000, partner: true }, {}).do, 'pay');
});
test('une règle apprise passe avant la supposition, et les doublons sont vus', () => {
  const item = { id: '1', date: today, amount: 1000, out: true, label: 'Carrefour Ville', cat: 'courses' };
  assert.equal(L.suggest(item, {}).do, 'share');
  assert.equal(L.suggest(item, { [L.ruleKey('Carrefour Ville')]: { do: 'perso' } }).do, 'perso');
  assert.ok(L.twin(item, [exp({ date: '2026-03-15' })])); assert.equal(L.twin(item, [exp({ date: '2026-03-01' })]), null);
  assert.equal(L.twin(item, [exp({ ps: '9' })]), null);
});
test('bilan du mois et export', () => {
  const m = L.stats([exp({}), exp({ payer: 'b', amount: 600, cat: 'resto' }), exp({ date: '2026-02-01' })], '2026-03');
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

// ---- catégories du couple ----
test('catégories : en créer, en renommer, en masquer ; une supprimée retombe dans Autre', t => {
  t.after(() => L.categories());
  const l = L.categories([{ id: 'xsport', name: 'Sport', emoji: '🏋️', hue: 200, budget: 6000, mots: ['basic fit', 'Piscine'] }, { id: 'resto', name: 'Restos', emoji: '🍜', hue: 20 }, { id: 'animaux', name: 'Animaux', off: true }]);
  assert.equal(l.length, 15); assert.equal(l.at(-1).id, 'autre'); assert.equal(l.at(-2).id, 'xsport');
  assert.deepEqual([L.cat('resto').name, L.cat('resto').court, L.cat('resto').emoji, L.cat('courses').name], ['Restos', 'Restos', '🍜', 'Courses']);
  assert.deepEqual(['Basic Fit Ville', 'piscines', 'Sports 2000', 'pizza', 'croquettes'].map(L.guessCat), ['xsport', 'xsport', 'xsport', 'resto', 'autre']);
  assert.equal(L.guessCat('Transport'), 'transport'); // "sport" est un mot entier, pas un bout de mot
  assert.equal(q('basic fit 29,90').cat, 'xsport'); assert.equal(L.cat('partie').id, 'autre');
  assert.equal(L.stats([exp({ cat: 'partie' }), exp({ cat: 'autre' })], '2026-03').cats.autre.count, 2);
  assert.equal(L.suggest({ label: 'Basic Fit', cat: 'autre', amount: 2990 }, {}).do, 'share'); // une catégorie créée ici est commune
  assert.match(L.toCsv([exp({ cat: 'xsport' })], ctx.names), /Sport/);
});
test('catégories : le mot le plus précis gagne, les fiches abîmées sont ignorées', t => {
  t.after(() => L.categories());
  L.categories([{ id: 'x1', name: 'Bricolage', mots: ['leroy'] }, { id: 'x2', name: 'Jardin', mots: ['leroy merlin jardin'] }, { id: 'x3' }, null]);
  assert.equal(L.guessCat('LEROY MERLIN JARDIN 12'), 'x2'); assert.equal(L.guessCat('Leroy Merlin'), 'x1'); assert.equal(L.cat('x3').id, 'autre');
});

// ---- comparaison avec d'habitude ----
test('habitude : même date pour un mois en cours, mois entier sinon, et rien sans recul', () => {
  const l = []; for (const m of ['2025-10', '2025-11', '2025-12', '2026-01', '2026-02']) l.push(exp({ date: m + '-05', amount: 10000 }), exp({ date: m + '-25', amount: 30000, cat: 'resto' }));
  const u = L.usual([...l, exp({})], '2026-03', today); assert.deepEqual([u.total, u.cats.courses, u.cats.resto, u.mois, u.encours], [10000, 10000, undefined, 5, true]);
  const f = L.usual(l, '2026-02', today); assert.deepEqual([f.total, f.mois, f.encours], [40000, 4, false]);
  assert.equal(L.usual(l.slice(0, 4), '2026-03', today), null); assert.equal(L.usual([], '2026-03', today), null);
  assert.equal(L.stats(l, '2025-10', '2025-12').total, 120000);
});

// ---- tri des lignes de banque ----
test('toujours en commun : le magasin, puis son enseigne si elle est connue', () => {
  // Un docteur, une clinique ou un chèque n'en valent pas un autre
  assert.deepEqual(['Carrefour Bourg', 'Station Total', 'Jow', 'Super U Ville', 'Solmar', 'Docteur Lune', 'Cabinet Medical', 'Clinique Du Parc', 'Cheque', 'Bistrot Du Port', 'Carrefour Banque', 'Lidl Valmont'].map(L.marque), ['carrefour', '', '', '', '', '', '', '', '', '', '', 'lidl']);
  const R = { carrefour: { do: 'share', cat: 'courses', auto: true }, 'carrefour city': { do: 'share', cat: 'courses' }, 'carrefour voyages': { do: 'perso' }, 'carrefour drive': { do: 'share', auto: false }, jow: { do: 'share', auto: true } };
  assert.deepEqual(['Carrefour Ville', 'Carrefour City', 'Carrefour Voyages', 'Carrefour Drive', 'Jow', 'Jowell', 'Picard'].map(x => L.auto(x, R)), [true, true, false, false, true, false, false]);
  assert.equal(L.suggest({ label: 'Carrefour Ville', cat: 'autre', amount: 100 }, R).cat, 'courses');
});
test('appli et base : mêmes noms, mêmes magasins, mêmes règles', () => {
  const B = require('./banque.json'), R = require('../app/releve.js'), lire = f => fs.readFileSync(path.join(__dirname, f), 'utf8');
  for (const [brut, nom, cle, marque] of B.noms) { const n = L.cleanLabel(brut); assert.deepEqual([n, L.ruleKey(n), L.marque(n)], [nom, cle, marque]); }
  for (const [nom, oui] of Object.entries(B.auto)) assert.equal(L.auto(nom, B.regles), oui, nom);
  for (const [charge, ligne, oui] of B.charges) assert.equal(L.memeNom(charge, ligne), oui, charge + ' / ' + ligne);
  for (const [brut, oui] of Object.entries(B.marchands)) assert.equal(R.marchand(brut), oui, brut);
  for (const liste of ['ENSEIGNES', 'A_PART', 'FADES']) assert.ok(lire('../supabase/migrations/0003_categories_et_tri.sql').includes(`'${lire('../app/logic.js').match(new RegExp(liste + " = new Set\\('([a-z ]+)'"))[1]}'`), liste);
});
test('quelques noms sûrs passent avant les mots d\'une autre catégorie', () => {
  assert.deepEqual(['Pharmacie du Marché', 'SNCF Internet', 'Navigo Annuel', 'Internet Box'].map(L.guessCat), ['sante', 'transport', 'transport', 'factures']);
});
test('doublons : chaque banque ne reconnaît que ce que sa personne a payé', () => {
  const item = { id: 'r1x', date: today, amount: 4900, out: true, label: 'Edf Clients Particuliers', cat: 'factures' }, vir = { id: 'r2x', date: today, amount: 5000, out: false, partner: true, label: 'Virement', cat: 'autre' };
  assert.equal(L.twin(item, [exp({ amount: 4900 })], 'b'), null); assert.ok(L.twin(item, [exp({ amount: 4900, payer: 'b' })], 'b'));
  const fixe = exp({ id: 'r_c_2026-03', date: '2026-03-01', src: 'fixe', payer: 'b', label: 'EDF', amount: 5230 });
  assert.equal(L.twin(item, [fixe], 'b').id, 'r_c_2026-03'); // même nom, montant réel différent
  assert.equal(L.twin({ ...item, label: 'Syndic', amount: 5230 }, [fixe], 'b').id, 'r_c_2026-03'); assert.equal(L.twin({ ...item, label: 'Syndic' }, [fixe], 'b'), null);
  assert.equal(L.twin({ ...item, date: '2026-02-18' }, [fixe], 'b'), null); assert.equal(L.twin(item, [{ ...fixe, ps: 'r9' }], 'b'), null);
  // Un virement entre vous est sur les deux relevés : il est reconnu même s'il vient déjà de l'autre banque
  const pay = { type: 'remboursement', payer: 'a', amount: 5000, date: today, ps: '123' };
  assert.ok(L.twin(vir, [pay], 'b')); assert.equal(L.twin(vir, [{ ...pay, ps: 'r3x' }], 'b'), null); assert.equal(L.twin({ ...vir, out: true }, [pay], 'b'), null);
  assert.deepEqual([...L.payees([{ payer: 'b', cat: 'factures' }, { payer: 'b', cat: 'abos', to: '2025-01' }, { payer: 'a', cat: 'logement' }], 'b', today)], ['factures']);
  assert.deepEqual([L.suggest({ label: 'Veolia', cat: 'factures', amount: 1 }, {}, new Set(['factures'])).why, L.suggest({ label: 'Veolia', cat: 'factures', amount: 1 }, {}).do], ['charge', 'share']);
});
test('charge fixe prélevée un peu avant ou un peu après : reconnue, même d\'un mois sur l\'autre', () => {
  const o = (d, x) => exp({ id: 'r_c_' + d.slice(0, 7), date: d, src: 'fixe', cat: 'bebe', label: 'Crèche', amount: 45000, ...x }), l = (date, x) => ({ id: '9', date, amount: 45000, out: true, label: 'Creche Les Lutins', ...x }), qui = (i, f) => L.twin(i, f, 'a')?.id;
  assert.equal(qui(l('2026-06-01'), [o('2026-05-31')]), 'r_c_2026-05'); assert.equal(qui(l('2026-05-29'), [o('2026-06-01')]), 'r_c_2026-06'); assert.equal(qui(l('2026-06-09'), [o('2026-05-31')]), undefined);
  assert.equal(qui(l('2026-05-29'), [o('2026-05-01'), o('2026-06-01')]), 'r_c_2026-06'); assert.equal(qui(l('2026-05-04'), [o('2026-05-01'), o('2026-06-01')]), 'r_c_2026-05'); // la plus proche
  assert.equal(qui(l('2026-05-04', { label: 'Loyer Lune' }), [o('2026-05-05'), o('2026-05-20', { id: 'r_l', label: 'Loyer' })]), 'r_l'); // la plus ressemblante d'abord
});
test('charge fixe possible : rien ne se range tout seul', () => {
  const r = { payer: 'a', cat: 'factures', label: 'Électricité', from: '2026-01', to: '', steps: [{ from: '2026-01', amount: 5230 }] }, i = (label, amount, date = '2026-03-10') => ({ label, amount, date }), f = (l, c, x, qui = 'a') => L.chargeFixe(l, c, [{ ...r, ...x }], qui);
  assert.deepEqual([f(i('Eau Vive', 4900), 'factures'), f(i('Jow', 5230), 'courses'), f(i('Electricite Lune', 100), 'autre'), f(i('Jow', 4900), 'courses'), f(i('Eau Vive', 4900), 'factures', {}, 'b')], [true, true, true, false, false]);
  assert.deepEqual([f(i('Eau', 1, '2026-03-05'), 'factures', { to: '2026-02' }), f(i('Eau', 1), 'factures', { to: '2026-02' }), f(i('Eau', 1, '2026-03-28'), 'factures', { from: '2026-04' }), f(i('Eau', 1), 'factures', { from: '2026-04' })], [true, false, true, false]);
});
test('tout régler, puis le virement arrive : c\'est la même somme', () => {
  const r = (id, payer, amount, x) => ({ id, type: 'remboursement', payer, amount, date: today, lot: 'l1', ...x }), vir = (id, amount, out) => ({ id, date: today, amount, out, partner: true, label: 'Virement' }), t = (i, l, moi) => { const e = L.twin(i, l, moi); return e && [e.tous || [e.id], e.amount, e.payer]; };
  const l = [r('x', 'a', 3000), r('y', 'b', 1000)]; // a doit 30, b doit 10 : un seul virement de 20
  assert.deepEqual(t(vir('9', 2000, true), l, 'a'), [['x', 'y'], 2000, 'a']); assert.deepEqual(t(vir('r9', 2000, false), l, 'b'), [['x', 'y'], 2000, 'a']); assert.equal(t(vir('9', 2000, false), l, 'a'), null);
  assert.deepEqual(t(vir('9', 3000, true), l, 'a'), [['x'], 3000, 'a']); // versé en deux fois, c'est vu aussi
  const relie = l.map(e => ({ ...e, ps: '9' })); assert.equal(t(vir('10', 2000, true), relie, 'a'), null); assert.deepEqual(t(vir('r9', 2000, false), relie, 'b'), [['x', 'y'], 2000, 'a']);
});
test('un magasin, un seul geste', () => {
  const g = L.groupes([{ id: '1', label: 'Carrefour Bourg' }, { id: '2', label: 'Jow' }, { id: '3', label: 'Carrefour Bourg 12' }, { id: '4', label: 'Virement', partner: true }, { id: '5', label: 'Virement', partner: true }]);
  assert.deepEqual(g.map(x => x.l.map(i => i.id)), [['1', '3'], ['2'], ['4'], ['5']]);
});
test('charge payée la veille du 1er : comptée sur le bon mois', () => {
  const o = (id, date, amount = 60000, x) => exp({ id, date, amount, cat: 'logement', label: 'Loyer', ...x }), f = (l, fini = '2026-05') => [...L.payeesEnAvance(l, fini)];
  const avril = [o('a', '2026-04-01'), o('b', '2026-04-30')];
  assert.deepEqual(f(avril), ['b']); assert.deepEqual(f([avril[0], o('b', '2026-04-30', 72000)]), ['b']); // un montant qui augmente un peu
  assert.deepEqual(f([...avril, o('c', '2026-05-02')]), []); assert.deepEqual(f(avril, '2026-04'), []); // mai payé aussi, ou pas encore fini
  assert.deepEqual(f([avril[0], o('b', '2026-04-30', 5000)]), []); assert.deepEqual(f([avril[0], o('b', '2026-04-15')]), []); assert.deepEqual(f(avril.map(e => ({ ...e, cat: 'courses' }))), []);
});
test('dernier mois complet : celui où les deux ont noté leurs achats', () => {
  const a = (payer, date, x) => exp({ payer, date, ...x });
  assert.equal(L.complet([a('a', '2026-06-10'), a('b', '2026-06-08')], '2026-06-12'), '2026-05'); assert.equal(L.complet([a('a', '2026-06-10'), a('b', '2026-04-26')], '2026-06-12'), '2026-04'); assert.equal(L.complet([a('a', '2026-06-10'), a('b', '2026-04-12')], '2026-06-12'), '2026-03');
  assert.equal(L.complet([a('a', '2026-06-10')], '2026-06-12'), '2026-05'); // l'autre ne note rien du tout : on ne l'attend pas
  assert.equal(L.dernier([a('b', '2026-04-12'), a('b', '2026-06-01', { cat: 'logement' }), a('b', '2026-06-01', { rule: 'c1' })], 'b'), '2026-04-12'); // une charge fixe ne dit pas que les achats sont à jour
});
test('chez qui : une enseigne, une ligne', () => {
  const l = [exp({ label: 'Carrefour City', amount: 1000 }), exp({ label: 'Carrefour Bourg', amount: 2000 }), exp({ label: 'Mac Do', cat: 'resto', amount: 900 }), exp({ label: "McDonald's Bourg", cat: 'resto', amount: 1100 }), exp({ label: 'Carrefour', cat: 'transport', amount: 7000 }), exp({ label: 'Essence', cat: 'transport', amount: 6000 }), exp({ label: 'Loyer', cat: 'logement', amount: 90000 })];
  assert.deepEqual(L.chezQui(l).map(x => [x.nom, x.total, x.n]), [['Carburant', 13000, 2], ['Carrefour', 3000, 2], ["McDonald's", 2000, 2]]);
});
