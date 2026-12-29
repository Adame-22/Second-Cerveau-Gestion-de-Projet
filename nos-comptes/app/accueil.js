// Accueil : qui doit combien, ce qu'il reste à faire, les derniers achats.
'use strict';

// La couleur du haut dit à qui l'on doit : rose quand je dois, sapin quand on me doit. La barre du téléphone suit.
function couleur(c) {
  if (document.body.dataset.solde === c) return; document.body.dataset.solde = c;
  const vide = { light: '#ffffff', dark: '#101713' }, fond = { dois: '#ff9eb5', moi: '#0f6546' }[c];
  for (const m of document.querySelectorAll('meta[name=theme-color]')) m.content = fond || vide[m.media.includes('dark') ? 'dark' : 'light'];
}

// Quelqu'un n'a rien noté depuis deux semaines : le solde n'est sans doute pas complet
function silence(all, p) { const d = L.dernier(all, p); return d && L.addDays(d, 14) <= today() ? d : ''; }
// Avant de régler, ce qui peut encore changer le montant
function prudence() {
  const n = bankItems().length, all = list(), m = [n ? `${pl(n, 'achat')} encore à trier` : '', ...[S.me, you()].map(p => { const d = silence(all, p); return d && !(p === S.me && n) ? `rien de ${who(p)} depuis le ${jourCourt(d)}` : ''; })].filter(Boolean);
  return m.length ? `<p class="alerte">${esc(sansDouble(maj(m.join(', ')) + '.'))} Le montant peut changer.</p>` : '';
}

function vAccueil() {
  const el = $('hero');
  if (!ready() || !S.cfg) { couleur('zero'); return paint(el, '<div class="in"><p class="who">Vos comptes</p><p class="sum">…</p></div>'); }
  const all = list(), n = mine(L.balance(all)), par = L.balances(all, S.proj).filter(x => x.n), items = bankItems();
  couleur(n > 0 ? 'moi' : n ? 'dois' : 'zero');
  paint(el, `<div class="in"><p class="who">${esc(doit(n))}</p><p class="sum">${n ? grand(n) : 'Quittes'}</p>
    ${S.proj.length && par.length ? `<div class="espaces">${par.map(x => `<button type="button" data-do="ouvrir" data-id="${esc(x.id)}"><span>${esc(espName(x.id))}</span><b>${signed(mine(x.n))}</b></button>`).join('')}</div>` : ''}
    <button type="button" class="regler" data-do="${par.length ? 'settle' : 'new-pay'}">${par.length ? 'Régler' : 'Noter un remboursement'}</button></div>`);

  // Un seul réglage proposé à la fois, au début
  const pill = (t, act, skip) => `<button type="button" data-do="${act}">${t}</button><button type="button" class="sq" data-do="skip" data-k="${skip}" aria-label="Ne plus proposer">×</button>`;
  paint($('nudges'), S.me === 'a' && !Base.moi.binome && !S.cfg.noInv ? pill(`Inviter ${esc(prenom('b'))}`, 'invite', 'noInv')
    : S.got.proj && !S.proj.length && !S.cfg.noEsp ? pill('Créer des espaces : appart, voyages…', 'proj', 'noEsp')
    : !S.exp.some(e => (e.type === 'solde' || e.src === 'tricount') && !e.deleted) && !S.cfg.noStart ? pill('Reprendre votre solde Tricount', 'start', 'noStart')
    : !S.rec.length && !S.exp.some(e => !e.deleted && e.type === 'depense' && L.fixe(e)) && !S.cfg.noRec ? pill('Ajouter le loyer et les abonnements', 'new-rec', 'noRec') : '');

  const faire = [], carte = (act, nb, t, s) => `<button type="button" data-do="${act}"><b class="nb">${nb}</b><span>${esc(t)}<small>${esc(sansDouble(s))}</small></span>${CHEVRON.d}</button>`;
  if (items.length) { const x = apresTri(items, all); faire.push(carte('go" data-v="banque', items.length, 'À trier', 'Ensuite, ' + (!x ? 'vous serez quittes' : x > 0 ? `${prenom(you())} te devra ${eur0(x)}` : `tu devras ${eur0(-x)} à ${prenom(you())}`))); }
  const lui = silence(all, you()), moi = silence(all, S.me);
  if (lui) faire.push(carte('relancer', '!', `${prenom(you())}, rien depuis le ${jourCourt(lui)}`, 'Le solde n\'est pas complet'));
  if (moi && !S.banque && !items.length) faire.push(carte('go" data-v="banque', '!', `Toi, rien depuis le ${jourCourt(moi)}`, 'Ajoute ton relevé PDF'));
  paint($('faire'), faire.join(''));

  const vus = all.filter(e => e.src !== 'fixe').slice(0, 6); $('voirtout').hidden = !vus.length;
  paint($('recent'), vus.length ? vus.map(e => ligne(e, true)).join('') : '<p class="empty">Rien pour l\'instant. Le bouton + ajoute un premier achat.</p>');
}

Object.assign(ACT, {
  skip: b => write('update', 'config/couple', { [b.dataset.k]: true }),
  ouvrir: b => { S.fs = S.fm = S.fc = S.fp = ''; $('fs').value = ''; S.esp = b.dataset.id; location.hash = '#depenses'; },
  relancer: () => { const d = silence(list(), you()); if (d) sheet('mot', { text: sansDouble(`Coucou, il manque tes achats dans Nos comptes depuis le ${jourCourt(d)}.`) + ` Tu peux ${you() === 'b' ? 'ajouter ton relevé PDF dans l\'onglet Trier' : 'trier les tiens'} ? Merci !` }); },
});
