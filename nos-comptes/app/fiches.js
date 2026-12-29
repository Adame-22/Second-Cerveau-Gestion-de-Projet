// Fenêtres de saisie : dépense, remboursement, charge fixe, espace, catégorie. Une seule fenêtre, dont le contenu change.
'use strict';

// ---- morceaux de formulaire ----
const segs = (n, cur, opts) => `<div class="seg">${opts.map(([v, t]) => `<label><input type="radio" name="${n}" value="${v}"${cur === v ? ' checked' : ''}><span>${esc(t)}</span></label>`).join('')}</div>`;
const titre = t => `<div class="hrow"><h2>${esc(t)}</h2><button type="button" class="ghost sq" data-do="close" aria-label="Fermer">×</button></div>`;
const montant = c => `<input id="f-amount" class="big" inputmode="decimal" placeholder="0,00" aria-label="Montant en euros" value="${inp(c)}">`;
const deux = () => [[S.me, 'Toi'], [you(), prenom(you())]].sort();
const quiPaie = (cur, legend = 'Qui a payé ?') => `<fieldset><legend>${legend}</legend>${segs('payer', cur, deux())}</fieldset>`;
const champ = (id, t, h) => `<label class="fld" for="${id}">${esc(t)}${h}</label>`;
const texte = (id, t, v, x = '') => champ(id, t, `<input id="${id}" value="${esc(v)}" maxlength="80" ${x}>`);
const date = (v, t = 'Date') => champ('f-date', t, `<input id="f-date" type="date" value="${esc(v)}" required>`);
const espaces = (cur, neutre) => (S.proj.some(p => !p.closed || p.id === cur) ? champ('f-proj', 'Espace', `<select id="f-proj">${neutre ? opt('*', 'Ne pas changer', cur) : ''}${opt('', espEmo('') + ' ' + espName(''), cur)}${S.proj.filter(p => !p.closed || p.id === cur).map(p => opt(p.id, espEmo(p.id) + ' ' + p.name, cur)).join('')}</select>`) : '');
const espVal = d => ($('f-proj') ? $('f-proj').value : d.project || '');
// Toutes les catégories en touches. Repliées derrière le choix actuel quand on modifie une ligne.
const grille = (cur, ouverte) => {
  const c = cur && L.cat(cur), l = categories().filter(x => !x.off || x.id === c?.id);
  return `<fieldset><legend>Catégorie</legend><details class="gcat" id="f-cats"${ouverte ? ' open' : ''}><summary><span id="f-catn">${c ? icone(c.id) + `<b>${esc(c.name)}</b>` : '<b>Ne pas changer</b>'}</span><i class="ch">${CHEVRON.b}</i></summary>
    <div class="tuiles">${l.map(x => `<label${teinte(x.id)}><input type="radio" name="cat" value="${esc(x.id)}"${x.id === c?.id ? ' checked' : ''}><span><b>${esc(x.emoji)}</b><span>${esc(x.court)}</span></span></label>`).join('')}<button type="button" class="det" data-do="cat-new"><b><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg></b><span>Nouvelle</span></button></div></details></fieldset>`;
};
const partage = (d, simple) => {
  const mode = d.split === 'a' || d.split === 'b' ? d.split : !moitie(d) && (d.split === 'amt' || Number.isFinite(d.pctA) && d.pctA !== pctDef()) ? 'x' : 'pct', p = Number.isFinite(d.pctA) ? d.pctA : pctDef();
  return `<fieldset><legend>Pour qui ?</legend>${segs('split', mode, [['pct', 'Nous deux'], ['a', S.me === 'a' ? 'Toi' : prenom('a')], ['b', S.me === 'b' ? 'Toi' : prenom('b')], ['x', 'Autre']])}
    <div id="f-x" class="grid2"><label for="f-pct" class="full"><span id="f-pctt"></span><input id="f-pct" type="range" min="0" max="100" value="${S.me === 'a' ? p : 100 - p}"></label>
    ${simple ? '' : `<label for="f-exact" class="full">Ou ta part exacte, en euros<input id="f-exact" inputmode="decimal" placeholder="0,00" value="${d.split === 'amt' && !moitie(d) ? (S.me === 'a' ? inp(d.shareA) : inp(d.amount - d.shareA)) || '0,00' : ''}"></label>`}</div></fieldset>${simple ? '' : '<p class="part" id="f-part" role="status"></p>'}`;
};
const pied = (ok, del) => `<p class="err" id="f-err" role="alert" hidden></p><div class="foot">${del ? `<button type="button" class="ghost" data-do="${del[0]}">${del[1]}</button>` : ''}<button type="submit" class="go">${ok}</button></div>`;
const pointer = () => (L.balance(scoped(list())) ? `<button type="button" class="ghost large" data-do="recap">Copier le point pour ${esc(prenom(you()))}</button>` : '');

