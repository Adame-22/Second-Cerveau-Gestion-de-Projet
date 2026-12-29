// Bilan : combien, par rapport à d'habitude, dans quoi, payé par qui. Un mois ou une année, pour tout ou pour un espace.
'use strict';

function vBilan() {
  const tout = list(), all = scoped(tout), ici = espNow(), cats = categories(), now = L.ymOf(today()), ym = S.month || (S.month = now), an = ym.slice(0, 4), debut = L.debut(all) || now;
  const m = S.an ? L.stats(all, an + '-01', an + '-12') : L.stats(all, ym), u = S.an ? null : L.usual(all, ym, today()), vide = !m.total;

  // ---- le montant, et ce qu'il veut dire ----
  $('mname').textContent = S.an ? an : monthName(ym);
  for (const b of document.querySelectorAll('#b-tete [data-do=duree]')) b.setAttribute('aria-pressed', (b.dataset.v === 'an') === S.an);
  $('mprev').disabled = S.an ? an <= debut.slice(0, 4) : ym <= debut; $('mnext').disabled = S.an ? an >= now.slice(0, 4) : ym >= now;
  $('mprev').setAttribute('aria-label', S.an ? 'Année précédente' : 'Mois précédent'); $('mnext').setAttribute('aria-label', S.an ? 'Année suivante' : 'Mois suivant');
  const d = u ? Math.round((m.total - u.total) / 100) * 100 : 0, m1 = an + '-01' > debut ? an + '-01' : debut, m2 = an + '-12' < now ? an + '-12' : now;
  const duree = (+m2.slice(0, 4) - +m1.slice(0, 4)) * 12 + +m2.slice(5) - +m1.slice(5) + 1;
  const mot = S.an ? (duree > 1 ? `${eur0(m.total / duree)} par mois en moyenne` : '')
    : !u ? '' : Math.abs(d) < Math.max(2000, u.total * .05) ? `Comme d'habitude${u.encours ? ' à cette date' : ''}` : `${eur0(Math.abs(d))} de ${d > 0 ? 'plus' : 'moins'} que d'habitude${u.encours ? ' à cette date' : ''}`;
  paint($('b-somme'), `<p class="somme"><b>${eur0(m.total)}</b> dépensés à deux${ici === null ? '' : ', ' + esc(espName(ici))}</p>${mot ? `<p class="mot">${esc(mot)}</p>` : ''}${frise(all, S.an ? '' : ym, S.an ? { fin: an + '-12' } : {})}`);

  // ---- dans quoi ----
  const budget = c => (S.an || ici !== null ? 0 : c.budget), rows = cats.filter(c => m.cats[c.id] || budget(c) && !c.off).map(c => ({ c, t: m.cats[c.id]?.total || 0, n: m.cats[c.id]?.count || 0, b: budget(c), h: u?.cats[c.id] || 0 })).sort((x, y) => y.t - x.t);
  const max = Math.max(1, ...rows.map(r => Math.max(r.t, r.b))), plus = S.ouvert.has('cats'), coupe = rows.length > 8 && !plus ? 6 : rows.length;
  const note = ({ t, n, b, h }) => {
    if (b) return t > b ? `<small class="trop">Budget dépassé de ${eur0(t - b)}</small>` : `<small>Reste ${eur0(b - t)} sur ${eur0(b)}</small>`;
    const e = t - h; return `<small>${h && Math.abs(e) >= 2000 && Math.abs(e) >= h * .25 ? `${eur0(Math.abs(e))} de ${e > 0 ? 'plus' : 'moins'} que d'habitude` : pl(n, 'dépense')}</small>`;
  };
  paint($('b-cats'), '<h3>Par catégorie</h3>' + (vide && !rows.length ? '<p class="empty">Aucune dépense sur cette période.</p>' : rows.slice(0, coupe).map(r => `<button type="button" class="cat"${teinte(r.c.id)} data-do="voir" data-cat="${esc(r.c.id)}"><span class="ic">${esc(r.c.emoji)}</span><span class="n">${esc(r.c.name)}</span><span class="v">${eur0(r.t)}</span><span class="jauge">${r.t ? `<i style="width:${(r.t / max * 100).toFixed(1)}%"></i>` : ''}${r.b ? `<u style="left:${(r.b / max * 100).toFixed(1)}%"></u>` : ''}</span>${note(r)}</button>`).join('')
    + (rows.length > 8 ? `<button type="button" class="ghost large" data-do="plier" data-k="cats">${plus ? 'Voir moins' : `Voir les ${rows.length - coupe} autres`}</button>` : '')) + (rows.some(r => r.b) ? '<p class="leg"><u></u>votre budget</p>' : '') + '<a class="lien" href="#categories">Créer ou modifier des catégories</a>');

  // ---- payé par qui ----
  const deux = [S.me, you()], mx = Math.max(1, ...deux.flatMap(p => [m.paid[p], m.share[p]])), avance = m.paid[S.me] - m.share[S.me], qui = avance > 0 ? S.me : you();
  $('b-qui').hidden = vide;
  paint($('b-qui'), `<h3>Qui a payé</h3>${deux.map(p => `<div class="duo2 ${p}"><span class="n">${esc(maj(who(p)))}</span><span class="v">${eur0(m.paid[p])}</span><span class="jauge">${m.paid[p] ? `<i style="width:${(m.paid[p] / mx * 100).toFixed(1)}%"></i>` : ''}<u style="left:${(m.share[p] / mx * 100).toFixed(1)}%"></u></span></div>`).join('')}
    <p class="leg"><u></u>la part de chacun</p><p>${Math.abs(avance) < 100 ? 'Chacun a payé sa part.' : `${qui === S.me ? 'Tu as' : esc(prenom(qui)) + ' a'} avancé ${eur0(Math.abs(avance))} de plus que ${qui === S.me ? 'ta' : 'sa'} part.`}</p>`);

  // ---- où ----
  const ligneEsp = ({ id, n }) => {
    const p = S.proj.find(x => x.id === id) || {}, dansEsp = tout.filter(e => e.type === 'depense' && espOf(e) === id), total = dansEsp.reduce((t, e) => t + e.amount, 0), x = S.an ? L.stats(dansEsp, an + '-01', an + '-12') : L.stats(dansEsp, ym);
    return `<button type="button" class="row" data-do="esp" data-id="${esc(id)}"><span class="ic">${espEmo(id)}</span><span><span class="l">${esc(espName(id))}</span><small>${p.closed ? 'Terminé, ' : ''}${says(mine(n))}</small>${p.budget ? jaugeEsp(total, p.budget) : ''}</span><span class="r">${p.budget ? `${eur0(total)}<small>sur ${eur0(p.budget)}</small>` : x.total ? `${eur0(x.total)}<small>${S.an ? 'en ' + an : 'ce mois'}</small>` : `<small>rien ${S.an ? 'en ' + an : 'ce mois'}</small>`}</span></button>`;
  };
  $('b-esp').hidden = ici !== null && !S.proj.some(p => p.id === ici);
  if (ici === null) paint($('b-esp'), `<div class="hrow"><h3>Par espace</h3><button type="button" class="ghost" data-do="proj">Nouvel espace</button></div>${S.proj.length ? L.balances(tout, S.proj).filter(x => { const p = S.proj.find(q => q.id === x.id); return !p?.closed || x.n; }).map(ligneEsp).join('') : '<p class="empty">Appart, voyages, bébé : chaque espace a son solde, ses remboursements et, si tu veux, son budget.</p>'}`);
  else {
    const p = S.proj.find(x => x.id === ici) || {}, total = all.reduce((t, e) => t + (e.type === 'depense' ? e.amount : 0), 0), n = mine(L.balance(all));
    paint($('b-esp'), `<div class="hrow"><h3>Depuis le début</h3><button type="button" class="ghost" data-do="proj" data-id="${esc(ici)}">Modifier l'espace</button></div><p class="somme petit"><b>${eur0(total)}</b> ${p.budget ? 'sur ' + eur0(p.budget) : 'dépensés'}</p>${p.budget ? jaugeEsp(total, p.budget) : ''}<p>${p.budget ? (total > p.budget ? `Budget dépassé de ${eur0(total - p.budget)}. ` : `Reste ${eur0(p.budget - total)}. `) : ''}${maj(n === 0 ? 'vous êtes quittes' : says(n))}.</p>`);
  }

  // ---- en tableau ----
  const fin = S.an ? m2 : ym, lignes = Array.from({ length: 12 }, (_, k) => L.stats(all, L.addMonths(fin, -k))).filter(x => x.de >= debut && (!S.an || x.de >= an + '-01'));
  paint($('b-tab'), `<details><summary>Mois par mois, en tableau<i class="ch">${CHEVRON.b}</i></summary><table><thead><tr><th>Mois</th><th>${esc(prenom('a'))}</th><th>${esc(prenom('b'))}</th><th>Total</th></tr></thead><tbody>${lignes.map(x => `<tr><td>${esc(monthName(x.de))}</td><td>${eur0(x.paid.a)}</td><td>${eur0(x.paid.b)}</td><td>${eur0(x.total)}</td></tr>`).join('')}</tbody></table></details>`);
}
const jaugeEsp = (total, budget) => `<span class="jauge esp1">${total > 0 ? `<i class="${total > budget ? 'trop' : ''}" style="width:${Math.min(100, total / budget * 100).toFixed(1)}%"></i>` : ''}</span>`;

Object.assign(ACT, {
  duree: b => { S.an = b.dataset.v === 'an'; draw(); },
  month: b => { S.month = L.addMonths(S.month || L.ymOf(today()), +b.dataset.n * (S.an ? 12 : 1)); const now = L.ymOf(today()); if (S.month > now) S.month = now; draw(); },
  // Une colonne de la frise : dans le bilan elle change de mois, dans les dépenses elle filtre
  mois: b => { const ym = b.dataset.ym; if (S.view === 'depenses') S.fm = S.fm === ym ? '' : ym; else { S.month = ym; S.an = false; } draw(); },
  voir: b => { S.fc = b.dataset.cat; S.fm = S.an ? S.month.slice(0, 4) : S.month; S.fs = S.fp = ''; $('fs').value = ''; location.hash = '#depenses'; },
});
