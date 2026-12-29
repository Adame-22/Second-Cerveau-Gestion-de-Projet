// Outils, état et écritures communs à tous les écrans.
// Les fichiers de l'appli se chargent dans l'ordre d'index.html et partagent la même portée : pas d'import, pas d'outil de construction.
'use strict';
const L = Logic, $ = id => document.getElementById(id);
const VUES = ['accueil', 'ajouter', 'depenses', 'banque', 'bilan', 'reglages', 'categories', 'charges', 'espaces', 'couple'];
const S = {
  cfg: null, exp: [], rec: [], proj: [], cat: [], got: {}, me: 'a', banque: false, // banque : lignes apportées par Claude (a) ; sinon par relevé PDF (b)
  prefs: {}, rules: {}, seen: {}, inbox: [],
  view: 'accueil', month: null, fin: null, an: false, part: false, esp: null, fs: '', fm: '', fc: '', fp: '', max: 200,
  tuiles: {}, pay: null, pour: 'pct', autre: new Set(), revoir: new Set(), catTri: {}, cartes: false, total: 0, tard: [], ouvert: new Set(), draft: null, tx: null, retour: null, lien: null,
};
const ACT = {}, FICHES = {}; // actions des boutons (data-do) et fenêtres de saisie, remplies par chaque écran
let db;

// ---- texte, dates, montants ----
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const today = () => L.iso(new Date());
const nf = new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR' });
const nf0 = new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 });
const eur = c => nf.format(c / 100), eur0 = c => nf0.format(Math.round(c / 100));
const signed0 = c => (c > 0 ? '+' : c < 0 ? '\u2212' : '') + eur0(Math.abs(c));
// Un grand montant : les centimes en petit
const grand = c => { const [e, d] = eur(Math.abs(c)).split(','); return `${e}<sup>,${d}</sup>`; };
const signed = c => (c > 0 ? '+' : c < 0 ? '\u2212' : '') + eur(Math.abs(c));
const inp = c => (c ? (c / 100).toFixed(2).replace('.', ',') : '');
const pl = (n, un, des = un + 's') => n + ' ' + (n > 1 ? des : un);
const maj = s => s.slice(0, 1).toUpperCase() + s.slice(1);
const de = nom => (/^[aeiouyàâäéèêëîïôöùûü]/i.test(nom) ? "d'" : 'de ') + nom;
const MONTH = new Intl.DateTimeFormat('fr-FR', { month: 'long' }), WD = new Intl.DateTimeFormat('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' }), SM = new Intl.DateTimeFormat('fr-FR', { month: 'short' }), DM = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });
const cetteAnnee = d => d.slice(0, 4) === today().slice(0, 4);
const monthName = ym => maj(MONTH.format(L.toDate(ym + '-01'))) + (cetteAnnee(ym) ? '' : ' ' + ym.slice(0, 4));
const dayName = d => { const t = today(); if (d === t) return "Aujourd'hui"; if (d === L.addDays(t, -1)) return 'Hier'; return maj(WD.format(L.toDate(d))) + (cetteAnnee(d) ? '' : ' ' + d.slice(0, 4)); };
const sansDouble = s => s.replace(/\.\.+/g, '.'); // "le 3 nov.." : l'abréviation a déjà son point
const jourCourt = d => L.toDate(d).getDate() + ' ' + SM.format(L.toDate(d)) + (cetteAnnee(d) ? '' : ' ' + d.slice(0, 4));

// ---- personnes ----
const prenom = p => S.cfg?.[p]?.name || (p === 'a' ? 'A' : 'B');
const who = p => (p === S.me ? 'toi' : prenom(p));
const you = () => L.other(S.me);
const mine = n => (S.me === 'a' ? n : -n);
const pctDef = () => (Number.isFinite(S.cfg?.pctA) ? S.cfg.pctA : 50);
// Un partage exact au centime près (comme ceux de Tricount) reste un partage par moitié
const moitie = e => e.split === 'amt' && pctDef() === 50 && Math.abs(2 * e.shareA - e.amount) < 2;
const pctText = p => (p === 50 ? '50/50' : S.me === 'a' ? p + '/' + (100 - p) : (100 - p) + '/' + p);
const lettre = p => { const x = prenom(p), y = prenom(L.other(p)); return (x[0].toUpperCase() === y[0].toUpperCase() ? x.slice(0, 2) : x[0].toUpperCase()); };
const point = p => `<i class="pt ${p}"></i>`;

