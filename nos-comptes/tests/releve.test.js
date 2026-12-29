// Lecture des relevés : la mise en page est donnée en morceaux de texte placés, comme pdf.js les rend.
const test = require('node:test'), assert = require('node:assert/strict');
const R = require('../app/releve.js');
const COL = { debit: 470, credit: 550 };
// Une ligne = [y, [x, texte], ...] ; "d|45,20" et "c|45,20" sont calés à droite dans leur colonne
const page = l => ({ items: l.flatMap(([y, ...m]) => m.map(([x, s]) => { const c = String(s).match(/^([dc])\|(.*)/), t = c ? c[2] : s, w = t.length * 4; return { s: t, x: c ? COL[c[1] === 'd' ? 'debit' : 'credit'] - w : x, y, w, h: 8 }; })) });
const tete = [700, [40, 'Date'], [90, 'Libellé des opérations'], [0, 'd|Débit'], [0, 'c|Crédit']];
const lire = (l, o) => R.lire([page(l)], { today: '2026-12-29', partner: 'Sam', ...o });
const base = [[760, [40, 'Relevé du 01/11/2026 au 30/11/2026']], tete, [680, [90, 'Ancien solde'], [0, 'c|1 000,00']]];

test('débit, crédit, soldes : tout tombe juste', () => {
  const r = lire([...base, [660, [40, '02/11'], [90, 'CB CARREFOUR 01/11'], [0, 'd|45,20']], [640, [40, '05/11'], [90, 'VIR M SAM DURAND'], [0, 'c|281,00']], [620, [90, 'Nouveau solde'], [0, 'c|1 235,80']]]);
  assert.equal(r.verifie, true); assert.deepEqual(r.items.map(i => [i.date, i.amount, i.out, i.partner, i.label, i.cat]), [['2026-11-02', 4520, true, false, 'Carrefour', 'courses'], ['2026-11-05', 28100, false, true, 'M Sam Durand', 'autre']]);
  assert.deepEqual([r.de, r.a, r.ops, r.forme], ['2026-11-02', '2026-11-05', 2, '']);
});
test('une ligne manquée se voit : le relevé n\'est pas déclaré vérifié', () => {
  const r = lire([...base, [660, [40, '02/11'], [90, 'CB CARREFOUR'], [0, 'd|45,20']], [640, [40, '??'], [90, 'CB MYSTERE'], [0, 'd|10,00']], [620, [90, 'Nouveau solde'], [0, 'c|944,80']]]);
  assert.equal(r.verifie, false); assert.equal(r.items.length, 1);
  assert.ok(!/CARREFOUR|45,20|MYSTERE/.test(r.forme) && /Débit/.test(r.forme) && /xxxxxxxxx/.test(r.forme), 'mise en page masquée : ' + r.forme);
});
test('relire le même relevé redonne les mêmes identifiants, deux achats identiques restent deux', () => {
  const l = [...base, [660, [40, '02/11'], [90, 'CB BOULANGERIE'], [0, 'd|4,90']], [640, [40, '02/11'], [90, 'CB BOULANGERIE'], [0, 'd|4,90']], [620, [90, 'Nouveau solde'], [0, 'c|990,20']]], x = lire(l).items, y = lire(l).items;
  assert.equal(new Set(x.map(i => i.id)).size, 2); assert.deepEqual(x.map(i => i.id), y.map(i => i.id)); assert.ok(x.every(i => /^r[a-z0-9]+$/.test(i.id)));
});
test('passage d\'année, solde débiteur, libellé sur plusieurs lignes', () => {
  const r = lire([[760, [40, 'du 05 décembre 2025 au 05 janvier 2026']], tete, [680, [90, 'SOLDE DEBITEUR'], [0, 'd|100,00']], [660, [40, '28.12'], [90, 'PRELEVEMENT EUROPEEN 123'], [0, 'd|52,30']], [651, [90, 'DE: EDF CLIENTS']], [642, [90, 'MOTIF: FACTURE 12']], [620, [40, '02.01'], [90, 'VIR SALAIRE'], [0, 'c|500,00']], [600, [90, 'SOLDE CREDITEUR'], [0, 'c|347,70']]]);
  assert.equal(r.verifie, true); assert.deepEqual(r.items.map(i => [i.date, i.label]), [['2025-12-28', 'Edf Clients'], ['2026-01-02', 'Salaire']]);
});
test('montants signés dans une seule colonne', () => {
  const r = lire([[760, [40, '01/11/2026 au 30/11/2026']], [680, [90, 'SOLDE PRECEDENT'], [0, 'c|+ 200,00 €']], [660, [40, '02/11/2026'], [90, 'CB JOW FACT 011126'], [0, 'c|- 45,20 €']], [640, [40, '03/11/2026'], [90, 'AVOIR JOW'], [0, 'c|+ 5,20 €']], [620, [90, 'NOUVEAU SOLDE'], [0, 'c|+ 160,00 €']]]);
  assert.equal(r.verifie, true); assert.deepEqual(r.items.map(i => [i.amount, i.out, i.label]), [[4520, true, 'Jow'], [520, false, 'Avoir Jow']]);
});
test('titres sur deux lignes, et pages suivantes sans titre', () => {
  const haut = [[760, [40, 'Relevé du 01/11/2026 au 30/11/2026']], [700, [40, 'Date'], [90, 'Description'], [440, 'Argent'], [520, 'Argent'], [600, 'Solde']], [690, [440, 'sortant'], [520, 'entrant']]];
  const un = [[660, [40, '02/11'], [90, 'JOW'], [0, 'd|45,20'], [600, '954,80']], [640, [40, '05/11'], [90, 'SAM DURAND'], [0, 'c|100,00'], [600, '1 054,80']]], deux = [[660, [40, '07/11'], [90, 'PICARD'], [0, 'd|54,80'], [600, '1 000,00']], [640, [40, '09/11'], [90, 'LIDL'], [0, 'd|10,00'], [600, '990,00']]];
  const r = R.lire([page([...haut, ...un]), page(deux)], { today: '2026-12-29', partner: 'Sam' });
  assert.equal(r.verifie, true); assert.deepEqual(r.items.map(i => [i.label, i.amount, i.out]), [['Jow', 4520, true], ['Sam Durand', 10000, false], ['Picard', 5480, true], ['Lidl', 1000, true]]);
});
test('ce qui n\'est pas un relevé est dit clairement', () => {
  assert.equal(R.lire([{ items: [] }], { today: '2026-12-29' }).erreur, 'image');
  assert.equal(lire([[700, [40, 'Facture de la table du salon numéro 12, merci beaucoup']], [680, [40, 'Table en bois'], [0, 'c|1 250,00']]]).erreur, 'illisible');
});
test('noms de magasins : sans le jargon de la banque', () => {
  const n = (brut, suite = []) => R.nommer({ brut, suite });
  assert.equal(n('FACTURE CARTE DU 011126 CARREFOUR VALMONT CARTE 4974XXXXXXXX1234'), 'Carrefour Valmont'); assert.equal(n('PAIEMENT PAR CARTE X1234 PICARD 01/11'), 'Picard');
  assert.equal(n('CARTE X1234 01/11', ['JOW PARIS', 'COMMERCE ELECTRONIQUE']), 'Jow Paris'); assert.equal(n('PRLV SEPA EDF ECH/031126 ID EMETTEUR/FR12'), 'Edf');
  // Le texte passe à la ligne n'importe où
  for (const [un, deux] of [['CARREFOUR VALMONT', 'CARTE 4974XXXXXXXX1234'], ['CARREFOUR VALMONT CARTE', '4974XXXXXXXX1234'], ['CARREFOUR', 'VALMONT CARTE 4974XXXXXXXX1234'], ['CARREFOUR VALMONT CARTE N°', '4974****1234']]) assert.equal(n('FACTURE CARTE DU 011126 ' + un, [deux]), 'Carrefour Valmont', un);
  for (const l of [['PAIEMENT PAR CARTE X1234 LE GRAND', 'BISTROT DU PORT 01/11'], ['CB LE GRAND BISTROT', 'DU PORT FACT 011126'], ['ACHAT CB LE GRAND', 'BISTROT DU PORT 01.11.26', 'EUR 45,20 CARTE NO 123']]) assert.equal(n(l[0], l.slice(1)), 'Le Grand Bistrot Du Port', l[0]);
  assert.equal(n('CB BISTROT A LA CARTE'), 'Bistrot A La Carte'); assert.equal(n('PICARD', ['À : PICARD, Paris', 'Carte : 5355**1234']), 'Picard'); assert.equal(n('ACHAT CB PICARD 01.11.26', ['EUR 45,20 CARTE NO 1234']), 'Picard');
  assert.equal(n('RETRAIT DAB 11/11 14H05'), "Retrait d'argent"); assert.equal(n('Paiement à Disney Plus'), 'Disney Plus');
});
test('date après le libellé, comme dans les banques en ligne', () => {
  const l = [[760, [40, 'Relevé 01.11.2026 au 30.11.2026']], [700, [40, 'Description'], [300, 'Date'], [0, 'c|Montant']], [660, [40, 'CARREFOUR VALMONT'], [300, '02.11.2026'], [0, 'c|-45,20€']], [651, [40, 'Mastercard, supermarché']], [630, [40, 'SAM DURAND'], [300, '05.11.2026'], [0, 'c|+281,00€']], [600, [40, 'Votre ancien solde'], [0, 'c|+100,00€']], [588, [40, 'Votre nouveau solde'], [0, 'c|+335,80€']]];
  const r = lire(l); assert.deepEqual(r.items.map(i => [i.date, i.amount, i.out, i.partner, i.label]), [['2026-11-02', 4520, true, false, 'Carrefour Valmont'], ['2026-11-05', 28100, false, true, 'Sam Durand']]); assert.equal(r.verifie, true);
});
