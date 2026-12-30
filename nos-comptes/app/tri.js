// Trier : une carte par magasin, à glisser. Ce qui est déjà connu attend dans une liste, validée d'un bouton.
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
  // Une catégorie changée sur la carte l'emporte, avec l'espace qui va avec
  const choisie = S.catTri[i.id], s = L.suggest(i, S.rules, L.payees(S.rec, S.me, today())), cat = L.cat(choisie || s.cat || i.cat).id, ouvert = id => id === '' || S.proj.some(p => p.id === id && !p.closed);
  return { split: 'pct', pctA: pctDef(), ...s, cat, label: s.label || i.show || i.label, project: i.partner ? (ouvert(i.project) ? i.project : null) : !choisie && ouvert(s.project) ? s.project : L.spaceFor(cat, S.proj) };
}
// Vos comptes, avec les charges fixes des prochains jours : une échéance du 1er est parfois prélevée la veille
const comptes = () => L.ledger(S.exp, S.rec, L.addDays(today(), 6));
const jumeau = (i, all) => (S.autre.has(i.id) ? null : L.twin(i, all, S.me));
// Même pour un magasin « toujours en commun », ces lignes attendent ton accord : un virement, un relevé au total non vérifié, un achat peut-être déjà compté
const aConfirmer = (i, all) => i.partner || i.doute || !!jumeau(i, all) || L.chargeFixe(i, proposal(i).cat, S.rec, S.me);
// Rangé tout seul : votre partage habituel et l'espace de la catégorie, quoi que la règle du magasin ait retenu d'un achat particulier
const toutSeul = i => { const { cat, label } = proposal(i); return { do: 'share', cat, label, split: 'pct', pctA: pctDef(), project: L.spaceFor(cat, S.proj), seul: true }; };

// Ce que deviendrait le solde si toutes les propositions étaient acceptées
function apresTri(items, all) {
  const vus = comptes(), l = items.filter(i => !jumeau(i, vus)).map(i => [i, proposal(i)]).filter(x => x[1].do !== 'perso');
  return mine(L.balance([...all, ...l.map(([i, p]) => (p.do === 'pay' ? { type: 'remboursement', amount: i.amount, payer: i.out ? S.me : you() } : { type: 'depense', amount: i.amount, payer: S.me, split: p.split, pctA: p.pctA, shareA: p.shareA }))]));
}
// Déjà connu : un magasin que tu as déjà rangé, ou un virement dont on sait l'espace. Tout ce qui a l'air d'un doublon ou d'une charge fixe se regarde de près.
// Un virement sans espace peut être perso : il a sa carte, il n'est jamais validé avec le lot.
const connu = (i, p) => !S.revoir.has(i.id) && !i.doute && (i.partner ? !S.proj.length || !!i.project && p.project !== null : p.why === 'règle' && (p.do === 'perso' || !L.chargeFixe(i, p.cat, S.rec, S.me)));

