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
// Une ligne d'achat par nom, puis le solde qui doit tomber juste
const achats = (noms, avant = base) => { let y = 660, n = 100000; const l = noms.map((nom, i) => { n -= 1000 + i; return [y -= 20, [40, '0' + (i + 2) + '/11'], [90, nom], [0, 'd|' + ((1000 + i) / 100).toFixed(2).replace('.', ',')]]; }); return [...avant, ...l, [y - 20, [90, 'Nouveau solde au 30/11/2026'], [0, 'c|' + (n / 100).toFixed(2).replace('.', ',')]]]; };
test('Total Access, New Balance ou une solderie sont des magasins, pas des totaux ni des soldes', () => {
  const noms = ['CB TOTAL ACCESS 01/11', 'CB TOTALENERGIES VALMONT 01/11', 'PRLV SEPA TOTAL ENERGIES', 'PAIEMENT PSC NEW BALANCE MONTVAL', 'NEW BALANCE MONTVAL', 'CB SOLDERIE LUNE 01/11', 'TOTAL', 'VIR SOLDE DE TOUT COMPTE'], r = lire(achats(noms));
  assert.equal(r.verifie, true); assert.deepEqual(r.items.map(i => i.label), ['Total Access', 'Totalenergies Valmont', 'Total Energies', 'New Balance Montval', 'New Balance Montval', 'Solderie Lune', 'Total', 'Solde De Tout Compte']);
  // Le nom sur la ligne du dessous, avec ou sans le montant
  const deux = lire([...base, [660, [40, '02/11'], [90, 'CARTE X1234 01/11'], [0, 'd|60,00']], [651, [90, 'TOTAL ACCESS VALMONT']], [630, [40, '03/11'], [90, 'CARTE X1234 02/11']], [621, [90, 'NEW BALANCE'], [0, 'd|75,00']], [612, [90, 'PAIEMENT EN LIGNE']], [590, [90, 'Total des opérations'], [0, 'd|135,00'], [0, 'c|0,00']], [570, [90, 'Nouveau solde'], [0, 'c|865,00']]]);
  assert.equal(deux.verifie, true); assert.deepEqual(deux.items.map(i => [i.label, i.amount]), [['Total Access Valmont', 6000], ['New Balance', 7500]]);
});
test('soldes et totaux datés, ou collés sous la dernière opération : jamais pris pour des achats', () => {
  const l = [[760, [40, 'Relevé du 01/11/2026 au 30/11/2026']], tete, [680, [40, '01/11'], [90, 'ANCIEN SOLDE CREDITEUR'], [0, 'c|1 000,00']], [660, [40, '02/11'], [90, 'CB JOW 01/11'], [0, 'd|45,20']]];
  for (const [nom, ...m] of [['TOTAL DES OPERATIONS', [0, 'd|45,20'], [0, 'c|0,00']], ['Total', [0, 'd|45,20'], [0, 'c|0,00']], ['Totaux', [0, 'd|45,20'], [0, 'c|0,00']], ['SOLDE CREDITEUR AU 30/11/2026', [0, 'c|954,80']], ['Report du solde', [0, 'c|954,80']]])
    for (const dessous of [[651, [90, nom], ...m], [640, [40, '30/11'], [90, nom], ...m]]) { const r = lire([...l, dessous, [600, [40, '30/11'], [90, 'NOUVEAU SOLDE'], [0, 'c|954,80']]]); assert.deepEqual([r.verifie, r.items.map(i => i.label)], [true, ['Jow']], nom); }
});
test('un retrait au Crédit Agricole n\'est pas une ligne de titres', () => {
  const r = lire([...base, [660, [40, '02/11'], [90, 'CARTE X1234 01/11 A 14H05'], [0, 'd|60,00']], [651, [90, 'RETRAIT DAB CREDIT AGRICOLE']], [630, [40, '03/11'], [90, 'CB JOW 02/11'], [0, 'd|45,20']], [610, [90, 'Nouveau solde'], [0, 'c|894,80']]]);
  assert.equal(r.verifie, true); assert.deepEqual(r.items.map(i => [i.label, i.amount]), [["Retrait d'argent", 6000], ['Jow', 4520]]);
});
test('un magasin qui porte le prénom de l\'autre n\'est pas un virement', () => {
  const r = lire([...achats(['CB SAM PIZZA 01/11', 'PRLV SEPA SAM ASSURANCES', 'VIR INST SAM MARTIN', 'Paiement à Sam Martin', 'SAM PIZZA']).slice(0, -1), [551, [90, 'Carte : 5355**1234']], [520, [90, 'Nouveau solde'], [0, 'c|949,90']]]);
  assert.equal(r.verifie, true); assert.deepEqual(r.items.map(i => i.partner), [false, false, true, true, false]);
});
test('sans colonnes ni signes, un total juste ne prouve rien', () => {
  const t = (...m) => [[760, [40, 'Relevé du 01/11/2026 au 30/11/2026']], [700, [40, 'Date'], [90, 'Opération'], ...m], base[2]], noms = ['CB JOW 01/11', 'CB PICARD 04/11'];
  assert.equal(lire(achats(noms, t())).verifie, false); // tout serait lu comme de l'argent reçu
  assert.equal(lire([...achats(noms, t().slice(0, 2)).slice(0, -1), [590, [90, 'Total des mouvements'], [0, 'd|20,01'], [0, 'c|0,00']]]).verifie, false);
  for (const m of [[[0, 'd|Débiteur'], [0, 'c|Créditeur']], [[420, 'Montant débité'], [505, 'Montant crédité']], [[0, 'd|Dépenses'], [0, 'c|Recettes']]]) { const r = lire(achats(noms, t(...m))); assert.deepEqual([r.verifie, r.items.map(i => i.out)], [true, [true, true]], m[0][1]); }
  // Les mots devant les totaux suffisent, dans un sens comme dans l'autre
  const mots = (...m) => lire([...achats(noms, base.slice(0, 2)).slice(0, -1), [560, ...m]]).verifie;
  assert.equal(mots([40, 'Total crédits'], [100, '0,00'], [200, 'Total débits'], [260, '20,01']), true); assert.equal(mots([40, 'Total crédits'], [100, '20,01'], [200, 'Total débits'], [260, '0,00']), false);
});
test('l\'année se lit aussi dans « novembre 2026 », et une ligne à zéro ne bloque rien', () => {
  const r = lire(achats(['CB JOW 01/11'], [[760, [40, 'Relevé de novembre 2026']], [745, [40, 'Capital au 31/12/2024']], tete, base[2]])); assert.deepEqual([r.verifie, r.de], [true, '2026-11-02']);
  assert.equal(lire([...base, [660, [40, '02/11'], [90, 'COTISATION OFFERTE'], [0, 'd|0,00']], [620, [90, 'Nouveau solde'], [0, 'c|1 000,00']]]).erreur, 'illisible');
});
