// Réglages : une page courte de liens, puis une page par sujet (catégories, charges fixes, espaces, vous deux).
'use strict';

const RYTHME = { 1: 'chaque mois', 2: 'tous les 2 mois', 3: 'chaque trimestre', 6: 'tous les 6 mois', 12: 'chaque année' };
const arretee = r => r.to && r.to < L.ymOf(today());
const montantRec = r => L.stepAmount(r, L.ymOf(today())) || r.steps?.[0]?.amount || 0;
const parMois = () => S.rec.filter(r => !arretee(r)).reduce((n, r) => n + montantRec(r) / (r.every || 1), 0);

function vReglages() {
  if (!S.cfg) return;
  const c = categories().filter(x => !x.off), vos = c.filter(x => !x.base).length, act = S.rec.filter(r => !arretee(r)), esp = ['', ...S.proj.filter(p => !p.closed).map(p => p.id)];
  const lien = (v, emo, t, sub) => `<a class="row" href="#${v}"><span class="ic">${emo}</span><span><span class="l">${t}</span><small>${esc(sub)}</small></span>${CHEVRON.d}</a>`;
  paint($('liens'), lien('categories', '🏷️', 'Catégories', vos ? `${c.length}, dont ${vos} à vous` : 'Créer les vôtres, fixer un budget')
    + lien('charges', '📌', 'Charges fixes', act.length ? `${act.length}, soit ${eur0(parMois())} par mois` : 'Loyer, internet, abonnements')
    + lien('espaces', '🧺', 'Espaces', S.proj.length ? esp.map(espName).join(', ') : 'Appart, voyages, bébé')
    + lien('couple', '👥', 'Vous deux', `${prenom(S.me)} et ${prenom(you())}, ${pctText(pctDef())}`));
  const st = S.exp.filter(e => e.type === 'solde' && !e.deleted);
  $('startt').textContent = st.length ? st.map(e => `${S.proj.length ? espName(espOf(e)) + ' : au' : 'Au'} ${DM.format(L.toDate(e.date))}, ${prenom(L.other(e.payer))} devait ${eur(e.amount)} à ${prenom(e.payer)}.`).join(' ') : 'Ce que vous vous deviez avant de commencer ici.';
  $('invrow').hidden = S.me !== 'a'; $('invt').textContent = Base.moi.binome ? `L'accès ${de(prenom('b'))}` : `Inviter ${prenom('b')}`; $('invb').textContent = Base.moi.binome ? 'Nouveau lien' : 'Créer le lien';
  $('invs').textContent = Base.moi.binome ? 'Mot de passe oublié ou téléphone perdu : un nouveau lien refait son accès et ferme les anciens appareils.' : 'Un lien personnel, à envoyer par message.';
}

function vCategories() {
  const n = {}; for (const e of list()) if (e.type === 'depense') { const id = L.cat(e.cat).id; n[id] = (n[id] || 0) + 1; }
  const l = categories(), rang = c => `<button type="button" class="row" data-do="edit-cat" data-id="${esc(c.id)}">${icone(c.id)}<span><span class="l">${esc(c.name)}</span><small>${esc([n[c.id] ? pl(n[c.id], 'dépense') : 'Pas encore utilisée', c.budget ? eur0(c.budget) + ' par mois' : '', c.mots.length ? 'reconnaît ' + c.mots.slice(0, 3).join(', ') + (c.mots.length > 3 ? '…' : '') : ''].filter(Boolean).join(', '))}</small></span>${CHEVRON.d}</button>`;
  const vos = l.filter(c => !c.base), base = l.filter(c => c.base && !c.off), off = l.filter(c => c.off);
  paint($('cats'), `<section class="bloc"><h3>Les vôtres</h3>${vos.length ? `<div>${vos.map(rang).join('')}</div>` : '<p class="empty">Sport, enfants, jardin : crée les catégories qui vous parlent. Elles apparaissent aussitôt sur l\'écran d\'ajout.</p>'}<button type="button" class="go large" data-do="cat-new">Créer une catégorie</button></section>
    <section class="bloc"><h3>Celles d'origine</h3><div>${base.map(rang).join('')}</div>${off.length ? `<details><summary>${pl(off.length, 'masquée')}<i class="ch">${CHEVRON.b}</i></summary>${off.map(rang).join('')}</details>` : ''}</section>`);
}