function vBanque() {
  if (document.activeElement !== $('since')) $('since').value = depuis();
  $('since').disabled = !S.got.priv;
  const items = bankItems(), all = comptes(), tout = list(), prop = new Map(items.map(i => [i.id, proposal(i)])), dup = items.map(i => [i, jumeau(i, all)]).filter(x => x[1]), vus = new Set(dup.map(x => x[0].id)), libres = items.filter(i => !vus.has(i.id));
  const surs = libres.filter(i => connu(i, prop.get(i.id))), n = mine(L.balance(tout)), neuf = !S.banque && !items.length && !S.lecture && !Object.keys(S.seen).length;
  // Une carte à la fois : les doublons possibles, puis les magasins. « Plus tard » en renvoie une à la fin.
  const rang = x => S.tard.indexOf(x.l[0].id), file = [...dup.map(x => ({ l: [x[0]], e: x[1] })), ...L.groupes(libres.filter(i => !surs.includes(i)))].map(x => ({ ...x, r: rang(x) })).sort((x, y) => x.r - y.r);
  $('btxt').textContent = S.banque ? 'Cette page n\'est visible que par toi. Tes achats arrivent chaque matin.' : 'Cette page n\'est visible que par toi. Tes achats restent sur ton téléphone tant que tu ne les mets pas à deux.';
  $('relv').hidden = S.banque; if (!S.banque) vReleve(items.length); $('v-banque').classList.toggle('attente', !!items.length && !S.lecture);
  const pret = ready() && S.got.priv; if (pret) S.total = Math.max(S.total, items.length);
  paint($('live'), S.total && pret ? `<p><span>${esc(doit(n))}</span><b>${n ? eur(Math.abs(n)) : ''}</b></p><div class="fil" role="progressbar" aria-label="Triés" aria-valuemin="0" aria-valuemax="${S.total}" aria-valuenow="${S.total - items.length}"><i style="width:${((S.total - items.length) / S.total * 100).toFixed(1)}%"></i></div>` : '');

  const tard = l => (file.length > 1 ? `<button type="button" class="detail" data-do="b-tard" data-id="${esc(l[0].id)}">Plus tard</button>` : '');
  const doublon = ({ l: [i], e }) => {
    const quoi = e.tous ? 'ce que vous avez réglé le ' + jourCourt(e.date) : e.type === 'remboursement' ? 'un remboursement noté le ' + jourCourt(e.date) : e.src === 'fixe' ? `« ${e.label} », ta charge fixe de ${monthName(L.ymOf(e.date)).toLowerCase()}${e.amount === i.amount ? '' : ', prévue à ' + eur(e.amount)}` : `« ${e.label || L.cat(e.cat).name} », noté le ${jourCourt(e.date)}`;
    return `<div class="paquet"><article class="carte bk"><div class="haut">${icone(i.partner ? 'pay' : e.cat)}<strong>Déjà noté ?</strong></div><div><p class="gros">${eur(i.amount)}</p><p class="nomc">${esc(i.show || i.label)}</p><small>${esc(sansDouble(`${jourCourt(i.date)}. Ressemble à ${quoi}.`))}</small><p class="liens2">${tard([i])}</p></div></article></div>
      <div class="deux"><button type="button" class="non" data-do="b-other" data-id="${esc(i.id)}">Non, une autre</button><button type="button" class="oui" data-do="b-same" data-id="${esc(i.id)}" data-e="${esc((e.tous || [e.id]).join(' '))}">C'est la même</button></div>`;
  };
  const infos = (l, p) => {
    const i = l[0], nom = i.show || i.label, jours = l.length > 3 ? `${l.length} achats depuis le ${jourCourt(l[l.length - 1].date)}` : (l.length > 1 ? `${l.length} achats, ` : '') + l.map(x => jourCourt(x.date)).join(', ');
    return sansDouble([jours, p.do === 'share' && !(p.split === 'pct' && p.pctA === pctDef()) ? splitText(p) : '', p.do !== 'perso' && p.project ? espName(p.project) : '', p.do === 'share' && p.why === 'règle' && L.ruleKey(p.label) !== L.ruleKey(nom) ? `noté « ${p.label} »` : '', !i.partner && l.some(x => L.chargeFixe(x, p.cat, S.rec, S.me)) ? 'peut-être une charge fixe' : '', l.some(x => x.doute) ? 'montant à vérifier' : ''].filter(Boolean).join(', '));
  };
  const somme = l => l.reduce((t, i) => t + i.amount, 0), ids = l => esc(l.map(i => i.id).join(' '));
  const carte = (l, dessous) => {
    const i = l[0], p = prop.get(i.id), nom = i.show || i.label;
    const haut = dessous || i.partner ? '' : `<select data-cat="${ids(l)}" aria-label="Catégorie">${categories().filter(c => !c.off || c.id === p.cat).map(c => opt(c.id, c.name, p.cat)).join('')}</select>`;
    return `<article class="carte ${dessous ? 'dessous' : p.do + (S.total === items.length && !S.tard.length ? ' indice' : '')}"${dessous ? ' aria-hidden="true"' : ` id="carte" data-do2="${p.do}"`}><div class="haut">${icone(i.partner ? 'pay' : p.cat)}${haut}</div><div><p class="gros">${eur(somme(l))}</p><p class="nomc">${esc(nom)}</p><small>${esc(infos(l, p))}</small>${dessous ? '' : `<p class="liens2"><button type="button" class="detail" data-do="b-edit" data-id="${ids(l)}">Modifier</button>${tard(l)}</p>`}</div></article>`;
  };
  const pile = () => { const l = file[0].l, pay = l[0].partner; return `<div class="paquet">${file[1] && !file[1].e ? carte(file[1].l, true) : ''}${carte(l)}</div><div class="deux"><button type="button" class="non" data-do="b-perso" data-id="${ids(l)}">${CHEVRON.g}Perso</button><button type="button" class="oui" data-do="${pay ? 'b-pay' : 'b-share'}" data-id="${ids(l)}">${pay ? 'Rembourse' : 'À deux'}${CHEVRON.d}</button></div>`; };
  const lot = () => {
    const bloc = (t, l) => (l.length ? `<section><div class="hrow"><h3>${t}</h3><b class="tot">${eur0(somme(l))}</b></div>${L.groupes(l).map(({ l }) => { const i = l[0], p = prop.get(i.id), nom = i.show || i.label; return `<div class="tri"><button type="button" class="fiche" data-do="b-edit" data-id="${ids(l)}">${icone(i.partner ? 'pay' : p.cat)}<span><span class="l">${esc(nom)}</span><small><b>${eur(somme(l))}</b> ${esc(infos(l, p))}</small></span></button><button type="button" class="ghost" data-do="b-revoir" data-id="${ids(l)}" aria-label="Revoir ${esc(nom)}">Revoir</button></div>`; }).join('')}</section>` : '');
    return `${file.length ? `<button type="button" class="ghost retourc" data-do="b-lot">${CHEVRON.g}Les cartes</button>` : ''}<h2>${surs.length > 1 ? surs.length + ' que je connais déjà' : 'Un que je connais déjà'}</h2>${bloc('À deux', surs.filter(i => prop.get(i.id).do !== 'perso'))}${bloc('Perso', surs.filter(i => prop.get(i.id).do === 'perso'))}<button type="button" class="go large valider" data-do="b-surs" data-id="${ids(surs)}">C'est bon${surs.length > 1 ? ` pour les ${surs.length}` : ''}</button>`;
  };
  // Les cartes d'abord. La liste connue s'ouvre du bouton au-dessus, ou d'elle-même quand il n'y a plus de carte.
  const enTete = surs.length ? `<button type="button" class="connus" data-do="b-lot"><b class="nb">${surs.length}</b><span>Déjà connus</span>${CHEVRON.d}</button>` : '';
  paint($('bank'), !pret ? '' : surs.length && (S.lot || !file.length) ? lot() : file[0]?.e ? enTete + doublon(file[0]) : file.length ? enTete + pile()
    : neuf ? '' : `<div class="fini"><h2>Tout est trié</h2><p>${esc(doit(n))}</p>${n ? `<p class="gros">${grand(n)}</p>` : ''}<button type="button" class="go large" data-do="go" data-v="accueil">Retour à l'accueil</button></div>`);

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
  return trier(l.map(i => [i, { ...proposal(i), do: k }]), k === 'pay' ? 'Remboursement noté' : `${nom} ${k === 'perso' ? ': perso' : 'à deux, ' + somme}`);
}
// La carte part du côté choisi, puis la ligne est rangée. Si l'écriture échoue, la carte revient.
let enVol = false;
async function lancer(b, sens, k) {
  if (enVol) return; enVol = true; const el = $('carte');
  if (el) { el.classList.remove('share', 'pay', 'perso'); el.classList.add('part', k); el.style.transform = `translateX(${sens * 130}%) rotate(${sens * 12}deg)`; el.style.opacity = 0; }
  try { if (el && !matchMedia('(prefers-reduced-motion:reduce)').matches) await new Promise(r => setTimeout(r, 180)); await classerGroupe(b, k); }
  finally { enVol = false; setTimeout(() => { if (el?.isConnected) reposer(el); }, 60); }
}
function reposer(el) { el.classList.remove('share', 'pay', 'perso', 'part'); el.classList.add(el.dataset.do2); el.style.transform = el.style.opacity = ''; }