// ---- symboles et couleurs, pour les catégories et les espaces ----
const EMOJIS = '🛒 🍕 ☕ 🍷 🏠 💡 🔧 🛋️ 🪴 🧹 🚗 🚲 🛵 ✈️ 🏖️ ⛺ 🎬 🎮 🎵 📚 🏋️ ⚽ 🏊 🧘 💊 👶 🧸 🎓 🐾 🎁 🎉 ❤️ 👕 👟 💇 💄 📱 💻 🧾 🏦'.split(' ');
const DEVINE = [[/sport|\bgym|fitness|muscu/, '🏋️'], [/foot|match/, '⚽'], [/piscine|natation/, '🏊'], [/yoga|bien.?etre|massage/, '🧘'], [/velo/, '🚲'], [/moto|scooter/, '🛵'], [/vetement|fringue|\bmode\b|habit|shopping/, '👕'], [/chaussure/, '👟'], [/coiff|beaute|ongle/, '💇'], [/maquill|cosmet|parfum/, '💄'], [/telephone|mobile|forfait/, '📱'], [/\bordi|informatique|high.?tech/, '💻'], [/impot|taxe|administ/, '🧾'], [/banque|credit|\bpret|epargne/, '🏦'], [/jardin|plante/, '🪴'], [/travaux|bricol|outil|repar/, '🔧'], [/ecole|etude|formation|\bcours\b/, '🎓'], [/enfant|jouet/, '🧸'], [/livre|lecture/, '📚'], [/\bjeu|console/, '🎮'], [/musique|concert|festival/, '🎵'], [/\bcafe/, '☕'], [/\bvins?\b|alcool|biere|apero/, '🍷'], [/fete|soiree|mariage/, '🎉'], [/plage|\bmer\b|\bete\b/, '🏖️'], [/camping|rando/, '⛺'], [/menage|lessive|entretien/, '🧹'], [/\bdons?\b|associat/, '❤️']];
function deviner(nom) { const t = L.plain(nom).toLowerCase(), g = L.guessCat(nom); return DEVINE.find(d => d[0].test(t))?.[1] || (g !== 'autre' ? L.cat(g).emoji : ''); }
const TEINTES = [25, 50, 75, 100, 135, 165, 190, 225, 255, 285, 315, 350], ecart = (x, y) => Math.min(Math.abs(x - y), 360 - Math.abs(x - y));
const proche = h => TEINTES.reduce((m, x) => (ecart(x, h) < ecart(m, h) ? x : m));
// Pour une nouvelle catégorie : la couleur la plus éloignée de celles déjà prises
const teinteLibre = () => { const pris = categories().filter(c => !c.off && c.hue !== null).map(c => c.hue), libre = x => Math.min(...pris.map(p => ecart(p, x))); return TEINTES.reduce((m, x) => (libre(x) > libre(m) ? x : m)); };
const symboles = (cur, ouvert, neuf) => `<details class="gemo"${ouvert ? ' open' : ''}><summary>Symbole<i class="ch">${CHEVRON.b}</i></summary><div class="emos">${EMOJIS.map(e => `<label><input type="radio" name="emo" value="${e}"${e === cur ? ' checked' : ''}><span>${e}</span></label>`).join('')}</div>${champ('f-emo', 'Ou un autre, depuis ton clavier', `<input id="f-emo" maxlength="12" value="${neuf || EMOJIS.includes(cur) ? '' : esc(cur)}">`)}</details>`;
const entete = (d, t, x) => `<div class="cap"><span class="ic gros" id="f-ap"${Number.isFinite(d.hue) ? ` style="--h:${d.hue}"` : ''}>${esc(d.emoji)}</span>${texte('f-label', t, d.name, x)}</div>`;
// Le premier symbole tapé ; une lettre ou un chiffre n'en est pas un
function emojiTape() { const v = $('f-emo').value.trim(); if (!v || /^[\p{L}\d]/u.test(v)) return ''; return typeof Intl.Segmenter === 'function' ? [...new Intl.Segmenter('fr', { granularity: 'grapheme' }).segment(v)][0].segment : v.slice(0, 8); }

