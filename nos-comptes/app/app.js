// Assemblage : quel écran montrer, les boutons, et le démarrage une fois la personne reconnue.
'use strict';

const ECRANS = { accueil: vAccueil, ajouter: vAjouter, depenses: vDepenses, banque: vBanque, bilan: vBilan, reglages: vReglages, categories: vCategories, charges: vCharges, espaces: vEspaces, couple: vCouple };
function render() {
  const debut = !!S.got.cfg && !S.cfg, onglet = VUES.indexOf(S.view) > VUES.indexOf('reglages') ? 'reglages' : S.view;
  for (const v of VUES) $('v-' + v).hidden = debut || v !== S.view;
  for (const a of document.querySelectorAll('.top [data-v]')) if (a.dataset.v === onglet) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  $('nav').hidden = debut; document.querySelector('.gear').hidden = debut; $('v-debut').hidden = !(debut && S.me === 'a');
  chips(!debut);
  if (debut) { if (S.me !== 'a') notice('Les comptes ne sont pas encore prêts. Reviens dans un instant.'); return; }
  const n = bankItems().length; $('badge').hidden = !n; $('badge').textContent = n > 99 ? '99+' : n; $('badge').setAttribute('aria-label', n + ' à trier');
  document.body.dataset.vue = S.view; if (S.view !== 'accueil') couleur('');
  ECRANS[S.view]();
}

let puceVue;
function chips(on) {
  const el = $('esp'), now = espNow(); el.hidden = !(on && ready() && S.proj.length && ['ajouter', 'depenses', 'bilan'].includes(S.view)); if (el.hidden) return;
  const puce = (id, t) => `<button type="button" data-do="esp" data-id="${esc(id ?? '*')}" aria-pressed="${id === now}">${esc(t)}</button>`;
  paint(el, puce(null, 'Tout') + L.balances(list(), S.proj).filter(x => x.n || x.id === now || !S.proj.find(p => p.id === x.id)?.closed).map(x => puce(x.id, espEmo(x.id) + ' ' + espName(x.id))).join('')
    + '<button type="button" class="plus" data-do="proj" aria-label="Nouvel espace">+</button>');
  if (puceVue !== now) { puceVue = now; const x = el.querySelector('[aria-pressed=true]'); if (x) el.scrollLeft = x.offsetLeft - (el.clientWidth - x.offsetWidth) / 2; }
}

Object.assign(ACT, {
  go: b => { location.hash = '#' + b.dataset.v; },
  esp: b => { S.esp = b.dataset.id === '*' ? null : b.dataset.id; window.scrollTo(0, 0); draw(); },
});
document.addEventListener('click', ev => {
  const b = ev.target.closest('[data-do]'); if (b && ACT[b.dataset.do]) { ev.preventDefault(); ACT[b.dataset.do](b); }
  if (ev.target === $('dlg')) closeSheet();
});
function route() { const v = location.hash.slice(1); S.view = VUES.includes(v) ? v : 'accueil'; window.scrollTo(0, 0); entrer(); poser(); draw(); }
// L'accueil montre toujours l'ensemble ; le tri repart de ce qui est déjà connu
function entrer() { if (S.view === 'accueil') S.esp = null; if (S.view === 'banque') { S.cartes = false; S.total = 0; S.tard = []; } }
addEventListener('hashchange', route);
document.addEventListener('visibilitychange', () => { if (!document.hidden) draw(); });

const App = {
  draw, toast,
  occupe: () => $('dlg').open || !!$('q').value || !!$('amt').value || !!S.lecture?.encours,
  start() {
    S.me = Base.moi.cote; S.banque = S.me === 'a'; db = Base.db;
    S.view = VUES.includes(location.hash.slice(1)) ? location.hash.slice(1) : 'accueil';
    let tard = setTimeout(() => notice('Les comptes tardent à charger. Vérifie ta connexion.'), 10000);
    const ok = k => { S.got[k] = true; if (S.got.cfg && S.got.exp && tard) { clearTimeout(tard); tard = null; notice(''); } draw(); };
    const rows = s => s.docs.map(d => ({ ...d.data(), id: d.id }));
    db.doc('config/couple').onSnapshot(s => { S.cfg = s.exists ? s.data() : null; if (s.exists || !s.metadata.fromCache) ok('cfg'); });
    db.collection('expenses').onSnapshot(s => { S.exp = rows(s).filter(e => L.validDate(e.date) && Number.isFinite(e.amount)); if (S.exp.length || !s.metadata.fromCache) ok('exp'); });
    db.collection('recurring').onSnapshot(s => { S.rec = rows(s).filter(r => r.from && Array.isArray(r.steps)); if (S.rec.length || !s.metadata.fromCache) ok('rec'); });
    db.collection('projects').onSnapshot(s => { S.proj = rows(s).filter(p => p.name).sort((x, y) => (x.id < y.id ? -1 : 1)); ok('proj'); });
    db.collection('categories').onSnapshot(s => { S.cat = rows(s).filter(c => c.name); categories(); ok('cat'); });
    if (!S.banque) lireLocal();
    db.collection('data/users/' + S.me).onSnapshot(s => {
      const o = Object.fromEntries(s.docs.map(d => [d.id, d.data()]));
      S.prefs = { ...o.prefs }; S.seen = { ...o.seen?.ids };
      if (S.banque) { S.rules = { ...o.rules?.map }; S.inbox = Array.isArray(o.inbox?.items) ? o.inbox.items : []; }
      if (!s.metadata.fromCache) S.got.priv = true; draw();
    });
  },
};
