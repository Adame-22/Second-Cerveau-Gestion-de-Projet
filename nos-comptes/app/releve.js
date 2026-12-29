// Lit un relevé de banque en PDF, entièrement sur l'appareil : le fichier n'est envoyé nulle part.
// Chaque banque a sa mise en page, donc rien n'est propre à l'une d'elles : on cherche des lignes datées, des colonnes
// débit et crédit (ou un signe), puis on vérifie que solde de départ + opérations = solde final.
(function (root, make) {
  if (typeof module === 'object' && module.exports) module.exports = make(require('./logic.js'));
  else root.Releve = make(root.Logic);
})(typeof self !== 'undefined' ? self : this, function (L) {
  'use strict';

  const plat = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const MOIS = ['jan', 'fev', 'mar', 'avr', 'mai', 'juin', 'juil', 'aou', 'sep', 'oct', 'nov', 'dec'];
  const MOT = '(janv?(?:ier)?|fevr?(?:ier)?|mars?|avr(?:il)?|mai|juin|juil(?:let)?|aout|sept?(?:embre)?|oct(?:obre)?|nov(?:embre)?|dec(?:embre)?)\\.?';
  const p2 = n => String(n).padStart(2, '0');
  const mois = m => MOIS.findIndex(x => m.startsWith(x)) + 1;
  const annee = y => (y ? (y.length === 2 ? '20' + y : y) : '');

  // ---- 1. des morceaux de texte placés sur la page aux lignes : "02/11\tCB JOW\t45,20" ----
  // Une tabulation marque un grand vide (un changement de colonne), une espace un petit.
  function lignes(page) {
    const l = [];
    for (const i of page.items.filter(i => i.s.trim()).sort((a, b) => b.y - a.y || a.x - b.x)) {
      const d = l[l.length - 1];
      if (d && Math.abs(d.y - i.y) <= Math.max(2, 0.35 * Math.min(d.h, i.h))) d.items.push(i); else l.push({ y: i.y, h: i.h, items: [i] });
    }
    return l.map(({ y, h, items }) => {
      let t = '', fin = null; const xs = []; // xs : position de chaque caractère
      for (const i of items.sort((a, b) => a.x - b.x)) {
        const s = i.s.normalize('NFC').replace(/[\u00a0\u202f\u2007\u2009]/g, ' ').replace(/[\u2212\u2013]/g, '-'), pas = i.w / (s.length || 1);
        if (fin !== null) { const vide = i.x - fin, c = vide > 0.9 * h ? '\t' : vide > 0.12 * h && !/\s$/.test(t) && !/^\s/.test(s) ? ' ' : ''; if (c) { t += c; xs.push(fin); } }
        // Plusieurs espaces de suite dans un même morceau : aussi un changement de colonne
        for (let k = 0; k < s.length; k++) { t += s[k]; xs.push(i.x + k * pas); }
        fin = i.x + i.w;
      }
      t = t.replace(/ {3,}/g, m => '\t'.repeat(m.length)); xs.push(fin);
      return { y, h, t, xs };
    });
  }

  // ---- 2. dates et montants ----
  const RE_JOUR = new RegExp('^[\\s|]*(?:(\\d{1,2})([/.-])(\\d{1,2})(?:\\2(\\d{4}|\\d{2}))?|(\\d{1,2}) (\\d{2})(?: (\\d{4}|\\d{2}))?(?=\\t)|(\\d{1,2})(?:er)? ' + MOT + '(?: (\\d{4}))?)(?=[\\s|]|$)', 'i');
  function jour(t) {
    const m = plat(t).length === t.length ? plat(t).match(RE_JOUR) : t.match(RE_JOUR); if (!m) return null;
    const j = +(m[1] || m[5] || m[8]), mo = m[9] ? mois(m[9]) : +(m[3] || m[6]), a = annee(m[4] || m[7] || m[10]);
    return j >= 1 && j <= 31 && mo >= 1 && mo <= 12 ? { j, m: mo, a, long: m[0].length } : null;
  }
  const RE_EUR = /(?<![\d,./])([-+] ?)?(?:€ ?)?(\d{1,3}(?:[ .]\d{3})+|\d+),(\d{2})(?![\d,]|\.\d| ?%)( ?(?:€|EUR\b))?( ?[-+](?!\w))?/g;
  const RE_POINT = /(?<![\d,./])([-+] ?)?(€ ?)?(\d{1,3}(?:[ ,]\d{3})+|\d+)\.(\d{2})(?![\d.])( ?(?:€|EUR\b))?( ?[-+](?!\w))?/g; // "€1,234.56", en dernier recours
  function montants(l, point) {
    return [...l.t.matchAll(point ? RE_POINT : RE_EUR)].filter(m => !point || m[2] || m[5]).map(m => {
      const [s1, e, c, s2] = point ? [m[1], m[3], m[4], m[6]] : [m[1], m[2], m[3], m[5]], sg = (s1 || s2 || '').trim(), a = m.index, z = a + m[0].length;
      return { n: +e.replace(/[ .,]/g, '') * 100 + +c, signe: sg, a, z, x: (l.xs[a] + l.xs[z]) / 2, seul: a === 0 || /[\t|]\s*$/.test(l.t.slice(0, a)) };
    });
  }

  // Les dates écrites avec leur année : "31/10/2026", "31 octobre 2026"
  const completes = t => [...plat(t).matchAll(new RegExp('(?<![\\d/.])(\\d{1,2})(?:[/.-](\\d{1,2})[/.-](\\d{4})|(?:er)? ' + MOT + ' (\\d{4}))(?!\\d)', 'g'))].map(m => (m[3] || m[5]) + '-' + p2(m[4] ? mois(m[4]) : m[2]) + '-' + p2(m[1])).filter(L.validDate);

  // ---- 3. en-têtes de colonnes ----
  const TETES = [['debit', /\bdebit(?:s|es?|eurs?|rices?)?\b|\bretraits?\b|argent sortant|\bsorties\b|\bdepenses\b|money out/], ['credit', /\bcredit(?:s|es?|eurs?|rices?)?\b|\bversements?\b|\bdepots?\b|argent entrant|\bentrees\b|\brevenus\b|\brecettes\b|money in/], ['solde', /\bsoldes?\b|\bbalance\b/]];
  const MOT_TITRE = /^(?:dates?|jour|valeurs?|operations?|ope|libelles?|natures?|descriptions?|details?|references?|soldes?|balance|montants?|euros?|eur|retraits?|versements?|depots?|sorties|entrees|depenses|revenus|recettes|argent|sortant|entrant|money|in|out|comptes?|mouvements?|devise|des?|du|en|la|les|et|vos|votre|(?:de|cre)(?:bit|dit)\w*)$/;
  function tete(l) {
    const t = plat(l.t); if (t.length !== l.t.length || /\d,\d{2}/.test(t) || jour(l.t)) return null;
    const o = {}, ou = {}; for (const [k, re] of TETES) { const m = t.match(re); if (m) { const a = m.index, z = a + m[0].length; o[k] = (l.xs[a] + l.xs[z]) / 2; ou[k] = a; } }
    if (o.debit === undefined || o.credit === undefined) return null;
    // Deux cases séparées, ou rien que des mots de titre : "RETRAIT DAB CREDIT AGRICOLE" n'est pas un en-tête
    return t.slice(Math.min(ou.debit, ou.credit), Math.max(ou.debit, ou.credit)).includes('\t') || t.split(/[^a-z]+/).every(m => m.length < 2 || MOT_TITRE.test(m)) ? o : null;
  }
  // Un titre peut tenir sur deux lignes ("Argent" au-dessus de "sortant") : chaque mot du dessous rejoint celui du dessus
  function titres(page, n) {
    const l = page[n], s = page[n + 1], h = tete(l); if (h || !s || l.y - s.y > 2.2 * Math.max(l.h, s.h) || /\d/.test(l.t + s.t)) return h;
    const cases = x => [...x.t.matchAll(/[^\t]+/g)].map(m => ({ t: m[0], xs: x.xs.slice(m.index, m.index + m[0].length), de: x.xs[m.index], a: x.xs[m.index + m[0].length] })), haut = cases(l);
    if (haut.length < 2) return null;
    for (const c of cases(s)) { const mil = (c.de + c.a) / 2, p = haut.map(k => [Math.abs((k.de + k.a) / 2 - mil), k]).sort((x, y) => x[0] - y[0])[0]; if (p[0] < 45) { p[1].t += ' ' + c.t; p[1].xs = [...p[1].xs, c.de, ...c.xs]; p[1].a = c.a; } }
    return tete({ t: haut.map(k => k.t).join('\t'), xs: haut.flatMap(k => [...k.xs, k.a]) });
  }

  const RE_SOLDE = /\bsoldes?\b|\breport (?:a nouveau|du|au|de la page)|\ba reporter\b|\bbalance\b/, RE_TOTAL = /\btotal\b|\btotaux\b/;
  // Sur une ligne d'opération, il faut que le libellé commence ainsi : Total Access, New Balance ou une solderie sont des magasins
  const UN_SOLDE = /^(?:(?:votre|le|ancien|nouveau|dernier|precedent|opening|closing|report(?: d[ue])?) )*(?:soldes?(?! de tout compte)|balance)\b|^report(?: (?:a nouveau|du|au|de la page)|\W*$)|^a reporter\b/;
  const UN_TOTAL = /^(?:sous[- ]total|totaux|total (?:des|de la|de vos|du (?:mois|releve|compte|debit|credit)|general|au|en|mouvements?|operations?|debits?|credits?))\b/;
  const AVANT = /\b(?:ancien|precedent|initial|depart|debut|ouverture|opening)\b/, APRES = /\b(?:nouveau|final|fin|cloture|closing)\b/;

  // ---- 4. lecture ----
  // Certaines banques en ligne écrivent "Carrefour   02.11.2026   -45,20 €" : on remet la date devant
  function dateDevant(l) {
    if (jour(l.t)) return l;
    const c = l.t.split(/\t+/), k = c.findIndex((x, n) => n > 0 && /^\s*\d{1,2}[/.-]\d{1,2}[/.-]\d{4}\s*$/.test(x));
    if (k < 1) return l;
    const at = l.t.indexOf(c[k], c[0].length), z = at + c[k].length;
    return { ...l, t: l.t.slice(at, z) + '\t' + l.t.slice(0, at) + l.t.slice(z), xs: [...l.xs.slice(at, z), l.xs[0], ...l.xs.slice(0, at), ...l.xs.slice(z)] };
  }
  // Plusieurs façons de lire ; la première dont le total tombe juste est la bonne. Sinon, celle qui trouve le plus d'opérations.
  function lire(pages, o) {
    const brut = pages.map(p => lignes(p)), devant = brut.map(p => p.map(dateDevant)); let mieux = null;
    for (const [L1, report] of [[brut, false], [brut, true], [devant, false], [devant, true]]) {
      const r = analyser(L1, pages, { ...o, report }); if (r.verifie || r.erreur === 'image') return r;
      if (!mieux || !r.erreur && (mieux.erreur || r.ops > mieux.ops)) mieux = r;
    }
    return mieux;
  }
  function analyser(L1, pages, { today, partner = '', report = false }) {
    const tout = L1.flat(), texte = tout.map(l => l.t).join('\n');
    if (texte.replace(/\s/g, '').length < 40) return { erreur: 'image' };
    const point = !tout.some(l => montants(l, false).length), T = L1.map(p => p.map((l, n) => titres(p, n))), colonnes = T.some(p => p.some(Boolean));
    // Date de fin du relevé : la plus récente date complète du document, pour deviner l'année des "02/11"
    // "Relevé de novembre 2026" vaut pour la fin du mois.
    const pleines = [...completes(texte), ...[...plat(texte).matchAll(new RegExp('\\b' + MOT + ' (\\d{4})\\b', 'g'))].map(m => m[2] + '-' + p2(mois(m[1]))).map(m => (m === L.ymOf(today) ? today : m + '-' + p2(L.lastDay(m))))].filter(d => L.validDate(d) && d <= today).sort();
    const fin = pleines[pleines.length - 1] || today;
    const dater = d => {
      const suite = '-' + p2(d.m) + '-' + p2(d.j);
      if (d.a) return L.validDate(d.a + suite) ? d.a + suite : null;
      const y = +fin.slice(0, 4), s = y + suite; // une opération datée après la fin du relevé est de l'année d'avant
      return !L.validDate(s) ? null : s > L.addDays(fin, 6) ? (y - 1) + suite : s;
    };
    // Côté d'un montant : sa colonne, sinon son signe
    const cote = (m, col) => {
      if (col) {
        const [k, d] = Object.entries(col).map(([k, x]) => [k, Math.abs(m.x - x)]).sort((a, b) => a[1] - b[1])[0];
        return m.x > Math.min(...Object.values(col)) - 70 && d < 90 ? k : null;
      }
      return m.seul || m.signe ? (m.signe === '-' ? 'debit' : 'credit') : null;
    };

    const ops = [], soldes = [], paires = []; let ouverte = null, col = null;
    for (const [np, page] of L1.entries()) {
      let avant = null; ouverte = null; if (!report) col = null; // "report" : une page sans titres garde les colonnes de la précédente
      for (const [n, l] of page.entries()) {
        const h = T[np][n]; if (h) { col = h; ouverte = null; continue; }
        const t = plat(l.t), d = jour(l.t), ms = montants(l, point).map(m => ({ ...m, k: cote(m, col || (colonnes ? { debit: 1e9, credit: 2e9 } : null)) })).filter(m => m.k);
        const sigle = ms.filter(m => m.k !== 'solde'), m = sigle[0];
        let x0 = d ? d.long : 0; const v = d && jour(l.t.slice(x0)); if (v) x0 += v.long; // date de valeur, juste après
        const suit = !d && ouverte && avant && avant.y - l.y < 2.6 * Math.max(l.h, avant.h) && l.xs[0] >= ouverte.x - 6 && ouverte.suite.length < 6; // la suite du libellé au-dessus
        const libelle = l.t.slice(x0, m && m.a > x0 ? m.a : undefined), nu = plat(libelle).replace(/^[\W_]+/, '').replace(/\s+/g, ' '), stricte = d || suit && !(m && ouverte.m);
        if (stricte ? UN_SOLDE.test(nu) : RE_SOLDE.test(t) && !/\b(?:cb|carte|vir|virement|prlv)\b/.test(t)) {
          const libres = ms.length ? ms : montants(l, point); ouverte = null;
          if (libres.length) { const x = libres[libres.length - 1], neg = x.signe === '-' || /\bdebiteur\b/.test(t) || (x.k === 'debit' && col); soldes.push({ rang: ops.length, n: neg ? -x.n : x.n, sens: AVANT.test(t) ? -1 : APRES.test(t) ? 1 : 0, le: completes(l.t)[0] }); }
          continue;
        }
        // Deux montants côte à côte hors d'une opération : peut-être les totaux débit et crédit, rangés par leur colonne ou par le mot devant eux
        if (!d) {
          let z = 0; const c = montants(l, point).map(x => { const mot = t.slice(z, x.a), k = TETES.slice(0, 2).find(([, re]) => re.test(mot)); z = x.z; return { n: x.n, k: col && cote(x, col) || k && k[0] }; });
          for (let i = 1; i < c.length; i++) { const [x, y] = [c[i - 1], c[i]], envers = x.k === 'credit' && y.k !== 'credit' || y.k === 'debit' && x.k !== 'debit'; if (x.k !== 'solde' && y.k !== 'solde') paires.push({ d: envers ? y.n : x.n, c: envers ? x.n : y.n, sur: envers || x.k !== y.k }); }
        }
        if (stricte ? UN_TOTAL.test(nu) || /^total\W*$/.test(nu) && sigle.length > (d ? 1 : 0) : RE_TOTAL.test(t)) { ouverte = null; continue; }
        if (d) {
          const date = dater(d), nom = libelle.replace(/[\t\s|]+(?:\d{1,2}[/.-]\d{1,2}(?:[/.-]\d{2,4})?)?[\t\s|]*$/, ''); // date de valeur en fin de libellé
          const debut = x0 + (l.t.slice(x0).match(/^[\s|]*/)[0].length);
          ouverte = date && nom.trim() ? { date, brut: nom.trim(), suite: [], x: l.xs[debut], y: l.y, m } : null;
          if (ouverte && m) { ouverte.n = m.n; ouverte.k = m.k; ops.push(ouverte); const c = ms.find(x => x.k === 'solde'); if (c) soldes.push({ rang: ops.length, n: c.signe === '-' ? -c.n : c.n, sens: 0 }); } // solde courant, sur la même ligne
          avant = l; continue;
        }
        // Ligne sans date : la suite du libellé au-dessus, parfois avec son montant
        if (suit) {
          if (!ouverte.m && m) { Object.assign(ouverte, { m, n: m.n, k: m.k }); ops.push(ouverte); if (l.t.slice(0, m.a).trim()) ouverte.suite.push(l.t.slice(0, m.a).trim()); }
          else ouverte.suite.push(l.t.trim());
          avant = l;
        } else ouverte = null;
      }
    }
    if (!ops.length) return { erreur: 'illisible', forme: forme(pages) };

    // ---- 5. contrôle : chaque opération doit être prise entre deux soldes qui tombent juste ----
    const eff = o => (o.k === 'credit' ? o.n : -o.n), cumul = [0]; for (const o of ops) cumul.push(cumul[cumul.length - 1] + eff(o));
    const total = cumul[ops.length], ok = new Array(ops.length).fill(false), suivi = (a, b) => a !== b && a.sens <= 0 && b.sens >= 0 && !(a.le > b.le); // l'ancien solde, puis le nouveau
    for (const a of soldes) for (const b of soldes) if (b.rang > a.rang && suivi(a, b) && b.n - a.n === cumul[b.rang] - cumul[a.rang]) for (let i = a.rang; i < b.rang; i++) ok[i] = true;
    // Sans colonnes ni signes, rien ne dit si l'argent sort ou rentre : un total juste ne prouve rien
    const somme = k => ops.reduce((n, o) => n + (o.k === k ? o.n : 0), 0), D = somme('debit'), C = somme('credit'), signes = colonnes || ops.some(o => o.m.signe);
    const verifie = signes && (ok.every(Boolean) || soldes.some(a => soldes.some(b => suivi(a, b) && b.n - a.n === total))) || paires.some(p => p.d === D && p.c === C && (p.sur ? D + C > 0 : D > 0));

    // ---- 6. lignes à trier ----
    const moi = partner && new RegExp('(^|[^\\p{L}])' + plat(partner).replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(?=[^\\p{L}]|$)', 'u'), vus = {};
    const items = ops.map(o => {
      const entier = [o.brut, ...o.suite].join(' ').replace(/\s+/g, ' '), out = o.k === 'debit', deux = !!moi && !MARCHAND.test(o.brut) && (/^\W*vir/i.test(o.brut) || !CARTE.test(entier)) && moi.test(plat(entier)), k = o.date + '|' + o.n + '|' + out + '|' + plat(o.brut).replace(/\s+/g, ' ');
      vus[k] = (vus[k] || 0) + 1;
      const label = nommer(o);
      return { id: 'r' + empreinte(k + '#' + vus[k]), date: o.date, amount: o.n, out, partner: deux, label, cat: deux ? 'autre' : categorie(label, entier), labels: [] };
    }).filter(i => i.amount > 0);
    if (!items.length) return { erreur: 'illisible', forme: forme(pages) };
    const dates = items.map(i => i.date).sort();
    return { items, verifie, ops: ops.length, de: dates[0], a: dates[dates.length - 1], forme: verifie ? '' : forme(pages) };
  }

  // Le jargon de la banque ("FACTURE CARTE", "LIVRET") ne dit rien du magasin
  function categorie(label, entier) {
    const c = L.guessCat(label); if (c !== 'autre' || /^(?:retrait|virement)/i.test(label)) return c;
    return L.guessCat(entier.replace(/\bfactur\w*|\bcarte\b|\blivret\b/gi, ' '));
  }

  // Nom du magasin : sans "PAIEMENT CB", dates, numéros de carte ni pays
  const NOMS = [
    [/[\t|]+/g, ' '], [/^\W*(?:(?:paiement|achat|facture|facturette|op[ée]ration|d[ée]pense)s?\s+)?(?:par\s+|de\s+)?(?:carte bancaire|carte|cb|psc)\b(?:\s+(?:sans contact|internet|visa|mastercard)\b)?/i, ' '],
    [/^\W*(?:virement|vir|pr[ée]l[èe]vement|prlv|paiement)\b(?:\s+(?:sepa|inst(?:antan[ée])?|europ[ée]en|permanent|re[cç]u|[ée]mis|web|en votre faveur|de la part de|de|pour|vers|[àa]))*(?=[\s:]|$)\s*:?/i, ' '],
    [/\s\/?(?:ech|id|ref|r[ée]f[ée]rence|motif|mandat|rum|ics|lib|fact)\b.*$/i, ' '],
    [/\b(?:cb|carte)\s*(?:n[°o.]|num[ée]ro)?\s*[*xX\d]{4,}\b.*$/i, ' '], [/\b(?:cb|carte)\s*\*+\s*\d+/gi, ' '], [/\b[xX*]+\d{3,}\b/g, ' '],
    [/\b(?:du|le)\s+(?=\d{2}[\d/.-])/gi, ' '], [/\b\d{1,2}[/.-]\d{1,2}(?:[/.-]\d{2,4})?\b/g, ' '], [/\b\d{1,2}h\d{2}\b/gi, ' '], [/^\s*\d{4}(?:\d{2})?\b/, ' '], [/\b\d{6,}\b/g, ' '],
    [/\b(?:\d+[,.]\d{2}\s*)?(?:eur|euros?)\b(?:\s*\d+[,.]\d{2})?/gi, ' '], [/^\s*(?:[àa]|de|pour|vers|chez)\s+(?=\S)/i, ' '], [/\s+(?:fr|fra|france)\s*$/i, ''], [/\s+/g, ' '],
    [/( la)? (?:cb|carte)(?: (?:n[°o.]?|num[ée]ro))? ?$/i, (tout, la) => (la ? tout : '')], // "… CARTE" en bout de ligne, mais pas "Bistrot à la carte"
  ];
  const ACHAT = /^\W*(?:paiement|achat|facture|op[ée]ration|carte|cb)\b/i, DATE = /\b\d{1,2}[/.]\d{1,2}\b|\bfact \d{6}\b/i, FINI = /(?:\bfact \d{6}|\b\d{1,2}[/.]\d{1,2}(?:[/.]\d{2,4})?)\s*$/i;
  const NUMERO = /\b(?:cb|carte)\s*(?:n[°o.]|num[ée]ro)?\s*[*xX\d]{4,}/i;
  // Payé par carte ou prélevé : c'est un magasin, même s'il porte le prénom de l'autre. Même test en SQL (interne.marchand).
  const MARCHAND = /^\W*(?:(?:paiement|achat|facture|facturette|op[ée]ration|d[ée]pense)s?\s+(?:(?:par|de|en)\s+)?)?(?:carte|cb|psc)\b|^\W*(?:achats?|prlv|pr[ée]l[èe]vements?)\b/i, CARTE = /\b(?:cb|carte)\s*(?:n[°o.]|num[ée]ro|:)?\s*[*xX\d]{4,}/i;
  function nommer(o) {
    const net = s => NOMS.reduce((t, [re, par]) => t.replace(re, par), s).trim(), entier = [o.brut, ...o.suite].join(' ').replace(/\s+/g, ' ');
    if (/\bretrait\b/i.test(entier) && !/\bachat|\bpaiement/i.test(entier)) return "Retrait d'argent";
    const tiers = entier.match(/(?:\b(?:DE|DE LA PART DE|POUR|BENEFICIAIRE|CREANCIER|EMETTEUR) ?: ?|\/(?:DE|BEN) )(.+?)(?= \/| (?:ID|REF|MOTIF|MANDAT|DATE|LIB|ICS|RUM)\b|$)/i);
    if (/^\W*(?:pr[ée]l[èe]vement|prlv|vir)/i.test(o.brut) && tiers && /[a-z]{3}/i.test(tiers[1])) return L.cleanLabel(net(tiers[1]));
    // Un nom coupé en fin de ligne continue sur la suivante, jusqu'au numéro de carte ou à la date de l'achat
    const lignes = [o.brut, ...o.suite], s = o.suite[0] || '';
    if (s && !NUMERO.test(o.brut) && NUMERO.test(entier)) lignes.unshift(entier); else if (ACHAT.test(o.brut) && !DATE.test(o.brut) && FINI.test(s)) lignes.unshift(o.brut + ' ' + s);
    for (const x of lignes.map(net)) if (/\p{L}{3}/u.test(x.replace(/\b(?:cb|carte|sepa|numero)\b/gi, ''))) return L.cleanLabel(x);
    return L.cleanLabel(o.brut);
  }

  // Identifiant stable : relire le même relevé, ou deux relevés qui se chevauchent, ne crée pas de doublon
  function empreinte(s) {
    let a = 0xdeadbeef, b = 0x41c6ce57;
    for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677); }
    a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909); b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
    return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36);
  }

  // La mise en page sans les données : lettres et chiffres masqués, seuls les mots de colonnes restent.
  // Sert à adapter la lecture à une banque sans jamais montrer le relevé.
  const GARDE = /^(?:dates?|valeurs?|operations?|libelles?|natures?|debits?|credits?|soldes?|crediteur|debiteur|ancien|nouveau|precedent|initial|final|total|totaux|des|du|de|au|le|en|euros?|eur|montants?|details?|report|reporter|a|page|janvier|fevrier|mars|avril|mai|juin|juillet|aout|septembre|octobre|novembre|decembre|cb|carte|achat|paiement|prlv|prelevement|vir|virement|sepa|facture)$/;
  function forme(pages) {
    return pages.slice(0, 3).map((p, n) => 'page ' + (n + 1) + '\n' + lignes(p).map(l => {
      let x = 0; return l.t.split('\t').map(c => { const at = x; x += c.length + 1; return c.trim() ? Math.round(l.xs[at]) + ':' + c.trim().replace(/[\p{L}]+|\d/gu, w => (/\d/.test(w) ? '0' : GARDE.test(plat(w)) ? w : 'x'.repeat(w.length))) : ''; }).filter(Boolean).join(' | ');
    }).join('\n')).join('\n').slice(0, 14000);
  }

  // ---- le fichier lui-même : pdf.js n'est chargé que lorsqu'on choisit un relevé ----
  async function ouvrir(fichier) {
    let pdfjs; try { pdfjs = await import(new URL('vendor/pdf.js', document.baseURI).href); } catch { return { erreur: 'reseau' }; }
    pdfjs.GlobalWorkerOptions.workerSrc = new URL('vendor/pdf.worker.js', document.baseURI).href;
    const tache = pdfjs.getDocument({ data: await fichier.arrayBuffer(), isEvalSupported: false, disableFontFace: true, useSystemFonts: false, verbosity: 0 });
    try {
      const doc = await tache.promise, pages = [];
      for (let n = 1; n <= Math.min(doc.numPages, 60); n++) {
        const c = await (await doc.getPage(n)).getTextContent();
        pages.push({ items: c.items.filter(i => i.str && Math.abs(i.transform[1]) < 0.01).map(i => ({ s: i.str, x: i.transform[4], y: i.transform[5], w: i.width, h: i.height || Math.abs(i.transform[3]) || 8 })) });
      }
      return { pages };
    } catch (e) { return { erreur: e?.name === 'PasswordException' ? 'protege' : e?.name === 'InvalidPDFException' ? 'pdf' : 'illisible' }; }
    finally { tache.destroy().catch(() => {}); }
  }

  return { lire, ouvrir, forme, lignes, jour, montants, nommer, marchand: t => MARCHAND.test(t) };
});