function vCharges() {
  const l = [...S.rec].sort((a, b) => !!arretee(a) - !!arretee(b) || (a.day || 1) - (b.day || 1) || montantRec(b) - montantRec(a)), act = l.filter(r => !arretee(r));
  $('rect').innerHTML = act.length ? `<b>${eur0(parMois())}</b> par mois` : '';
  paint($('recs'), l.length ? l.map(r => `<button type="button" class="row" data-do="edit-rec" data-id="${esc(r.id)}">${icone(r.cat)}<span><span class="l">${esc(r.label)}</span><small>${point(r.payer)}${esc([maj(who(r.payer)), arretee(r) ? 'arrêtée' : `le ${r.day === 1 ? '1er' : r.day}`, (r.every || 1) > 1 ? RYTHME[r.every] || `tous les ${r.every} mois` : '', r.split === 'a' || r.split === 'b' ? 'pour ' + who(r.split) : (r.pctA ?? 50) === pctDef() ? '' : pctText(r.pctA ?? 50), S.proj.length && r.project ? espName(espOf(r)) : ''].filter(Boolean).join(', '))}</small></span><span class="r">${eur(montantRec(r))}</span></button>`).join('')
    : '<p class="empty">Loyer, internet, abonnements : ajoute-les une fois, ils reviennent tout seuls chaque mois.</p>');
}

function vEspaces() {
  const tout = list(), b = L.balances(tout, S.proj).map(x => ({ ...x, p: S.proj.find(p => p.id === x.id) || {} })).sort((x, y) => !!x.p.closed - !!y.p.closed);
  paint($('esps'), b.map(({ id, n, p }) => { const t = tout.reduce((s, e) => s + (e.type === 'depense' && espOf(e) === id ? e.amount : 0), 0);
    return `<button type="button" class="row" data-do="proj" data-id="${esc(id)}"><span class="ic">${espEmo(id)}</span><span><span class="l">${esc(espName(id))}</span><small>${p.closed ? 'Terminé, ' + says(mine(n)) : maj(says(mine(n)))}</small>${p.cats?.length ? `<small>Reçoit ${esc(p.cats.map(c => L.cat(c).court).join(', '))}</small>` : ''}${p.budget ? jaugeEsp(t, p.budget) : ''}</span><span class="r">${eur0(t)}${p.budget ? `<small>sur ${eur0(p.budget)}</small>` : ''}</span></button>`; }).join(''));
}

const pctLabel = () => { const v = +$('pct').value; $('pctt').textContent = `Partage habituel : ${v} % pour toi, ${100 - v} % pour ${$('nb').value || prenom(you())}`; };
function vCouple() {
  if (!S.cfg || $('fcouple').contains(document.activeElement) || $('fcouple').dataset.dirty) return;
  $('na').value = prenom(S.me); $('nb').value = prenom(you()); $('pct').value = S.me === 'a' ? pctDef() : 100 - pctDef(); pctLabel();
}

function recapText() {
  const now = espNow(), all = scoped(list()), n = mine(L.balance(all)), m = L.stats(all, L.ymOf(today())), dit = x => (x > 0 ? 'tu me dois ' : 'je te dois ') + eur(Math.abs(x));
  const du = now === null ? L.balances(all, S.proj).filter(x => x.n) : [];
  return `Point sur nos comptes${now === null ? '' : ', ' + espName(now)} : ${dit(n)}.${du.length > 1 ? '\n' + du.map(x => `${espName(x.id)} : ${dit(mine(x.n))}`).join('\n') : ''}\nCe mois-ci, ${eur(m.total)} de dépenses à deux : ${eur(m.paid[S.me])} avancés par moi, ${eur(m.paid[you()])} par toi.`;
}

$('pct').oninput = $('nb').oninput = $('na').oninput = () => { $('fcouple').dataset.dirty = '1'; pctLabel(); };
$('fcouple').onsubmit = async ev => {
  ev.preventDefault(); const v = +$('pct').value, na = $('na').value.trim(), nb = $('nb').value.trim(); if (!na || !nb) return;
  if (await write('update', 'config/couple', { [S.me]: { name: na }, [you()]: { name: nb }, pctA: S.me === 'a' ? v : 100 - v })) { delete $('fcouple').dataset.dirty; toast('Enregistré'); }
};
$('init').onsubmit = ev => { ev.preventDefault(); const a = $('ia').value.trim(), b = $('ib').value.trim(); if (a && b) write('set', 'config/couple', { a: { name: a }, b: { name: b }, pctA: 50 }); };
$('csv').onclick = async () => {
  const f = new File([L.toCsv(list(), { a: prenom('a'), b: prenom('b') }, e => (S.proj.length ? espName(espOf(e)) : ''))], 'nos-comptes-' + today() + '.csv', { type: 'text/csv' });
  // Dans l'appli installée sur iPhone, un téléchargement classique ne marche pas : on passe par la feuille de partage
  if (navigator.standalone && navigator.canShare?.({ files: [f] })) return navigator.share({ files: [f] }).catch(() => {});
  const a = document.createElement('a'); a.href = URL.createObjectURL(f); a.download = f.name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1e4);
};
