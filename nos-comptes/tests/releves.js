// Faux relevés de banque, tous inventés : six mises en page courantes, imprimées en PDF par Chromium pendant les tests.
const p2 = n => String(n).padStart(2, '0'), MO = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'], ML = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
const eur = c => { const [e, d] = (Math.abs(c) / 100).toFixed(2).split('.'); return e.replace(/\B(?=(\d{3})+$)/g, ' ') + ',' + d; };
const D = (iso, f) => { const [a, m, j] = iso.split('-'); return { court: `${j}/${m}`, point: `${j}.${m}`, plein: `${j}/${m}/${a}`, pointe: `${j}.${m}.${a.slice(2)}`, six: j + m + a.slice(2), mot: `${+j} ${MO[m - 1]} ${a}`, long: `${+j} ${ML[m - 1]} ${a}` }[f]; };
const hier = iso => { const d = new Date(iso + 'T12:00'); d.setDate(d.getDate() - 1); return d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate()); };

// kind : cb, prlv, pret, retrait, vir (reçu si n > 0)
const LIB = {
  A: o => ({ cb: `FACTURE CARTE DU ${D(hier(o.d), 'six')} ${o.t} CARTE 4974XXXXXXXX1234`, prlv: `PRLV SEPA ${o.t} ECH/${D(o.d, 'six')} ID EMETTEUR/FR12ZZZ123456`, pret: 'ECHEANCE PRET 0123456789', retrait: `RETRAIT DAB ${D(hier(o.d), 'court')} VALMONT`, vir: (o.n > 0 ? 'VIR SEPA RECU /DE ' : 'VIR SEPA EMIS /BEN ') + o.t + ' /MOTIF divers' }[o.k]),
  B: o => ({ cb: `CARTE X1234 ${D(hier(o.d), 'court')}<br>${o.t}<br>COMMERCE ELECTRONIQUE`, prlv: `PRELEVEMENT EUROPEEN 1234567890<br>DE: ${o.t}<br>ID: FR12ZZZ123456<br>MOTIF: FACTURE 123`, pret: 'ECHEANCE PRET<br>NUMERO 0123456789', retrait: `RETRAIT DAB ${D(hier(o.d), 'court')} 14H05<br>VALMONT CENTRE`, vir: (o.n > 0 ? 'VIR INSTANTANE RECU<br>DE: ' : 'VIR EUROPEEN EMIS<br>POUR: ') + o.t + '<br>MOTIF: DIVERS' }[o.k]),
  C: o => ({ cb: `CB ${o.t} FACT ${D(hier(o.d), 'six')}`, prlv: `PRLV ${o.t}`, pret: 'ECHEANCE PRET', retrait: `RETRAIT DAB VALMONT`, vir: `VIR ${o.n > 0 ? 'INST ' : 'SEPA '}${o.t}` }[o.k]),
  D: o => ({ cb: `PAIEMENT PAR CARTE X1234 ${o.t} ${D(hier(o.d), 'court')}`, prlv: `PRELEVEMENT ${o.t}<br>FR12ZZZ123456 REF 998877`, pret: 'PRET ECHEANCE 00123456', retrait: `RETRAIT AU DISTRIBUTEUR X1234 ${D(hier(o.d), 'court')}`, vir: `VIREMENT ${o.n > 0 ? 'EN VOTRE FAVEUR' : 'EMIS WEB'} ${o.t}` }[o.k]),
  E: o => ({ cb: `ACHAT CB ${o.t} ${D(hier(o.d), 'pointe')}<br>EUR ${eur(o.n)} CARTE NO 123`, prlv: `PRELEVEMENT DE ${o.t}<br>REF : 0099887766`, pret: 'ECHEANCE PRET IMMOBILIER', retrait: `CARTE X1234 ${D(hier(o.d), 'court')} A 14H05<br>RETRAIT DISTRIBUTEUR VALMONT`, vir: `VIREMENT ${o.n > 0 ? 'DE' : 'POUR'} ${o.t}<br>REFERENCE : DIVERS` }[o.k]),
  F: o => ({ cb: `${o.t}<br>À : ${o.t}, 12000, Valmont<br>Carte : 5355**1234`, prlv: `Paiement à ${o.t}<br>Référence : 0099887766`, pret: 'Échéance prêt', retrait: 'Retrait d\'espèces à Valmont', vir: o.n > 0 ? `Paiement de ${o.t}` : `Paiement à ${o.t}` }[o.k]),
};
function html(b, ops, depart, finI) {
  let s = depart; const td = (t, x = '') => `<td${x}>${t}</td>`, R = ' class="r"', vide = td('', R);
  const rows = ops.map(o => {
    s += o.n; const l = td(LIB[b](o)), de = o.n < 0 ? td(eur(o.n), R) : vide, cr = o.n > 0 ? td(eur(o.n), R) : vide;
    return '<tr>' + { A: td(D(o.d, 'court')) + l + td(D(o.d, 'plein')) + de + cr, B: td(D(o.d, 'plein')) + td(D(o.d, 'plein')) + l + de + cr, C: td(D(o.d, 'plein')) + l + td((o.n < 0 ? '- ' : '+ ') + eur(o.n) + ' €', R),
      D: td(D(o.d, 'point')) + td(D(o.d, 'point')) + l + de + cr, E: td(D(o.d, 'court')) + l + de + cr, F: td(D(o.d, 'mot')) + l + (o.n < 0 ? td(eur(o.n) + '€', R) : vide) + (o.n > 0 ? td(eur(o.n) + '€', R) : vide) + td(eur(s) + '€', R) }[b] + '</tr>';
  }).join('');
  const th = { A: ['Date', 'Nature des opérations', 'Valeur', 'Débit', 'Crédit'], B: ['Date', 'Valeur', "Nature de l'opération", 'Débit', 'Crédit'], C: ['Date', 'Détail des opérations', 'Montant'], D: ['Date opé.', 'Date valeur', 'Libellé des opérations', 'Débit', 'Crédit'], E: ['Date', 'Opérations', 'Débit (€)', 'Crédit (€)'], F: ['Date', 'Description', 'Argent sortant', 'Argent entrant', 'Solde'] }[b];
  const n = th.length, solde = (t, v, d) => { const c = [td(''), ...Array(n - 1).fill(vide)]; c[b === 'D' ? 2 : 1] = td(`<b>${t} ${d}</b>`); c[b === 'C' ? n - 1 : v < 0 ? n - 2 : n - 1] = td(`<b>${b === 'C' ? (v < 0 ? '- ' : '+ ') : ''}${eur(v)}${b === 'C' ? ' €' : ''}</b>`, R); return `<tr>${c.join('')}</tr>`; };
  const deb = ops[0].d.slice(0, 8) + '01', av = hier(deb), dep = -ops.reduce((t, o) => t + Math.min(0, o.n), 0), ent = ops.reduce((t, o) => t + Math.max(0, o.n), 0);
  const corps = b === 'F' ? rows : solde({ A: 'SOLDE CREDITEUR AU', B: 'SOLDE PRÉCÉDENT AU', C: 'SOLDE PRECEDENT AU', D: 'Ancien solde créditeur au', E: 'Ancien solde au' }[b], depart, D(av, 'plein')) + rows
    + (b === 'A' ? `<tr>${td('')}${td('<b>TOTAL DES OPERATIONS</b>')}${td('')}${td(eur(dep), R)}${td(eur(ent), R)}</tr>` : '') + solde({ A: 'SOLDE CREDITEUR AU', B: 'NOUVEAU SOLDE AU', C: 'NOUVEAU SOLDE AU', D: 'Nouveau solde créditeur au', E: 'Nouveau solde au' }[b], s, D(finI, 'plein'));
  return `<!doctype html><meta charset="utf-8"><style>body{font:9pt/1.35 ${b === 'B' ? 'Courier,monospace' : 'Helvetica,Arial,sans-serif'};margin:0}table{border-collapse:collapse;width:100%;margin-top:14pt}td,th{padding:2.5pt 5pt;text-align:left;vertical-align:top}.r{text-align:right;white-space:nowrap}tr{break-inside:avoid}th:nth-last-child(-n+2){text-align:${b === 'D' ? 'center' : 'right'}}</style>
    <h3>Banque inventée ${b}</h3><p>MME LEA MARTIN<br>12 RUE DES TESTS, 12000 VALMONT<br>Relevé de compte du ${D(deb, b === 'E' ? 'long' : 'plein')} au ${D(finI, b === 'E' ? 'long' : 'plein')}<br>IBAN FR76 1234 5678 9012 3456 7890 123</p>
    ${b === 'F' ? `<table><tr><th>Produit</th><th>Solde d'ouverture</th><th>Argent sortant</th><th>Argent entrant</th><th>Solde de clôture</th></tr><tr>${td('Compte')}${td(eur(depart) + '€')}${td(eur(dep) + '€')}${td(eur(ent) + '€')}${td(eur(s) + '€')}</tr></table>` : ''}
    <table><thead><tr>${th.map(t => `<th>${t}</th>`).join('')}</tr></thead><tbody>${corps}</tbody></table><p>Sous réserve d'usage. Taux du découvert 15,20 % l'an. Service client 09 69 00 00 00, 0,35 € par appel.</p>`;
}
const OPS = ym => [['02', 'cb', -4520, 'CARREFOUR VALMONT'], ['03', 'prlv', -5230, 'EDF CLIENTS PARTICULIERS'], ['05', 'vir', 28100, 'M SAM DURAND'], ['05', 'vir', 185000, 'ENTREPRISE TEST'], ['07', 'cb', -3850, 'BRASSERIE DU PORT'], ['07', 'cb', -490, 'BOULANGERIE LUNE'], ['07', 'cb', -490, 'BOULANGERIE LUNE'],
  ['12', 'retrait', -6000, ''], ['15', 'pret', -62850, ''], ['18', 'cb', -123456, 'IKEA MONTVAL'], ['28', 'vir', -10000, 'LEA MARTIN LIVRET']].map(([j, k, n, t]) => ({ d: ym + '-' + j, k, n, t }));
module.exports = { BANQUES: Object.keys(LIB), OPS, html };
