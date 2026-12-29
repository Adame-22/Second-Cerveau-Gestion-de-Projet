// Accueil : le solde, puis le montant et une catégorie. C'est l'écran le plus utilisé : tout tient sans défiler.
'use strict';

function vAccueil() {
  const el = $('hero'), all = scoped(list()), now = espNow();
  saisie();
  if (!ready() || !S.cfg) return paint(el, '<div><div class="who">Vos comptes</div><div class="sum">…</div></div>');
  const n = mine(L.balance(all)), due = L.settlements(all, S.proj).length, elle = esc(prenom(you()));
  paint(el, `<div><div class="who">${n === 0 ? 'Entre vous' : n > 0 ? elle + ' te doit' : 'Tu dois à ' + elle}</div><div class="sum${n > 0 ? ' plus' : ''}">${n === 0 ? 'Quittes' : eur(Math.abs(n))}</div></div>
    <button type="button" data-do="${due ? 'settle' : 'new-pay'}">${due ? 'Régler' : 'Rembourser'}</button>`);
  // Une seule suggestion à la fois, sur une ligne : l'écran reste à la saisie
  const pill = (t, act, skip) => `<button type="button" data-do="${act}">${t}</button>` + (skip ? `<button type="button" class="sq" data-do="skip" data-k="${skip}" aria-label="Ne plus proposer">×</button>` : '');
  const proj = S.proj.find(p => p.id === now), spent = all.reduce((t, e) => t + (e.type === 'depense' ? e.amount : 0), 0), trier = bankItems().length;
  paint($('nudges'), now !== null ? (all.length ? pill(`<span>${eur0(spent)} dépensés${proj?.budget ? ' sur ' + eur0(proj.budget) : ''}</span>${proj?.budget ? `<span class="prog"><i style="width:${Math.min(100, spent / proj.budget * 100).toFixed(1)}%"></i></span>` : ''}`, `proj" data-id="${esc(now)}`) : pill('Reprendre son solde Tricount', `start" data-id="${esc(now)}`))
    : S.me === 'a' && !Base.moi.binome && !S.cfg.noInv ? pill(`Inviter ${esc(prenom('b'))}`, 'invite', 'noInv')
    : S.got.proj && !S.proj.length && !S.cfg.noEsp ? pill('Créer des espaces : appart, voyages…', 'proj', 'noEsp')
    : !S.exp.some(e => (e.type === 'solde' || e.src === 'tricount') && !e.deleted) && !S.cfg.noStart ? pill('Reprendre votre solde Tricount', 'start', 'noStart')
    : !S.rec.length && !S.cfg.noRec ? pill('Ajouter le loyer et les abonnements', 'new-rec', 'noRec')
    : trier ? pill(`<span>${pl(trier, 'achat')} à trier depuis ta banque</span>${CHEVRON.d}`, 'go" data-v="banque') : '');
  const vus = all.filter(e => e.src !== 'fixe').slice(0, 8);
  paint($('recent'), vus.length ? parJour(vus) + '<div class="acts"><button type="button" class="ghost" data-do="go" data-v="depenses">Tout voir</button></div>' : `<p class="empty">${now !== null ? 'Rien dans cet espace. Ce que tu ajoutes ici y sera rangé.' : 'Rien pour l\'instant. Tape un montant, touche une catégorie, c\'est ajouté.'}</p>`);
}

