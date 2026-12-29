// La synchronisation : rien de saisi ne se perd, rien d'ancien n'écrase du récent.
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('fs'), path = require('path'), vm = require('vm');
require('./faux-supabase.js');
const code = fs.readFileSync(path.join(__dirname, '../app/base.js'), 'utf8') + ';Base';
const pause = (ms = 30) => new Promise(r => setTimeout(r, ms));
const D = (label, x = {}) => ({ type: 'depense', label, amount: 1000, date: '2027-01-02', payer: 'a', split: 'pct', pctA: 50, by: 'a', deleted: false, ...x });

// Un appareil : son stockage survit quand on relance l'appli
function appareil() { const m = new Map(); return new Proxy({ getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => { m.set(k, String(v)); }, removeItem: k => { m.delete(k); } }, { ownKeys: () => [...m.keys()], getOwnPropertyDescriptor: (_, k) => (m.has(k) ? { enumerable: true, configurable: true, value: m.get(k) } : undefined) }); }
function lancer(f, localStorage, plus = {}) {
  const ecoutes = {}, envois = [], doc = { hidden: false, addEventListener: (n, cb) => { ecoutes[n] = cb; } };
  const w = { supabase: { createClient: () => f.client }, CONFIG: { url: 'https://x', cle: 'k' }, localStorage, document: doc, navigator: {}, addEventListener: (n, cb) => { ecoutes[n] = cb; }, setInterval: () => 0, setTimeout: (cb, ms) => { const t = setTimeout(cb, ms); t.unref?.(); return t; }, clearTimeout, AbortSignal, fetch: async (u, o) => { envois.push(JSON.parse(o.body)); return { json: async () => ({}) }; }, console, ...plus };
  w.window = w; const B = vm.runInNewContext(code, w), vu = {};
  B.ecoute.etat = e => { vu.etat = e; }; B.ecoute.refus = o => { vu.refus = o; }; B.ecoute.sortie = () => { vu.sortie = true; };
  return { B, vu, ecoutes, envois, doc, exp: () => { let r; B.db.collection('expenses').onSnapshot(s => { r = s; })(); return Object.fromEntries(r.docs.map(d => [d.id, d.data()])); } };
}
const pret = async (f, ls = appareil()) => { ls.setItem('nc:session', '{}'); const x = lancer(f, ls); assert.equal(await x.B.ouvrir(), 'ok'); await pause(); return { ...x, ls }; };
const enFile = ls => Object.keys(ls).filter(k => k.startsWith('nc:file:')).length;

