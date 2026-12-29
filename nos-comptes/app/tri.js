// À trier : les achats venus de la banque, regroupés par magasin.
// Ceux de "a" sont apportés chaque matin par Claude ; ceux de "b" viennent d'un relevé PDF, lu sur son téléphone.
'use strict';

// Les achats et les règles de "b" restent sur son appareil. La base ne garde d'elle que des empreintes de lignes déjà triées.
function lireLocal() { let o = null; try { o = JSON.parse(localStorage.getItem('nc:tri')); } catch { /* stockage fermé */ } S.inbox = Array.isArray(o?.inbox) ? o.inbox : []; S.rules = { ...o?.rules }; }
function garderLocal() { try { localStorage.setItem('nc:tri', JSON.stringify({ inbox: S.inbox, rules: S.rules })); } catch { /* gardé jusqu'à la fermeture */ } draw(); }

// Les achats d'avant cette date sont déjà dans vos comptes. Au départ : le lendemain de la dernière ligne reprise de Tricount.
function depuis() {
  if (S.prefs.since) return S.prefs.since;
  if (S.banque) return S.inbox.reduce((m, i) => (L.validDate(i?.date) && i.date < m ? i.date : m), L.addDays(today(), -14)); // rien de ce qui attend n'est caché
  const d = S.exp.reduce((m, e) => (e.src === 'tricount' && !e.deleted && e.date > m ? e.date : m), '');
  return L.addDays(d || today(), d ? 1 : -90);
}
function bankItems() {
  const par = new Map(), pris = new Set(S.exp.filter(e => e.ps && !e.deleted).map(e => String(e.ps))), d = depuis();
  for (const i of S.inbox) if (i && i.id && L.validDate(i.date) && i.amount > 0) par.set(String(i.id), { ...i, id: String(i.id) });
  return [...par.values()].filter(i => !S.seen[i.id] && !pris.has(i.id) && i.date >= d).sort((x, y) => (x.date < y.date ? 1 : x.date > y.date ? -1 : 0));
}
function proposal(i) {
  const s = L.suggest(i, S.rules, L.payees(S.rec, S.me, today())), cat = L.cat(s.cat || i.cat).id, ouvert = id => id === '' || S.proj.some(p => p.id === id && !p.closed);
  return { split: 'pct', pctA: pctDef(), ...s, cat, label: s.label || i.show || i.label, project: i.partner ? (ouvert(i.project) ? i.project : null) : ouvert(s.project) ? s.project : L.spaceFor(cat, S.proj) };
}
// Vos comptes, avec les charges fixes des prochains jours : une échéance du 1er est parfois prélevée la veille
const comptes = () => L.ledger(S.exp, S.rec, L.addDays(today(), 6));
const jumeau = (i, all) => (S.autre.has(i.id) ? null : L.twin(i, all, S.me));
// Même pour un magasin « toujours en commun », ces lignes attendent ton accord : un virement, un relevé au total non vérifié, un achat peut-être déjà compté
const aConfirmer = (i, all) => i.partner || i.doute || !!jumeau(i, all) || L.chargeFixe(i, proposal(i).cat, S.rec, S.me);
// Rangé tout seul : votre partage habituel et l'espace de la catégorie, quoi que la règle du magasin ait retenu d'un achat particulier
const toutSeul = i => { const { cat, label } = proposal(i); return { do: 'share', cat, label, split: 'pct', pctA: pctDef(), project: L.spaceFor(cat, S.proj), seul: true }; };