Object.assign(FICHES, {
  exp: d => titre(d.id ? 'Modifier' : S.tx ? S.tx.show || S.tx.label : 'Nouvelle dépense') + (d.rule ? `<p class="sub">Charge fixe : tu ne changes que ${esc(monthName(L.ymOf(d.date)).toLowerCase())}. <button type="button" class="ghost" data-do="edit-rec" data-id="${esc(d.rule)}">Changer tous les mois</button></p>` : '')
    + (d.auto && d.payer === S.me ? '<p class="sub">Ajoutée toute seule, parce que ce magasin est toujours en commun. Ça se règle dans l\'onglet « À trier ».</p>' : '')
    + montant(d.amount) + texte('f-label', 'Quoi ?', d.label, 'placeholder="Facultatif, sinon le nom de la catégorie"') + grille(d.cat || 'autre', !d.id && (!S.tx || d.cat === 'autre')) + (S.tx ? '' : quiPaie(d.payer)) + partage(d)
    + `<div class="${S.proj.length ? 'grid2' : ''}">${date(d.date)}${espaces(d.project)}</div>${texte('f-note', 'Note', d.note, 'placeholder="Facultatif"')}`
    + (d.id || S.tx ? '' : `<label class="tick"><input type="checkbox" id="f-monthly"${d.mensuel ? ' checked' : ''}>Revient chaque mois</label>`) + pied(d.id ? 'Enregistrer' : S.tx ? 'Mettre en commun' : 'Ajouter', d.id ? ['del', 'Supprimer'] : S.tx && ['tx-perso', 'Perso']),
  // Venue de la banque, on sait déjà qui a payé
  pay: d => titre(S.tx ? S.tx.show || S.tx.label : 'Remboursement') + (S.tx ? `<p class="sub">${esc(d.payer === S.me ? `Tu rends de l'argent à ${prenom(you())}.` : `${prenom(you())} te rend de l'argent.`)}</p>` : '') + montant(d.amount) + (S.tx ? '' : quiPaie(d.payer, 'Qui a rendu l\'argent ?')) + espaces(d.project) + '<p class="part" id="f-part" role="status"></p>' + (S.tx || d.id ? '' : prudence()) + date(d.date)
    + pied(d.id ? 'Enregistrer' : S.tx ? 'Noter ce remboursement' : 'C\'est réglé', d.id ? ['del', 'Supprimer'] : S.tx && ['tx-perso', 'Perso']) + (d.id ? '' : !S.tx ? pointer() : S.tx.out ? '<button type="button" class="ghost large" data-do="tx-achat">C\'est un achat, pas un remboursement</button>' : ''),
  start: d => titre('Solde de départ') + '<p class="sub">Recopie ce qu\'affiche votre Tricount aujourd\'hui. Les anciennes dépenses restent là-bas, seul le solde est repris.</p>' + espaces(d.project) + montant(d.amount) + `<fieldset><legend>Qui doit cette somme ?</legend>${segs('debtor', L.other(d.payer), deux())}</fieldset>${date(d.date, 'Au')}` + pied('Enregistrer', d.id && ['del', 'Supprimer']),
  rec: d => titre(d.id ? 'Charge fixe' : 'Nouvelle charge fixe') + montant(d.amount) + texte('f-label', 'Quoi ?', d.label, 'required placeholder="Loyer, internet"') + grille(d.cat || 'logement', false) + quiPaie(d.payer, 'Qui paie ?') + partage(d)
    + `<div class="grid2">${champ('f-day', 'Jour du mois', `<input id="f-day" type="number" inputmode="numeric" min="1" max="31" value="${esc(d.day)}" required>`)}${champ('f-every', 'Rythme', `<select id="f-every">${Object.entries(RYTHME).map(([v, t]) => opt(v, maj(t), d.every || 1)).join('')}</select>`)}
    ${champ('f-from', d.id ? 'Montant valable dès' : 'À partir de', `<input id="f-from" type="month" placeholder="2027-01" value="${esc(d.id ? d.des || L.ymOf(today()) : d.from)}" required>`)}${espaces(d.project)}</div>` + (d.id ? '<p class="sub">Si tu changes le montant, les mois d\'avant gardent l\'ancien.</p>' : '')
    + pied(d.id ? 'Enregistrer' : 'Ajouter', d.id && ['rec-stop', arretee(d) ? 'Reprendre' : 'Arrêter']) + (d.id ? '<button type="button" class="ghost large" data-do="rec-del">Supprimer, même les mois passés</button>' : ''),
  cat: d => titre(d.id ? 'Catégorie' : 'Nouvelle catégorie') + entete(d, 'Nom', 'required placeholder="Sport, enfants, jardin"') + symboles(d.emoji, !d.id, !d.id)
    + (Number.isFinite(d.hue) ? `<fieldset><legend>Couleur</legend><div class="teintes">${TEINTES.map(h => `<label style="--h:${h}"><input type="radio" name="hue" value="${h}"${h === proche(d.hue) ? ' checked' : ''} aria-label="Couleur ${TEINTES.indexOf(h) + 1}"><span></span></label>`).join('')}</div></fieldset>` : '')
    + champ('f-amount', 'Budget par mois en euros, facultatif', `<input id="f-amount" inputmode="decimal" value="${inp(d.budget)}">`)
    + `<div>${champ('f-mots', 'Mots à reconnaître, facultatif', `<textarea id="f-mots" rows="2" maxlength="600" placeholder="basic fit, piscine, décathlon">${esc((d.mots || []).join(', '))}</textarea>`)}<p class="sub">Une dépense dont le nom contient un de ces mots se range ici toute seule.</p></div>`
    + (d.base && d.id !== 'autre' ? `<label class="tick"><input type="checkbox" id="f-off"${d.off ? ' checked' : ''}>Masquer, on ne s'en sert pas</label>` : '') + pied(d.id ? 'Enregistrer' : 'Créer', d.id && !d.base && ['cat-del', 'Supprimer']),
  proj: d => (d.main ? titre('Espace de base') + '<p class="sub">Tout ce qui n\'est rangé nulle part ailleurs arrive ici.</p>' + texte('f-label', 'Nom', d.name, 'required') + pied('Enregistrer')
    : titre(d.id ? 'Espace' : 'Nouvel espace') + entete(d, 'Nom', 'required placeholder="Appart, Voyage à Lisbonne"') + symboles(d.emoji, false, !d.id)
    + `<fieldset><legend>Y ranger d'office, si tu veux</legend><div class="tags">${categories().filter(c => c.id !== 'autre' && (!c.off || d.cats?.includes(c.id))).map(c => `<label><input type="checkbox" name="cats" value="${esc(c.id)}"${d.cats?.includes(c.id) ? ' checked' : ''}><span>${esc(c.emoji)} ${esc(c.court)}</span></label>`).join('')}</div></fieldset>`
    + champ('f-amount', 'Budget en euros, facultatif', `<input id="f-amount" inputmode="decimal" value="${inp(d.budget)}">`) + (d.id ? `<label class="tick"><input type="checkbox" id="f-closed"${d.closed ? ' checked' : ''}>Espace terminé</label>` : '') + pied('Enregistrer', d.id && ['proj-del', 'Supprimer'])),
  regler: d => { const n = mine(d.due.reduce((t, r) => t + L.effectA(r), 0)); return titre('Tout régler') + `<div>${d.due.map(r => `<div class="setrow"><b>${espEmo(r.project)} ${esc(espName(r.project))}</b><span>${says(-mine(L.effectA(r)))}</span></div>`).join('')}</div>`
    + `<p>${n === 0 ? 'Les espaces se compensent : personne ne verse rien.' : n > 0 ? `En tout, tu verses <b>${eur(n)}</b> à ${esc(prenom(you()))}.` : `En tout, ${esc(prenom(you()))} te verse <b>${eur(-n)}</b>.`} Un seul virement suffit.</p>${prudence()}` + pied('C\'est réglé') + pointer(); },
  // Plusieurs achats d'un même magasin, à trier ensemble
  lot: d => titre(d.nom) + `<fieldset><legend>Quels achats ?</legend><div class="coches">${d.l.map(i => `<label class="tick"><input type="checkbox" name="lot" value="${esc(i.id)}"${!d.coches || d.coches.includes(i.id) ? ' checked' : ''}><span>${esc(dayName(i.date))}</span><b>${eur(i.amount)}</b></label>`).join('')}</div></fieldset>`
    + texte('f-label', 'Nom dans vos comptes', d.label, 'required') + grille(d.cat, d.cat === 'autre') + partage(d, true) + espaces(d.project) + pied('Mettre en commun', ['lot-perso', 'Perso']),
  ranger: d => titre(`Ranger ${d.l.length} dépenses`) + '<p class="sub">Choisis ce qui change. Le reste ne bouge pas.</p>' + grille(d.cat, !d.cat) + espaces(d.project ?? '*', true) + pied('Ranger'),
  toujours: d => titre('Toujours en commun') + '<p class="sub">Les achats dans ces magasins entrent dans vos comptes sans rien te demander, avec votre partage habituel. Tu peux les corriger ou les supprimer après.</p>'
    + (d.l.length ? `<div class="coches">${d.l.map(m => `<label class="tick"><input type="checkbox" name="mag" value="${esc(m.k)}"${m.auto ? ' checked' : ''}><span>${esc(m.nom)}${m.note ? `<small>${esc(m.note)}</small>` : ''}</span></label>`).join('')}</div>` : '') + texte('f-mag', 'Ajouter un magasin', '', 'placeholder="Lidl"') + pied('Enregistrer'),
  mot: d => titre(`Un mot pour ${prenom(you())}`) + `<textarea id="f-text" rows="5" aria-label="Message">${esc(d.text)}</textarea><div class="foot">${navigator.share ? '<button type="button" class="ghost" data-do="mot-copie">Copier</button><button type="button" class="go" data-do="mot-envoi">Envoyer</button>' : '<button type="button" class="go" data-do="mot-copie">Copier</button>'}</div>`,
  text: d => titre('Copie ce message') + champ('f-text', 'Message', `<textarea id="f-text" rows="5" readonly>${esc(d.text)}</textarea>`),
  lien: d => titre(Base.moi.binome ? 'Nouveau lien' : `Inviter ${prenom('b')}`) + `<p class="sub">Envoie ce lien à ${esc(prenom('b'))}, à personne d'autre. Il marche une fois, pendant 7 jours. En créer un autre annule celui-ci.</p>${champ('f-text', 'Lien personnel', `<input id="f-text" readonly value="${esc(d.lien)}">`)}<div class="foot">${navigator.share ? '<button type="button" class="ghost" data-do="lien-copie">Copier</button><button type="button" class="go" data-do="lien-envoi">Envoyer</button>' : '<button type="button" class="go" data-do="lien-copie">Copier</button>'}</div>`,
  oui: d => titre(d.titre) + `<p>${esc(d.text)}</p>` + pied(d.ok, ['close', d.non]),
});