Object.assign(ACT, {
  'b-share': b => lancer(b, 1, 'share'), 'b-perso': b => lancer(b, -1, 'perso'), 'b-pay': b => lancer(b, 1, 'pay'),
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
  'b-lot': () => { S.lot = !S.lot; scrollTo(0, 0); draw(); },
  'b-tard': b => { S.tard = [...S.tard.filter(x => x !== b.dataset.id), b.dataset.id]; draw(); },
  'b-revoir': b => { for (const id of b.dataset.id.split(' ')) S.revoir.add(id); draw(); },
  // Le bouton porte les lignes qu'il affichait : rien d'arrivé entre-temps n'est validé sans avoir été vu
  'b-surs': async b => {
    const l = choisis(b).map(i => [i, proposal(i)]); if (!l.length || b.disabled) return; b.disabled = true; S.lot = false;
    const deux = l.filter(x => x[1].do !== 'perso').length; await trier(l, `${pl(l.length, 'rangé')}${deux && deux < l.length ? `, dont ${deux} à deux` : ''}`, { apprendre: false, defaire: () => { S.lot = true; draw(); } }); b.disabled = false; scrollTo(0, 0);
  },
  'rule-del': b => { const avant = S.rules, { [b.dataset.k]: _, ...reste } = S.rules; saveRules(reste).then(ok => ok && toast('Oublié', () => saveRules(avant))); },
  toujours: () => sheet('toujours', { l: magasins() }),
  forme: () => copier(S.lecture?.forme || '', 'Mise en page copiée'),
});
$('since').onchange = () => { const v = $('since').value; if (!L.validDate(v)) return; S.prefs = { ...S.prefs, since: v }; write('set', priv('prefs'), S.prefs); draw(); };
$('pdf').onchange = async () => { const l = [...$('pdf').files]; $('pdf').value = ''; await importer(l); };