// Les sept catégories les plus utiles ici, dont celles que vous venez de créer.
// L'ordre est figé jusqu'à la prochaine ouverture : une touche ne change jamais de place sous le doigt.
function choix() {
  const now = espNow(), ici = S.proj.find(p => p.id === now)?.cats || [], dispo = categories().filter(c => !c.off && c.id !== 'autre'), k = now + '|' + ici + '|' + dispo.map(c => c.id);
  if (S.tuiles[k]) return S.tuiles[k];
  const use = {}; for (const e of scoped(list()).slice(0, 200)) if (e.type === 'depense' && e.src !== 'fixe') use[e.cat] = (use[e.cat] || 0) + 1;
  const rang = c => dispo.indexOf(c), note = c => (ici.includes(c.id) ? 1e3 : 0) + (use[c.id] || 0) + (c.base ? (dispo.length - rang(c)) / 3 : Date.now() - c.at < 45 * 864e5 ? 200 : 4);
  const l = [...dispo].sort((x, y) => note(y) - note(x)).slice(0, 7).sort((x, y) => ici.includes(y.id) - ici.includes(x.id) || rang(x) - rang(y)).map(c => c.id);
  if (ready() && S.got.proj && S.got.cat) S.tuiles[k] = l;
  return l;
}
function saisie() {
  const tete = (act, p, on, t) => `<button type="button" class="tete ${p}" data-do="${act}" data-p="${p}" aria-pressed="${on}" aria-label="${esc(t + who(p))}">${esc(lettre(p))}</button>`, deux = [S.me, you()];
  paint($('qui'), `<div>Payé par<span class="g">${deux.map(p => tete('payeur', p, (S.pay || S.me) === p, 'Payé par ')).join('')}</span></div><div>Pour<span class="g">${deux.map(p => tete('pour', p, S.pour === 'pct' || S.pour === p, 'Pour ')).join('')}</span></div>`);
  paint($('tuiles'), choix().map(c => `<button type="button" data-do="tuile" data-cat="${esc(c)}"${teinte(c)}><b>${esc(L.cat(c).emoji)}</b><span>${esc(L.cat(c).court)}</span></button>`).join('') + '<button type="button" data-do="new" class="det"><b><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h.01M12 12h.01M19 12h.01"/></svg></b><span>Plus</span></button>');
  paint($('pave'), ['1', '2', '3', '4', '5', '6', '7', '8', '9', ',', '0', '<'].map(k => `<button type="button" data-do="touche" data-k="${k}"${k === '<' ? ' aria-label="Effacer"' : k === ',' ? ' aria-label="Virgule"' : ''}>${k === '<' ? '<svg viewBox="0 0 24 24"><path d="M9 5h11a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H9l-6-7zM12 9.5l5 5M17 9.5l-5 5"/></svg>' : k}</button>`).join(''));
  preview();
}
function setAmt(v) {
  v = v.replace('.', ',').replace(/[^\d,]/g, '');
  const [i, ...d] = v.split(',');
  $('amt').value = v.includes(',') ? (i.replace(/^0+(?=\d)/, '').slice(0, 6) || '0') + ',' + d.join('').slice(0, 2) : i.replace(/^0+(?=\d)/, '').slice(0, 6);
  if ($('toast').closest('.nom')) $('toast').hidden = true;
  preview();
}
// Le pavé donne le montant ; sinon il est lu dans la phrase, comme « resto 38 hier payé par Léa »
function quickOf() {
  const typed = L.toCents($('amt').value) || 0, o = L.parseQuick((typed ? inp(typed) + ' € ' : '') + $('q').value, { me: S.me, names: { a: prenom('a'), b: prenom('b') }, today: today(), pctA: pctDef() });
  if (o.type === 'depense') { if (o.payer === S.me && S.pay) o.payer = S.pay; if (o.split === 'pct' && o.pctA === pctDef() && S.pour !== 'pct') o.split = S.pour; }
  return o;
}
const splitText = o => (o.split === 'pct' ? pctText(o.pctA) : 'pour ' + who(o.split));
function preview() {
  const el = $('qp'), a = $('amt'), t = $('q').value.trim(), o = quickOf();
  a.placeholder = !a.value && t && o.amount ? inp(o.amount) : '0';
  const shown = a.value || a.placeholder; a.style.width = (shown.length - (shown.includes(',') ? .5 : 0)).toFixed(1) + 'ch';
  document.querySelector('.nom').classList.toggle('plein', !!t);
  if (!t) return paint(el, '');
  if (!o.amount) return paint(el, 'Il manque le montant.');
  if (o.type !== 'depense') return paint(el, `${eur(o.amount)} remboursés par ${esc(who(o.payer))}, ${esc(dayName(o.date).toLowerCase())}`);
  paint(el, `${eur(o.amount)} ${esc(o.label || 'Dépense')}, payé par ${esc(who(o.payer))}, ${esc(splitText(o))}, ${o.monthly ? 'chaque mois le ' + +o.date.slice(8) : esc(dayName(o.date).toLowerCase())}${esc(dans(espFor(o.cat)))}`);
}
function vider() { const was = [$('q').value, $('amt').value, S.pay, S.pour]; $('q').value = ''; S.pay = null; S.pour = 'pct'; setAmt(''); $('q').blur(); draw(); return () => { $('q').value = was[0]; S.pay = was[2]; S.pour = was[3]; setAmt(was[1]); draw(); }; }
async function quickAdd(cat) {
  if (!S.cfg) return;
  const o = quickOf(), nom = $('q').value.trim();
  if (!o.amount) { const m = $('mt'); m.classList.remove('vide'); void m.offsetWidth; m.classList.add('vide'); return toast('Tape d\'abord le montant'); }
  if (cat) { o.cat = cat; if (!nom || !o.label || o.type !== 'depense') o.label = L.cat(cat).court; o.type = 'depense'; }
  const project = o.type === 'depense' ? espFor(o.cat) : espNow() ?? payEsp(o.payer, o.amount);
  // Un remboursement écrit depuis « Tout » peut concerner plusieurs espaces : on demande lequel
  if (o.type !== 'depense' && espNow() === null && L.settlements(list(), S.proj).length > 1) return sheet('pay', { amount: o.amount, payer: o.payer, date: o.date, project });
  if (!o.label) return ACT.new();
  if (o.monthly) return sheet('rec', { label: o.label, amount: o.amount, day: +o.date.slice(8), from: L.ymOf(o.date), every: 1, payer: o.payer, split: o.split, pctA: o.pctA, cat: o.cat, project });
  const remettre = vider(), e = { type: o.type, label: o.label, amount: o.amount, date: o.date, payer: o.payer, split: o.split, pctA: o.pctA, cat: o.cat, project, src: 'app' };
  if (!await saveExp(e, `Ajouté : ${o.label}, ${eur(o.amount)}${espNow() === null && project ? dans(project) : ''}`)) remettre();
}

