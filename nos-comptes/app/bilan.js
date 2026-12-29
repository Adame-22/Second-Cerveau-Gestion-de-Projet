// Stats : combien, par rapport à d'habitude et pourquoi, dans quoi, chez qui, payé par qui. Un mois ou douze, à deux ou ma part.
'use strict';

let periode = { de: '', a: '' }; // celle qui est affichée : les liens vers les lignes en repartent
function vBilan() {
  const now = L.ymOf(today()), brut = list(), fini = L.complet(brut, today()), avance = L.payeesEnAvance(brut, fini), ici = espNow();
  const all = scoped(brut).map(e => (avance.has(e.id) ? { ...e, date: L.addMonths(L.ymOf(e.date), 1) + '-01' } : e)), debut = L.debut(all) || now;
  // « Ma part » : les mêmes lignes, au montant de ce qu'elles me coûtent
  const cout = !S.part ? all : all.filter(e => e.type === 'depense').map(e => ({ ...e, amount: S.me === 'a' ? L.shareA(e) : e.amount - L.shareA(e) })).filter(e => e.amount);
  const muet = [you(), S.me].find(p => { const d = L.dernier(brut, p); return d && L.addDays(d, 14) <= today(); }), encours = !muet;
  const depart = encours || fini < debut ? now : fini, ym = S.month || depart, bout = S.fin || (fini < debut ? now : fini), de = S.an ? L.addMonths(bout, -11) : ym, a = S.an ? bout : ym;
  periode = { de, a };
  const m = L.stats(cout, de, a), vrai = L.stats(all, de, a), trou = a > fini && !(a === now && encours), u = S.an || trou ? null : L.usual(cout, ym, today()), n = S.an ? L.stats(cout, de, a).total && Math.max(1, mois12(de > debut ? de : debut, a)) : 1;

  for (const b of document.querySelectorAll('#v-bilan [data-do=duree]')) b.setAttribute('aria-pressed', (b.dataset.v === 'an') === S.an);
  for (const b of document.querySelectorAll('#v-bilan [data-do=vue]')) b.setAttribute('aria-pressed', (b.dataset.v === 'part') === S.part);
  const long = x => maj(MONTH.format(L.toDate(x + '-01'))) + ' ' + x.slice(0, 4);
  $('mname').textContent = S.an ? `${long(de)} à ${long(a).toLowerCase()}` : long(ym);
  $('mprev').disabled = de <= debut; $('mnext').disabled = S.an ? a >= (fini < debut ? now : fini) : ym >= now;
  $('mprev').setAttribute('aria-label', S.an ? 'Douze mois plus tôt' : 'Mois précédent'); $('mnext').setAttribute('aria-label', S.an ? 'Douze mois plus tard' : 'Mois suivant');

  // ---- le montant, et ce qu'il veut dire ----
  const lignes = categories().map(c => ({ c, t: m.cats[c.id]?.total || 0, h: u?.cats[c.id] || 0, b: S.an || S.part || ici !== null || c.off ? 0 : c.budget })).filter(r => r.t || r.b || r.h >= 1000).sort((x, y) => y.t - x.t);
  const d = u ? m.total - u.total : 0, date = u?.encours ? ' à cette date' : '', cause = lignes.filter(r => (r.t - r.h) * d > 0).sort((x, y) => Math.abs(y.t - y.h) - Math.abs(x.t - x.h))[0];
  const phrase = S.an ? (n > 1 ? `${eur0(m.total / n)} par mois en moyenne` : '') : trou ? (muet ? sansDouble(`Incomplet : rien de ${who(muet)} depuis le ${jourCourt(L.dernier(brut, muet))}.`) : 'Il manque peut-être des achats.')
    : !u ? '' : Math.abs(d) < Math.max(2000, u.total * .05) ? 'Comme d\'habitude' + date : `${eur0(Math.abs(d))} de ${d > 0 ? 'plus' : 'moins'} que d'habitude${date}${cause ? `, surtout ${cause.c.name.toLowerCase()} (${signed0(cause.t - cause.h)})` : ''}`;
  const reste = S.an || ici !== null ? 0 : bankItems().map(i => [i, proposal(i)]).filter(([i, p]) => p.do === 'share' && L.ymOf(i.date) === ym).reduce((t, [i, p]) => { const x = L.shareA({ ...p, amount: i.amount, payer: S.me }); return t + (!S.part ? i.amount : S.me === 'a' ? x : i.amount - x); }, 0);
  const dep = brut.filter(e => avance.has(e.id)), decale = dep.find(e => [L.ymOf(e.date), L.addMonths(L.ymOf(e.date), 1)].includes(ym));
  paint($('b-somme'), `<p class="somme">${eur0(m.total)}</p>${phrase ? `<p class="mot">${esc(phrase)}</p>` : ''}${reste ? `<p class="sub">Encore ${eur0(reste)} à trier ce mois-ci.</p>` : ''}${decale && !S.an ? `<p class="sub">Charges payées le ${esc(jourCourt(decale.date))} comptées en ${esc(MONTH.format(L.toDate(L.addMonths(L.ymOf(decale.date), 1) + '-01')))}.</p>` : ''}${colonnes(cout, de, a, fini, encours)}`);

  // ---- quatre chiffres ----
  const dans = cout.filter(e => e.type === 'depense' && L.ymOf(e.date) >= de && L.ymOf(e.date) <= a), fixes = dans.filter(L.fixe).reduce((t, e) => t + e.amount, 0), libre = m.total - fixes, jours = S.an ? n * 30.4 : ym === now ? +today().slice(8) : L.lastDay(ym);
  const crs = all.filter(e => e.type === 'depense' && L.cat(e.cat).id === 'courses' && L.ymOf(e.date) >= de && L.ymOf(e.date) <= a), nd = Math.max(1, n);
  const kpi = [['Charges fixes', eur0(fixes / nd), S.an ? 'par mois' : m.total ? `${Math.round(fixes / m.total * 100)} % du mois` : ''], ['Le reste', eur0(libre / nd), S.an ? 'par mois' : 'achats de tous les jours'], ['Par jour', eur0(libre / jours), 'hors charges fixes'], ['Panier moyen', eur0(crs.length ? crs.reduce((t, e) => t + e.amount, 0) / crs.length : 0), pl(crs.length, 'passage') + ' en courses']];
  $('b-kpi').hidden = !m.total; paint($('b-kpi'), kpi.map(([t, v, s]) => `<div><span>${t}</span><b>${v}</b><small>${s}</small></div>`).join(''));

  // ---- où ça part ----
  const max = Math.max(1, ...lignes.map(r => Math.max(r.t, r.h))), plus = S.ouvert.has('cats'), coupe = lignes.length > 8 && !plus ? 6 : lignes.length;
  const ligneCat = ({ c, t, h, b }) => { const e = t - h, fort = u && Math.abs(e) >= 1500 && Math.abs(e) >= h * .15;
    return `<button type="button" class="cat" data-do="voir" data-cat="${esc(c.id)}"${teinte(c.id)}><span class="e">${esc(c.emoji)}</span><span class="n">${esc(c.name)}</span><span class="v">${fort ? `<small class="${e > 0 ? 'haut' : 'bas'}">${signed0(e)}</small>` : ''}${eur0(t)}</span><span class="jauge">${t ? `<i style="width:${(t / max * 100).toFixed(1)}%"></i>` : ''}${h ? `<u style="left:${Math.min(99, h / max * 100).toFixed(1)}%"></u>` : ''}</span>${b ? `<small class="b${t > b ? ' trop' : ''}">${t > b ? `Budget dépassé de ${eur0(t - b)}` : `Reste ${eur0(b - t)} sur ${eur0(b)}`}</small>` : ''}</button>`; };
  paint($('b-cats'), `<div class="hrow"><h2>Où ça part</h2>${u ? '<span class="leg"><u></u>d\'habitude</span>' : ''}</div>${lignes.length ? lignes.slice(0, coupe).map(ligneCat).join('') : '<p class="empty">Aucune dépense sur cette période.</p>'}${lignes.length > 8 ? `<button type="button" class="ghost large" data-do="plier" data-k="cats">${plus ? 'Voir moins' : `Voir les ${lignes.length - coupe} autres`}</button>` : ''}<a class="lien" href="#categories">Catégories et budgets</a>`);

  // ---- chez qui ----
  const top = L.chezQui(dans).slice(0, 5); $('b-chez').hidden = !top.length;
  paint($('b-chez'), `<h2>Chez qui</h2>${top.map(x => `<button type="button" class="row" data-do="chez" data-nom="${esc(x.nom)}">${icone(x.cat)}<span><span class="l">${esc(x.nom)}</span><small>${x.n > 1 ? `${x.n} fois, ${eur0(x.total / x.n)} en moyenne` : '1 fois'}</small></span><span class="r">${eur0(x.total)}</span></button>`).join('')}`);

  // ---- qui a payé ----
  const av = vrai.paid[S.me] - vrai.share[S.me], moi = vrai.total ? vrai.paid[S.me] / vrai.total * 100 : 0; $('b-qui').hidden = !vrai.total;
  paint($('b-qui'), `<h2>Qui a payé</h2>${trou ? '<p class="sub">Pas de comparaison tant que le mois est incomplet.</p>' : `<div class="hrow"><b>Toi ${eur0(vrai.paid[S.me])}</b><b>${esc(prenom(you()))} ${eur0(vrai.paid[you()])}</b></div><div class="part2"><i class="${S.me}" style="width:${moi.toFixed(1)}%"></i><i class="${you()}" style="width:${(100 - moi).toFixed(1)}%"></i></div><p>${Math.abs(av) < 100 ? 'Chacun a payé sa part.' : av > 0 ? `Tu as avancé <b>${eur0(av)}</b> pour ${esc(prenom(you()))}.` : `${esc(prenom(you()))} a avancé <b>${eur0(-av)}</b> pour toi.`}</p>`}`);

  // ---- un seul espace : son budget et son solde ----
  $('b-esp').hidden = ici === null;
  if (ici !== null) {
    const p = S.proj.find(x => x.id === ici), total = all.reduce((t, e) => t + (e.type === 'depense' ? e.amount : 0), 0), s = mine(L.balance(all));
    paint($('b-esp'), `<div class="hrow"><h2>Depuis le début</h2><button type="button" class="ghost" data-do="proj" data-id="${esc(ici)}">Modifier</button></div><p><b class="tot">${eur0(total)}</b>${p?.budget ? ` sur ${eur0(p.budget)}` : ''}, ${s === 0 ? 'vous êtes quittes' : says(s)}</p>${p?.budget ? jaugeEsp(total, p.budget) : ''}`);
  }

  // ---- en tableau ----
  const t12 = Array.from({ length: 12 }, (_, k) => L.stats(all, L.addMonths(S.an ? a : now, -k))).filter(x => x.de >= debut);
  paint($('b-tab'), `<details><summary>Mois par mois<i class="ch">${CHEVRON.b}</i></summary><table><thead><tr><th>Mois</th><th>${esc(prenom('a'))}</th><th>${esc(prenom('b'))}</th><th>Total</th></tr></thead><tbody>${t12.map(x => `<tr><td>${esc(monthName(x.de))}</td><td>${eur0(x.paid.a)}</td><td>${eur0(x.paid.b)}</td><td>${eur0(x.total)}</td></tr>`).join('')}</tbody></table></details>`);
}
const mois12 = (de, a) => (+a.slice(0, 4) - +de.slice(0, 4)) * 12 + +a.slice(5) - +de.slice(5) + 1;
const jaugeEsp = (total, budget) => `<span class="jauge esp1">${total > 0 ? `<i class="${total > budget ? 'trop' : ''}" style="width:${Math.min(100, total / budget * 100).toFixed(1)}%"></i>` : ''}</span>`;