function vBanque() {
  if (document.activeElement !== $('since')) $('since').value = depuis();
  $('since').disabled = !S.got.priv;
  const items = bankItems(), all = comptes(), prop = new Map(items.map(i => [i.id, proposal(i)])), dup = items.map(i => [i, jumeau(i, all)]).filter(x => x[1]), vus = new Set(dup.map(x => x[0].id)), libres = items.filter(i => !vus.has(i.id));
  $('btxt').textContent = S.banque ? 'Cette page n\'est visible que par toi. Claude y apporte tes nouveaux achats chaque matin.' : 'Cette page n\'est visible que par toi, et tes achats restent sur ton téléphone tant que tu ne les mets pas en commun.';
  $('relv').hidden = S.banque; if (!S.banque) vReleve(items.length);

  const doublon = ([i, e]) => {
    const quoi = e.tous ? 'ce que vous avez réglé le ' + jourCourt(e.date) : e.type === 'remboursement' ? 'un remboursement noté le ' + jourCourt(e.date) : e.src === 'fixe' ? `« ${e.label} », ta charge fixe de ${monthName(L.ymOf(e.date)).toLowerCase()}${e.amount === i.amount ? '' : ', prévue à ' + eur(e.amount)}` : `« ${e.label || L.cat(e.cat).name} », noté le ${jourCourt(e.date)}`;
    return `<div class="bk"><div class="h">${icone(i.partner ? 'pay' : e.cat)}<span><b>${esc(i.show || i.label)}</b><small>${esc(sansDouble(`${jourCourt(i.date)}. Ressemble à ${quoi}.`))}</small></span><strong>${eur(i.amount)}</strong></div>
      <div class="acts"><button type="button" class="on" data-do="b-same" data-id="${esc(i.id)}" data-e="${esc((e.tous || [e.id]).join(' '))}">C'est la même</button><button type="button" data-do="b-other" data-id="${esc(i.id)}">Non, une autre</button></div></div>`;
  };
  // Trois paquets, chacun avec sa proposition : on retire ce qui n'y a pas sa place, puis on valide le reste d'un coup
  const elle = prenom(you()), PAQUETS = {
    share: { t: 'En commun ?', s: 'Touche une ligne pour changer sa catégorie ou le partage.', act: 'b-perso', mot: 'Perso', tout: n => (n > 1 ? `Mettre ces ${n} achats en commun` : 'Mettre en commun') },
    pay: { t: 'Remboursements ?', s: `Tes virements avec ${elle}.`, act: 'b-perso', mot: 'Perso', tout: n => (n > 1 ? `Noter ces ${n} remboursements` : 'Noter ce remboursement') },
    perso: { t: 'Perso ?', s: `${elle} ne les voit pas.`, act: 'b-share', mot: 'Commun', tout: n => (n > 1 ? `Garder ces ${n} achats pour toi` : 'Garder pour toi') },
  };
  const groupe = (k, l) => {
    const i = l[0], p = prop.get(i.id), nom = i.show || i.label, ids = esc(l.map(x => x.id).join(' ')), q = PAQUETS[k];
    const jours = l.length > 3 ? `${l.length} achats depuis le ${jourCourt(l[l.length - 1].date)}` : l.map(x => jourCourt(x.date)).join(', ');
    const infos = [jours, k === 'share' && !(p.split === 'pct' && p.pctA === pctDef()) ? splitText(p) : '', k !== 'perso' && p.project ? espName(p.project) : '', k === 'share' && p.why === 'règle' && L.ruleKey(p.label) !== L.ruleKey(nom) ? `noté « ${p.label} »` : '', !i.partner && l.some(x => L.chargeFixe(x, p.cat, S.rec, S.me)) ? 'peut-être une charge fixe' : '', l.some(x => x.doute) ? 'montant à vérifier' : ''].filter(Boolean).join(', ');
    return `<div class="tri"><button type="button" class="fiche" data-do="b-edit" data-id="${ids}">${icone(i.partner ? 'pay' : p.cat)}<span><span class="l">${esc(nom)}</span><small><b>${eur(l.reduce((t, x) => t + x.amount, 0))}</b> ${esc(infos)}</small></span></button><button type="button" class="ghost" data-do="${i.partner ? 'b-perso' : q.act}" data-id="${ids}" aria-label="${q.mot}, ${esc(nom)}">${q.mot}</button></div>`;
  };
  const paquet = k => {
    const g = L.groupes(libres.filter(i => prop.get(i.id).do === k)).slice(0, 60), l = g.flatMap(x => x.l), q = PAQUETS[k], lignes = g.map(x => groupe(k, x.l)); if (!l.length) return '';
    return `<section class="bloc paquet"><header class="hrow"><h3>${q.t}</h3><b class="tot">${eur0(l.reduce((t, i) => t + i.amount, 0))}</b></header><p class="sub">${esc(q.s)}</p><div>${lignes.slice(0, 2).join('')}<div>${lignes.slice(2).join('')}<button type="button" class="${k === 'perso' ? 'ghost' : 'go'} large valider" data-do="b-all" data-k="${k}" data-id="${esc(l.map(i => i.id).join(' '))}">${q.tout(l.length)}</button></div></div></section>`;
  };
  paint($('bank'), (dup.length ? `<section class="bloc"><h3>Déjà dans vos comptes ?</h3><div>${dup.map(doublon).join('')}</div></section>` : '')
    + (libres.length ? ['share', 'pay', 'perso'].map(paquet).join('') : dup.length || !S.banque && !S.lecture && !Object.keys(S.seen).length ? '' : '<div class="bloc"><p class="empty">Tout est trié.</p></div>'));

  const tj = magasins().filter(m => m.auto).map(m => m.nom), rs = Object.entries(S.rules).sort((x, y) => (x[0] < y[0] ? -1 : 1));
  $('toujt').textContent = tj.length ? tj.join(', ') : 'Choisis des magasins : leurs achats entreront tout seuls dans vos comptes.';
  $('rulesbox').hidden = !rs.length;
  paint($('rules'), rs.map(([k, r]) => `<div class="setrow"><div><b>${esc(maj(k))}</b><p class="sub">${r.do === 'share' ? `Commun${r.auto ? ', sans demander' : ''}, ${esc(L.cat(r.cat).name)}${r.label && L.ruleKey(r.label) !== k ? `, noté « ${esc(r.label)} »` : ''}` : 'Perso'}</p></div><button type="button" class="ghost" data-do="rule-del" data-k="${esc(k)}">Oublier</button></div>`).join(''));
}