// ---- ouvrir, lire, enregistrer ----
function sheet(kind, d, tx) {
  S.draft = { kind, d }; S.tx = tx || null;
  $('f').innerHTML = FICHES[kind](d);
  if (!$('dlg').open) $('dlg').showModal();
  $('dlg').scrollTop = 0; $('dlg').focus(); live();
  if (['exp', 'pay', 'start', 'rec'].includes(kind) && !d.amount) $('f-amount').focus();
  if (kind === 'cat' && !d.id) $('f-label').focus();
}
const closeSheet = () => $('dlg').close();
const pick = n => $('f').querySelector(`[name="${n}"]:checked`)?.value;
const coches = n => [...$('f').querySelectorAll(`[name="${n}"]:checked`)].map(c => c.value);
function readSplit(amt) {
  const m = pick('split'), { d } = S.draft;
  if (m === 'pct' && d.amount === amt && moitie(d)) return { split: 'amt', pctA: undefined, shareA: d.shareA };
  if (m !== 'x') return { split: m, pctA: pctDef(), shareA: undefined };
  const ex = $('f-exact')?.value.trim() ? L.toCents($('f-exact').value) : null, p = +$('f-pct').value;
  if (ex != null) { const v = Math.min(amt, Math.max(0, ex)); return { split: 'amt', pctA: undefined, shareA: S.me === 'a' ? v : amt - v }; }
  return { split: 'pct', pctA: S.me === 'a' ? p : 100 - p, shareA: undefined };
}
// Ce qui est déjà rempli, pour y revenir après avoir créé une catégorie
function brouillon() {
  const { kind, d, choisi } = S.draft, amt = L.toCents($('f-amount')?.value) || 0, o = { ...d }, v = (id, k, f = x => x) => { if ($(id)) o[k] = f($(id).value); };
  if (['exp', 'rec'].includes(kind)) o.amount = amt;
  v('f-label', 'label'); v('f-date', 'date'); v('f-note', 'note'); v('f-day', 'day'); v('f-every', 'every', Number); v('f-from', d.id ? 'des' : 'from'); v('f-proj', 'project');
  for (const k of ['payer', 'cat']) if (pick(k)) o[k] = pick(k);
  if (pick('split')) Object.assign(o, readSplit(amt)); if ($('f-monthly')) o.mensuel = $('f-monthly').checked; if (kind === 'lot') o.coches = coches('lot');
  return { kind, d: o, tx: S.tx, choisi };
}
function reprendre(r, cat) {
  // L'espace suit la nouvelle catégorie, sauf si tu l'as choisi toi-même
  sheet(r.kind, { ...r.d, ...(cat ? { cat, ...(r.choisi || r.d.id || r.kind === 'ranger' ? {} : { project: espFor(cat) }) } : {}) }, r.tx); S.draft.choisi = r.choisi;
  if (cat && $('f-cats')) $('f-cats').open = false;
}
// Recalcule l'effet de la saisie sans jamais reconstruire le formulaire
function live() {
  const { kind, d } = S.draft || {}; if (!kind) return;
  const amt = L.toCents($('f-amount')?.value) || 0, part = $('f-part');
  if ($('f-x')) { $('f-x').hidden = pick('split') !== 'x'; const p = +$('f-pct').value; $('f-pctt').textContent = `${p} % pour toi, ${100 - p} % pour ${prenom(you())}`; }
  if (!part) return;
  if (!amt) { part.textContent = ''; return; }
  if (kind === 'pay') { const x = espVal(d), n = mine(L.balance(list().filter(e => e.id !== d.id && (!S.proj.length || espOf(e) === x))) + ((pick('payer') || d.payer) === 'a' ? amt : -amt)); part.textContent = (S.proj.length ? espName(x) + '. ' : '') + (n === 0 ? 'Après ça, vous êtes quittes.' : n > 0 ? `Après ça, ${prenom(you())} te devra ${eur(n)}.` : `Après ça, tu devras ${eur(-n)} à ${prenom(you())}.`); return; }
  const e = { type: 'depense', amount: amt, payer: pick('payer') || d.payer, ...readSplit(amt) }, sa = L.shareA(e), my = S.me === 'a' ? sa : amt - sa;
  part.textContent = `Ta part : ${eur(my)}. Celle ${de(prenom(you()))} : ${eur(amt - my)}.`;
}
const fail = (m, el) => { const x = $('f-err'); x.textContent = m; x.hidden = false; x.scrollIntoView({ block: 'nearest' }); el?.focus(); return false; };

