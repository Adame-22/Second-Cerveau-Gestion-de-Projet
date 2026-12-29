// Moteur de calcul : aucune dépendance, aucun accès à la page. Testé par tests/logic.test.js.
// Montants en centimes entiers. "a" et "b" sont les deux personnes ; "a" est propriétaire de la page.
(function (root, make) {
  if (typeof module === 'object' && module.exports) module.exports = make();
  else root.Logic = make();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const CATS = [
    ['courses', 'Courses', /carrefour|leclerc|lidl|auchan|intermarch|monoprix|franprix|picard|\baldi\b|super ?u\b|biocoop|\bjow\b|casino|supermarch|\bcourses?\b|primeur|march[eé]\b|boucher|fromager/i],
    ['resto', 'Restos et cafés', /uber ?\*? ?eats|deliveroo|just ?eat|mcdo|burger|subway|\bkfc\b|o'?tacos|\brestau?|\bresto|pizz|sushi|kebab|brioche|boulang|caf[eé]\b|\bbar\b|brasserie|bistro|\bfood\b|d[eé]jeuner|d[iî]ner|ap[eé]ro/i],
    ['logement', 'Logement', /\bloyer|charges? (de copro|appart|locative)|syndic|\blogement|\bappart/i],
    ['factures', 'Factures', /\bedf\b|engie|total ?energies? elec|[eé]lectricit|\bgaz\b|\beau\b|veolia|internet|\bbox\b|\bfibre|\bfree\b|\borange\b|\bsfr\b|bouygues|assurance|facture/i],
    ['maison', 'Maison', /ikea|leroy|castorama|brico|conforama|maisons? du monde|\baction\b|gifi|meuble|d[eé]co\b|m[eé]nager|darty|boulanger\b/i],
    ['transport', 'Transport', /essence|carburant|gasoil|station|\btotal\b|\besso\b|\bshell\b|p[eé]age|parking|navigo|\bratp\b|\bsncf\b|\btrain\b|m[eé]tro|\btaxi|\bvtc\b|\bbolt\b|\buber\b|voiture|garage|\bvinci\b|\bprlv navigo/i],
    ['sorties', 'Sorties et loisirs', /cin[eé]ma|\bugc\b|path[eé]\b|concert|mus[eé]e|cultura|\bfnac\b|bowling|escape|th[eé][aâ]tre|\bloisir|\bparc\b|\bjeux?\b|livre/i],
    ['voyage', 'Voyages', /airbnb|booking|h[oô]tel|\bvol\b|avion|vacances|week-?end|voyage|camping|g[iî]te|transavia|easyjet/i],
    ['abos', 'Abonnements', /netflix|spotify|disney|canal ?\+|prime video|youtube|deezer|icloud|abonnement|anthropic|openai/i],
    ['sante', 'Santé', /pharma|m[eé]decin|docteur|doctolib|dentiste|mutuelle|kin[eé]|sant[eé]\b/i],
    ['bebe', 'Bébé', /b[eé]b[eé]s?\b|\bbb\b|\bcouches\b|cr[eè]che|poussette|biberon|nounou/i],
    ['cadeaux', 'Cadeaux', /cadeau|anniversaire|no[eë]l\b|fleur/i],
    ['animaux', 'Animaux', /v[eé]t[eé]rinaire|croquette|zooplus|\bchat\b|\bchien\b|animal/i],
    ['autre', 'Autre', null],
  ];
  const CAT_NAME = Object.fromEntries(CATS.map(c => [c[0], c[1]]));
  // Catégories qu'un couple partage en général : sert seulement à proposer, jamais à décider.
  const SHARED = new Set(['courses', 'resto', 'logement', 'factures', 'maison', 'sorties', 'voyage', 'bebe', 'animaux']);

  const other = p => (p === 'a' ? 'b' : 'a');
  const pad = n => String(n).padStart(2, '0');
  const iso = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  const ymOf = s => s.slice(0, 7);
  const toDate = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d || 1); };
  const addDays = (s, n) => { const d = toDate(s); d.setDate(d.getDate() + n); return iso(d); };
  const addMonths = (ym, n) => { const [y, m] = ym.split('-').map(Number); const d = new Date(y, m - 1 + n, 1); return d.getFullYear() + '-' + pad(d.getMonth() + 1); };
  const lastDay = ym => { const [y, m] = ym.split('-').map(Number); return new Date(y, m, 0).getDate(); };
  const validDate = s => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && iso(toDate(s)) === s;

  function guessCat(text) {
    const s = String(text || '');
    for (const [id, , re] of CATS) if (re && re.test(s)) return id;
    return 'autre';
  }

  // "1 234,50", "12€50", "12.5" -> centimes, ou null
  function toCents(v) {
    if (typeof v === 'number') return Number.isFinite(v) ? Math.round(v * 100) : null;
    let s = String(v == null ? '' : v).replace(/[\s\u00a0\u202f]/g, '').replace(/^(\d+)€(\d{2})$/, '$1,$2').replace(/€|eur(os?)?$/i, '');
    if (/^\d{1,3}(\.\d{3})+(,\d{1,2})?$/.test(s)) s = s.replace(/\./g, '');
    s = s.replace(',', '.');
    if (!/^-?\d+(\.\d+)?$/.test(s)) return null;
    return Math.round(parseFloat(s) * 100);
  }

  // Part de "a" dans une dépense. Le demi-centime qui reste va à celui qui a payé.
  function shareA(e) {
    const n = e.amount | 0;
    if (e.split === 'a') return n;
    if (e.split === 'b') return 0;
    if (e.split === 'amt') return Math.min(n, Math.max(0, e.shareA | 0));
    const pct = Number.isFinite(e.pctA) ? Math.min(100, Math.max(0, e.pctA)) : 50;
    const x = n * pct / 100;
    return e.payer === 'a' ? Math.ceil(x - 1e-9) : Math.floor(x + 1e-9);
  }

  // Effet d'une ligne sur le solde de "a" : positif = "b" doit cette somme à "a".
  function effectA(e) {
    if (e.type === 'depense') return (e.payer === 'a' ? e.amount : 0) - shareA(e);
    return e.payer === 'a' ? e.amount : -e.amount; // remboursement ou solde repris
  }
  const balance = list => list.reduce((n, e) => n + effectA(e), 0);

  // ---- espaces ----
  // Chaque ligne est dans un seul espace. '' est l'espace de base : il reprend aussi les lignes d'un espace supprimé.
  const spaceOf = (e, spaces) => (e.project && spaces.some(p => p.id === e.project) ? e.project : '');
  const balances = (list, spaces) => ['', ...spaces.map(p => p.id)].map(id => ({ id, n: balance(list.filter(e => spaceOf(e, spaces) === id)) }));
  // Où ranger d'office une dépense de cette catégorie
  const spaceFor = (cat, spaces) => spaces.find(p => !p.closed && Array.isArray(p.cats) && p.cats.includes(cat))?.id || '';
  // Un remboursement par espace déséquilibré : après ça, tous sont à zéro, et la somme est le solde total.
  const settlements = (list, spaces) => balances(list, spaces).filter(x => x.n)
    .map(x => ({ type: 'remboursement', label: 'Remboursement', amount: Math.abs(x.n), payer: x.n > 0 ? 'b' : 'a', project: x.id }));

  // Montant d'une charge fixe pour un mois : le dernier palier commencé.
  function stepAmount(rule, ym) {
    let v = 0, best = '';
    for (const s of rule.steps || []) if (s.from <= ym && s.from >= best) { best = s.from; v = s.amount; }
    return v;
  }
  // Les échéances sont calculées, jamais enregistrées : pas de doublon possible.
  // Une échéance modifiée ou supprimée est un document "expenses/r_<charge>_<mois>".
  function occurrences(rule, today) {
    const out = [], every = Math.max(1, rule.every | 0 || 1), end = rule.to && rule.to < ymOf(today) ? rule.to : ymOf(today);
    for (let ym = rule.from, i = 0; ym && ym <= end && i < 600; ym = addMonths(ym, every), i++) {
      const date = ym + '-' + pad(Math.min(rule.day || 1, lastDay(ym)));
      if (date > today) break;
      out.push({
        id: 'r_' + rule.id + '_' + ym, type: 'depense', label: rule.label, amount: stepAmount(rule, ym), date, payer: rule.payer,
        split: rule.split, pctA: rule.pctA, shareA: rule.shareA, cat: rule.cat, project: rule.project || '', src: 'fixe', rule: rule.id, at: 0,
      });
    }
    return out;
  }
  function ledger(expenses, rules, today) {
    const own = new Map(expenses.map(e => [e.id, e]));
    const auto = rules.flatMap(r => occurrences(r, today)).filter(o => !own.has(o.id));
    return [...expenses.filter(e => !e.deleted), ...auto]
      .sort((x, y) => (x.date < y.date ? 1 : x.date > y.date ? -1 : (y.at || 0) - (x.at || 0)));
  }

  function monthStats(list, ym) {
    const r = { ym, total: 0, paid: { a: 0, b: 0 }, share: { a: 0, b: 0 }, cats: {}, count: 0 };
    for (const e of list) {
      if (e.type !== 'depense' || ymOf(e.date) !== ym) continue;
      const sa = shareA(e), c = r.cats[e.cat || 'autre'] || (r.cats[e.cat || 'autre'] = { total: 0, a: 0, b: 0, count: 0 });
      r.count++; r.total += e.amount; r.paid[e.payer] += e.amount; r.share.a += sa; r.share.b += e.amount - sa;
      c.total += e.amount; c[e.payer] += e.amount; c.count++;
    }
    return r;
  }

  const rx = s => String(s || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const DAYS = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];
  // Saisie libre : "38 resto hier payé par Léa", "courses 54,30", "remboursé 40 à Léa", "loyer 900 le 5 chaque mois"
  function parseQuick(text, ctx) {
    const { me, names, today, pctA = 50 } = ctx;
    const o = { type: 'depense', label: '', amount: 0, date: today, payer: me, split: 'pct', pctA, cat: 'autre', monthly: false, many: false };
    let s = ' ' + String(text || '').replace(/[\u00a0\u202f]/g, ' ').replace(/’/g, "'") + ' ';
    const mine = rx(names[me]) || 'moi', yours = rx(names[other(me)]) || 'autre', who = '(moi|' + mine + '|' + yours + ')';
    const key = w => (w.toLowerCase() === names[other(me)].toLowerCase() ? other(me) : me);
    const E = '(?=[\\s,.;!]|$)', B = '(?:^|(?<=[\\s,.;]))';
    const take = (re, fn) => { const m = s.match(re); if (!m) return false; if (fn(m) === false) return false; s = s.replace(m[0], ' '); return true; };

    take(new RegExp(B + "(tous les mois|chaque mois|par mois|mensuel\\S*|/ ?mois)" + E, 'i'), () => { o.monthly = true; });
    take(/(?<!\d)(\d{1,3}) ?\/ ?(\d{1,3})(?!\d)/, m => { const x = +m[1], y = +m[2]; if (x + y !== 100) return false; o.pctA = me === 'a' ? x : y; });
    take(new RegExp(B + "avant[- ]hier" + E, 'i'), () => { o.date = addDays(today, -2); })
      || take(new RegExp(B + "hier" + E, 'i'), () => { o.date = addDays(today, -1); })
      || take(new RegExp(B + "aujourd'?hui" + E, 'i'), () => {})
      || take(/(?:\ble )?(?<![\d,.])(\d{1,2})\/(\d{1,2})(?:\/(\d{4}|\d{2}))?(?![\d])/i, m => {
        const y = m[3] ? (m[3].length === 2 ? 2000 + +m[3] : +m[3]) : +today.slice(0, 4);
        let d = y + '-' + pad(m[2]) + '-' + pad(m[1]);
        if (!validDate(d)) return false;
        if (!m[3] && d > today) { d = (y - 1) + d.slice(4); if (!validDate(d)) return false; }
        o.date = d;
      })
      || take(/\ble (\d{1,2})(?:er)?(?![\d,.]|\s*(?:€|eur))/i, m => {
        let ym = ymOf(today); const n = +m[1];
        if (n < 1 || n > 31) return false;
        if (ym + '-' + pad(n) > today) ym = addMonths(ym, -1);
        o.date = ym + '-' + pad(Math.min(n, lastDay(ym)));
      })
      || take(new RegExp(B + '(' + DAYS.join('|') + ')(?: dernier)?' + E, 'i'), m => {
        const back = (toDate(today).getDay() - DAYS.indexOf(m[1].toLowerCase()) + 7) % 7 || 7;
        o.date = addDays(today, -back);
      });

    // Montant : on préfère un nombre suivi de € ou avec des centimes, sinon le dernier nombre
    const nums = [...s.matchAll(/(?<![\w,.])(\d{1,3}(?: \d{3})+|\d+)(?:(?: ?€ ?(\d{2})(?!\d))|(?:[.,](\d{1,2}))?(?!\d)( ?(?:€|euros?\b|eur\b|balles\b))?)/gi)]
      .map(m => ({ at: m.index, raw: m[0], cents: +m[1].replace(/ /g, '') * 100 + +((m[2] || m[3] || '0') + '0').slice(0, 2), sure: !!(m[2] || m[3] || m[4]) }))
      .filter(m => m.cents > 0);
    const pick = nums.find(n => n.sure) || nums[nums.length - 1];
    if (pick) { o.amount = pick.cents; s = s.slice(0, pick.at) + ' ' + s.slice(pick.at + pick.raw.length); }
    o.many = nums.filter(n => n.sure).length > 1;

    if (/(?:^|\s)(rembours\S*|virement|j'ai rendu)(?=[\s,.]|$)/i.test(s)) {
      o.type = 'remboursement';
      const fromOther = new RegExp(B + yours + "\\s+(?:m'a|me|a)\\s+(?:tout\\s+)?rembours|(?:remboursement|virement) de " + yours + E, 'i').test(s);
      o.payer = fromOther ? other(me) : me;
      o.label = 'Remboursement';
      return o;
    }
    let payerSaid = take(new RegExp(B + "(?:pay[ée]e?s?|r[ée]gl[ée]e?s?|avanc[ée]e?s?)? ?par " + who + E, 'i'), m => { o.payer = key(m[1]); })
      || take(new RegExp(B + who + "\\s+a\\s+(?:tout\\s+)?(?:pay[ée]|r[ée]gl[ée]|avanc[ée])" + E, 'i'), m => { o.payer = key(m[1]); })
      || take(new RegExp(B + "j'ai (?:pay[ée]|r[ée]gl[ée]|avanc[ée])" + E, 'i'), () => { o.payer = me; });
    take(new RegExp(B + "(?:que |juste |tout |uniquement )*pour (?:(moi|" + mine + ")|(elle|lui|" + yours + '))' + E, 'i'), m => { o.split = m[1] ? me : other(me); });
    if (!payerSaid) take(new RegExp('^\\s*(' + mine + '|' + yours + ')' + E, 'i'), m => { o.payer = key(m[1]); })
      || take(new RegExp(B + '(' + yours + ')\\s*$', 'i'), m => { o.payer = key(m[1]); });

    o.cat = guessCat(text);
    const label = s.replace(/\s+/g, ' ').replace(/^[\s,.;:+-]+|[\s,.;:+-]+$/g, '').replace(/^(?:de|du|des|d'|pour|à|a|au|chez|et)\s+/i, '').replace(/\s+(?:de|du|des|pour|à|au|chez|et|le)$/i, '');
    o.label = label ? label[0].toUpperCase() + label.slice(1) : (o.cat !== 'autre' ? CAT_NAME[o.cat] : '');
    return o;
  }

  // ---- PocketSmith ----
  // Le connecteur répond "Page 1 of 3 (58 total)" puis un tableau JSON.
  function readPocketSmith(payload) {
    if (Array.isArray(payload)) return { rows: payload, pages: 1 };
    if (payload && typeof payload === 'object') return { rows: payload.transactions || payload.data || (payload.id ? [payload] : []), pages: 1 };
    const s = String(payload || ''), i = s.indexOf('['), m = s.match(/Page \d+ of (\d+)/);
    return { rows: i < 0 ? [] : JSON.parse(s.slice(i)), pages: m ? +m[1] : 1 };
  }
  function cleanLabel(raw) {
    let s = String(raw || '')
      .replace(/\bFACT \d{6}.*$/i, '').replace(/\s-\s.*$/, '').replace(/\d{4,}\*+\d*/g, '')
      .replace(/^[\s*]*(CB|PRLV|PRELEVEMENT|VIR(?:EMENT)?|PAIEMENT|ACHAT)\b\.?\s*/i, '').replace(/^(INST|SEPA|VERS|DE)\b\s*/i, '').replace(/^(INST|SEPA|VERS|DE)\b\s*/i, '')
      .replace(/^\d{4,}\s+/, '').replace(/^(SAS|SARL|EURL|SASU)\s+/i, '').replace(/\*/g, ' ').replace(/\s+/g, ' ').trim();
    if (!s) s = String(raw || '').trim();
    return s.toLowerCase().replace(/(^|[\s'’-])(\p{L})/gu, (m, p, c) => p + c.toUpperCase()).slice(0, 60);
  }
  const plain = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const ruleKey = label => plain(label).toLowerCase().replace(/[^a-z ]/g, ' ').replace(/\s+/g, ' ').trim().split(' ').slice(0, 2).join(' ');
  function mapCategory(title, label) {
    const g = guessCat(label);
    if (g !== 'autre') return g;
    const t = String(title || '').toLowerCase();
    if (/super|grocer|petit commer/.test(t)) return 'courses';
    if (/restau|cafe|dining|\bbar|alcohol|alimentation/.test(t)) return 'resto';
    if (/logement|housing|appart/.test(t)) return 'logement';
    if (/internet|energ|utilit/.test(t)) return 'factures';
    if (/home improv|maison/.test(t)) return 'maison';
    if (/carbur|fuel|transport|péage|parking|train|véhicule|service and parts/.test(t)) return 'transport';
    if (/hôtel|vacance|travel/.test(t)) return 'voyage';
    if (/loisir|cin|entertain|livre/.test(t)) return 'sorties';
    if (/abonnement|software/.test(t)) return 'abos';
    if (/sant|wellness|care|diét/.test(t)) return 'sante';
    if (/cadeau|gift/.test(t)) return 'cadeaux';
    return 'autre';
  }
  // Ligne de banque -> ligne à trier, ou null si elle ne peut pas concerner le couple
  function fromPocketSmith(t, partner) {
    if (!t || t.is_transfer || t.category?.is_transfer || t.status === 'pending') return null;
    const raw = String(t.original_payee || t.payee || ''), amount = toCents(Number(t.amount));
    if (!amount || !validDate(t.date)) return null;
    const toPartner = !!partner && new RegExp('(^|[^\\p{L}])' + rx(plain(partner)) + '(?=[^\\p{L}]|$)', 'iu').test(plain(raw));
    if (amount > 0 && !toPartner) return null;
    const label = cleanLabel(raw);
    return { id: String(t.id), date: t.date, amount: Math.abs(amount), out: amount < 0, partner: toPartner, label, raw: raw.replace(/\d{4,}\*+\d+/g, '').trim().slice(0, 80), cat: mapCategory(t.category?.title, raw), labels: t.labels || [] };
  }
  // Ce que l'app propose : une règle apprise d'abord, une supposition sinon
  function suggest(item, rules) {
    if (item.partner) return { do: 'pay', why: 'virement' };
    const r = rules[ruleKey(item.label)];
    if (r) return { ...r, why: 'règle' };
    if (item.do) return { do: item.do, cat: item.cat, why: 'claude' };
    // Un repas à moins de 20 € est en général un repas seul.
    const solo = item.cat === 'resto' && item.amount < 2000;
    return { do: SHARED.has(item.cat) && !solo ? 'share' : 'perso', cat: item.cat, why: 'habitude' };
  }
  // Une dépense déjà saisie à la main ressemble-t-elle à cette ligne de banque ?
  function twin(item, list) {
    const days = d => toDate(d).getTime() / 864e5;
    return list.find(e => !e.ps && e.amount === item.amount && Math.abs(days(e.date) - days(item.date)) <= 4
      && (item.partner ? e.type === 'remboursement' : e.type === 'depense')) || null;
  }

  // Ticket : chaque article va à "a", "b" ou "c" (commun). Ce qui manque au total est commun.
  function ticketShareA(items, total, pctA) {
    let a = 0, b = 0;
    for (const i of items) if (i.who === 'a') a += i.amount; else if (i.who === 'b') b += i.amount;
    return Math.min(total, Math.max(0, a + Math.round((total - a - b) * pctA / 100)));
  }

  function toCsv(list, names, space = () => '') {
    const q = v => { let s = String(v ?? ''); if (/^[=+@\-\t]/.test(s) && !/^-?\d+([.,]\d+)?$/.test(s)) s = "'" + s; return /[";\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
    const eur = c => (c / 100).toFixed(2).replace('.', ',');
    return '\ufeff' + [['Date', 'Type', 'Libellé', 'Catégorie', 'Montant', 'Payé par', 'Part ' + names.a, 'Part ' + names.b, 'Note', 'Espace'],
      ...list.map(e => { const s = e.type === 'depense' ? shareA(e) : 0; return [e.date, e.type, e.label, CAT_NAME[e.cat] || '', eur(e.amount), names[e.payer], e.type === 'depense' ? eur(s) : '', e.type === 'depense' ? eur(e.amount - s) : '', e.note, space(e)]; })]
      .map(r => r.map(q).join(';')).join('\r\n');
  }

  return { CATS, CAT_NAME, SHARED, other, iso, ymOf, toDate, addDays, addMonths, lastDay, validDate, guessCat, toCents, shareA, effectA, balance, spaceOf, balances, spaceFor, settlements, stepAmount, occurrences, ledger, monthStats, parseQuick, readPocketSmith, cleanLabel, ruleKey, mapCategory, fromPocketSmith, suggest, twin, ticketShareA, toCsv };
});
