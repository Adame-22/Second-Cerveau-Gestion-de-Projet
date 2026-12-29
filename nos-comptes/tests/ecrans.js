// Parcourt tous les écrans avec une fausse base. Lancer : node build.js && node tests/ecrans.js [dossier des captures]
const { chromium } = require('playwright'); const fs = require('fs'), path = require('path'), http = require('http');
const L = require('../app/logic.js'), R = require('./releves.js');
const APP = path.join(__dirname, '../dist'), OUT = process.argv[2] || path.join(require('os').tmpdir(), 'nos-comptes-ecrans'); fs.mkdirSync(OUT, { recursive: true });
const ENTETES = Object.fromEntries(require(APP + '/../vercel.json').headers[0].headers.map(h => [h.key, h.value]));
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.png': 'image/png', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json' };
const sert = (q, r) => { const f = path.join(APP, q.url === '/' ? 'index.html' : q.url.split('?')[0]); if (!fs.existsSync(f)) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'content-type': TYPES[path.extname(f)] + ';charset=utf-8', ...ENTETES }); r.end(fs.readFileSync(f)); };
const srv = http.createServer(sert).listen(0), srv2 = http.createServer((q, r) => (srv2.mort ? q.socket.destroy() : sert(q, r))).listen(0);

// ---- des comptes inventés ----
const pad = n => String(n).padStart(2, '0'), iso = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()), ago = n => { const d = new Date(); d.setDate(d.getDate() - n); return iso(d); };
const ym = k => { const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() + k); return iso(d).slice(0, 7); };
const E = (label, amount, days, payer, cat, x = {}) => ({ type: 'depense', label, amount, date: ago(days), payer, split: 'pct', pctA: 50, cat, by: payer, at: 1e12 - days, deleted: false, src: 'app', ...x });
const T = (id, label, amount, days, x = {}) => ({ id, date: ago(days), amount, out: true, label, cat: L.guessCat(label), ...x }); // un achat venu de la banque
const couple = { 'config/couple': { a: { name: 'Sam' }, b: { name: 'Léa' }, pctA: 50 } };
const seed = { ...couple,
  'expenses/e1': E('Marché du samedi', 5430, 0, 'a', 'courses'), 'expenses/e2': E('Pizzeria Da Nino', 3850, 1, 'b', 'resto'), 'expenses/e3': E('Train pour Lyon', 11200, 3, 'a', 'transport', { project: 'p1' }), 'expenses/e4': E('Étagères du salon', 8999, 6, 'b', 'maison'), 'expenses/e5': E('Cadeau de Paul', 4000, 9, 'a', 'cadeaux', { split: 'amt', shareA: 1000, pctA: undefined }),
  'expenses/e6': E('Courses', 7612, 40, 'a', 'courses'), 'expenses/e7': E('Cinéma', 2400, 70, 'b', 'sorties'), 'recurring/c1': { label: 'Internet', cat: 'factures', payer: 'a', split: 'pct', pctA: 50, day: 5, from: ym(-4), to: '', every: 1, steps: [{ from: ym(-4), amount: 2999 }] },
  'recurring/c2': { label: 'Loyer', cat: 'logement', payer: 'b', split: 'pct', pctA: 40, day: 1, from: ym(-3), to: '', every: 1, steps: [{ from: ym(-3), amount: 90000 }] }, 'projects/p1': { name: 'Week-end à Lyon', budget: 40000 },
  'data/users/a/prefs': { since: ago(14) }, 'data/users/a/inbox': { items: [T('900', 'Carrefour', 6210, 2), T('901', 'Bar Des Amis', 2685, 3), T('902', 'Virement Léa', 6000, 4, { partner: true, cat: 'autre', do: 'pay' }), T('903', 'Salle de Sport', 3196, 5, { cat: 'sante', do: 'perso' }), T('904', 'Marche Couvert', 5430, 0)], at: 1 } };
const VUES = ['accueil', 'depenses', 'banque', 'bilan', 'reglages', 'categories', 'charges', 'espaces', 'couple'], LEA = { cote: 'b', binome: true };