async function submit() {
  const { kind, d } = S.draft, tx = S.tx, amt = L.toCents($('f-amount')?.value), label = $('f-label')?.value.trim() || (kind === 'exp' ? L.cat(pick('cat')).court : ''), jour = $('f-date')?.value, facultatif = kind === 'proj' || kind === 'cat';
  if ($('f-amount') && !(facultatif && !$('f-amount').value.trim()) && !(amt > 0 && amt < 1e9)) return fail('Indique un montant, par exemple 12,50.', $('f-amount'));
  if ($('f-label') && !label) return fail('Donne un nom.', $('f-label'));
  if ($('f-date') && !L.validDate(jour)) return fail('Choisis une date.', $('f-date'));
  const commun = () => ({ label, amount: amt, payer: pick('payer') || d.payer, cat: pick('cat') || 'autre', ...readSplit(amt) }), prev = d.id && S.exp.find(e => e.id === d.id) || null;
  if (kind === 'exp') {
    const { mensuel: _, ...base } = d, e = { ...base, ...commun(), type: 'depense', date: jour, project: espVal(d), note: $('f-note').value.trim() }, chaqueMois = $('f-monthly')?.checked;
    closeSheet();
    if (chaqueMois) return saveRec({ label, amount: amt, payer: e.payer, cat: e.cat, split: e.split, pctA: e.pctA, shareA: e.shareA, day: +jour.slice(8), from: L.ymOf(jour), every: 1, project: e.project });
    if (tx) return trier([[tx, { ...e, do: 'share' }]], `${label} en commun, ${eur(amt)}`);
    if (!d.id) vider();
    return saveExp({ src: 'app', ...e }, d.id ? 'Modifié' : `Ajouté : ${label}, ${eur(amt)}`, prev);
  }
  if (kind === 'pay') {
    const project = espVal(d), payer = pick('payer') || d.payer; closeSheet();
    if (tx) return trier([[tx, { do: 'pay', amount: amt, date: jour, payer, project }]], 'Remboursement noté' + dans(project));
    if (!d.id) vider();
    return saveExp({ src: 'app', ...d, type: 'remboursement', label: 'Remboursement', amount: amt, payer, date: jour, project }, 'Remboursement noté' + dans(project), prev);
  }
  if (kind === 'start') { const project = espVal(d), payer = L.other(pick('debtor')); closeSheet(); return saveExp({ ...d, project, id: d.id || 'start' + (project && '_' + project), type: 'solde', label: 'Solde de départ', amount: amt, payer, date: jour, src: 'app' }, 'Solde repris', prev); }
  if (kind === 'rec') {
    const day = +$('f-day').value, from = $('f-from').value, every = +$('f-every').value, c = commun(), project = espVal(d);
    if (!(day >= 1 && day <= 31)) return fail('Le jour va de 1 à 31.', $('f-day'));
    if (!/^\d{4}-\d{2}$/.test(from)) return fail('Choisis un mois.', $('f-from'));
    closeSheet(); return saveRec({ ...d, ...c, project, day, every, from: d.id ? d.from : from }, from);
  }
  if (kind === 'cat') return saveCat(d, label, amt);
  if (kind === 'proj') {
    if (d.main) { closeSheet(); return await write('update', 'config/couple', { main: label }) && toast('Espace renommé'); }
    const id = d.id || newId('p'), cats = coches('cats'), old = d.id && S.proj.find(p => p.id === id), closed = !!$('f-closed')?.checked, emoji = $('f-ap').textContent;
    closeSheet(); if (!await write('set', 'projects/' + id, { ...(old ? body(old) : {}), name: label, budget: amt > 0 ? amt : 0, closed, cats, emoji })) return;
    // Une catégorie ne se range qu'à un endroit : le dernier choix l'emporte
    for (const p of S.proj) if (p.id !== id && p.cats?.some(c => cats.includes(c))) await write('update', 'projects/' + p.id, { cats: p.cats.filter(c => !cats.includes(c)) });
    if (!old && S.view !== 'espaces') { S.esp = id; draw(); }
    return toast(old ? 'Espace enregistré' : `Espace ${label} créé`);
  }
  if (kind === 'regler') {
    closeSheet(); const faits = [], lot = newId('l'); // notés ensemble : la banque n'en montrera qu'un virement
    for (const r of d.due) { const id = await saveExp({ ...r, date: today(), src: 'app', lot }); if (id) faits.push(id); }
    return faits.length && toast('Tout est réglé', async () => { for (const id of faits) { const e = S.exp.find(x => x.id === id); if (e) await dropExp(e); } });
  }
  if (kind === 'lot') return trierLot('share');
  if (kind === 'ranger') {
    const cat = pick('cat'), project = $('f-proj') ? $('f-proj').value : '*', patch = { ...(cat ? { cat } : {}), ...(project !== '*' ? { project } : {}) };
    if (!Object.keys(patch).length) return fail('Choisis une catégorie ou un espace.');
    closeSheet(); return deplacer(d.l, patch, n => `${pl(n, 'dépense rangée', 'dépenses rangées')} dans ${[cat && L.cat(cat).name, project !== '*' && espName(project)].filter(Boolean).join(', ')}`);
  }
  if (kind === 'toujours') {
    const choix = {}, oui = new Set(coches('mag')), nom = $('f-mag').value.trim(), k = nom && (L.marque(nom) || L.ruleKey(nom));
    for (const m of d.l) if (oui.has(m.k) !== m.auto) choix[m.k] = oui.has(m.k);
    if (nom && !k) return fail('Écris le nom du magasin, par exemple Lidl.', $('f-mag'));
    if (k) choix[k] = true; closeSheet(); return Object.keys(choix).length && toujours(choix, k);
  }
  if (kind === 'oui') { closeSheet(); return d.f(); }
}
function trierLot(quoi) {
  const { d } = S.draft, ids = new Set(coches('lot')), l = d.l.filter(i => ids.has(i.id)); if (!l.length) return fail('Coche au moins un achat.');
  const p = { do: quoi, label: $('f-label').value.trim() || d.label, cat: pick('cat') || 'autre', project: espVal(d), ...readSplit(0) }; closeSheet();
  return trier(l.map(i => [i, p]), quoi === 'perso' ? `${d.nom} : perso` : `${p.label} en commun, ${eur(l.reduce((n, i) => n + i.amount, 0))}`);
}
async function saveRec(r, from) {
  const id = r.id || newId('c'), old = S.rec.find(x => x.id === id), start = from || r.from;
  let steps = [...(old?.steps || [])];
  if (!old) steps = [{ from: r.from, amount: r.amount }];
  else if (L.stepAmount(old, start) !== r.amount) steps = [...steps.filter(s => s.from !== start), { from: start, amount: r.amount }].sort((x, y) => (x.from < y.from ? -1 : 1));
  if (old && start < old.from) r.from = start;
  const doc = { label: r.label, cat: r.cat, payer: r.payer, split: r.split, day: r.day, from: r.from, to: r.to || '', every: r.every || 1, project: r.project || '', steps };
  if (r.split === 'amt') { doc.split = 'pct'; doc.pctA = Math.round(r.shareA / r.amount * 1000) / 10; } else if (r.split === 'pct') doc.pctA = r.pctA;
  if (await write('set', 'recurring/' + id, doc)) { if (!old) vider(); toast(old ? 'Charge fixe modifiée' : `${r.label} reviendra tout seul`, () => (old ? write('set', 'recurring/' + id, body(old)) : write('delete', 'recurring/' + id))); }
}
async function saveCat(d, name, budget) {
  const net = s => L.plain(s).toLowerCase().trim(), meme = categories().find(c => c.id !== d.id && net(c.name) === net(name));
  if (meme) return fail(`« ${meme.name} » existe déjà${meme.off ? ', dans les masquées' : ''}.`, $('f-label'));
  const id = d.id || newId('x'), old = S.cat.find(c => c.id === id), mots = [...new Set($('f-mots').value.split(/[,;\n]/).map(s => s.trim()).filter(Boolean))].slice(0, 40), h = +pick('hue');
  const doc = { name, emoji: $('f-ap').textContent, hue: Number.isFinite(d.hue) ? (h === proche(d.hue) ? d.hue : h) : null, budget: budget > 0 ? budget : 0, mots, off: !!$('f-off')?.checked, at: old?.at || Date.now() }, neuf = !d.id || mots.some(m => !d.mots.includes(m)) || name !== d.name;
  if (!await write('set', 'categories/' + id, doc)) return;
  const r = S.retour; S.retour = null;
  if (r) { reprendre(r, id); return toast(`${name} est créée`); }
  closeSheet();
  const defaire = () => (old ? write('set', 'categories/' + id, body(old)) : write('delete', 'categories/' + id)), l = neuf && !doc.off ? S.exp.filter(e => e.type === 'depense' && !e.deleted && L.cat(e.cat).id !== id && L.motCat(e.label) === id) : [];
  if (!l.length) return toast(d.id ? 'Catégorie enregistrée' : `${name} est créée`, defaire);
  sheet('oui', { titre: `${pl(l.length, 'dépense')} à ranger ?`, text: `${[...new Set(l.map(e => e.label))].slice(0, 4).join(', ')}${l.length > 4 ? '…' : ''} : ${l.length > 1 ? 'ces dépenses ressemblent' : 'cette dépense ressemble'} à « ${name} ». Tu veux ${l.length > 1 ? 'les' : 'la'} ranger dedans ?`, ok: 'Ranger', non: 'Laisser', f: () => deplacer(l, { cat: id }, n => `${pl(n, 'dépense rangée', 'dépenses rangées')} dans ${name}`) });
}

