// Toutes les dépenses : chercher, filtrer, ranger plusieurs lignes d'un coup.
'use strict';

const filtre = () => !!(S.fs.trim() || S.fm || S.fc || S.fp);
function trouvees(tout) {
  const f = L.plain(S.fs.trim()).toLowerCase(), num = f.replace(',', '.').replace(/[€\s]/g, '');
  return tout.filter(e => (!S.fm || e.date.startsWith(S.fm)) && (!S.fc || e.type === 'depense' && L.cat(e.cat).id === S.fc) && (!S.fp || e.payer === S.fp)
    && (!f || L.plain([e.label, e.type === 'depense' ? L.enseigne(e) : '', e.note, e.type === 'depense' ? L.cat(e.cat).name : e.type, S.proj.length ? espName(espOf(e)) : ''].join(' ')).toLowerCase().includes(f) || (/\d/.test(num) && (e.amount / 100).toFixed(2).includes(num))));
}

function vDepenses() {
  const tout = scoped(list()), mois = [...new Set(tout.map(e => L.ymOf(e.date)))], ans = [...new Set(mois.map(m => m.slice(0, 4)))];
  if (S.fm && !mois.some(m => m.startsWith(S.fm))) mois.push(S.fm);
  paint($('fm'), opt('', 'Mois', S.fm) + ans.map(a => `<optgroup label="${a}">${opt(a, 'Année ' + a, S.fm)}${mois.filter(m => m.startsWith(a) && m.length === 7).map(m => opt(m, monthName(m), S.fm)).join('')}</optgroup>`).join(''));
  paint($('fc'), opt('', 'Catégorie', S.fc) + categories().filter(c => !c.off || c.id === S.fc || tout.some(e => e.cat === c.id)).map(c => opt(c.id, c.emoji + ' ' + c.name, S.fc)).join(''));
  paint($('fp'), opt('', 'Payé par', S.fp) + opt(S.me, 'Toi', S.fp) + opt(you(), prenom(you()), S.fp));
  for (const k of ['fm', 'fc', 'fp']) { $(k).value = S[k]; $(k).classList.toggle('on', !!S[k]); }

  const rows = trouvees(tout), dep = rows.filter(e => e.type === 'depense'), actif = filtre();
  // Un seul espace ouvert : son solde, et de quoi le régler
  const ici = espNow(), du = ici === null ? 0 : mine(L.balance(tout));
  paint($('fesp'), ici === null ? '' : `<p>${esc(doit(du))}${du ? ` <b>${eur(Math.abs(du))}</b>` : ''}</p>${du ? '<button type="button" class="ghost" data-do="settle">Régler</button>' : ''}`); $('fesp').hidden = ici === null;
  let haut = '';
  if (S.fc && !S.fs) haut += frise(tout.filter(e => e.type === 'depense' && L.cat(e.cat).id === S.fc), S.fm.length === 7 ? S.fm : '', { teint: teinte(S.fc) });
  if (actif) haut += `<div class="hrow"><p><b class="tot">${eur(dep.reduce((n, e) => n + e.amount, 0))}</b><br>${pl(dep.length, 'dépense')}</p><div class="g">${rangeables(rows).length > 1 ? '<button type="button" class="ghost" data-do="ranger">Ranger</button>' : ''}<button type="button" class="ghost" data-do="effacer">Effacer</button></div></div>`;
  paint($('fres'), haut); $('fres').hidden = !haut;

  const vus = rows.slice(0, S.max), par = new Map();
  for (const e of vus) { const m = L.ymOf(e.date); if (!par.has(m)) par.set(m, []); par.get(m).push(e); }
  let out = '';
  for (const [m, l] of par) {
    const total = rows.reduce((n, e) => n + (e.type === 'depense' && L.ymOf(e.date) === m ? e.amount : 0), 0), fixes = actif ? [] : l.filter(e => e.src === 'fixe'), grouper = fixes.length > 2;
    out += `<section class="bloc"><header class="moist"><h3>${esc(monthName(m))}</h3><b>${eur(total)}</b></header>${l.filter(e => !grouper || e.src !== 'fixe').map(e => ligne(e, true)).join('')}${grouper ? charges(m, fixes) : ''}</section>`;
  }
  if (rows.length > S.max) out += '<div class="bloc"><button type="button" class="ghost" data-do="more">Voir plus</button></div>';
  paint($('list'), out || `<div class="bloc"><p class="empty">${actif ? 'Aucune ligne ne correspond.' : 'Aucune dépense pour le moment.'}</p></div>`);
}
// Les charges fixes d'un mois tiennent sur une ligne, qui se déplie
function charges(m, l) {
  const k = 'fixes:' + m, on = S.ouvert.has(k), n = mine(L.balance(l)), qui = [...new Set(l.map(e => e.payer))], jours = [...new Set(l.map(e => +e.date.slice(8)))];
  return `<button type="button" class="row" data-do="plier" data-k="${k}" aria-expanded="${on}"><span class="ic">${EMO.fixes}</span><span><span class="l">${l.length} charges fixes <i class="ch">${CHEVRON.b}</i></span><small>${qui.map(p => point(p) + esc(maj(who(p)))).join(' et ')}${jours.length === 1 ? ', le ' + (jours[0] === 1 ? '1er' : jours[0]) : ''}</small></span><span class="r">${eur(l.reduce((t, e) => t + e.amount, 0))}${n ? `<small class="${n > 0 ? 'plus' : ''}">${signed(n)}</small>` : ''}</span></button>${on ? `<div class="dedans">${l.map(e => ligne(e, true)).join('')}</div>` : ''}`;
}
// Les échéances calculées se règlent depuis leur charge fixe : on ne déplace que les vraies lignes
const rangeables = rows => rows.filter(e => e.type === 'depense' && S.exp.some(x => x.id === e.id) && e.src !== 'fixe');

// Seuls les champs choisis sont écrits : ce que l'autre a corrigé entre-temps reste, à l'aller comme au retour
async function deplacer(l, patch, msg) {
  const champs = [...Object.keys(patch), 'by'], vifs = l.map(e => S.exp.find(x => x.id === e.id)).filter(e => e && !e.deleted), ok = [];
  const avant = vifs.map(e => [e.id, Object.fromEntries(champs.map(k => [k, e[k] ?? '']))]);
  await Promise.all(vifs.map(async e => { if (await write('update', 'expenses/' + e.id, { ...patch, by: S.me })) ok.push(e.id); }));
  if (ok.length) toast(msg(ok.length), () => { for (const [id, v] of avant) if (ok.includes(id)) write('update', 'expenses/' + id, v); });
}

Object.assign(ACT, {
  plier: b => { const k = b.dataset.k; if (!S.ouvert.delete(k)) S.ouvert.add(k); draw(); },
  more: () => { S.max += 300; draw(); },
  effacer: () => { S.fs = S.fm = S.fc = S.fp = ''; $('fs').value = ''; draw(); },
  ranger: () => { const l = rangeables(trouvees(scoped(list()))); if (l.length) sheet('ranger', { l }); },
});
$('fs').oninput = () => { S.fs = $('fs').value; draw(); };
for (const k of ['fm', 'fc', 'fp']) $(k).onchange = () => { S[k] = $(k).value; S.max = 200; draw(); };