// ---- classer ----
// S.seen et S.rules suivent la base : on écrit la nouvelle valeur, elle revient aussitôt dans S
const saveSeen = ids => { const min = L.addDays(today(), -400); return write('set', priv('seen'), { ids: Object.fromEntries(Object.entries(ids).filter(e => e[1] >= min)) }); };
const saveRules = async map => { if (S.banque) return write('set', priv('rules'), { map }); S.rules = map; garderLocal(); return true; };
async function classer(i, p) {
  if (p.do === 'perso') return 'perso';
  const pay = p.do === 'pay', payer = p.payer || (pay && !i.out ? you() : S.me), amount = p.amount || i.amount;
  // L'identifiant vient de la ligne de banque : triée sur deux téléphones, elle ne compte qu'une fois
  return saveExp({ id: 'ps' + i.id, type: pay ? 'remboursement' : 'depense', label: pay ? 'Remboursement' : p.label, amount, date: p.date || i.date, payer, split: p.split || 'pct', pctA: p.pctA, shareA: p.shareA, cat: p.cat, project: pay ? p.project ?? payEsp(payer, amount) : p.project ?? '', note: p.note, src: 'banque', ps: i.id, auto: p.seul ? true : undefined });
}
const ruleOf = (p, avant) => (p.do === 'perso' ? { do: 'perso', label: p.label } : { do: 'share', cat: p.cat, label: p.label, split: p.split === 'amt' ? 'pct' : p.split || 'pct', ...(p.split === 'pct' && p.pctA !== pctDef() ? { pctA: p.pctA } : {}), ...(p.project !== L.spaceFor(p.cat, S.proj) ? { project: p.project || '' } : {}), ...(avant?.do === 'share' && avant.auto !== undefined ? { auto: avant.auto } : {}) });
async function trier(pairs, msg, { apprendre = true, defaire = null } = {}) {
  const faits = [];
  for (const [i, p] of pairs) { const r = await classer(i, p); if (r) faits.push([i, r]); }
  if (!faits.length) return draw();
  await saveSeen({ ...S.seen, ...Object.fromEntries(faits.map(([i]) => [i.id, i.date])) });
  // Une règle ne s'apprend que d'un choix fait sur un seul magasin, pas d'une validation en bloc
  const [i, p] = pairs[0], cles = new Set(pairs.map(x => L.ruleKey(x[0].label))), k = apprendre && cles.size === 1 && p.do !== 'pay' && !i.partner && [...cles][0], avant = k ? S.rules[k] : null;
  if (k) await saveRules({ ...S.rules, [k]: ruleOf(p, avant) });
  toast(msg, async () => {
    for (const [, r] of faits) if (r !== 'perso') { const e = S.exp.find(x => x.id === r); if (e) await dropExp({ ...e, ps: '' }); }
    const plus = new Set(faits.map(m => m[0].id)); await saveSeen(Object.fromEntries(Object.entries(S.seen).filter(e => !plus.has(e[0]))));
    if (k) { const { [k]: _, ...reste } = S.rules; await saveRules(avant ? { ...reste, [k]: avant } : reste); }
    defaire?.();
  }, k && p.do === 'share' && p.split === 'pct' && p.pctA === pctDef() && !L.auto(i.label, S.rules) ? { t: 'Toujours', f: () => toujours({ [L.marque(i.label) || k]: true }) } : null);
}