const catDraft = c => ({ id: c.id, base: c.base, name: c.name, emoji: c.emoji, hue: c.hue, budget: c.budget, mots: c.mots, off: c.off });
const startDraft = id => { const e = S.exp.find(x => x.type === 'solde' && !x.deleted && espOf(x) === id); return e ? { ...e, project: id } : { amount: 0, payer: S.me, date: today(), project: id }; };
const payDraft = id => { const r = L.settlements(list(), S.proj).find(x => x.project === id); return { amount: r?.amount || 0, payer: r?.payer || S.me, date: today(), project: id }; };
Object.assign(ACT, {
  close: () => { const r = S.draft?.kind === 'cat' && S.retour; S.retour = null; if (r) reprendre(r); else closeSheet(); },
  'new-pay': () => sheet('pay', payDraft(espNow() ?? L.settlements(list(), S.proj).sort((x, y) => y.amount - x.amount)[0]?.project ?? '')),
  'new-rec': () => sheet('rec', { label: '', amount: 0, day: 1, from: L.ymOf(today()), every: 1, payer: S.me, split: 'pct', pctA: pctDef(), cat: 'logement', project: espFor('logement') }),
  settle: () => { const due = L.settlements(list(), S.proj); if (espNow() === null && due.length > 1) return sheet('regler', { due }); sheet('pay', payDraft(espNow() ?? due[0]?.project ?? '')); },
  recap: () => copier(recapText(), 'Message copié, colle-le où tu veux'),
  start: b => { const e = S.exp.find(x => x.type === 'solde' && !x.deleted); sheet('start', startDraft(b.dataset.id ?? (e ? espOf(e) : ''))); },
  edit: b => { const e = list().find(x => x.id === b.dataset.id); if (e) sheet({ solde: 'start', remboursement: 'pay' }[e.type] || 'exp', { ...e }); },
  del: async () => { const e = S.draft.d, was = S.exp.find(x => x.id === e.id); closeSheet(); if (await dropExp(e)) toast('Supprimé', () => (was ? write('set', 'expenses/' + e.id, body(was)) : write('delete', 'expenses/' + e.id))); },
  'edit-rec': b => { const r = S.rec.find(x => x.id === b.dataset.id); if (r) sheet('rec', { ...r, amount: montantRec(r) }); },
  'rec-stop': async () => { const r = S.rec.find(x => x.id === S.draft.d.id), off = arretee(r); closeSheet(); if (await write('update', 'recurring/' + r.id, { to: off ? '' : L.addMonths(L.ymOf(today()), -1) })) toast(off ? 'Charge fixe reprise' : 'Arrêtée dès ce mois-ci', () => write('update', 'recurring/' + r.id, { to: r.to || '' })); },
  'rec-del': async () => { const r = S.rec.find(x => x.id === S.draft.d.id); closeSheet(); if (await write('delete', 'recurring/' + r.id)) toast('Charge fixe supprimée', () => write('set', 'recurring/' + r.id, body(r))); },
  // Depuis une fiche, on revient à la fiche une fois la catégorie créée
  'cat-new': () => { S.retour = $('dlg').open ? brouillon() : null; sheet('cat', { name: '', emoji: '🏷️', hue: teinteLibre(), budget: 0, mots: [] }); },
  'edit-cat': b => sheet('cat', catDraft(L.cat(b.dataset.id))),
  'cat-del': async () => { const c = S.cat.find(x => x.id === S.draft.d.id), n = list().filter(e => e.type === 'depense' && e.cat === c.id).length; closeSheet(); if (await write('delete', 'categories/' + c.id)) toast(n ? `Supprimée, ${pl(n, 'dépense passe', 'dépenses passent')} dans Autre` : 'Catégorie supprimée', () => write('set', 'categories/' + c.id, body(c))); },
  'lot-perso': () => trierLot('perso'),
  'tx-achat': () => { const i = S.tx; sheet('exp', { label: '', amount: i.amount, date: i.date, payer: S.me, split: 'pct', pctA: pctDef(), cat: 'autre', project: espFor('autre') }, i); },
  'tx-perso': () => { const i = S.tx; closeSheet(); trier([[i, { ...proposal(i), do: 'perso' }]], `${i.show || i.label} : perso`); },
  proj: b => { const p = S.proj.find(x => x.id === b.dataset.id); sheet('proj', p ? { ...p, emoji: espEmo(p.id) } : b.dataset.id === '' ? { main: true, name: espName('') } : { name: '', emoji: '📦', budget: 0 }); },
  'proj-del': async () => { const p = S.proj.find(x => x.id === S.draft.d.id); closeSheet(); if (await write('delete', 'projects/' + p.id)) toast(`Espace supprimé, ses lignes passent dans ${espName('')}`, () => write('set', 'projects/' + p.id, body(p))); },
  invite: async () => { if (!S.lien || Base.moi.binome) try { S.lien = location.origin + '/#invite=' + await Base.inviter(); } catch { return toast('Il faut du réseau pour créer le lien.'); } sheet('lien', { lien: S.lien }); },
  'lien-copie': () => navigator.clipboard.writeText(S.lien).then(() => toast('Lien copié'), () => { $('f-text').focus(); $('f-text').select(); }),
  'mot-copie': () => navigator.clipboard.writeText($('f-text').value).then(() => { closeSheet(); toast('Message copié'); }, () => { $('f-text').focus(); $('f-text').select(); }),
  'mot-envoi': () => navigator.share({ text: $('f-text').value }).then(closeSheet, () => {}),
  'lien-envoi': () => navigator.share({ text: `Rejoins-moi sur nos comptes à deux : ${S.lien}` }).catch(() => {}),
});