let n = 0, bad = 0; const ok = (c, m, x) => { n++; if (!c) { bad++; console.log('ÉCHEC', m, x ?? ''); } };
(async () => {
  const b = await chromium.launch(), url = 'http://127.0.0.1:' + srv.address().port + '/';
  const open = async (opts = {}, vp = { width: 390, height: 844 }, theme) => {
    const c = await b.newContext({ serviceWorkers: 'block', acceptDownloads: true, viewport: vp, colorScheme: theme || 'light', hasTouch: vp.width < 800, permissions: ['clipboard-read', 'clipboard-write'] }), p = await c.newPage(); p.setDefaultTimeout(4000); p.errs = [];
    p.on('pageerror', e => p.errs.push(String(e.stack))); p.on('console', m => m.type() === 'error' && !/ERR_|Failed to load/.test(m.text()) && p.errs.push(m.text()));
    await p.route('**/vendor/supabase.js', r => r.fulfill({ contentType: 'text/javascript', body: "window.__f = fauxSupabase(window.__opts); window.__store = __f.store; window.supabase = { createClient: () => __f.client };" }));
    await p.addInitScript('window.__opts=' + JSON.stringify({ seed, ...opts })); await p.addInitScript({ path: APP + '/../tests/faux-supabase.js' });
    if (!opts.dehors) await p.addInitScript("localStorage.setItem('nc:session','{}')");
    await p.goto(url + (opts.hash || '')); await p.waitForTimeout(250); return p;
  };
  const shot = (p, f, full) => p.screenshot({ path: OUT + '/' + f + '.png', fullPage: !!full });
  const st = (p, k) => p.evaluate(k => window.__store.get(k), k), keys = (p, k) => p.evaluate(k => [...window.__store.entries()].filter(e => e[0].startsWith(k)).map(e => ({ id: e[0], ...e[1] })), k);
  const wide = async (p, m) => ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'débordement horizontal ' + m, await p.evaluate(() => document.documentElement.scrollWidth));
  const txt = (p, s) => p.locator(s).innerText().then(t => t.replace(/[\u00a0\u202f]/g, ' ')), combien = (p, s) => p.locator(s).count();
  const va = async (p, v) => { await p.evaluate(v => { location.hash = '#' + v; }, v); await p.waitForTimeout(100); };
  const clic = async (p, s, ms = 100) => { await p.locator(s).first().click(); await p.waitForTimeout(ms); };
  const valide = (p, ms = 100) => clic(p, '#f [type=submit]', ms), annule = (p, ms = 100) => clic(p, '#undo', ms);
  const choisir = async (p, id) => { if (!await p.evaluate(() => document.getElementById('f-cats').open)) await p.click('#f-cats summary'); await p.click(`#f-cats label:has([value="${id}"])`); };
  const fin = async (p, m) => { ok(!p.errs.length, 'erreurs ' + m, p.errs); await p.context().close(); };

  const part = (nom, f) => f().catch(e => { bad++; n++; console.log('ARRÊT', nom, e.message.slice(0, 700)); });
  await Promise.all([part('parcours', async () => {
    const p = await open(); await shot(p, 'accueil', true); await wide(p, 'accueil'); const h0 = await txt(p, '#hero'); console.log(h0.replace(/\n+/g, ' | '));
    await p.fill('#q', 'boulangerie 8,40 hier payé par Léa'); ok(/8,40 € Boulangerie, payé par Léa, 50\/50, hier/.test(await txt(p, '#qp')), 'aperçu', await txt(p, '#qp'));
    await p.press('#q', 'Enter'); await p.waitForTimeout(80); const ex = (await keys(p, 'expenses/')).find(e => e.label === 'Boulangerie'); ok(ex?.amount === 840 && ex.payer === 'b' && ex.cat === 'resto', 'ajout rapide', ex); ok(await p.inputValue('#q') === '', 'champ vidé');
    await shot(p, 'toast'); await annule(p); ok((await st(p, ex.id)).deleted === true, 'annuler ajout'); ok(await txt(p, '#hero') === h0, 'solde revenu');
    await p.fill('#q', 'loyer parking 80 le 3 chaque mois'); await p.press('#q', 'Enter'); await p.waitForTimeout(80); await shot(p, 'rec'); await valide(p); ok((await keys(p, 'recurring/')).some(r => r.steps[0].amount === 8000 && r.day === 3), 'charge fixe créée', await keys(p, 'recurring/')); await annule(p); ok((await keys(p, 'recurring/')).length === 2, 'annuler charge');
    // modifier, partage exact, supprimer
    await clic(p, '.row:has-text("Marché du samedi")'); await shot(p, 'edit'); await p.click('.seg span:text-is("Autre")'); await p.fill('#f-exact', '10'); ok(/Ta part : 10,00 €\. Celle de Léa : 44,30 €/.test(await txt(p, '#f-part')), 'part exacte', await txt(p, '#f-part')); await shot(p, 'edit2');
    await valide(p); const e1 = await st(p, 'expenses/e1'); ok(e1.split === 'amt' && e1.shareA === 1000, 'part exacte en base', e1); await annule(p); ok((await st(p, 'expenses/e1')).split === 'pct', 'annuler modif');
    await clic(p, '.row:has-text("Marché du samedi")'); await clic(p, '[data-do=del]'); ok((await st(p, 'expenses/e1')).deleted, 'supprimé'); await annule(p); ok(!(await st(p, 'expenses/e1')).deleted, 'annuler suppression');
    // régler
    await clic(p, '[data-do=settle]'); await shot(p, 'settle'); ok(/tu verses/.test(await txt(p, '#f')) && await combien(p, '#f .setrow') === 2, 'régler tous les espaces', await txt(p, '#f')); await valide(p, 150); ok(/Quittes/.test(await txt(p, '#hero')), 'quittes'); await shot(p, 'quittes'); await wide(p, 'quittes');
    // solde de départ : "Toi" doit 20
    await p.click('#nudges [data-do=start]'); await p.fill('#f-amount', '20'); await p.click('#f .seg span:text-is("Toi")'); await shot(p, 'start'); await valide(p); ok((await st(p, 'expenses/start')).payer === 'b', 'solde départ'); ok(/Tu dois à Léa/.test(await txt(p, '#hero')) && /20,00/.test(await txt(p, '#hero')), 'je dois', await txt(p, '#hero')); await shot(p, 'dois');
    // liste : une échéance se modifie ou se supprime seule
    await clic(p, '.top [data-v=depenses]'); await shot(p, 'depenses', true); await wide(p, 'dépenses'); await p.fill('#fs', 'loyer'); await p.waitForTimeout(60); ok(await combien(p, '#list .row') === 4, 'recherche', await combien(p, '#list .row'));
    await clic(p, '#list .row'); ok(/tu ne changes que/.test(await txt(p, '#f')), 'échéance expliquée'); await p.fill('#f-amount', '950'); await valide(p); const ov = await keys(p, 'expenses/r_c2_'); ok(ov.length === 1 && ov[0].amount === 95000, 'échéance modifiée', ov); await annule(p); ok((await keys(p, 'expenses/r_c2_')).length === 0, 'annuler échéance');
    await clic(p, '#list .row'); await clic(p, '[data-do=del]'); ok((await keys(p, 'expenses/r_c2_'))[0].deleted, 'échéance supprimée'); await annule(p); await p.fill('#fs', '');
    // bilan
    await clic(p, '.top [data-v=bilan]'); await shot(p, 'bilan', true); await wide(p, 'bilan'); await clic(p, '.frise button'); await clic(p, '[data-do=month][data-n="1"]');
    await clic(p, '#b-esp .hrow [data-do=proj]'); await p.fill('#f-label', 'Canapé'); await p.fill('#f-amount', '900'); await valide(p); ok((await keys(p, 'projects/')).some(x => x.name === 'Canapé' && x.budget === 90000), 'projet');
    // réglages : charges fixes, partage, export
    await clic(p, '.top [data-v=reglages]'); await shot(p, 'reglages', true); await wide(p, 'réglages'); await clic(p, '#liens [href="#charges"]'); ok(await p.locator('#v-charges').isVisible() && await p.getAttribute('.gear', 'aria-current') === 'page', 'page charges fixes'); await shot(p, 'charges', true);
    await clic(p, '#recs .row:has-text("Loyer")'); await p.fill('#f-amount', '980'); await valide(p); const c2 = await st(p, 'recurring/c2'); ok(c2.steps.length === 2 && c2.steps[1].amount === 98000 && c2.pctA === 40, 'nouveau palier', c2);
    await clic(p, '#recs .row:has-text("Loyer")'); await clic(p, '[data-do=rec-stop]'); ok((await st(p, 'recurring/c2')).to === ym(-1), 'arrêt'); await annule(p); ok((await st(p, 'recurring/c2')).to === '', 'reprise');
    await clic(p, '#v-charges .retour'); await clic(p, '#liens [href="#couple"]'); await p.fill('#pct', '60'); await clic(p, '#fcouple [type=submit]'); ok((await st(p, 'config/couple')).pctA === 60, 'partage'); await clic(p, '#v-couple .retour');
    const [dl] = await Promise.all([p.waitForEvent('download'), p.click('#csv')]); ok(/^nos-comptes-.*csv$/.test(dl.suggestedFilename()) && fs.readFileSync(await dl.path(), 'utf8').includes('Loyer'), 'csv');
    await fin(p, 'parcours');

  }), part('saisie', async () => { // saisie au pavé
    const p = await open({}, { width: 390, height: 763 }), tape = async t => { for (const k of t) await p.click(`#pave [data-k="${k}"]`); }, val = () => p.inputValue('#amt'), dern = async l => (await keys(p, 'expenses/')).filter(e => e.label === l && e.src === 'app' && !/e\d$/.test(e.id)).at(-1);
    ok(await p.evaluate(() => document.querySelector('#pave').getBoundingClientRect().bottom <= document.querySelector('#nav').getBoundingClientRect().top + 1), 'pavé entier à l\'écran');
    await tape('007,459'); ok(await val() === '7,45', 'montant propre', await val()); await tape('<<<<'); ok(await val() === '', 'effacé', await val()); await tape(',5'); ok(await val() === '0,5', 'virgule seule', await val()); await tape('<<<');
    await p.click('#tuiles [data-cat=resto]'); ok(/Tape d'abord le montant/.test(await txt(p, '#toast')), 'montant manquant'); ok((await keys(p, 'expenses/')).length === 7, 'rien d\'ajouté');
    await tape('54,30'); await clic(p, '#tuiles [data-cat=resto]'); let e = await dern('Resto'); ok(e?.amount === 5430 && e.payer === 'a' && e.split === 'pct' && e.pctA === 50 && e.cat === 'resto' && e.date === ago(0) && !e.project, 'une touche suffit', e); ok(await val() === '' && /Ajouté : Resto, 54,30/.test(await txt(p, '#toast')), 'prêt pour la suivante');
    await annule(p); ok((await st(p, e.id)).deleted === true, 'annulé');
    await tape('12'); await p.click('#qui [data-do=payeur][data-p=b]'); await p.click('#qui [data-do=pour][data-p=a]'); await clic(p, '#tuiles [data-cat=maison]'); e = await dern('Maison'); ok(e?.payer === 'b' && e.split === 'b' && e.amount === 1200, 'payé par Léa pour Léa', e);
    ok(await p.getAttribute('#qui [data-do=payeur][data-p=a]', 'aria-pressed') === 'true' && await p.getAttribute('#qui [data-do=pour][data-p=a]', 'aria-pressed') === 'true', 'choix remis à zéro');
    await tape('9'); await p.fill('#q', 'Picard'); ok(/9,00 € Picard/.test(await txt(p, '#qp')), 'aperçu avec nom', await txt(p, '#qp')); await clic(p, '#tuiles [data-cat=courses]'); e = await dern('Picard'); ok(e?.amount === 900 && e.cat === 'courses', 'nom gardé', e);
    await p.keyboard.type('6,2'); ok(await val() === '6,2', 'clavier physique', await val()); await p.click('#tuiles .det'); ok(await p.inputValue('#f-amount') === '6,20', 'plus garde le montant', await p.inputValue('#f-amount')); await choisir(p, 'animaux'); await valide(p); e = await dern('Animaux'); ok(e?.amount === 620 && e.cat === 'animaux' && await val() === '', 'sans nom : nom de la catégorie', e);
    await fin(p, 'saisie');

  }), part('espaces', async () => {
    const s2 = { ...seed, 'projects/p2': { name: 'Appart', cats: ['logement', 'factures'], budget: 0 } }, p = await open({ seed: s2 }), tape = async t => { for (const k of t) await p.click(`#pave [data-k="${k}"]`); };
    ok((await p.locator('#esp button').allInnerTexts()).join('|') === 'Tout|🧺 Vie courante|✈️ Week-end à Lyon|🏠 Appart|+', 'espaces listés', await p.locator('#esp button').allInnerTexts());
    await clic(p, '#esp [data-id=p1]'); ok(/Léa te doit/.test(await txt(p, '#hero')) && /56,00/.test(await txt(p, '#hero')), 'solde de l\'espace', await txt(p, '#hero')); ok(await combien(p, '#recent .row') === 1, 'lignes de l\'espace');
    await tape('20'); await clic(p, '#tuiles [data-cat=resto]'); let e = (await keys(p, 'expenses/')).find(x => x.label === 'Resto'); ok(e?.project === 'p1', 'rangé dans l\'espace ouvert', e); ok(/66,00/.test(await txt(p, '#hero')), 'solde à jour');
    await clic(p, '#hero button'); ok(await p.inputValue('#f-amount') === '66,00', 'régler un seul espace', await p.inputValue('#f-amount')); await valide(p); ok(/Quittes/.test(await txt(p, '#hero')), 'espace à zéro');
    await clic(p, '#esp [data-id="*"]'); ok(!/Quittes/.test(await txt(p, '#hero')), 'les autres espaces gardent leur solde');
    await tape('60'); await p.fill('#q', 'électricité'); await p.press('#q', 'Enter'); await p.waitForTimeout(80); e = (await keys(p, 'expenses/')).find(x => x.label === 'Électricité'); ok(e?.project === 'p2' && /Appart/.test(await txt(p, '#toast')), 'rangé tout seul par catégorie', [e, await txt(p, '#toast')]);
    await clic(p, '#hero button'); await valide(p, 150); ok(/Quittes/.test(await txt(p, '#hero')), 'tout réglé'); for (const id of ['', 'p2']) { await clic(p, `#esp [data-id="${id}"]`); ok(/Quittes/.test(await txt(p, '#hero')), 'quittes dans ' + (id || 'base')); }
    await p.click('#esp .plus'); await p.fill('#f-label', 'Loyer et charges'); ok(await p.isChecked('#f [name=cats][value=logement]') && await p.isChecked('#f [name=cats][value=factures]'), 'catégories devinées'); await p.click('#f [data-do=close]');
    await clic(p, '.top [data-v=bilan]'); ok(await combien(p, '#b-esp .row') === 0, 'espace ouvert : son bilan à lui'); await clic(p, '#esp [data-id="*"]'); ok(await combien(p, '#b-esp .row') === 3, 'espaces au bilan', await combien(p, '#b-esp .row'));
    // modifier un espace, puis le supprimer : ses lignes reviennent dans l'espace de base
    await va(p, 'espaces'); await shot(p, 'espaces', true); await clic(p, '#esps [data-id=p1]'); await p.fill('#f-label', 'Lyon'); await clic(p, '.gemo summary'); await p.click('.emos label:has([value="🏖️"])'); await valide(p); e = await st(p, 'projects/p1'); ok(e.name === 'Lyon' && e.emoji === '🏖️' && e.budget === 40000, 'espace modifié', e);
    await clic(p, '#esps [data-id=p1]'); await clic(p, '[data-do=proj-del]'); ok(!await st(p, 'projects/p1') && await combien(p, '#esps .row') === 2, 'espace supprimé'); await annule(p); ok(await st(p, 'projects/p1'), 'espace rétabli');
    await fin(p, 'espaces');

  }), part('petits téléphones', async () => { // pavé entier, sans défiler
    for (const [w, h] of [[375, 600], [360, 640], [430, 800]]) { const p = await open({}, { width: w, height: h }); await wide(p, w + 'x' + h); const [pave, nav] = await p.evaluate(() => [document.querySelector('#pave').getBoundingClientRect().bottom, document.querySelector('#nav').getBoundingClientRect().top]); ok(pave <= nav + 1, 'pavé visible ' + w + 'x' + h, [pave, nav]); await p.context().close(); }

  }), part('catégories', async () => {
    const p = await open({ hash: '#reglages', seed: { ...seed, 'expenses/e8': E('Basic Fit', 2500, 12, 'a', 'autre') } });
    await clic(p, '#liens [href="#categories"]'); ok(await p.locator('#v-categories').isVisible(), 'page catégories');
    await p.click('#cats [data-do=cat-new]'); await p.fill('#f-label', 'Sport'); ok(await txt(p, '#f-ap') === '🏋️', 'symbole deviné', await txt(p, '#f-ap')); await p.fill('#f-amount', '60'); await p.fill('#f-mots', 'basic fit, piscine'); await p.click('.teintes label:nth-child(3)'); await shot(p, 'categorie'); await valide(p);
    const c = (await keys(p, 'categories/'))[0], id = c.id.slice(11); ok(c.name === 'Sport' && c.emoji === '🏋️' && c.budget === 6000 && c.hue === 75 && c.mots.join() === 'basic fit,piscine' && c.off === false, 'catégorie créée', c);
    ok(/1 dépense à ranger/.test(await txt(p, '#f')) && /Basic Fit/.test(await txt(p, '#f')), 'anciennes dépenses proposées', await txt(p, '#f')); await valide(p); ok((await st(p, 'expenses/e8')).cat === id, 'ancienne dépense rangée'); await annule(p); ok((await st(p, 'expenses/e8')).cat === 'autre', 'annuler le rangement');
    await shot(p, 'categories', true); await wide(p, 'catégories');
    await clic(p, '#cats [data-do=cat-new]'); await p.fill('#f-label', 'sport'); await valide(p); ok(/« Sport » existe déjà/.test(await txt(p, '#f-err')), 'pas deux fois le même nom', await txt(p, '#f-err')); await clic(p, '#f [data-do=close]');
    // elle sert aussitôt à la saisie, et reconnaît ses mots
    await va(p, 'accueil'); ok(/Sport/.test(await txt(p, `#tuiles [data-cat="${id}"]`)), 'nouvelle catégorie à l\'accueil'); await p.fill('#q', 'piscine 5'); await p.press('#q', 'Enter'); await p.waitForTimeout(80); ok((await keys(p, 'expenses/')).find(e => e.label === 'Piscine')?.cat === id, 'mot reconnu', (await keys(p, 'expenses/')).find(e => e.label === 'Piscine'));
    // renommer une catégorie d'origine, en masquer une autre
    await va(p, 'categories'); await clic(p, '#cats [data-id=courses]'); await p.fill('#f-label', 'Supermarché'); await p.fill('#f-amount', '450'); await valide(p); const co = await st(p, 'categories/courses'); ok(co?.name === 'Supermarché' && co.budget === 45000 && co.hue === 135, 'catégorie d\'origine renommée', co);
    await clic(p, '#cats [data-id=animaux]'); ok(!await combien(p, '[data-do=cat-del]'), 'une catégorie d\'origine se masque, ne se supprime pas'); await p.check('#f-off'); await valide(p); ok(/1 masquée/.test(await txt(p, '#cats')), 'masquée');
    await va(p, 'accueil'); ok(/Supermarché/.test(await txt(p, '#tuiles [data-cat=courses]')), 'nouveau nom partout'); await clic(p, '#tuiles .det'); ok(!await combien(p, '#f-cats [value=animaux]') && await combien(p, `#f-cats [value="${id}"]`) === 1, 'choix à jour');
    // en créer une au milieu d'une saisie : rien n'est perdu
    await p.fill('#f-amount', '12'); await p.fill('#f-note', 'à garder'); await p.click('#f .seg span:text-is("Léa")'); await clic(p, '#f [data-do=cat-new]'); await p.click('#f [data-do=close]'); ok(await p.inputValue('#f-note') === 'à garder', 'retour à la fiche');
    await clic(p, '#f [data-do=cat-new]'); await p.fill('#f-label', 'Jardin'); await valide(p); ok(await p.inputValue('#f-note') === 'à garder' && await p.inputValue('#f-amount') === '12,00' && /Jardin/.test(await txt(p, '#f-catn')), 'fiche retrouvée', await txt(p, '#f')); await valide(p);
    const j = (await keys(p, 'categories/')).find(x => x.name === 'Jardin'), e = (await keys(p, 'expenses/')).find(x => x.note === 'à garder'); ok(e?.cat === j.id.slice(11) && e.amount === 1200 && e.payer === 'b' && e.label === 'Jardin', 'dépense dans la catégorie créée', [e, j]);
    // supprimer : les dépenses passent dans Autre
    await va(p, 'categories'); await clic(p, `#cats [data-id="${id}"]`); await clic(p, '[data-do=cat-del]'); ok(!await st(p, 'categories/' + id) && /1 dépense passe dans Autre/.test(await txt(p, '#toast')), 'catégorie supprimée', await txt(p, '#toast')); await annule(p); ok((await st(p, 'categories/' + id))?.name === 'Sport', 'catégorie rétablie');
    await fin(p, 'catégories');

  }), part('dépenses', async () => { // filtres, rangement en bloc, charges fixes sur une ligne
    const p = await open({ hash: '#depenses', seed: { ...seed, 'recurring/c3': { label: 'Électricité', cat: 'factures', payer: 'b', split: 'pct', pctA: 50, day: 1, from: ym(-2), to: '', every: 1, steps: [{ from: ym(-2), amount: 5000 }] } } });
    const k = `[data-k="fixes:${ym(-1)}"]`; ok(/3 charges fixes/.test(await txt(p, k)) && /979,99/.test(await txt(p, k)), 'charges fixes groupées', await txt(p, k)); await clic(p, k); ok(await combien(p, '.dedans .row') === 3, 'elles se déplient'); await clic(p, '.dedans .row:has-text("Loyer")'); ok(await p.inputValue('#f-amount') === '900,00', 'et s\'ouvrent'); await clic(p, '#f [data-do=close]'); await clic(p, k);
    await p.selectOption('#fc', 'courses'); await p.waitForTimeout(80); ok(/130,42 €/.test(await txt(p, '#fres')) && /2 dépenses/.test(await txt(p, '#fres')) && await combien(p, '#fres .frise button') === 12, 'une catégorie : total et douze mois', await txt(p, '#fres')); await shot(p, 'filtre', true);
    await clic(p, `#fres [data-ym="${ym(0)}"]`); ok(/54,30 €/.test(await txt(p, '#fres')) && await p.inputValue('#fm') === ym(0), 'un mois touché filtre', await txt(p, '#fres')); await clic(p, `#fres [data-ym="${ym(0)}"]`); ok(await p.inputValue('#fm') === '', 'touché encore, il s\'enlève');
    await clic(p, '[data-do=effacer]'); ok(!await p.locator('#fres').isVisible() && await p.inputValue('#fc') === '', 'filtres effacés');
    await p.selectOption('#fp', 'b'); await p.waitForTimeout(80); ok(!/Marché du samedi/.test(await txt(p, '#list')) && /Pizzeria/.test(await txt(p, '#list')), 'payé par Léa'); await clic(p, '[data-do=effacer]');
    await p.fill('#fs', '38,5'); await p.waitForTimeout(80); ok(/Pizzeria/.test(await txt(p, '#list')) && await combien(p, '#list .row') === 1, 'chercher un montant'); await p.fill('#fs', 'zzz'); await p.waitForTimeout(80); ok(/Aucune ligne ne correspond/.test(await txt(p, '#list')), 'rien trouvé');
    await p.fill('#fs', 'courses'); await p.waitForTimeout(80); await clic(p, '[data-do=ranger]'); ok(/Ranger 2 dépenses/.test(await txt(p, '#f')), 'ranger en bloc', await txt(p, '#f')); await valide(p); ok(/Choisis une catégorie/.test(await txt(p, '#f-err')), 'il faut choisir'); await choisir(p, 'maison'); await p.selectOption('#f-proj', 'p1'); await valide(p, 150);
    let x = [await st(p, 'expenses/e1'), await st(p, 'expenses/e6')]; ok(x.every(e => e.cat === 'maison' && e.project === 'p1') && x[0].label === 'Marché du samedi' && x[0].amount === 5430, 'rangées', x); await annule(p, 150); x = [await st(p, 'expenses/e1'), await st(p, 'expenses/e6')]; ok(x.every(e => e.cat === 'courses' && !e.project), 'annuler le rangement', x);
    // l'autre corrige une de ces lignes pendant que la fenêtre est ouverte : sa correction reste, à l'aller comme au retour
    await clic(p, '[data-do=ranger]'); await choisir(p, 'maison'); await p.evaluate(x => __f.ecrire('expenses/e6', x), E('Courses du mois', 7000, 40, 'a', 'courses', { by: 'b' })); await p.waitForTimeout(60); await valide(p, 150);
    x = await st(p, 'expenses/e6'); ok(x.cat === 'maison' && x.amount === 7000 && x.label === 'Courses du mois', 'ranger garde la correction de l\'autre', x); await annule(p, 150); x = await st(p, 'expenses/e6'); ok(x.cat === 'courses' && x.amount === 7000, 'annuler aussi', x);
    await fin(p, 'dépenses');

  }), part('bilan', async () => { // cent euros de courses par mois depuis six mois, et un canapé ce mois-ci
    const s = { ...couple, 'categories/courses': { name: 'Courses', emoji: '🛒', hue: 135, budget: 8000, mots: [], off: false, at: 1 }, 'expenses/k': { ...E('Canapé', 30000, 0, 'b', 'maison'), date: ym(0) + '-01' } }; for (let k = 0; k < 7; k++) s['expenses/m' + k] = { ...E('Marché', 10000, 0, 'a', 'courses'), date: ym(-k) + '-01' };
    const p = await open({ hash: '#bilan', seed: s }), an = ym(0).slice(0, 4), dans = [0, 1, 2, 3, 4, 5, 6].filter(k => ym(-k).startsWith(an)).length, eur = v => v.toLocaleString('fr-FR').replace(/[\u00a0\u202f]/g, ' ') + ' €';
    ok(/400 €/.test(await txt(p, '#b-somme')) && /300 € de plus que d'habitude/.test(await txt(p, '#b-somme')), 'le mois et l\'habitude', await txt(p, '#b-somme')); await shot(p, 'bilan-mois', true);
    ok((await p.locator('#b-cats .cat .n').allInnerTexts()).join() === 'Maison,Courses' && /Budget dépassé de 20 €/.test(await txt(p, '#b-cats')), 'catégories et budget', await txt(p, '#b-cats'));
    ok(/Léa a avancé 100 € de plus que sa part/.test(await txt(p, '#b-qui')), 'qui a payé', await txt(p, '#b-qui'));
    await clic(p, '#mprev'); ok(/100 €/.test(await txt(p, '#b-somme')) && /Comme d'habitude/.test(await txt(p, '#b-somme')) && await p.getAttribute(`#b-somme [data-ym="${ym(-1)}"]`, 'aria-pressed') === 'true', 'mois d\'avant', await txt(p, '#b-somme')); await clic(p, '#mnext'); ok(await p.isDisabled('#mnext'), 'pas de mois à venir');
    await clic(p, '[data-do=duree][data-v=an]'); ok((await txt(p, '#mname')) === an && (await txt(p, '#b-somme')).includes(eur(dans * 100 + 300)) && !/Budget/.test(await txt(p, '#b-cats')), 'année', await txt(p, '#b-somme')); await shot(p, 'bilan-annee', true); await clic(p, '[data-do=duree][data-v=mois]');
    await clic(p, '#b-tab summary'); ok(await combien(p, '#b-tab tbody tr') === 7, 'tableau', await combien(p, '#b-tab tbody tr'));
    await clic(p, '#b-cats [data-cat=courses]', 150); ok(await p.locator('#v-depenses').isVisible() && await p.inputValue('#fc') === 'courses' && await p.inputValue('#fm') === ym(0) && await combien(p, '#list .row') === 1, 'une catégorie ouvre ses dépenses', await txt(p, '#fres'));
    await va(p, 'bilan'); await clic(p, '#b-cats .lien'); ok(await p.locator('#v-categories').isVisible(), 'du bilan aux catégories');
    await fin(p, 'bilan');

  }), part('banque', async () => { // trois paquets : en commun, remboursements, perso
    const p = await open({ hash: '#banque' }); await p.waitForTimeout(150); await shot(p, 'banque', true); await wide(p, 'banque'); console.log((await txt(p, '#bank')).replace(/\n+/g, ' | '));
    const l = nom => p.locator('.tri', { hasText: nom }); ok(await combien(p, '.bk') === 1 && await combien(p, '.tri') === 4 && (await p.locator('.paquet h3').allInnerTexts()).join() === 'En commun ?,Remboursements ?,Perso ?', 'lignes', await p.locator('.paquet h3').allInnerTexts()); ok((await st(p, 'data/users/a/prefs')).since === ago(14), 'prefs conservées'); ok(await txt(p, '#badge') === '5', 'pastille');
    await clic(p, '.bk:has-text("Marche") [data-do=b-same]'); ok((await st(p, 'expenses/e1')).ps === '904', 'doublon relié'); await annule(p, 150); ok(!(await st(p, 'expenses/e1')).ps && await combien(p, '.bk') === 1, 'doublon délié'); await clic(p, '[data-do=b-other]'); ok(await combien(p, '.bk') === 0 && await l('Marche').count() === 1, 'finalement une autre');
    await clic(p, '.tri:has-text("Bar Des Amis") .fiche'); ok(/Bar Des Amis/.test(await txt(p, '#f h2')) && !await combien(p, '#f-monthly'), 'détail'); await valide(p, 150); ok((await keys(p, 'expenses/')).some(e => e.ps === '901' && e.amount === 2685 && e.payer === 'a'), 'commun'); ok((await st(p, 'data/users/a/rules')).map['bar des']?.do === 'share', 'règle', await st(p, 'data/users/a/rules'));
    await annule(p, 150); ok(await l('Bar Des Amis').count() === 1, 'annuler banque'); ok(!(await st(p, 'data/users/a/rules')).map['bar des'], 'règle oubliée');
    await clic(p, '.tri:has-text("Bar Des Amis") .ghost', 150); ok((await st(p, 'data/users/a/seen')).ids['901'] && (await st(p, 'data/users/a/rules')).map['bar des']?.do === 'perso' && !(await keys(p, 'expenses/')).some(e => e.ps === '901' && !e.deleted), 'perso d\'une touche'); await annule(p, 150);
    await clic(p, '.tri:has-text("Salle de Sport") .ghost', 150); ok((await keys(p, 'expenses/')).some(e => e.ps === '903' && e.cat === 'sante' && !e.deleted), 'commun d\'une touche'); await annule(p, 150); ok(await l('Salle de Sport').count() === 1, 'et retour');
    await clic(p, '.tri:has-text("Carrefour") .fiche'); await p.click('#f [name=split][value=b] + span'); await valide(p, 150); ok((await keys(p, 'expenses/')).some(e => e.ps === '900' && e.split === 'b'), 'détail banque'); ok((await st(p, 'expenses/ps900'))?.ps === '900', 'triée sur deux téléphones, elle ne compterait qu\'une fois');
    await clic(p, '.valider[data-k=pay]', 150); ok((await keys(p, 'expenses/')).some(e => e.ps === '902' && e.type === 'remboursement' && e.payer === 'a'), 'virement en remboursement');
    await clic(p, '.valider[data-k=perso]', 150); ok(!(await keys(p, 'expenses/')).some(e => e.ps === '903' && !e.deleted) && (await st(p, 'data/users/a/seen')).ids['903'], 'perso non partagé'); const regles = JSON.stringify((await st(p, 'data/users/a/rules')).map);
    await clic(p, '.valider[data-k=share]', 150); ok(await combien(p, '.tri') === 0 && /Tout est trié/.test(await txt(p, '#bank')) && !await p.locator('#badge').isVisible(), 'tout trié', await txt(p, '#bank')); ok(JSON.stringify((await st(p, 'data/users/a/rules')).map) === regles, 'valider en bloc n\'apprend pas de règle'); await shot(p, 'banque2', true);
    await fin(p, 'banque');

  }), part('fiche de banque', async () => { // ce qu'on corrige dans la fiche d'une ligne de banque est ce qui est noté
    let p = await open({ hash: '#banque' }), e; const note = async ps => (await keys(p, 'expenses/')).find(x => x.ps === ps && !x.deleted);
    await clic(p, '.tri:has-text("Bar Des Amis") .fiche'); ok(!/Qui a payé/.test(await txt(p, '#f')), 'on sait déjà qui a payé'); await p.fill('#f-amount', '20'); await p.fill('#f-date', ago(5)); await p.fill('#f-note', 'sans le café'); await valide(p, 150);
    e = await note('901'); ok(e?.amount === 2000 && e.date === ago(5) && e.note === 'sans le café' && e.payer === 'a', 'montant, date et note corrigés', e);
    await clic(p, '.tri:has-text("60,00") .fiche'); ok(/Tu rends de l'argent à Léa\./.test(await txt(p, '#f')) && !/Qui a rendu/.test(await txt(p, '#f')), 'virement expliqué', await txt(p, '#f')); await shot(p, 'virement');
    await p.fill('#f-amount', '50'); await p.selectOption('#f-proj', 'p1'); await valide(p, 150); e = await note('902'); ok(e?.type === 'remboursement' && e.amount === 5000 && e.project === 'p1' && e.payer === 'a', 'remboursement corrigé', e); await annule(p, 150);
    await clic(p, '.tri:has-text("60,00") .fiche'); await clic(p, '[data-do=tx-achat]'); await p.fill('#f-label', 'Billets de train'); await choisir(p, 'transport'); await valide(p, 150); e = await note('902'); ok(e?.type === 'depense' && e.label === 'Billets de train' && e.amount === 6000 && e.cat === 'transport', 'finalement un achat', e);
    await fin(p, 'fiche de banque');
    // sans date de départ, rien de ce qui attend n'est caché
    const { 'data/users/a/prefs': _, ...sans } = seed; p = await open({ hash: '#banque', seed: { ...sans, 'data/users/a/inbox': { at: 1, items: [T('990', 'Picard', 1500, 20)] } } }); ok(/Picard/.test(await txt(p, '#bank')) && await p.inputValue('#since') === ago(20), 'achat de plus de deux semaines visible', await txt(p, '#bank')); await fin(p, 'sans date de départ');

  }), part('réglé puis viré', async () => { // « Tout régler » note un remboursement par espace, la banque ne montre qu'un virement
    const p = await open(), quittes = async () => /Quittes/.test(await txt(p, '#hero')); await clic(p, '[data-do=settle]'); await valide(p, 150); const l = (await keys(p, 'expenses/')).filter(e => e.type === 'remboursement'), n = L.balance(l); ok(l.length === 2 && l[0].lot && l[0].lot === l[1].lot && await quittes(), 'réglés ensemble', l);
    await p.evaluate(x => __f.ecrire('data/users/a/inbox', x), { at: 2, items: [T('970', 'Virement Léa', Math.abs(n), 0, { out: n > 0, partner: true, cat: 'autre', do: 'pay' })] }); await p.waitForTimeout(60); await va(p, 'banque'); ok(await combien(p, '.bk') === 1 && /Ressemble à ce que vous avez réglé le/.test(await txt(p, '.bk')), 'un seul virement pour les deux', await txt(p, '#bank')); await shot(p, 'regle-puis-vire');
    const liens = async () => Promise.all(l.map(async e => (await st(p, e.id)).ps || '')); await clic(p, '[data-do=b-same]', 150); ok((await liens()).join() === '970,970' && await combien(p, '.bk, .tri') === 0, 'les deux sont reliés', await liens()); await va(p, 'accueil'); ok(await quittes(), 'toujours quittes', await txt(p, '#hero'));
    await annule(p, 150); ok((await liens()).join() === ',' && await quittes(), 'annulé', await liens()); await fin(p, 'réglé puis viré');

  }), part('charge fixe ou achat', async () => { // le prélèvement du 1er arrive parfois la veille, et il ne compte qu'une fois
    const quand = ago(-2), c = { label: 'Crèche', cat: 'bebe', payer: 'a', split: 'pct', pctA: 50, day: +quand.slice(8), from: ym(-2), to: '', every: 1, steps: [{ from: ym(-2), amount: 45000 }] };
    const p = await open({ hash: '#banque', seed: { ...seed, 'recurring/c9': c, 'data/users/a/inbox': { at: 1, items: [T('980', 'Creche Les Lutins', 45000, 0), T('981', 'Eau De Montval', 3100, 1, { cat: 'factures' })] } } });
    ok(/Ressemble à « Crèche », ta charge fixe de/.test(await txt(p, '.bk')), 'l\'échéance d\'après-demain est reconnue', await txt(p, '#bank')); await clic(p, '.bk [data-do=b-same]', 150); const e = await st(p, 'expenses/r_c9_' + quand.slice(0, 7)); ok(e?.ps === '980' && e.date === quand && e.amount === 45000, 'reliée à son mois', e);
    ok(/peut-être une charge fixe/.test(await txt(p, '.tri:has-text("Eau")')), 'signalée'); await clic(p, '[data-do=toujours]'); await p.fill('#f-mag', 'Eau de Montval'); await valide(p, 200);
    ok((await st(p, 'data/users/a/rules')).map['eau de']?.auto === true && !(await keys(p, 'expenses/')).some(x => x.ps === '981') && /peut-être une charge fixe/.test(await txt(p, '.paquet:has-text("En commun ?")')), 'même « toujours en commun », elle attend ton accord', await txt(p, '#bank')); await fin(p, 'charge fixe ou achat');

  }), part('cas particulier', async () => { // un partage ou un espace choisi pour un achat ne devient pas la règle du magasin
    const p = await open({ hash: '#banque', seed: { ...seed, 'projects/p2': { name: 'Appart', cats: ['maison'], budget: 0 }, 'data/users/a/inbox': { at: 1, items: [T('960', 'Ikea Valmont', 5000, 1), T('961', 'Ikea Montval', 7000, 2)] } } }), note = async ps => (await keys(p, 'expenses/')).find(x => x.ps === ps && !x.deleted);
    await clic(p, '.tri:has-text("Ikea Valmont") .fiche'); await p.click('#f [name=split][value=b] + span'); await p.selectOption('#f-proj', 'p1'); await valide(p, 150); let e = await note('960'); ok(e?.split === 'b' && e.project === 'p1', 'pour cet achat', e); ok(!await combien(p, '#plus'), '« Toujours » ne se propose que pour votre partage habituel');
    await clic(p, '[data-do=toujours]'); await p.check('#f [value=ikea]'); await valide(p, 200); e = await note('961'); ok(e?.auto === true && e.split === 'pct' && e.pctA === 50 && e.project === 'p2', 'rangé seul : partage habituel, espace de la catégorie', e); const r = (await st(p, 'data/users/a/rules')).map.ikea; ok(r?.split === 'pct' && !r.project && r.auto === true, 'règle sans l\'exception', r); await fin(p, 'cas particulier');

  }), part('catégorie en route', async () => { // en créer une ne défait rien de ce qui était choisi
    const p = await open({ hash: '#banque', seed: { ...seed, 'data/users/a/inbox': { at: 1, items: [T('920', 'Uber Eats', 2314, 1), T('921', 'Uber Eats', 4062, 4), T('922', 'Uber Eats', 2294, 8)] } } }), creer = async nom => { if (!await p.evaluate(() => document.getElementById('f-cats').open)) await p.click('#f-cats summary'); await clic(p, '#f [data-do=cat-new]'); await p.fill('#f-label', nom); await valide(p); return (await keys(p, 'categories/')).find(c => c.name === nom).id.slice(11); };
    await clic(p, '.tri:has-text("Uber Eats") .fiche'); await p.locator('#f [name=lot]').nth(1).uncheck(); let id = await creer('Livraisons'); ok((await p.locator('#f [name=lot]').evaluateAll(l => l.map(x => x.checked))).join() === 'true,false,true', 'achat décoché, toujours décoché'); await valide(p, 200); const l = (await keys(p, 'expenses/')).filter(e => e.src === 'banque' && !e.deleted); ok(l.map(e => e.ps).sort().join() === '920,922' && l.every(e => e.cat === id), 'deux sur trois', l);
    await va(p, 'charges'); await clic(p, '#recs .row:has-text("Loyer")'); await p.fill('#f-amount', '980'); await p.fill('#f-from', ym(1)); id = await creer('Toit'); ok(await p.inputValue('#f-from') === ym(1) && await p.inputValue('#f-amount') === '980,00', 'le mois choisi reste', await p.inputValue('#f-from')); await valide(p); const c2 = await st(p, 'recurring/c2'); ok(c2.cat === id && c2.steps.length === 2 && c2.steps[1].from === ym(1) && c2.steps[1].amount === 98000, 'nouveau montant le mois prochain seulement', c2);
    await va(p, 'depenses'); await p.fill('#fs', 'courses'); await p.waitForTimeout(80); await clic(p, '[data-do=ranger]'); await p.selectOption('#f-proj', 'p1'); id = await creer('Vrac'); ok(await p.inputValue('#f-proj') === 'p1', 'l\'espace choisi reste'); await valide(p, 150); const x = [await st(p, 'expenses/e1'), await st(p, 'expenses/e6')]; ok(x.every(e => e.cat === id && e.project === 'p1'), 'rangées', x); await fin(p, 'catégorie en route');

  }), part('lots', async () => { // plusieurs achats du même magasin, et une validation en bloc qui se confirme
    const p = await open({ hash: '#banque', seed: { ...seed, 'data/users/a/inbox': { at: 1, items: [T('920', 'Uber Eats', 2314, 1), T('921', 'Uber Eats', 4062, 4), T('922', 'Uber Eats', 2294, 8), T('923', 'Picard', 6373, 2), T('924', 'Castorama', 2090, 3), T('925', 'Auchan', 12737, 5), T('926', 'Ikea', 5000, 6)] } } });
    ok(await combien(p, '.tri') === 5 && /86,70/.test(await txt(p, '.tri:has-text("Uber Eats")')), 'un magasin, une ligne', await txt(p, '#bank')); await clic(p, '.tri:has-text("Uber Eats") .fiche'); ok(await combien(p, '#f [name=lot]') === 3, 'ses trois achats'); await shot(p, 'lot');
    await p.locator('#f [name=lot]').nth(1).uncheck(); await choisir(p, 'sorties'); await p.fill('#f-label', 'Livraison'); await valide(p, 200); let l = (await keys(p, 'expenses/')).filter(e => e.label === 'Livraison'); ok(l.length === 2 && l.every(e => e.cat === 'sorties') && l.map(e => e.ps).sort().join() === '920,922', 'deux sur trois', l);
    ok(/noté « Livraison »/.test(await txt(p, '.tri:has-text("Uber Eats")')), 'nom retenu pour la suite', await txt(p, '.tri:has-text("Uber Eats")')); await annule(p, 200); ok(/86,70/.test(await txt(p, '.tri:has-text("Uber Eats")')), 'les trois reviennent');
    const avant = (await keys(p, 'expenses/')).filter(e => !e.deleted).length; await clic(p, '.valider[data-k=share]'); ok(/7 achats, soit 348,70 €/.test(await txt(p, '#f')), 'confirmation', await txt(p, '#f')); await shot(p, 'valider'); await clic(p, '#f .foot [data-do=close]'); ok((await keys(p, 'expenses/')).filter(e => !e.deleted).length === avant, 'pas encore');
    await clic(p, '.valider[data-k=share]'); await valide(p, 350); ok((await keys(p, 'expenses/')).filter(e => !e.deleted).length === avant + 7 && await combien(p, '.tri') === 0, 'les sept d\'un coup'); await annule(p, 350); ok((await keys(p, 'expenses/')).filter(e => !e.deleted).length === avant && await combien(p, '.tri') === 5, 'et retour en arrière');
    await fin(p, 'lots');

  }), part('toujours', async () => { // des magasins qui entrent sans demander
    const p = await open({ hash: '#banque', seed: { ...seed, 'data/users/a/inbox': { at: 1, items: [T('950', 'Carrefour Valmont', 4010, 1), T('951', 'Carrefour City', 1220, 3), T('952', 'Lidl 1234', 3050, 2), T('953', 'Jow', 7474, 4), T('954', 'Lidl Montval', 990, 5), T('955', 'Zolya 1234', 3000, 6), T('956', 'Zolya Montval', 1500, 5), T('957', 'Bistrot Lune', 2100, 6)] } } }), vifs = async () => (await keys(p, 'expenses/')).filter(e => e.src === 'banque' && !e.deleted), regles = async () => (await st(p, 'data/users/a/rules')).map;
    await clic(p, '[data-do=toujours]'); ok(/Carrefour\n2 à trier/.test(await txt(p, '#f')), 'magasins proposés', await txt(p, '#f')); await shot(p, 'toujours'); await p.check('#f [value=carrefour]'); await valide(p, 200); let l = await vifs(); ok(l.length === 2 && l.every(e => e.auto === true && e.cat === 'courses' && e.payer === 'a'), 'tous les Carrefour', l); ok((await regles()).carrefour?.auto === true && /Carrefour : toujours en commun\. 2 achats rangés/.test(await txt(p, '#toast')), 'règle de marque', await txt(p, '#toast'));
    ok(/Carrefour/.test(await txt(p, '#toujt')), 'rappelé en haut'); await annule(p, 200); ok((await vifs()).length === 0 && !(await regles()).carrefour, 'annuler : lignes et règle');
    await clic(p, '[data-do=toujours]'); await p.fill('#f-mag', 'Lidl'); await valide(p, 200); l = await vifs(); ok(l.map(e => e.ps).sort().join() === '952,954' && (await regles()).lidl?.auto === true && !(await regles()).lidl.tout, 'une enseigne tapée vaut pour tous ses magasins', [l, await regles()]);
    await clic(p, '[data-do=toujours]'); await p.fill('#f-mag', 'Zolya'); await valide(p, 200); l = await vifs(); ok(l.map(e => e.ps).sort().join() === '952,954,955,956' && (await regles()).zolya?.tout === true, 'un nom court tapé aussi', [l, await regles()]);
    await va(p, 'depenses'); await clic(p, '#list .row:has-text("Lidl")'); ok(/toujours en commun/.test(await txt(p, '#f')), 'on sait pourquoi elle est là'); await clic(p, '#f [data-do=close]'); await va(p, 'banque');
    await clic(p, '[data-do=toujours]'); ok(await p.isChecked('#f [value=lidl]'), 'coché'); await p.uncheck('#f [value=lidl]'); await valide(p, 150); ok((await regles()).lidl?.auto === false && (await regles()).lidl.do === 'share', 'on peut revenir en arrière', await regles());
    await clic(p, '.tri:has-text("Jow") .fiche'); await valide(p, 150); await clic(p, '#plus', 150); ok((await regles()).jow?.auto === true, 'toujours, depuis le message', await regles());
    await p.click('#toast span'); await clic(p, '#rulesbox summary'); await clic(p, '[data-do=rule-del][data-k=jow]', 150); ok(!(await regles()).jow, 'règle oubliée'); await annule(p, 150); ok((await regles()).jow?.auto === true, 'et rétablie');
    await p.fill('#since', ago(2)); await p.waitForTimeout(150); ok((await st(p, 'data/users/a/prefs')).since === ago(2) && !/Bistrot/.test(await txt(p, '#bank')), 'date de départ');
    await fin(p, 'toujours');

  }), part('virements', async () => { // l'espace indiqué avec la ligne passe avant le plus gros solde
    const v = (id, amount, x) => T(id, 'Virement Léa', amount, 1, { partner: true, cat: 'autre', do: 'pay', ...x });
    let p = await open({ hash: '#banque', seed: { ...seed, 'projects/p1': { name: 'Appart', cats: ['logement'], budget: 0 }, 'data/users/a/inbox': { at: 1, items: [v('910', 1100, { project: 'p1' }), v('911', 1200, { project: '' }), v('912', 1300, { project: 'parti' })] } } });
    ok(/Appart/.test(await txt(p, '.tri:has-text("11,00")')), 'espace du virement affiché', await txt(p, '#bank')); ok(!/Appart/.test(await txt(p, '.tri:has-text("13,00")')), 'espace inconnu tu');
    await clic(p, '.valider[data-k=pay]', 250); const ex = Object.fromEntries((await keys(p, 'expenses/')).filter(e => e.ps).map(e => [e.ps, e])); ok(ex['910']?.project === 'p1' && ex['911']?.project === '' && typeof ex['912']?.project === 'string' && ex['912'].project !== 'parti', 'virements rangés', ex); await fin(p, 'virements');
    // le même virement, déjà venu du relevé de Léa : compté une fois, et son lien d'origine reste
    p = await open({ hash: '#banque', seed: { ...seed, 'expenses/v1': { type: 'remboursement', label: 'Remboursement', amount: 6000, date: ago(5), payer: 'a', src: 'banque', ps: 'rabc', by: 'b', at: 1, deleted: false } } });
    ok(/Ressemble à un remboursement noté/.test(await txt(p, '.bk:has-text("60,00")')), 'virement reconnu', await txt(p, '#bank')); await clic(p, '.bk:has-text("60,00") [data-do=b-same]', 150); ok((await st(p, 'expenses/v1')).ps === 'rabc' && (await st(p, 'data/users/a/seen')).ids['902'] && !await combien(p, '.bk:has-text("60,00")'), 'compté une seule fois', await st(p, 'expenses/v1')); await fin(p, 'virement en double');

  }), part('relevé', async () => { // Léa choisit le PDF de sa banque : lu sur place, trié par elle, rien de privé en base
    const pdf = async h => { const q = await b.newPage(); await q.setContent(h); const x = await q.pdf({ format: 'A4', margin: { top: '15mm', bottom: '15mm', left: '12mm', right: '12mm' } }); await q.close(); return x; };
    const M = ym(-1), bout = M + '-' + L.lastDay(M), ops = [...R.OPS(M), { d: M + '-04', k: 'prlv', n: -91200, t: 'LOYER AGENCE LUNE' }].sort((x, y) => (x.d < y.d ? -1 : 1)), hA = R.html('A', ops, 123456, bout);
    const s = { ...seed, 'expenses/t1': E('Ancienne ligne', 1000, 75, 'a', 'courses', { src: 'tricount' }), 'expenses/m1': { ...E('Ikea', 123456, 0, 'b', 'maison'), date: M + '-17' } };
    const p = await open({ place: LEA, hash: '#banque', seed: s }), appels = []; p.on('request', r => appels.push(r.method() + ' ' + r.url()));
    const donner = async (buffer, name = 'releve.pdf') => { await p.setInputFiles('#pdf', { name, mimeType: 'application/pdf', buffer }); await p.waitForFunction(() => S.lecture && !S.lecture.encours, null, { timeout: 15000 }); await p.waitForTimeout(150); }, local = () => p.evaluate(() => JSON.parse(localStorage.getItem('nc:tri'))), vifs = async () => (await keys(p, 'expenses/')).filter(e => e.src === 'banque' && !e.deleted);
    ok(/Télécharge le relevé en PDF/.test(await txt(p, '#relv')) && await p.inputValue('#since') === ago(74) && /restent sur ton téléphone/.test(await txt(p, '#btxt')), 'mode d\'emploi', await txt(p, '#relv')); await shot(p, 'releve-vide', true);
    const pA = await pdf(hA); await donner(pA); ok(/12 opérations lues, du 2 .* au 28 .*\. Le total tombe juste\./.test(await txt(p, '#pdfr')) && /11 achats à trier, 1 rentrée d'argent ignorée/.test(await txt(p, '#pdfr')), 'relevé lu', await txt(p, '#pdfr')); await shot(p, 'releve', true); await wide(p, 'relevé');
    ok(await combien(p, '.bk') === 2 && /Loyer.*prévue à 900,00/s.test(await txt(p, '.bk:has-text("Loyer")')) && /Ikea/.test(await txt(p, '.bk:has-text("Ikea")')), 'déjà dans les comptes', await txt(p, '#bank')); ok(await combien(p, '.paquet:has-text("En commun ?") .tri') === 3 && await combien(p, '.paquet:has-text("Remboursements ?") .tri') === 1, 'paquets', await txt(p, '#bank'));
    ok(!(await keys(p, 'data/users/b')).length && (await local()).inbox.length === 11, 'rien en base avant qu\'elle trie', await keys(p, 'data/users/b')); ok(appels.every(a => /^GET http:\/\/127\.0\.0\.1.*\/vendor\/pdf/.test(a)), 'le PDF ne part nulle part', appels);
    // la charge fixe prend son vrai montant du mois
    await clic(p, '.bk:has-text("Loyer") [data-do=b-same]', 150); let r = await st(p, 'expenses/r_c2_' + M); ok(r?.amount === 91200 && /^r/.test(r.ps) && /912,00 € ce mois-ci/.test(await txt(p, '#toast')), 'charge fixe au vrai montant', r); await annule(p, 150); ok(!await st(p, 'expenses/r_c2_' + M) && await combien(p, '.bk') === 2, 'annulé'); await clic(p, '.bk:has-text("Loyer") [data-do=b-same]', 150); await clic(p, '.bk:has-text("Ikea") [data-do=b-same]', 150); ok(/^r/.test((await st(p, 'expenses/m1')).ps), 'achat déjà noté, relié');
    await clic(p, '.valider[data-k=share]', 200); let l = await vifs(); ok(['Carrefour Valmont', 'Edf Clients Particuliers', 'Brasserie Du Port'].every(x => l.some(e => e.label === x && e.payer === 'b' && e.split === 'pct')), 'mis en commun', l); await clic(p, '.valider[data-k=pay]', 200); ok((await vifs()).some(e => e.type === 'remboursement' && e.amount === 28100 && e.payer === 'a'), 'virement de Sam'); await clic(p, '.valider[data-k=perso]', 200);
    ok(/Tout est trié/.test(await txt(p, '#bank')), 'tout trié', await txt(p, '#bank')); const prive = await keys(p, 'data/users/b'), ids = prive.find(x => x.id === 'data/users/b/seen')?.ids || {}; ok(prive.length === 1 && Object.keys(ids).length === 11 && Object.entries(ids).every(([k, d]) => /^r[a-z0-9]+$/.test(k) && L.validDate(d)), 'en base : des empreintes, jamais un nom', prive);
    await donner(pA); ok(/0 achat à trier, 11 déjà connus/.test(await txt(p, '#pdfr')) && await combien(p, '.tri') === 0, 'le même relevé deux fois', await txt(p, '#pdfr')); await p.reload(); await p.waitForTimeout(300);
    // un magasin toujours en commun se range dès la lecture
    await clic(p, '[data-do=toujours]'); await p.fill('#f-mag', 'Carrefour'); await valide(p, 150); ok((await local()).rules.carrefour?.auto === true && !(await keys(p, 'data/users/b')).some(x => x.id.endsWith('rules')), 'ses règles restent chez elle', await local());
    await donner(await pdf(R.html('C', [{ d: M + '-20', k: 'cb', n: -1200, t: 'CARREFOUR VALMONT' }, { d: M + '-21', k: 'cb', n: -2500, t: 'PICARD' }], 50000, bout))); l = await vifs(); ok(/1 achat à trier, 1 rangé tout seul/.test(await txt(p, '#pdfr')) && l.some(e => e.amount === 1200 && e.auto === true && e.label === 'Carrefour'), 'rangé tout seul', [await txt(p, '#pdfr'), l]);
    await p.reload(); await p.waitForTimeout(300); ok(/Picard/.test(await txt(p, '#bank')) && /Carrefour/.test(await txt(p, '#toujt')), 'ce qui reste et ses règles survivent à la fermeture', await txt(p, '#bank')); // la fausse base, elle, repart de zéro
    // ce qui ne va pas est dit clairement
    await donner(await pdf(hA.replace('45,20', '46,20'))); ok(/pas pu vérifier le total/.test(await txt(p, '#pdfr')), 'total faux signalé', await txt(p, '#pdfr'));
    ok(!(await vifs()).length && /58,20 € .*montant à vérifier/.test(await txt(p, '.tri:has-text("Carrefour Valmont")')), 'rien ne se range tout seul sans total vérifié', await txt(p, '#bank')); await clic(p, '[data-do=forme]'); const forme = await p.evaluate(() => navigator.clipboard.readText()); ok(/Débit/.test(forme) && !/CARREFOUR|46,20|MARTIN|7612/i.test(forme), 'mise en page sans données', forme.slice(0, 300));
    await donner(pA); l = await vifs(); ok(l.length === 1 && l[0].amount === 4520 && l[0].auto === true && !/montant à vérifier|46,20/.test(await txt(p, '#bank')) && /Picard/.test(await txt(p, '#bank')), 'redonné et bien lu, il remplace la mauvaise lecture', [l, await txt(p, '#bank')]);
    await donner(Buffer.from('bonjour'), 'note.pdf'); ok(/n'est pas un PDF/.test(await txt(p, '#pdfr')), 'pas un PDF', await txt(p, '#pdfr')); await donner(await pdf('<p>.</p>')); ok(/est une photo/.test(await txt(p, '#pdfr')), 'photo refusée', await txt(p, '#pdfr'));
    await p.reload(); await p.route('**/vendor/pdf.js', x => x.abort()); await p.waitForTimeout(250); await donner(pA); ok(/Il faut du réseau/.test(await txt(p, '#pdfr')), 'sans réseau', await txt(p, '#pdfr')); await fin(p, 'relevé');
    // les six mises en page, avec les vraies règles de sécurité de la page
    const deux = [{ d: M + '-27', k: 'cb', n: -4500, t: 'TOTAL ACCESS VALMONT' }, { d: M + '-27', k: 'cb', n: -7900, t: 'NEW BALANCE MONTVAL' }], tous = [...R.OPS(M).slice(0, -1), ...deux, R.OPS(M).at(-1)]; // des magasins qui ressemblent à un total ou à un solde
    const q = await open({ place: LEA }); for (const k of R.BANQUES) { const x = (await pdf(R.html(k, tous, 123456, bout))).toString('base64'), y = await q.evaluate(async ([x, today]) => { const d = await Releve.ouvrir(new File([Uint8Array.from(atob(x), c => c.charCodeAt(0))], 'r.pdf')); return d.erreur ? d : Releve.lire(d.pages, { today, partner: 'Sam' }); }, [x, ago(0)]); ok(y.verifie === true && y.items?.length === 13 && y.items[0].label === 'Carrefour Valmont' && y.items.filter(i => /^(Total Access|New Balance) /.test(i.label) && i.out).length === 2 && y.items.filter(i => i.partner).length === 1, 'mise en page ' + k, y.erreur || y.items?.map(i => i.label)); } await fin(q, 'mises en page');

  }), part('autres personnes', async () => {
    let p = await open({ place: LEA }); ok(await p.locator('.top [data-v=banque]').isVisible() && !await p.locator('#badge').isVisible(), 'à trier : vide au départ'); console.log('b:', (await txt(p, '#hero')).replace(/\n+/g, ' | ')); await shot(p, 'lea'); await va(p, 'banque'); ok(!/Bar Des Amis|Salle de Sport/.test(await txt(p, '#v-banque')), 'ne voit pas les achats de Sam'); await va(p, 'reglages'); ok(!await p.locator('#invrow').isVisible(), 'b n\'invite pas');
    await va(p, 'couple'); ok(await p.inputValue('#na') === 'Léa' && await p.inputValue('#nb') === 'Sam', 'ses prénoms dans son sens'); await fin(p, 'Léa');
    p = await open({ place: LEA, seed: {} }); ok(/pas encore prêts/.test(await txt(p, '#notice')) && !await p.locator('#v-debut').isVisible(), 'pas prêt'); await p.context().close();
    p = await open({ seed: {} }); await shot(p, 'debut'); await p.fill('#ia', 'Sam'); await p.fill('#ib', 'Léa'); await clic(p, '#init button'); ok(await p.locator('#hero').isVisible(), 'démarrage'); await shot(p, 'vide', true); for (const v of VUES) { await va(p, v); await wide(p, 'vide ' + v); } await fin(p, 'comptes vides');

  }), part('connexion', async () => {
    let p = await open({ dehors: true, connecte: false }); await shot(p, 'connexion', true); await wide(p, 'connexion'); ok(!await p.locator('#top').isVisible(), 'menu caché dehors');
    await p.fill('#le', 'moi@exemple.fr'); await p.fill('#lm', 'faux'); await clic(p, '#login button'); ok(/incorrect/.test(await txt(p, '#lerr')), 'mauvais mot de passe'); await shot(p, 'connexion-erreur');
    await p.fill('#lm', 'bonmotdepasse'); await clic(p, '#login button', 200); ok(await p.locator('#hero').isVisible() && !await p.locator('#v-entree').isVisible(), 'entré');
    await clic(p, '.top [data-v=reglages]'); ok((await txt(p, '#compte')) === 'moi@exemple.fr', 'compte affiché'); await clic(p, '#sortir', 300); ok(await p.evaluate(() => Object.keys(localStorage).filter(k => k.startsWith('nc:') && k !== 'nc:session').length === 0), 'appareil vidé'); await fin(p, 'connexion');
    p = await open({ dehors: true, place: null }); await p.waitForTimeout(100); ok(/Pas de place/.test(await txt(p, '#emsg')), 'intrus'); await shot(p, 'intrus'); await p.context().close();

  }), part('invitation', async () => {
    const appel = async (rep, f) => { const p = await open({ dehors: true, connecte: false, place: LEA }), vus = []; await p.route('**/functions/v1/rejoindre', r => { const q = r.request().postDataJSON(); vus.push(q); r.fulfill({ json: rep(q), headers: { 'access-control-allow-origin': '*' } }); }); await p.goto('about:blank'); await p.goto(url + '#invite=' + 'k'.repeat(24)); await p.waitForTimeout(250); await f(p, vus); await fin(p, 'invitation'); };
    await appel(q => q.email ? (q.mdp === 'motdepasse' ? { erreur: 'faible' } : { ok: true }) : { cote: 'b', noms: { a: 'Sam', b: 'Léa' }, existe: false }, async (p, vus) => {
      await shot(p, 'invitation', true); await wide(p, 'invitation'); ok(/Léa/.test(await txt(p, '#ehero')) && /Sam t'invite/.test(await txt(p, '#join')), 'accueil invitée', await txt(p, '#join'));
      await p.fill('#je', 'lea@exemple.fr'); await p.fill('#jm', 'motdepasse'); await clic(p, '#join button'); ok(/trop facile/.test(await txt(p, '#jerr')), 'mot de passe faible');
      await p.fill('#jm', 'bonmotdepasse'); await clic(p, '#join button', 300); ok(vus.at(-1).email === 'lea@exemple.fr' && await p.locator('#nav').isVisible() && !p.url().includes('invite'), 'invitée entrée', p.url()); });
    await appel(() => ({ erreur: 'code' }), async p => { ok(/Lien expiré/.test(await txt(p, '#emsg')), 'lien expiré'); await p.click('#emb'); ok(await p.locator('#login').isVisible(), 'vers connexion'); });
    await appel(() => ({ cote: 'a', noms: { a: 'Sam', b: 'Léa' }, existe: true }), async p => { ok(/Refaire ton accès/.test(await txt(p, '#join')), 'refaire accès'); await shot(p, 'refaire'); });
    const p = await open({ place: { cote: 'a', binome: false } }); ok(/Inviter Léa/.test(await txt(p, '#nudges')), 'rappel inviter'); await clic(p, '#nudges [data-do=invite]'); ok((await p.inputValue('#f-text')).endsWith('/#invite=' + 'C'.repeat(24)), 'lien créé'); await shot(p, 'lien'); await p.context().close();

  }), part('réseau coupé', async () => {
    const p = await open(); await p.evaluate(() => { __f.panne = true; }); await p.fill('#q', 'pain 2,10'); await p.press('#q', 'Enter'); await p.waitForTimeout(120); ok(/Hors ligne\. Ta modification partira/.test(await txt(p, '#reseau')) && /Pain/.test(await txt(p, '#recent')), 'hors ligne visible', await txt(p, '#reseau')); await shot(p, 'horsligne');
    await p.reload(); await p.waitForTimeout(150); await p.evaluate(() => dispatchEvent(new Event('online'))); await p.waitForTimeout(150); ok((await keys(p, 'expenses/')).some(e => e.label === 'Pain') && !await p.locator('#reseau').isVisible(), 'parti au retour'); await fin(p, 'réseau');

  }), part('vraie bibliothèque', async () => { // vraies règles de sécurité de page, service worker, puis sans serveur
    const c = await b.newContext({ viewport: { width: 390, height: 844 } }), p = await c.newPage(), errs = []; p.on('pageerror', e => errs.push(String(e))); p.on('console', m => m.type() === 'error' && errs.push(m.text())); await c.route('https://*.supabase.co/**', r => r.abort());
    await p.goto('http://127.0.0.1:' + srv2.address().port + '/'); await p.waitForTimeout(700); ok(await p.locator('#login').isVisible(), 'connexion avec la vraie bibliothèque'); ok(!errs.filter(e => !/ERR_FAILED/.test(e)).length, 'aucune erreur ni blocage CSP', errs);
    ok(await p.evaluate(async () => { await document.fonts.ready; return [...document.fonts].filter(f => f.status === 'loaded').length >= 1; }), 'polices');
    await p.evaluate(() => navigator.serviceWorker.ready); await p.waitForTimeout(300); ok(await p.evaluate(async () => { const k = (await caches.keys())[0], l = (await (await caches.open(k)).keys()).map(r => new URL(r.url).pathname); return l.includes('/tri.js') && !l.some(x => x.startsWith('/vendor/pdf')); }), 'tout est gardé hors ligne, sauf le gros lecteur de PDF');
    srv2.mort = true; await p.reload(); await p.waitForTimeout(400); ok(await p.locator('#login').isVisible(), 'ouvre sans serveur'); await c.close();

  }), ...[[360, 740], [720, 900], [1280, 860]].map(([w, h]) => part('largeur ' + w, async () => {
    const p = await open({}, { width: w, height: h }); for (const v of VUES) { await va(p, v); await wide(p, w + ' ' + v); if (w !== 720) await shot(p, 'w' + w + '-' + v, true); } await fin(p, 'largeur ' + w);

  })), part('sombre', async () => {
    const p = await open({}, undefined, 'dark'); for (const v of ['accueil', 'depenses', 'banque', 'bilan']) { await va(p, v); await shot(p, 'sombre-' + v, true); } await fin(p, 'sombre');
  })]);
  console.log(n - bad + '/' + n + ' vérifications'); await b.close(); srv.close(); srv2.close(); process.exitCode = bad ? 1 : 0;
})().catch(e => { console.log('ARRÊT', e.message.slice(0, 600)); process.exit(1); });