// Douze mois : les achats au-dessus, les charges fixes en dessous. Les mois incomplets sont hachurés.
function colonnes(l, de, a, fini, encours) {
  const now = L.ymOf(today()), fin = S.an ? a : a >= L.addMonths(now, -11) ? now : L.addMonths(a, 6), f = l.filter(L.fixe);
  const mois = Array.from({ length: 12 }, (_, k) => { const x = L.addMonths(fin, k - 11), t = L.stats(l, x).total, c = L.stats(f, x).total; return { x, t, c, trou: t && x > fini && !(x === now && encours) }; }), max = Math.max(1, ...mois.map(m => m.t));
  return `<div class="cols12" role="group" aria-label="Douze mois">${mois.map(m => { const dit = esc(`${monthName(m.x)} : ${eur0(m.t)}${m.trou ? ', incomplet' : ''}`);
    return `<button type="button" data-do="mois" data-ym="${m.x}" aria-pressed="${m.x >= de && m.x <= a}" aria-label="${dit}" title="${dit}"${m.trou ? ' class="trou"' : ''}><span class="k"><i style="height:${((m.t - m.c) / max * 100).toFixed(1)}%"></i><i style="height:${(m.c / max * 100).toFixed(1)}%"></i></span>${esc(maj(SM.format(L.toDate(m.x + '-01')))[0])}</button>`; }).join('')}</div>
  <p class="leg12"><span><i></i>Achats</span><span><i class="c"></i>Charges fixes</span>${mois.some(m => m.trou) ? '<span><i class="t"></i>Incomplet</span>' : ''}</p>`;
}

const versLignes = (fs, fc) => { S.fs = fs; S.fc = fc; S.fp = ''; S.fm = S.an ? '' : periode.a; $('fs').value = fs; location.hash = '#depenses'; };
Object.assign(ACT, {
  duree: b => { S.an = b.dataset.v === 'an'; draw(); },
  vue: b => { S.part = b.dataset.v === 'part'; draw(); },
  month: b => { const n = +b.dataset.n, now = L.ymOf(today()); if (S.an) { const x = L.addMonths(periode.a, n * 12), max = L.complet(list(), today()); S.fin = x > max ? null : x; } else { const x = L.addMonths(periode.a, n); S.month = x > now ? now : x; } draw(); },
  // Une colonne : dans les stats elle change de mois, dans les lignes elle filtre
  mois: b => { const ym = b.dataset.ym; if (S.view === 'depenses') S.fm = S.fm === ym ? '' : ym; else { S.month = ym; S.an = false; } draw(); },
  voir: b => versLignes('', b.dataset.cat),
  chez: b => versLignes(b.dataset.nom, ''),
});