$('f').onsubmit = ev => { ev.preventDefault(); submit(); };
$('f').oninput = ev => {
  const t = ev.target, { kind, d } = S.draft, symbole = e => { $('f-ap').textContent = e; };
  if (t.id === 'f-pct' && $('f-exact')) $('f-exact').value = '';
  if (t.id === 'f-proj') {
    // Chaque espace a son solde : le montant proposé suit, sauf si tu en as tapé un autre
    if (kind === 'start' || kind === 'pay' && !d.id && !S.tx && (L.toCents($('f-amount').value) || 0) === d.amount) { sheet(kind, kind === 'start' ? startDraft(t.value) : payDraft(t.value)); $('f-proj').focus(); return; }
    S.draft.choisi = true;
  }
  if (t.name === 'cats') S.draft.choisi = true;
  if (t.name === 'cat') {
    paint($('f-catn'), icone(t.value) + `<b>${esc(L.cat(t.value).name)}</b>`); $('f-cats').open = false;
    // Tant que tu n'as rien choisi toi-même, l'espace suit la catégorie
    if ($('f-proj') && !d.id && kind !== 'ranger' && !S.draft.choisi) $('f-proj').value = espFor(t.value);
  }
  if (t.name === 'emo') { S.draft.emo = true; symbole(t.value); $('f-emo').value = ''; }
  if (t.id === 'f-emo') { const e = emojiTape(); if (e) { S.draft.emo = true; symbole(e); const c = $('f').querySelector('[name=emo]:checked'); if (c) c.checked = false; } }
  if (t.name === 'hue') $('f-ap').style.setProperty('--h', t.value);
  // Une nouvelle catégorie ou un nouvel espace prend un symbole d'après son nom
  if (t.id === 'f-label' && $('f-ap') && !d.id && !S.draft.emo) { const e = deviner(t.value) || d.emoji; symbole(e); for (const c of $('f').querySelectorAll('[name=emo]')) c.checked = c.value === e; }
  if (t.id === 'f-label' && kind === 'proj' && !d.id && !d.main && !S.draft.choisi) { const g = L.guessCat(t.value); for (const c of $('f').querySelectorAll('[name=cats]')) c.checked = c.value === g || g === 'logement' && c.value === 'factures'; }
  live();
};
$('dlg').onclose = () => { if ($('dlg').open) return; S.draft = null; S.tx = null; S.retour = null; poser(); draw(); };