// ---- glisser : à droite à deux, à gauche perso ----
{
  let el = null, x0 = 0, dx = 0, t0 = 0;
  const bank = $('bank'), choix = d => document.querySelector(`#bank .deux ${d > 0 ? '.oui' : '.non'}`);
  bank.addEventListener('pointerdown', ev => { const c = ev.target.closest('#carte'); if (!c || enVol || ev.button || ev.target.closest('select,button')) return; el = c; x0 = ev.clientX; dx = 0; t0 = ev.timeStamp; c.classList.remove('indice'); c.setPointerCapture(ev.pointerId); });
  bank.addEventListener('pointermove', ev => {
    if (!el) return; dx = ev.clientX - x0; el.style.transform = `translateX(${dx}px) rotate(${dx / 26}deg)`;
    const loin = Math.abs(dx) > 40, k = !loin ? el.dataset.do2 : dx < 0 ? 'perso' : 'share'; el.classList.remove('share', 'pay', 'perso'); el.classList.add(k);
  });
  const lacher = ev => { if (!el) return; const c = el; el = null; if (ev.type === 'pointerup' && (Math.abs(dx) > 70 || Math.abs(dx) > 28 && Math.abs(dx) / (ev.timeStamp - t0) > .4) && c.isConnected) choix(dx)?.click(); else reposer(c); };
  bank.addEventListener('pointerup', lacher); bank.addEventListener('pointercancel', lacher);
  bank.addEventListener('change', ev => { const s = ev.target.closest('[data-cat]'); if (s) { for (const id of s.dataset.cat.split(' ')) S.catTri[id] = s.value; draw(); } });
  document.addEventListener('keydown', ev => { if (S.view === 'banque' && $('carte') && !$('dlg').open && document.activeElement?.tagName !== 'SELECT' && document.activeElement?.tagName !== 'INPUT' && /^Arrow(Left|Right)$/.test(ev.key)) choix(ev.key === 'ArrowRight' ? 1 : -1)?.click(); });
}