// ---- espaces ---- null = tout, '' = l'espace de base, sinon l'identifiant d'un espace
const espName = id => S.proj.find(p => p.id === id)?.name || S.cfg?.main || 'Vie courante';
const espOf = e => L.spaceOf(e, S.proj);
const espNow = () => (S.esp === null || !S.proj.length || (S.esp && !S.proj.some(p => p.id === S.esp)) ? null : S.esp);
const scoped = all => { const x = espNow(); return x === null ? all : all.filter(e => espOf(e) === x); };
const espFor = cat => espNow() ?? L.spaceFor(cat, S.proj);
const dans = id => (S.proj.length ? ', dans ' + espName(id) : '');
// « Léa te doit », « Tu dois à Léa » : dit partout de la même façon
const doit = n => (n === 0 ? 'Vous êtes quittes' : n > 0 ? prenom(you()) + ' te doit' : 'Tu dois à ' + prenom(you()));
const says = n => (n === 0 ? 'quittes' : n > 0 ? 'on te doit ' + eur(n) : 'tu dois ' + eur(-n));
const list = () => L.ledger(S.exp, S.rec, today());
const categories = () => L.categories(S.cat);
// Espace d'un remboursement : celui dont c'est exactement le solde, sinon le plus gros dû dans ce sens
const payEsp = (payer, amount) => { const du = L.settlements(list(), S.proj).filter(r => r.payer === payer).sort((x, y) => y.amount - x.amount); return (du.find(r => r.amount === amount) || du[0])?.project || ''; };