// ---- magasins toujours en commun ----
const colle = t => L.plain(t).toLowerCase().replace(/[^a-z]/g, '');
// Le nom comme on le lit sur le relevé : les premiers mots qui forment la clé ("mcdonalds" -> "McDonald's")
function nomLu(t, k) { const m = String(t || '').trim().split(/\s+/); for (let n = 1; n <= m.length; n++) { const x = m.slice(0, n).join(' '); if (colle(x).startsWith(colle(k))) return x; } return ''; }
// Un magasin se choisit par sa marque quand elle suffit ("Carrefour" vaut pour tous), sinon par ses deux premiers mots
function magasins() {
  const m = new Map(), voir = (cle, lu, n, r) => { const k = L.marque(cle) || L.ruleKey(cle); if (!k) return; const x = m.get(k) || { k, n: 0, r: null, nom: '' }; x.n += n; x.r ||= r; x.nom ||= nomLu(lu, k); m.set(k, x); };
  for (const i of bankItems()) if (!i.partner && proposal(i).do === 'share') voir(i.label, i.show || i.label, 1, null);
  for (const [k, r] of Object.entries(S.rules)) if (r.do === 'share') voir(k, r.label, 0, r);
  return [...m.values()].map(x => ({ ...x, nom: x.nom || maj(x.k), note: [x.r?.label && !nomLu(x.r.label, x.k) ? `noté « ${x.r.label} »` : '', x.n ? x.n + ' à trier' : ''].filter(Boolean).join(', '), auto: S.rules[x.k]?.do === 'share' && !!S.rules[x.k].auto })).sort((x, y) => y.auto - x.auto || y.n - x.n || (x.k < y.k ? -1 : 1));
}
async function toujours(choix, tape = '') {
  const avant = { ...S.rules }, map = { ...S.rules }, dispo = new Map(magasins().map(m => [m.k, m]));
  for (const [k, oui] of Object.entries(choix)) {
    const r = map[k], base = r?.do === 'share' ? r : dispo.get(k)?.r;
    if (!oui) { if (r) map[k] = { ...r, auto: false }; continue; }
    // Le nom choisi pour un magasin est gardé ("Essence") ; sinon c'est celui de la marque
    const i = bankItems().find(x => (L.marque(x.label) || L.ruleKey(x.label)) === k), nom = dispo.get(k)?.nom || maj(k), label = base?.label && !nomLu(base.label, k) ? base.label : nom;
    map[k] = { do: 'share', cat: base?.cat || (i ? proposal(i).cat : L.guessCat(k)), split: 'pct', label: r?.do === 'share' ? r.label || label : label, auto: true, ...(r?.tout || k === tape && !k.includes(' ') && !L.marque(k) ? { tout: true } : {}) };
  }
  if (!await saveRules(map)) return;
  const all = comptes(), l = bankItems().filter(i => L.auto(i.label, map) && !L.auto(i.label, avant) && !aConfirmer(i, all)), oui = Object.keys(choix).filter(k => choix[k]);
  const dit = oui.length === 1 ? `${dispo.get(oui[0])?.nom || maj(oui[0])} : toujours en commun` : 'C\'est noté';
  if (l.length) await trier(l.map(i => [i, toutSeul(i)]), `${dit}. ${pl(l.length, 'achat rangé', 'achats rangés')}.`, { apprendre: false, defaire: () => saveRules(avant) });
  else toast(dit, () => saveRules(avant));
}