test('une ligne saisie s\'affiche tout de suite et arrive en base', async () => {
  const f = fauxSupabase(), x = await pret(f); f.delai = 20;
  await x.B.db.doc('expenses/n1').set(D('Pain')); assert.equal(x.exp().n1.label, 'Pain'); assert.ok(!f.store.has('expenses/n1'));
  await pause(60); assert.equal(f.store.get('expenses/n1').label, 'Pain'); assert.equal(enFile(x.ls), 0);
});
test('hors ligne : gardé sur l\'appareil, même appli fermée, puis envoyé une seule fois', async () => {
  const f = fauxSupabase({ seed: { 'expenses/e1': D('Avant') } }), x = await pret(f); f.panne = true;
  await x.B.db.doc('expenses/n1').set(D('Marché')); await pause(); assert.deepEqual({ ...x.vu.etat }, { coupe: true, attente: 1 });
  x.ecoutes.visibilitychange && (x.doc.hidden = true, x.ecoutes.visibilitychange());
  const y = lancer(f, x.ls); assert.equal(await y.B.ouvrir(), 'ok'); await pause(); assert.deepEqual(Object.keys(y.exp()).sort(), ['e1', 'n1']);
  f.panne = false; y.ecoutes.online(); await pause(); assert.equal(f.store.get('expenses/n1').label, 'Marché'); assert.equal(enFile(x.ls), 0);
  // Le premier onglet se réveille : il ne doit pas rejouer sa vieille version
  f.ecrire('expenses/n1', D('Marché corrigé')); x.doc.hidden = false; x.ecoutes.online(); await pause(); assert.equal(f.store.get('expenses/n1').label, 'Marché corrigé'); assert.equal(x.exp().n1.label, 'Marché corrigé');
});
test('une ligne refusée ne bloque ni n\'emporte les autres', async () => {
  const f = fauxSupabase(), x = await pret(f); f.refuse = l => l.data.amount < 0; f.panne = true;
  for (const [i, a] of [[1, 5], [2, -5], [3, 7]]) x.B.db.doc('expenses/n' + i).set(D('L' + i, { amount: a })); await pause();
  f.panne = false; x.ecoutes.online(); await pause(60);
  assert.deepEqual([...f.store.keys()].sort(), ['expenses/n1', 'expenses/n3']); assert.equal(x.vu.refus.path, 'expenses/n2'); assert.deepEqual(Object.keys(x.exp()).sort(), ['n1', 'n3']);
});
test('ce que l\'autre écrit arrive en direct, et un écho en retard n\'écrase rien', async () => {
  const f = fauxSupabase({ seed: { 'expenses/e1': D('Un') } }), x = await pret(f);
  f.ecrire('expenses/e2', D('Deux')); await pause(); assert.equal(x.exp().e2.label, 'Deux');
  f.evt({ eventType: 'UPDATE', table: 'commun', new: { col: 'expenses', id: 'e2', data: D('Vieux'), maj: '2020-01-01T00:00:00Z' } }); assert.equal(x.exp().e2.label, 'Deux');
});
test('une écriture faite pendant une relecture n\'est pas effacée par elle', async () => {
  const f = fauxSupabase({ seed: { 'expenses/e1': D('Un') } }), x = await pret(f); f.delai = 25;
  x.ecoutes.online(); await pause(5); f.delai = 1; x.B.db.doc('expenses/n1').set(D('Neuf')); await pause(80); assert.deepEqual(Object.keys(x.exp()).sort(), ['e1', 'n1']);
});
test('plus de 1000 lignes : tout est lu', async () => {
  const seed = {}; for (let i = 0; i < 2345; i++) seed['expenses/e' + i] = D('L' + i); const x = await pret(fauxSupabase({ seed })); assert.equal(Object.keys(x.exp()).length, 2345);
});
test('modifier un réglage garde les autres', async () => {
  const f = fauxSupabase({ seed: { 'config/couple': { a: { name: 'A' }, b: { name: 'B' }, pctA: 50 } } }), x = await pret(f);
  await x.B.db.doc('config/couple').update({ a: { name: 'Al' } }); await pause(); assert.deepEqual(f.store.get('config/couple'), { a: { name: 'Al' }, b: { name: 'B' }, pctA: 50 });
});
test('ranger plusieurs lignes : un seul envoi, et ce que l\'autre a corrigé pendant la coupure reste', async () => {
  const f = fauxSupabase({ seed: { 'expenses/e1': D('Un'), 'expenses/e2': D('Deux'), 'expenses/e3': D('Trois') } }), x = await pret(f), direct = f.evt; f.panne = true;
  for (const i of [1, 2, 3]) x.B.db.doc('expenses/e' + i).update({ cat: 'maison' }); await pause(); assert.equal(x.exp().e2.cat, 'maison'); assert.equal(enFile(x.ls), 3);
  f.evt = null; f.ecrire('expenses/e1', D('Un corrigé', { amount: 999, by: 'b' })); await pause(5); f.evt = direct;
  f.panne = false; f.calls.length = 0; x.ecoutes.online(); await pause(60);
  assert.deepEqual(f.calls, [['upsert', 3]]); assert.deepEqual(f.store.get('expenses/e1'), D('Un corrigé', { amount: 999, by: 'b', cat: 'maison' })); assert.equal(f.store.get('expenses/e3').cat, 'maison'); assert.equal(enFile(x.ls), 0);
});
test('notification : une seule, en partant, et seulement pour les nouvelles lignes', async () => {
  const f = fauxSupabase({ seed: { 'expenses/e1': D('Un') } }), x = await pret(f);
  x.B.db.doc('expenses/n1').set(D('Neuf')); x.B.db.doc('expenses/e1').set(D('Un bis')); await pause(); assert.equal(x.envois.length, 0);
  x.doc.hidden = true; x.ecoutes.visibilitychange(); assert.deepEqual(x.envois, [{ ids: ['n1'] }]);
});
test('session fermée ailleurs : on sort, la saisie en attente reste', async () => {
  const f = fauxSupabase(), x = await pret(f); f.panne = true; x.B.db.doc('expenses/n1').set(D('Gardée')); await pause();
  f.connecte = false; f.etatAuth('SIGNED_OUT', null); assert.ok(x.vu.sortie); assert.equal(enFile(x.ls), 1);
  f.panne = false; const y = lancer(f, x.ls); assert.equal(await y.B.ouvrir(), 'entree'); assert.equal(await y.B.entrer('a@b.fr', 'faux'), 'refus'); assert.equal(await y.B.entrer('a@b.fr', 'bonmotdepasse'), 'ok'); await pause(); assert.equal(f.store.get('expenses/n1').label, 'Gardée');
});
test('changer de personne sur le même appareil ne mélange rien', async () => {
  const f = fauxSupabase({ seed: { 'data/users/a/inbox': { items: [1] } } }), x = await pret(f); assert.ok(await x.B.sortir()); assert.deepEqual(Object.keys(x.ls), []);
  f.place = { cote: 'b', binome: true }; const y = lancer(f, x.ls); assert.equal(await y.B.entrer('b@b.fr', 'bonmotdepasse'), 'ok'); await pause();
  let r; y.B.db.collection('data/users/a').onSnapshot(s => { r = s.docs.length; }); assert.equal(r, 0);
});
test('un compte sans place n\'entre pas', async () => { const x = lancer(fauxSupabase({ place: null }), appareil()); assert.equal(await x.B.ouvrir(), 'sans-place'); });