// ---- images ----
const EMO = { pay: '🤝', solde: '🏁', fixes: '📌' };
const teinte = id => { const h = L.cat(id).hue; return h === null ? '' : ` style="--h:${h}"`; };
const icone = k => `<span class="ic"${teinte(k)}>${EMO[k] || esc(L.cat(k).emoji)}</span>`;
const espEmo = id => {
  const p = S.proj.find(x => x.id === id); if (!p) return '🧺'; if (p.emoji) return p.emoji;
  const g = L.guessCat(p.name); return L.cat(g !== 'autre' ? g : p.cats?.[0] || (S.exp.some(e => e.project === id && e.cat === 'voyage' && !e.deleted) ? 'voyage' : 'autre')).emoji;
};
const CHEVRON = { g: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg>', d: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg>', b: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>' };

// ---- page ----
const paint = (el, s) => { if (el._s !== s) { el._s = s; el.innerHTML = s; } };
const newId = p => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const opt = (v, t, cur) => `<option value="${esc(v)}"${String(cur ?? '') === String(v) ? ' selected' : ''}>${esc(t)}</option>`;
const ready = () => S.got.cfg && S.got.exp && S.got.rec;
let raf = 0;
const draw = () => { if (!raf) raf = requestAnimationFrame(() => { raf = 0; render(); }); };

let toastT;
// plus : une action de plus que "Annuler", par exemple { t: 'Toujours', f }
function toast(msg, undo, plus) {
  const t = $('toast');
  t.innerHTML = `<span>${esc(msg)}</span>` + (plus ? `<button type="button" id="plus">${esc(plus.t)}</button>` : '') + (undo ? '<button type="button" id="undo">Annuler</button>' : '');
  t.hidden = false; poser();
  t.firstChild.onclick = () => { t.hidden = true; if (t.closest('.nom')) $('q').focus(); };
  if (plus) $('plus').onclick = () => { t.hidden = true; plus.f(); };
  if (undo) $('undo').onclick = () => { t.hidden = true; undo(); };
  clearTimeout(toastT); toastT = setTimeout(() => { t.hidden = true; }, undo || plus ? 7000 : 4000);
}
// Une fenêtre ouverte passe au-dessus de tout : le message la suit. Sur le pavé, il s'affiche à la place du nom.
function poser() { ($('dlg').open ? $('dlg') : S.view === 'ajouter' && S.cfg ? document.querySelector('.nom') : document.body).append($('toast')); }
function notice(msg) { const n = $('notice'); n.hidden = !msg; n.textContent = msg || ''; }
async function copier(text, ok) { try { await navigator.clipboard.writeText(text); toast(ok); } catch { sheet('text', { text }); } }

// ---- écritures : une à la fois par document ----
const file = {};
function write(op, path, data) {
  const run = async () => {
    if (!db) throw { code: 'unavailable' };
    const go = () => (op === 'delete' ? db.doc(path).delete() : db.doc(path)[op](data));
    try { await go(); } catch (e) {
      if (e?.code !== 'unavailable') throw e;
      await new Promise(r => setTimeout(r, 400 + Math.random() * 600)); await go();
    }
    return true;
  };
  const p = (file[path] || Promise.resolve()).then(run).catch(e => {
    toast(e?.code === 'invalid_argument' ? 'Refusé : cette ligne est incorrecte.' : 'Pas enregistré. Vérifie ta connexion et réessaie.');
    return false;
  });
  file[path] = p; return p;
}
const body = e => { const o = {}; for (const k in e) if (k !== 'id' && e[k] !== undefined) o[k] = e[k]; return o; };
const priv = k => 'data/users/' + S.me + '/' + k;
async function saveExp(e, msg, prev) {
  const id = e.id || newId('e'), doc = { ...body(e), by: S.me, at: Date.now(), deleted: false };
  if (!await write('set', 'expenses/' + id, doc)) return null;
  if (msg) toast(msg, () => (prev ? write('set', 'expenses/' + id, body(prev)) : doc.rule ? write('delete', 'expenses/' + id) : dropExp({ ...doc, id })));
  return id;
}
// Suppression douce : la ligne reste en base, donc "Annuler" est toujours possible.
const dropExp = e => write('set', 'expenses/' + e.id, { ...body(e), deleted: true, by: S.me, at: Date.now() });

// ---- une dépense, sur deux lignes ----
function ligne(e, avecJour) {
  const n = mine(L.effectA(e)), dep = e.type === 'depense', pct = Number.isFinite(e.pctA) ? e.pctA : 50;
  const titre = dep ? e.label || L.cat(e.cat).name : e.type === 'solde' ? 'Solde de départ' : 'Remboursement ' + (e.payer === S.me ? 'à ' + prenom(you()) : de(prenom(e.payer)));
  const part = !dep ? '' : { a: 'pour ' + who('a'), b: 'pour ' + who('b'), amt: moitie(e) ? '' : 'parts exactes' }[e.split] ?? (pct === pctDef() ? '' : pctText(pct));
  const infos = [e.type === 'solde' ? '' : point(e.payer) + esc(maj(who(e.payer))), avecJour ? jourCourt(e.date) : '', esc(part), espNow() === null && espOf(e) ? esc(espName(espOf(e))) : '', avecJour || e.src !== 'fixe' ? '' : 'charge fixe'].filter(Boolean).join(', ');
  return `<button type="button" class="row" data-do="edit" data-id="${esc(e.id)}">${icone(dep ? e.cat : e.type === 'solde' ? 'solde' : 'pay')}
    <span><span class="l">${esc(titre)}</span><small>${infos || 'Repris de votre ancien compte'}</small></span>
    <span class="r">${eur(e.amount)}${n ? `<small class="${n > 0 ? 'plus' : ''}">${signed(n)}</small>` : ''}</span></button>`;
}
function parJour(rows) {
  let d = '', out = '';
  for (const e of rows) { if (e.date !== d) { d = e.date; out += `<div class="day">${esc(dayName(d))}</div>`; } out += ligne(e); }
  return out;
}

// ---- douze mois en colonnes ; celui qu'on regarde est foncé, le plus haut porte son montant ----
function frise(all, choisi, { teint = '', fin = '' } = {}) {
  const now = L.ymOf(today());
  fin ||= !choisi || choisi >= L.addMonths(now, -11) ? (choisi > now ? choisi : now) : L.addMonths(choisi, 6);
  const mois = Array.from({ length: 12 }, (_, k) => L.stats(all, L.addMonths(fin, k - 11))), max = Math.max(1, ...mois.map(m => m.total)), haut = mois.findIndex(m => m.total === max);
  return `<div class="frise"${teint} role="group" aria-label="Douze mois">${mois.map((m, k) => {
    const dit = esc(monthName(m.de) + ' : ' + eur0(m.total));
    return `<button type="button" data-do="mois" data-ym="${m.de}" aria-pressed="${m.de === choisi}" aria-label="${dit}" title="${dit}"${m.total ? '' : ' class="zero"'}><span class="k">${k === haut && m.de !== choisi ? `<em>${eur0(m.total)}</em>` : ''}<i style="height:${m.total ? Math.max(3, m.total / max * 100).toFixed(1) : 0}%"></i></span><span>${esc(maj(SM.format(L.toDate(m.de + '-01')))[0])}</span></button>`;
  }).join('')}</div>`;
}