// ---- relevé PDF, pour "b" ----
const REFUS = {
  image: 'Ce PDF est une photo : il n\'y a pas de texte à lire. Prends celui que tu télécharges depuis l\'appli ou le site de ta banque.',
  protege: 'Ce PDF est protégé par un mot de passe. Enregistre-le sans mot de passe, puis réessaie.',
  pdf: 'Ce fichier n\'est pas un PDF.', reseau: 'Il faut du réseau pour lire un relevé. Réessaie dans un instant.',
  illisible: 'Je n\'ai pas reconnu les lignes de ce relevé.',
};
function vReleve(reste) {
  const r = S.lecture, neuf = !reste && !r && !Object.keys(S.seen).length;
  $('pdfb').textContent = r?.encours ? 'Lecture en cours…' : 'Ajouter un relevé PDF'; $('pdf').disabled = !!r?.encours; $('pdfl').classList.toggle('attend', !!r?.encours);
  paint($('pdfr'), neuf ? `<ol class="etapes"><li>Ouvre l'appli ou le site de ta banque, à la page des relevés.</li><li>Télécharge le relevé en PDF.</li><li>Choisis-le ici : tes achats depuis le ${esc(jourCourt(depuis()))} apparaissent, prêts à trier.</li></ol><p class="sub">Le PDF est lu sur ton téléphone. Il n'est envoyé nulle part.</p>`
    : !r || r.encours ? '' : r.lignes.map(x => `<p class="${x.bon ? 'bon' : 'alerte'}">${esc(x.t)}</p>`).join('') + (r.bilan ? `<p class="sub">${esc(r.bilan)}</p>` : '') + (r.forme ? `<button type="button" class="ghost" data-do="forme">Copier la mise en page, sans noms ni montants</button><p class="sub">Envoie-la à ${esc(prenom(you()))} : elle suffit pour corriger la lecture.</p>` : ''));
}
async function importer(fichiers) {
  if (!fichiers.length || S.lecture?.encours) return;
  S.lecture = { encours: true }; draw();
  try { await lireReleves(fichiers); } catch { S.lecture = { lignes: [{ t: REFUS.illisible }] }; draw(); }
}
async function lireReleves(fichiers) {
  const lignes = [], d = depuis(), tous = new Map(); let forme = '', deja = 0, tot = 0, credits = 0, vieux = 0;
  // Une ligne douteuse porte le nom de son relevé : redonné après une correction de la lecture, il la remplace
  const pris = new Set([...Object.keys(S.seen), ...S.exp.filter(e => e.ps && !e.deleted).map(e => String(e.ps))]), connus = new Set(S.inbox.filter(i => !i.doute).map(i => i.id));
  for (const f of fichiers) {
    let x; try { x = await Releve.ouvrir(f); if (!x.erreur) x = Releve.lire(x.pages, { today: today(), partner: prenom(you()) }); } catch { x = { erreur: 'illisible' }; }
    const nom = fichiers.length > 1 ? f.name + ' : ' : '';
    if (x.erreur) { lignes.push({ t: nom + REFUS[x.erreur] }); forme ||= x.forme || ''; continue; }
    lignes.push(x.verifie ? { bon: true, t: sansDouble(`${nom}${pl(x.ops, 'opération lue', 'opérations lues')}, du ${jourCourt(x.de)} au ${jourCourt(x.a)}. Le total tombe juste.`) }
      : { t: `${nom}${pl(x.ops, 'opération lue', 'opérations lues')}, mais je n'ai pas pu vérifier le total. Compare avec ton relevé avant de valider.` });
    if (!x.verifie) forme ||= x.forme;
    S.inbox = S.inbox.filter(i => !(i.doute === f.name && i.date >= x.de && i.date <= x.a));
    for (const i of x.items) {
      tot++;
      if (!i.out && !i.partner) { credits++; continue; }
      const su = pris.has(i.id) || connus.has(i.id);
      if (i.date < d) vieux++; else if (su || tous.has(i.id)) deja++;
      if (!su && (x.verifie || !tous.has(i.id))) tous.set(i.id, { id: i.id, date: i.date, amount: i.amount, out: i.out, partner: i.partner, label: i.label, cat: i.cat, ...(x.verifie ? {} : { doute: f.name || '?' }) });
    }
  }
  // On ne garde sur l'appareil que ce qui reste à trier, et ce qui est d'avant la date choisie, au cas où elle change
  const neufs = [...tous.values()].filter(i => i.date >= d);
  S.inbox = [...tous.values(), ...S.inbox.filter(i => !pris.has(i.id) && !tous.has(i.id))].sort((x, y) => (x.date < y.date ? 1 : -1)).slice(0, 1500);
  const all = comptes(), seuls = neufs.filter(i => L.auto(i.label, S.rules) && !aConfirmer(i, all));
  const bilan = [tot ? pl(neufs.length - seuls.length, 'achat à trier', 'achats à trier') : '', seuls.length ? pl(seuls.length, 'rangé tout seul', 'rangés tout seuls') : '', deja ? pl(deja, 'déjà connu', 'déjà connus') : '', vieux ? `${pl(vieux, 'laissé', 'laissés')} de côté, d'avant le ${jourCourt(d)}` : '', credits ? pl(credits, 'rentrée d\'argent ignorée', 'rentrées d\'argent ignorées') : ''].filter(Boolean).join(', ');
  S.lecture = { lignes, bilan: bilan && sansDouble(bilan + '.'), forme }; garderLocal();
  if (seuls.length) await trier(seuls.map(i => [i, toutSeul(i)]), pl(seuls.length, 'achat rangé tout seul', 'achats rangés tout seuls'), { apprendre: false });
}