Object.assign(ACT, {
  touche: b => setAmt(b.dataset.k === '<' ? $('amt').value.slice(0, -1) : $('amt').value + b.dataset.k),
  tuile: b => quickAdd(b.dataset.cat),
  payeur: b => { S.pay = b.dataset.p; saisie(); },
  pour: b => { S.pour = S.pour === 'pct' ? L.other(b.dataset.p) : 'pct'; saisie(); },
  new: () => { const o = quickOf(), pay = o.type === 'remboursement'; sheet(pay ? 'pay' : 'exp', { label: o.label, amount: o.amount, date: o.date, payer: o.payer, split: o.split, pctA: o.pctA, cat: o.cat, project: pay ? espNow() ?? payEsp(o.payer, o.amount) : espFor(o.cat) }); },
  skip: b => write('update', 'config/couple', { [b.dataset.k]: true }),
});

$('quick').onsubmit = ev => { ev.preventDefault(); quickAdd(); };
$('q').oninput = preview; $('amt').oninput = () => setAmt($('amt').value);
$('q').onfocus = () => document.body.classList.add('ecrit'); $('q').onblur = () => document.body.classList.remove('ecrit');
// Toucher une catégorie ne doit pas fermer le clavier avant d'être pris en compte
$('saisie').addEventListener('mousedown', ev => { if (ev.target.closest('button')) ev.preventDefault(); });
document.addEventListener('keydown', ev => { if (S.view === 'accueil' && !$('dlg').open && document.activeElement === document.body && /^[\d.,]$/.test(ev.key) && !ev.ctrlKey && !ev.metaKey) $('amt').focus(); });
