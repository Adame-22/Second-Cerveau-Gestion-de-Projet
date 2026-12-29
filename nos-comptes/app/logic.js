// Moteur de calcul : aucune dépendance, aucun accès à la page. Testé par tests/logic.test.js.
// Montants en centimes entiers. "a" et "b" sont les deux personnes ; "a" est propriétaire de la page.
(function (root, make) {
  if (typeof module === 'object' && module.exports) module.exports = make();
  else root.Logic = make();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // ---- catégories ----
  // Celles d'origine : identifiant, nom, nom court, symbole, teinte, mots reconnus
  const BASE = [
    ['courses', 'Courses', '', '🛒', 135, /carrefour|leclerc|lidl|auchan|intermarch|monoprix|franprix|picard|\baldi\b|super ?u\b|biocoop|\bjow\b|casino|supermarch|\bcourses?\b|primeur|march[eé]\b|boucher|fromager/i],
    ['resto', 'Restos et cafés', 'Resto', '🍕', 50, /uber ?\*? ?eats|deliveroo|just ?eat|mcdo|burger|subway|\bkfc\b|o'?tacos|\brestau?|\bresto|pizz|sushi|kebab|brioche|boulang|caf[eé]\b|\bbar\b|brasserie|bistro|\bfood\b|d[eé]jeuner|d[iî]ner|ap[eé]ro/i],
    ['logement', 'Logement', '', '🏠', 25, /\bloyer|charges? (de copro|appart|locative)|syndic|\blogement|\bappart/i],
    ['factures', 'Factures', '', '💡', 95, /\bedf\b|engie|total ?energies? elec|[eé]lectricit|\bgaz\b|\beau\b|veolia|internet|\bbox\b|\bfibre|\bfree\b|\borange\b|\bsfr\b|bouygues|assurance|facture/i],
    ['maison', 'Maison', '', '🛋️', 70, /ikea|leroy|castorama|brico|conforama|maisons? du monde|\baction\b|gifi|meuble|d[eé]co\b|m[eé]nager|darty|boulanger\b/i],
    ['transport', 'Transport', '', '🚗', 250, /\btransports?\b|essence|carburant|gasoil|station|\btotal\b|\besso\b|\bshell\b|p[eé]age|parking|navigo|\bratp\b|\bsncf\b|\btrain\b|m[eé]tro|\btaxi|\bvtc\b|\bbolt\b|\buber\b|voiture|garage|\bvinci\b|\bprlv navigo/i],
    ['sorties', 'Sorties et loisirs', 'Sorties', '🎬', 310, /cin[eé]ma|\bugc\b|path[eé]\b|concert|mus[eé]e|cultura|\bfnac\b|bowling|escape|th[eé][aâ]tre|\bloisir|\bparc\b|\bjeux?\b|\blivres?\b|librairie/i],
    ['voyage', 'Voyages', 'Voyage', '✈️', 225, /airbnb|booking|h[oô]tel|\bvol\b|avion|vacances|week-?end|voyage|camping|g[iî]te|transavia|easyjet/i],
    ['abos', 'Abonnements', 'Abos', '📺', 285, /netflix|spotify|disney|canal ?\+|prime video|youtube|deezer|icloud|abonnement|anthropic|openai/i],
    ['sante', 'Santé', '', '💊', 185, /pharma|m[eé]decin|docteur|doctolib|dentiste|mutuelle|kin[eé]|sant[eé]\b/i],
    ['bebe', 'Bébé', '', '👶', 350, /b[eé]b[eé]s?\b|\bbb\b|\bcouches\b|cr[eè]che|poussette|biberon|nounou/i],
    ['cadeaux', 'Cadeaux', '', '🎁', 5, /cadeau|anniversaire|no[eë]l\b|fleur/i],
    ['animaux', 'Animaux', '', '🐾', 80, /v[eé]t[eé]rinaire|croquette|zooplus|\bchat\b|\bchien\b|animal/i],
    ['autre', 'Autre', '', '📦', null, null],
  ];
  const plain = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const mots = s => plain(s).toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  let liste = [], parId = new Map();
  // Les catégories du couple : une fiche peut modifier une catégorie d'origine (même identifiant) ou en ajouter une. "autre" reste la dernière.
  function categories(fiches = []) {
    const f = new Map(fiches.filter(x => x && x.id && x.name).map(x => [x.id, x]));
    const une = (id, b, x) => {
      const name = x?.name || b[1], cles = [...(Array.isArray(x?.mots) ? x.mots : []), ...(x && x.name !== b?.[1] ? [x.name] : [])].map(mots).filter(m => m.length > 1);
      return { id, name, court: x && x.name !== b?.[1] ? x.name : b[2] || b[1], emoji: x?.emoji || b?.[3] || '🏷️', hue: Number.isFinite(x?.hue) ? x.hue : b ? b[4] : 200, budget: x?.budget > 0 ? x.budget : 0, mots: Array.isArray(x?.mots) ? x.mots : [], cles, off: !!x?.off && id !== 'autre', base: !!b, at: x?.at || 0, re: b?.[5] || null };
    };
    const base = BASE.map(b => une(b[0], b, f.get(b[0]))), plus = [...f.values()].filter(x => !BASE.some(b => b[0] === x.id)).map(x => une(x.id, null, x)).sort((x, y) => x.at - y.at || (x.id < y.id ? -1 : 1));
    liste = [...base.slice(0, -1), ...plus, base[base.length - 1]]; parId = new Map(liste.map(c => [c.id, c]));
    return liste;
  }
  categories();
  // Une catégorie supprimée retombe dans "autre"
  const cat = id => parId.get(id) || parId.get('autre');
  // Mots choisis par le couple : le plus long gagne. "sport" reconnaît "Sports 2000", pas "Transport".
  function motCat(text) {
    const t = ' ' + mots(text) + ' '; let id = '', long = 0;
    for (const c of liste) if (!c.off) for (const m of c.cles) if (m.length > long && [m, m + 's', m + 'x'].some(x => t.includes(' ' + x + ' '))) { id = c.id; long = m.length; }
    return id;
  }
  // Quelques noms contiennent un mot d'une autre catégorie : "Pharmacie du Parc", "SNCF Internet"
  const SURS = [['sante', /pharmaci/i], ['transport', /\bsncf\b|\bratp\b|navigo/i]];
  function guessCat(text) {
    const s = String(text || ''), m = motCat(s); if (m) return m;
    for (const [id, re] of SURS) if (re.test(s) && !cat(id).off) return id;
    for (const c of liste) if (!c.off && c.re && c.re.test(s)) return c.id;
    return 'autre';
  }
  // Ce qu'un couple partage en général : sert seulement à proposer, jamais à décider. Une catégorie que vous avez créée en fait partie.
  const SHARED = new Set(['courses', 'resto', 'logement', 'factures', 'maison', 'sorties', 'voyage', 'bebe', 'animaux']);
  const commune = id => SHARED.has(id) || !cat(id).base;

  const other = p => (p === 'a' ? 'b' : 'a');
  const pad = n => String(n).padStart(2, '0');
  const iso = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  const ymOf = s => s.slice(0, 7);
  const toDate = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d || 1); };
  const addDays = (s, n) => { const d = toDate(s); d.setDate(d.getDate() + n); return iso(d); };
  const addMonths = (ym, n) => { const [y, m] = ym.split('-').map(Number); const d = new Date(y, m - 1 + n, 1); return d.getFullYear() + '-' + pad(d.getMonth() + 1); };
  const lastDay = ym => { const [y, m] = ym.split('-').map(Number); return new Date(y, m, 0).getDate(); };
  const validDate = s => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && iso(toDate(s)) === s;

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

  // Dépenses d'une période, mois compris ; "jour" s'arrête au même jour dans chaque mois
  function stats(list, de, a = de, jour = 31) {
    const r = { de, a, total: 0, paid: { a: 0, b: 0 }, share: { a: 0, b: 0 }, cats: {}, count: 0 };
    for (const e of list) {
      if (e.type !== 'depense') continue;
      const ym = ymOf(e.date); if (ym < de || ym > a || +e.date.slice(8) > jour) continue;
      const sa = shareA(e), id = cat(e.cat).id, c = r.cats[id] || (r.cats[id] = { total: 0, count: 0 });
      r.count++; r.total += e.amount; r.paid[e.payer] += e.amount; r.share.a += sa; r.share.b += e.amount - sa; c.total += e.amount; c.count++;
    }
    return r;
  }
  const debut = list => list.reduce((m, e) => (e.type === 'depense' && (!m || ymOf(e.date) < m) ? ymOf(e.date) : m), '');
  // Ce que vous dépensez d'habitude : moyenne des six mois d'avant. Un mois en cours se compare à la même date, sinon il paraîtrait toujours calme.
  function usual(list, ym, today) {
    const jour = ym === ymOf(today) ? +today.slice(8) : 31, d = debut(list), avant = [];
    for (let k = 1; k <= 6; k++) { const x = addMonths(ym, -k); if (d && x >= d) avant.push(stats(list, x, x, jour)); }
    if (avant.filter(x => x.total).length < 3) return null;
    const cats = {}; for (const x of avant) for (const id in x.cats) cats[id] = (cats[id] || 0) + x.cats[id].total / avant.length;
    return { total: avant.reduce((n, x) => n + x.total, 0) / avant.length, cats, mois: avant.length, encours: jour < 31 };
  }

  // Une charge fixe : calculée chaque mois, ou d'une catégorie qui revient chaque mois
  const CHARGES = ['logement', 'factures', 'abos'];
  const fixe = e => !!e.rule || e.src === 'fixe' || CHARGES.includes(cat(e.cat).id);
  // Dernier achat noté par quelqu'un. Les charges fixes n'en disent rien : elles tombent même quand personne ne note ses achats.
  const dernier = (list, p) => list.reduce((m, e) => (e.type === 'depense' && e.payer === p && !fixe(e) && e.date > m ? e.date : m), '');
  // Dernier mois où les deux ont noté leurs achats. Après lui, un total trop bas ne veut rien dire.
  function complet(list, today) {
    let fin = addMonths(ymOf(today), -1);
    for (const p of ['a', 'b']) { const d = dernier(list, p); if (!d) continue; const x = +d.slice(8) >= 25 ? ymOf(d) : addMonths(ymOf(d), -1); if (x < fin) fin = x; }
    return fin;
  }
  // Une charge payée deux fois dans le mois, la deuxième à la fin, et pas du tout le mois suivant : c'est celle du mois suivant, payée la veille.
  // Elle n'est déplacée que pour les statistiques, une fois ce mois suivant terminé.
  function payeesEnAvance(list, fini) {
    const g = new Map(), cle = (e, ym = ymOf(e.date)) => ym + '|' + cat(e.cat).id + '|' + plain(e.label).toLowerCase().replace(/[^a-z]/g, '').slice(0, 4), out = new Set();
    for (const e of list) if (e.type === 'depense' && !e.rule && CHARGES.includes(cat(e.cat).id)) g.set(cle(e), [...(g.get(cle(e)) || []), e]);
    for (const l of g.values()) {
      if (l.length !== 2) continue;
      const [x, y] = l[0].date <= l[1].date ? l : [l[1], l[0]], suite = addMonths(ymOf(y.date), 1);
      if (+y.date.slice(8) >= 25 && +x.date.slice(8) <= 10 && suite <= fini && !g.has(cle(y, suite)) && Math.abs(x.amount - y.amount) <= .35 * Math.max(x.amount, y.amount)) out.add(y.id);
    }
    return out;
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
    o.label = label ? label[0].toUpperCase() + label.slice(1) : (o.cat !== 'autre' ? cat(o.cat).name : '');
    return o;
  }

  // ---- achats venus de la banque ----
  function cleanLabel(raw) {
    let s = String(raw || '')
      .replace(/\bFACT \d{6}.*$/i, '').replace(/\s-\s.*$/, '').replace(/\d{4,}\*+\d*/g, '')
      .replace(/^[\s*]*(CB|PRLV|PRELEVEMENT|VIR(?:EMENT)?|PAIEMENT|ACHAT)\b\.?\s*/i, '').replace(/^(INST|SEPA|VERS|DE)\b\s*/i, '').replace(/^(INST|SEPA|VERS|DE)\b\s*/i, '')
      .replace(/^\d{4,}\s+/, '').replace(/^(SAS|SARL|EURL|SASU)\s+/i, '').replace(/\*/g, ' ').replace(/\s+/g, ' ').trim();
    if (!s) s = String(raw || '').trim();
    return s.toLowerCase().replace(/(^|[\s'’-])(\p{L})/gu, (m, p, c) => p + c.toUpperCase()).slice(0, 60);
  }
  const ruleKey = label => plain(label).toLowerCase().replace(/[^a-z ]/g, ' ').replace(/\s+/g, ' ').trim().split(' ').slice(0, 2).join(' ');
  // Enseignes dont le nom suffit : "carrefour" vaut pour tous les Carrefour. Pour le reste il faut les deux premiers mots : un docteur n'en vaut pas un autre.
  // Mêmes listes en SQL (interne.marque), comparées par les tests.
  const ENSEIGNES = new Set('aldi auchan biocoop bricomarche bricorama carrefour castorama centrakor conforama darty decathlon deliveroo esso franprix gifi ikea intermarche jardiland kfc leclerc lidl mcdonald mcdonalds monop monoprix naturalia netto picard shell spar starbucks stokomani subway thiriet totalenergies truffaut vival'.split(' '));
  const A_PART = new Set('assurance assurances banque bijoux bijouterie location mobile optique parfumerie pass pharmacie spectacle spectacles telecom voyage voyages'.split(' ')); // leurs autres services
  const marque = label => { const [m, n] = ruleKey(label).split(' '); return ENSEIGNES.has(m) && !A_PART.has(n) ? m : ''; };
  // Règle d'une enseigne ; "tout" : un nom tapé à la main, qui vaut pour tous les magasins qui commencent par lui
  const regleMarque = (label, rules) => { const w = ruleKey(label).split(' ')[0], r = w && rules[w]; return r && (r.tout || marque(label)) ? r : null; };
  const ruleFor = (label, rules) => rules[ruleKey(label)] || regleMarque(label, rules);
  // Magasin "toujours en commun" : ses achats se rangent sans rien demander
  function auto(label, rules) { const r = rules[ruleKey(label)], m = regleMarque(label, rules); return r ? r.do === 'share' && !!(r.auto ?? (m?.do === 'share' && m.auto)) : m?.do === 'share' && !!m.auto; }
  // Ce que l'app propose : une règle apprise d'abord, une supposition sinon. "payees" : catégories où cette personne paie déjà une charge fixe.
  function suggest(item, rules, payees = new Set()) {
    if (item.partner) return { do: 'pay', why: 'virement' };
    const r = ruleFor(item.label, rules);
    if (r) return { ...r, why: 'règle' };
    const c = motCat(item.label) || item.cat;
    if (payees.has(c)) return { do: 'perso', cat: c, why: 'charge' };
    if (item.do) return { do: item.do, cat: c, why: 'claude' };
    // Un repas à moins de 20 € est en général un repas seul.
    const solo = c === 'resto' && item.amount < 2000;
    return { do: commune(c) && !solo ? 'share' : 'perso', cat: c, why: 'habitude' };
  }
  const payees = (rec, moi, today) => new Set(rec.filter(r => r.payer === moi && CHARGES.includes(r.cat) && !(r.to && r.to < ymOf(today))).map(r => r.cat));
  const FADES = new Set('les des une pour avec charge appart sepa facture paris france client particulier'.split(' '));
  const parlants = s => mots(s).split(' ').map(m => m.replace(/s$/, '')).filter(m => m.length > 2 && !/^\d/.test(m) && !FADES.has(m));
  const memeNom = (x, y) => { const m = new Set(parlants(x)); return parlants(y).some(w => m.has(w)); };
  // Peut-être une charge fixe, déjà comptée chaque mois : même sujet, même montant ou même nom. Même test en SQL (interne.recevoir).
  function chargeFixe(item, cat, rec, moi) {
    const tot = ymOf(addDays(item.date, 6)), tard = ymOf(addDays(item.date, -6));
    return rec.some(r => r.payer === moi && r.from <= tot && !(r.to && r.to < tard) && (CHARGES.includes(r.cat) && r.cat === cat || r.steps.some(s => s.amount === item.amount) || memeNom(r.label, item.label)));
  }
  // Cette ligne est-elle déjà dans les comptes ? "moi" : à qui est la banque. Un relevé PDF a des identifiants en "r…", PocketSmith en chiffres.
  function twin(item, list, moi = 'a') {
    const loin = e => Math.abs(Date.parse(e.date) - Date.parse(item.date)) / 864e5, pdf = x => /^r/.test(x), proche = (l, note = () => 0) => l.sort((x, y) => note(y) - note(x) || loin(x) - loin(y))[0] || null;
    if (item.partner) {
      // Le même virement peut déjà venir de la banque de l'autre
      const payer = item.out ? moi : other(moi), libres = list.filter(e => e.type === 'remboursement' && (!e.ps || pdf(e.ps) !== pdf(item.id))), lots = new Map();
      // "Tout régler" note un remboursement par espace, mais il n'y a qu'un virement : c'est leur somme qui compte
      for (const e of libres) if (e.lot) lots.set(e.lot, [...(lots.get(e.lot) || []), e]);
      const sommes = [...lots.values()].filter(l => l.length > 1).map(l => { const n = balance(l); return { ...l[0], amount: Math.abs(n), payer: n > 0 ? 'a' : 'b', tous: l.map(e => e.id) }; });
      return proche([...sommes, ...libres].filter(e => e.payer === payer && e.amount === item.amount && loin(e) <= 4));
    }
    const l = list.filter(e => e.type === 'depense' && !e.ps && e.payer === moi), juste = e => e.amount === item.amount, nomme = e => memeNom(e.label, item.label);
    // Une échéance du 1er est souvent prélevée quelques jours avant ou après : on prend la plus ressemblante, puis la plus proche
    return proche(l.filter(e => e.src !== 'fixe' && juste(e) && loin(e) <= 4)) || proche(l.filter(e => e.src === 'fixe' && (ymOf(e.date) === ymOf(item.date) || loin(e) <= 6) && (juste(e) || nomme(e))), e => 2 * nomme(e) + juste(e));
  }
  // Le nom sous lequel un achat compte dans « Chez qui » : toute l'enseigne, et le carburant à part, où qu'il soit pris
  const JOLI = { mcdonald: "McDonald's", mcdonalds: "McDonald's", intermarche: 'Intermarché', bricomarche: 'Bricomarché', totalenergies: 'TotalEnergies', kfc: 'KFC', ikea: 'IKEA' };
  function enseigne(e) {
    const m = marque(e.label), t = mots(e.label);
    if (cat(e.cat).id === 'transport' && (/\b(essence|carburant|gasoil|diesel|station)\b/.test(t) || m)) return 'Carburant';
    if (/^(mac ?do|mc ?do)\b/.test(t)) return JOLI.mcdonald;
    if (/^uber ?eats?\b/.test(t)) return 'Uber Eats';
    return m ? JOLI[m] || m[0].toUpperCase() + m.slice(1) : String(e.label || cat(e.cat).name).trim();
  }
  function chezQui(list) {
    const g = new Map();
    for (const e of list) { if (e.type !== 'depense' || fixe(e) || !e.amount) continue; const nom = enseigne(e), k = mots(nom), x = g.get(k) || { nom, cat: e.cat, total: 0, n: 0 }; x.total += e.amount; x.n++; g.set(k, x); }
    return [...g.values()].sort((x, y) => y.total - x.total);
  }
  // Les achats d'un même magasin se trient d'un seul geste
  function groupes(items) {
    const g = new Map();
    for (const i of items) { const k = i.partner ? i.id : ruleKey(i.label) || i.id; if (!g.has(k)) g.set(k, []); g.get(k).push(i); }
    return [...g].map(([k, l]) => ({ k, l }));
  }

  function toCsv(list, names, space = () => '') {
    const q = v => { let s = String(v ?? ''); if (/^[=+@\-\t]/.test(s) && !/^-?\d+([.,]\d+)?$/.test(s)) s = "'" + s; return /[";\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
    const eur = c => (c / 100).toFixed(2).replace('.', ',');
    return '\ufeff' + [['Date', 'Type', 'Libellé', 'Catégorie', 'Montant', 'Payé par', 'Part ' + names.a, 'Part ' + names.b, 'Note', 'Espace'],
      ...list.map(e => { const s = e.type === 'depense' ? shareA(e) : 0; return [e.date, e.type, e.label, cat(e.cat).name, eur(e.amount), names[e.payer], e.type === 'depense' ? eur(s) : '', e.type === 'depense' ? eur(e.amount - s) : '', e.note, space(e)]; })]
      .map(r => r.map(q).join(';')).join('\r\n');
  }

  return { categories, cat, motCat, guessCat, commune, plain, other, iso, ymOf, toDate, addDays, addMonths, lastDay, validDate, toCents, shareA, effectA, balance, spaceOf, balances, spaceFor, settlements, stepAmount, occurrences, ledger, stats, debut, usual, fixe, dernier, complet, payeesEnAvance, enseigne, chezQui, parseQuick, cleanLabel, ruleKey, marque, ruleFor, auto, suggest, payees, memeNom, chargeFixe, twin, groupes, toCsv };
});