const choisis = b => { const ids = new Set(b.dataset.id.split(' ')); return bankItems().filter(i => ids.has(i.id)); };
function classerGroupe(b, k) {
  const l = choisis(b); if (!l.length) return;
  const p = proposal(l[0]), somme = eur(l.reduce((n, i) => n + i.amount, 0)), nom = k === 'perso' ? l[0].show || l[0].label : p.label;
  trier(l.map(i => [i, { ...proposal(i), do: k }]), k === 'pay' ? 'Remboursement noté' : `${nom} ${k === 'perso' ? ': perso' : 'en commun, ' + somme}`);
}
Object.assign(ACT, {
  'b-share': b => classerGroupe(b, 'share'), 'b-perso': b => classerGroupe(b, 'perso'), 'b-pay': b => classerGroupe(b, 'pay'),
  'b-edit': b => {
    const l = choisis(b); if (!l.length) return; const i = l[0], p = proposal(i), payer = i.partner && !i.out ? you() : S.me, d = { label: p.label, amount: i.amount, date: i.date, payer, split: p.split || 'pct', pctA: p.pctA, cat: p.cat, project: p.project ?? '' };
    if (i.partner) sheet('pay', { ...d, project: p.project ?? payEsp(payer, i.amount) }, i); else if (l.length > 1) sheet('lot', { ...d, l, nom: i.show || i.label }); else sheet('exp', d, i);
  },
  // Une ligne peut correspondre à plusieurs remboursements, notés ensemble par « Tout régler »
  'b-same': async b => {
    const [i] = choisis(b), all = comptes(), l = b.dataset.e.split(' ').map(id => all.find(x => x.id === id)).filter(Boolean), e = l[0]; if (!i || !e) return;
    const avant = l.map(x => [x, S.exp.find(y => y.id === x.id)]), fixe = e.src === 'fixe';
    // Le même virement peut déjà être relié à la banque de l'autre : on le note seulement comme vu
    for (const x of l) if (!x.ps && !await saveExp({ ...x, amount: fixe ? i.amount : x.amount, ps: i.id })) return;
    await saveSeen({ ...S.seen, [i.id]: i.date });
    toast(fixe && e.amount !== i.amount ? `${e.label} : ${eur(i.amount)} ce mois-ci` : 'Reliée, elle ne comptera qu\'une fois', async () => {
      for (const [x, vrai] of avant) if (!x.ps) await (vrai ? write('set', 'expenses/' + x.id, body(vrai)) : write('delete', 'expenses/' + x.id));
      const { [i.id]: _, ...reste } = S.seen; await saveSeen(reste);
    });
  },
  'b-other': b => { S.autre.add(b.dataset.id); draw(); },
  // Le bouton porte les lignes qu'il affichait : rien d'arrivé entre-temps n'est validé sans avoir été vu
  'b-all': b => {
    const k = b.dataset.k, pairs = choisis(b).map(i => [i, proposal(i)]).filter(p => p[1].do === k), n = pairs.length, somme = eur(pairs.reduce((t, p) => t + p[0].amount, 0)); if (!n) return;
    const msg = k === 'perso' ? `${pl(n, 'achat gardé', 'achats gardés')} pour toi` : k === 'pay' ? pl(n, 'remboursement noté', 'remboursements notés') : `${pl(n, 'achat')} en commun, ${somme}`;
    if (k === 'share' && n > 5) return sheet('all', { pairs, msg, text: `${pl(n, 'achat')}, soit <b>${somme}</b>. ${esc(prenom(you()))} les verra dans vos comptes.` });
    trier(pairs, msg, { apprendre: false });
  },
  'rule-del': b => { const avant = S.rules, { [b.dataset.k]: _, ...reste } = S.rules; saveRules(reste).then(ok => ok && toast('Oublié', () => saveRules(avant))); },
  toujours: () => sheet('toujours', { l: magasins() }),
  forme: () => copier(S.lecture?.forme || '', 'Mise en page copiée'),
});
$('since').onchange = () => { const v = $('since').value; if (!L.validDate(v)) return; S.prefs = { ...S.prefs, since: v }; write('set', priv('prefs'), S.prefs); draw(); };
$('pdf').onchange = async () => { const l = [...$('pdf').files]; $('pdf').value = ''; await importer(l); };
