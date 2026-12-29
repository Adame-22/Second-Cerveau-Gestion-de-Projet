// Interface de "Nos comptes". Le calcul est dans logic.js, la synchronisation dans base.js ; ici : les écrans.
const App = (() => {
  const L = Logic, $ = id => document.getElementById(id);
  const VIEWS = ['accueil', 'depenses', 'banque', 'bilan', 'reglages'];
  const S = {
    cfg: null, exp: [], rec: [], proj: [], got: {}, me: 'a', owner: false, uid: null,
    prefs: {}, rules: {}, seen: {}, inbox: [],
    view: 'accueil', month: null, fs: '', fc: '', fp: '', esp: null, tuiles: {}, max: 150, pay: null, pour: 'pct', other: new Set(), draft: null, tx: null,
  };
  let db;

  // ---- petits outils ----
  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const today = () => L.iso(new Date());
  const nf = new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR' });
  const nf0 = new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 });
  const eur = c => nf.format(c / 100), eur0 = c => nf0.format(Math.round(c / 100));
  const signed = c => (c > 0 ? '+' : c < 0 ? '\u2212' : '') + eur(Math.abs(c));
  const inp = c => (c ? (c / 100).toFixed(2).replace('.', ',') : '');
  const name = p => S.cfg?.[p]?.name || (p === 'a' ? 'A' : 'B');
  const who = p => (p === S.me ? 'toi' : name(p));
  const you = () => L.other(S.me);
  const mine = n => (S.me === 'a' ? n : -n);
  const pctDef = () => (Number.isFinite(S.cfg?.pctA) ? S.cfg.pctA : 50);
  const pctText = p => (p === 50 ? '50/50' : S.me === 'a' ? p + '/' + (100 - p) : (100 - p) + '/' + p);
  const MONTH = new Intl.DateTimeFormat('fr-FR', { month: 'long' }), WD = new Intl.DateTimeFormat('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' }), SM = new Intl.DateTimeFormat('fr-FR', { month: 'short' }), DM = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });
  const monthName = ym => { const n = MONTH.format(L.toDate(ym + '-01')); return n[0].toUpperCase() + n.slice(1) + (ym.slice(0, 4) === today().slice(0, 4) ? '' : ' ' + ym.slice(0, 4)); };
  const dayName = d => { const t = today(); if (d === t) return "Aujourd'hui"; if (d === L.addDays(t, -1)) return 'Hier'; const s = WD.format(L.toDate(d)); return s[0].toUpperCase() + s.slice(1) + (d.slice(0, 4) === t.slice(0, 4) ? '' : ' ' + d.slice(0, 4)); };
  // Espace affiché : null = tout, '' = l'espace de base, sinon l'identifiant d'un espace
  const espName = id => S.proj.find(p => p.id === id)?.name || S.cfg?.main || 'Vie courante';
  const espOf = e => L.spaceOf(e, S.proj);
  const espNow = () => (S.esp === null || !S.proj.length || (S.esp && !S.proj.some(p => p.id === S.esp)) ? null : S.esp);
  const scoped = all => { const x = espNow(); return x === null ? all : all.filter(e => espOf(e) === x); };
  const espFor = cat => espNow() ?? L.spaceFor(cat, S.proj);
  const dans = id => (S.proj.length ? ', dans ' + espName(id) : '');
  const says = n => (n === 0 ? 'quittes' : n > 0 ? 'on te doit ' + eur(n) : 'tu dois ' + eur(-n));
  const paint = (el, s) => { if (el._s !== s) { el._s = s; el.innerHTML = s; } };
  const newId = p => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const list = () => L.ledger(S.exp, S.rec, today());
  const opt = (v, t, cur) => `<option value="${esc(v)}"${String(cur ?? '') === String(v) ? ' selected' : ''}>${esc(t)}</option>`;
  const EMO = { courses: '🛒', resto: '🍕', logement: '🏠', factures: '💡', maison: '🛋️', transport: '🚗', sorties: '🎬', voyage: '✈️', abos: '📺', sante: '💊', bebe: '👶', cadeaux: '🎁', animaux: '🐾', autre: '📦', pay: '🤝', solde: '🏁' };
  const HUE = { courses: 135, resto: 50, logement: 25, factures: 95, maison: 70, transport: 250, sorties: 310, voyage: 225, abos: 285, sante: 185, bebe: 350, cadeaux: 5, animaux: 80 };
  const COURT = { resto: 'Resto', sorties: 'Sorties', voyage: 'Voyage', abos: 'Abos' };
  const court = c => COURT[c] || L.CAT_NAME[c] || 'Autre';
  const teinte = k => (HUE[k] === undefined ? '' : ` style="--t:light-dark(oklch(95.5% .042 ${HUE[k]}),oklch(31% .045 ${HUE[k]}))"`);
  const lettre = p => { const x = name(p), y = name(L.other(p)); return (x[0].toUpperCase() === y[0].toUpperCase() ? x.slice(0, 2) : x[0].toUpperCase()); };
  const icon = (k, p) => `<span class="ic"${teinte(k)}>${EMO[k] || EMO.autre}<i class="${p}" aria-hidden="true">${esc(lettre(p))}</i></span>`;
  const espEmo = id => { const p = S.proj.find(x => x.id === id); if (!p) return '🧺'; const g = L.guessCat(p.name); return EMO[g !== 'autre' ? g : p.cats?.[0] || (S.exp.some(e => e.project === id && e.cat === 'voyage' && !e.deleted) ? 'voyage' : 'autre')]; };

  let toastT;
  function toast(msg, undo) {
    const t = $('toast');
    t.innerHTML = `<span>${esc(msg)}</span>` + (undo ? '<button type="button" id="undo">Annuler</button>' : '');
    t.hidden = false;
    poser(); $('toast').firstChild.onclick = () => { t.hidden = true; if (t.closest('.nom')) $('q').focus(); };
    if (undo) $('undo').onclick = () => { t.hidden = true; undo(); };
    clearTimeout(toastT); toastT = setTimeout(() => { t.hidden = true; }, undo ? 7000 : 4000);
  }
  // Une fenêtre ouverte passe au-dessus de tout : le message la suit. Sur l'accueil, il s'affiche à la place du nom.
  function poser() { ($('dlg').open ? $('dlg') : S.view === 'accueil' && S.cfg ? document.querySelector('.nom') : document.body).append($('toast')); }
  function notice(msg) { const n = $('notice'); n.hidden = !msg; n.textContent = msg || ''; }

  // ---- écritures : une à la fois par document ----
  const queue = {};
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
    const p = (queue[path] || Promise.resolve()).then(run).catch(e => {
      toast(e?.code === 'invalid_argument' ? 'Refusé : cette ligne est incorrecte.' : 'Pas enregistré. Vérifie ta connexion et réessaie.');
      return false;
    });
    queue[path] = p; return p;
  }
  const body = e => { const o = {}; for (const k in e) if (k !== 'id' && e[k] !== undefined) o[k] = e[k]; return o; };
  const priv = k => 'data/users/' + S.uid + '/' + k;
  async function saveExp(e, msg, prev) {
    const id = e.id || newId('e'), doc = { ...body(e), by: S.me, at: Date.now(), deleted: false };
    if (!await write('set', 'expenses/' + id, doc)) return null;
    if (msg) toast(msg, () => (prev ? write('set', 'expenses/' + id, body(prev)) : doc.rule ? write('delete', 'expenses/' + id) : dropExp({ ...doc, id })));
    return id;
  }
  // Suppression douce : la ligne reste en base, donc "Annuler" est toujours possible.
  const dropExp = e => write('set', 'expenses/' + e.id, { ...body(e), deleted: true, by: S.me, at: Date.now() });

  // ---- écrans ----
  let raf = 0;
  const draw = () => { if (!raf) raf = requestAnimationFrame(() => { raf = 0; render(); }); };
  const ready = () => S.got.cfg && S.got.exp && S.got.rec;
  function render() {
    const setup = S.got.cfg && !S.cfg;
    for (const v of VIEWS) { $('v-' + v).hidden = !!setup || v !== S.view; document.querySelector(`.top [data-v="${v}"]`).toggleAttribute('aria-current', v === S.view); }
    document.querySelector('.top [aria-current]')?.setAttribute('aria-current', 'page');
    $('nav').hidden = !!setup; document.querySelector('.gear').hidden = !!setup; $('v-debut').hidden = !(setup && S.owner);
    document.querySelector('nav [data-v="banque"]').hidden = !S.owner;
    chips(!setup);
    if (setup) { if (!S.owner) notice("Les comptes ne sont pas encore prêts. Reviens dans un instant."); return; }
    const todo = S.owner ? bankItems().length : 0;
    $('badge').hidden = !todo; $('badge').textContent = todo > 99 ? '99+' : todo;
    $('badge').setAttribute('aria-label', todo + ' à trier');
    ({ accueil: vHome, depenses: vList, banque: vBank, bilan: vStats, reglages: vSettings })[S.view]();
  }

  function chips(on) {
    const el = $('esp'), now = espNow(); el.hidden = !(on && ready() && S.proj.length && ['accueil', 'depenses', 'bilan'].includes(S.view)); if (el.hidden) return;
    const chip = (id, t) => `<button type="button" data-do="esp" data-id="${esc(id ?? '*')}" aria-pressed="${id === now}">${esc(t)}</button>`;
    paint(el, chip(null, 'Tout') + L.balances(list(), S.proj).filter(x => x.n || x.id === now || !S.proj.find(p => p.id === x.id)?.closed).map(x => chip(x.id, espEmo(x.id) + ' ' + espName(x.id))).join('')
      + '<button type="button" class="plus" data-do="proj" aria-label="Nouvel espace">+</button>');
    if (chips.vu !== now) { chips.vu = now; const on = el.querySelector('[aria-pressed=true]'); if (on) el.scrollLeft = on.offsetLeft - (el.clientWidth - on.offsetWidth) / 2; }
  }

  const rowHtml = (e, day = '') => {
    const n = mine(L.effectA(e)), dep = e.type === 'depense';
    const title = dep ? e.label || L.CAT_NAME[e.cat] || 'Dépense' : e.type === 'solde' ? 'Solde de départ' : `${name(e.payer)} a remboursé ${name(L.other(e.payer))}`;
    const pct = Number.isFinite(e.pctA) ? e.pctA : 50, how = { a: ', pour ' + who('a'), b: ', pour ' + who('b'), amt: Math.abs(2 * e.shareA - e.amount) < 2 ? (pctDef() === 50 ? '' : ', 50/50') : ', parts exactes' }[e.split] || (pct === pctDef() ? '' : ', ' + pctText(pct));
    const sub = dep ? `Payé par ${who(e.payer)}${how}${e.src === 'fixe' ? ', charge fixe' : ''}` : e.type === 'solde' ? 'Repris de votre ancien compte' : 'Remboursement', esp = espNow() === null && espOf(e) ? ', ' + espName(espOf(e)) : '';
    return `<button type="button" class="row" data-do="edit" data-id="${esc(e.id)}">${icon(dep ? e.cat : e.type === 'solde' ? 'solde' : 'pay', e.payer)}
      <span><span class="l">${esc(title)}</span><small>${esc((day ? day + sub[0].toLowerCase() + sub.slice(1) : sub) + esp)}</small></span>
      <span class="r">${eur(e.amount)}<small class="${n > 0 ? 'plus' : ''}">${n ? signed(n) + ' pour toi' : 'sans effet'}</small></span></button>`;
  };
  function dayRows(rows) {
    let d = '', out = '';
    for (const e of rows) { if (e.date !== d) { d = e.date; out += `<div class="day">${esc(dayName(d))}</div>`; } out += rowHtml(e); }
    return out;
  }

  function vHome() {
    const el = $('hero'), all = scoped(list()), now = espNow(), ym = L.ymOf(today());
    saisie();
    if (!ready() || !S.cfg) return paint(el, '<div><div class="who">Vos comptes</div><div class="sum">…</div></div>');
    const n = mine(L.balance(all)), due = L.settlements(all, S.proj).length, them = esc(name(you()));
    paint(el, `<div><div class="who">${n === 0 ? 'Entre vous' : n > 0 ? them + ' te doit' : 'Tu dois à ' + them}</div><div class="sum${n > 0 ? ' plus' : ''}">${n === 0 ? 'Quittes' : eur(Math.abs(n))}</div></div>
      <button type="button" data-do="${due ? 'settle' : 'new-pay'}">${due ? 'Régler' : 'Rembourser'}</button>`);
    // Une seule suggestion à la fois, sur une ligne : l'écran reste à la saisie
    const pill = (t, act, skip) => `<button type="button" data-do="${act}">${t}</button>` + (skip ? `<button type="button" class="sq" data-do="skip" data-k="${skip}" aria-label="Ne plus proposer">×</button>` : '');
    const proj = S.proj.find(p => p.id === now), spent = all.reduce((t, e) => t + (e.type === 'depense' ? e.amount : 0), 0);
    paint($('nudges'), now !== null ? (all.length ? pill(`<span>${eur(spent)} dépensés${proj?.budget ? ' sur ' + eur0(proj.budget) : ''}</span>${proj?.budget ? `<span class="prog"><i style="width:${Math.min(100, spent / proj.budget * 100).toFixed(1)}%"></i></span>` : ''}`, `proj" data-id="${esc(now)}`) : pill('Reprendre son solde Tricount', `start" data-id="${esc(now)}`))
      : S.owner && !Base.moi.binome && !S.cfg.noInv ? pill(`Inviter ${esc(name('b'))}`, 'invite', 'noInv')
      : S.got.proj && !S.proj.length && !S.cfg.noEsp ? pill('Créer des espaces : appart, voyages…', 'proj', 'noEsp')
      : !S.exp.some(e => (e.type === 'solde' || e.src === 'tricount') && !e.deleted) && !S.cfg.noStart ? pill('Reprendre votre solde Tricount', 'start', 'noStart')
      : !S.rec.length && !S.cfg.noRec ? pill('Ajouter le loyer et les abonnements', 'new-rec', 'noRec') : '');
    paint($('recent'), all.length ? dayRows(all.slice(0, 8)) + (all.length > 8 ? '<div class="acts"><button type="button" class="ghost" data-do="go" data-v="depenses">Tout voir</button></div>' : '') : `<p class="empty">${now !== null ? 'Rien dans cet espace. Ce que tu ajoutes ici y sera rangé.' : 'Rien pour l\'instant. Tape un montant, touche une catégorie, c\'est ajouté.'}</p>`);
  }

  // ---- saisie : le montant, puis une catégorie ----
  const BASE = ['courses', 'resto', 'maison', 'transport', 'sorties', 'cadeaux', 'sante', 'voyage', 'logement', 'factures', 'abos', 'bebe', 'animaux'];
  // Les sept catégories les plus utiles ici. L'ordre est figé jusqu'à la prochaine ouverture : une touche ne change jamais de place sous le doigt.
  function choix() {
    const now = espNow(), cats = S.proj.find(p => p.id === now)?.cats || [], k = now + '|' + cats;
    if (S.tuiles[k]) return S.tuiles[k];
    const use = {}; for (const e of scoped(list()).slice(0, 200)) if (e.type === 'depense' && e.src !== 'fixe') use[e.cat] = (use[e.cat] || 0) + 1;
    const note = c => (cats.includes(c) ? 1e3 : 0) + (use[c] || 0) + (BASE.length - BASE.indexOf(c)) / 3;
    const l = [...BASE].sort((x, y) => note(y) - note(x)).slice(0, 7).sort((x, y) => cats.includes(y) - cats.includes(x) || BASE.indexOf(x) - BASE.indexOf(y));
    if (ready() && S.got.proj) S.tuiles[k] = l;
    return l;
  }
  function saisie() {
    const tete = (act, p, on, t) => `<button type="button" class="tete ${p}" data-do="${act}" data-p="${p}" aria-pressed="${on}" aria-label="${esc(t + who(p))}">${esc(lettre(p))}</button>`, deux = [S.me, you()];
    paint($('qui'), `<div>Payé par<span class="g">${deux.map(p => tete('payeur', p, (S.pay || S.me) === p, 'Payé par ')).join('')}</span></div><div>Pour<span class="g">${deux.map(p => tete('pour', p, S.pour === 'pct' || S.pour === p, 'Pour ')).join('')}</span></div>`);
    paint($('tuiles'), choix().map(c => `<button type="button" data-do="tuile" data-cat="${c}"${teinte(c)}><b>${EMO[c]}</b>${esc(court(c))}</button>`).join('') + '<button type="button" data-do="new" class="det"><b><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h.01M12 12h.01M19 12h.01"/></svg></b>Plus</button>');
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
    const typed = L.toCents($('amt').value) || 0, o = L.parseQuick((typed ? inp(typed) + ' € ' : '') + $('q').value, { me: S.me, names: { a: name('a'), b: name('b') }, today: today(), pctA: pctDef() });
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
    if (cat) { o.cat = cat; if (!nom || !o.label || o.type !== 'depense') o.label = court(cat); o.type = 'depense'; }
    const project = o.type === 'depense' ? espFor(o.cat) : espNow() ?? payEsp(o.payer, o.amount);
    // Un remboursement écrit depuis « Tout » peut concerner plusieurs espaces : on demande lequel
    if (o.type !== 'depense' && espNow() === null && L.settlements(list(), S.proj).length > 1) return sheet('pay', { amount: o.amount, payer: o.payer, date: o.date, project });
    if (!o.label) return ACT.new();
    if (o.monthly) return sheet('rec', { label: o.label, amount: o.amount, day: +o.date.slice(8), from: L.ymOf(o.date), every: 1, payer: o.payer, split: o.split, pctA: o.pctA, cat: o.cat, project });
    const remettre = vider(), e = { type: o.type, label: o.label, amount: o.amount, date: o.date, payer: o.payer, split: o.split, pctA: o.pctA, cat: o.cat, project, src: 'app' };
    if (!await saveExp(e, `Ajouté : ${o.label}, ${eur(o.amount)}${espNow() === null && project ? dans(project) : ''}`)) remettre();
  }

  function vList() {
    const f = S.fs.trim().toLowerCase();
    paint($('fc'), opt('', 'Toutes catégories', S.fc) + L.CATS.map(c => opt(c[0], EMO[c[0]] + ' ' + c[1], S.fc)).join(''));
    paint($('fp'), opt('', 'Payé par', S.fp) + opt('a', name('a'), S.fp) + opt('b', name('b'), S.fp));
    const num = f.replace(',', '.');
    const rows = scoped(list()).filter(e => (!S.fc || e.type === 'depense' && (e.cat || 'autre') === S.fc) && (!S.fp || e.payer === S.fp)
      && (!f || [e.label, e.note, L.CAT_NAME[e.cat], e.type].join(' ').toLowerCase().includes(f) || (e.amount / 100).toFixed(2).includes(num)));
    let out = '', ym = '';
    for (const e of rows.slice(0, S.max)) {
      if (L.ymOf(e.date) !== ym) { ym = L.ymOf(e.date); const t = rows.reduce((n, x) => n + (x.type === 'depense' && L.ymOf(x.date) === ym ? x.amount : 0), 0); out += `<div class="day"><span>${esc(monthName(ym))}</span><span>${eur(t)}</span></div>`; }
      out += rowHtml(e, L.toDate(e.date).getDate() + ' ' + SM.format(L.toDate(e.date)) + ', ');
    }
    if (rows.length > S.max) out += '<div class="acts"><button type="button" class="ghost" data-do="more">Voir plus</button></div>';
    paint($('list'), out || `<p class="empty">${f || S.fc || S.fp ? 'Aucune ligne ne correspond.' : 'Aucune dépense pour le moment.'}</p>`);
  }

  // ---- banque (propriétaire seulement) ----
  const since = () => S.prefs.since || L.addDays(today(), -14);
  function bankItems() {
    const by = new Map(), used = new Set(S.exp.filter(e => e.ps && !e.deleted).map(e => String(e.ps)));
    for (const i of S.inbox) if (i && i.id && L.validDate(i.date) && i.amount > 0) by.set(String(i.id), { ...i, id: String(i.id) });
    return [...by.values()].filter(i => !S.seen[i.id] && !used.has(i.id) && i.date >= since()).sort((x, y) => (x.date < y.date ? 1 : -1));
  }
  const proposal = i => {
    const s = L.suggest(i, S.rules), cat = s.cat || i.cat, open = id => id === '' || S.proj.some(p => p.id === id && !p.closed);
    return { split: 'pct', pctA: pctDef(), ...s, cat, label: s.label || i.show || i.label, project: i.partner ? (open(i.project) ? i.project : null) : open(s.project) ? s.project : L.spaceFor(cat, S.proj) };
  };
  function vBank() {
    if (!S.owner) { location.hash = '#accueil'; return; }
    if (document.activeElement !== $('since')) $('since').value = since();
    $('since').disabled = !S.got.priv;
    const items = bankItems(), all = list(), props = items.map(i => [i, proposal(i)]);
    const cnt = k => props.filter(p => p[1].do === k).length;
    let out = '';
    if (items.length > 1) out += `<div class="nudge"><p>Proposé : <b>${cnt('share')}</b> en commun, <b>${cnt('perso')}</b> perso${cnt('pay') ? `, <b>${cnt('pay')}</b> remboursement${cnt('pay') > 1 ? 's' : ''}` : ''}.</p><button type="button" class="go" data-do="b-all">Tout valider</button></div>`;
    for (const [i, p] of props.slice(0, 80)) {
      const dup = S.other.has(i.id) ? null : L.twin(i, all), on = k => (p.do === k ? ' class="on"' : '');
      out += `<div class="bk"><div class="h"><b>${i.partner ? EMO.pay : EMO[p.cat] || EMO.autre} ${esc(p.label)}</b><span>${eur(i.amount)}</span></div>
        <small>${esc(dayName(i.date))}, ${esc(i.partner ? (i.out ? 'virement vers ' : 'virement de ') + name(you()) : L.CAT_NAME[p.cat] || 'Autre')}${p.project === null || p.do === 'perso' ? '' : esc(dans(p.project))}${p.why === 'règle' ? ', règle apprise' : ''}</small>
        ${dup ? `<div class="dup">Ressemble à « ${esc(dup.label || 'Remboursement')} » déjà saisi (${esc(dayName(dup.date).toLowerCase())}).</div><div class="acts"><button type="button" class="on" data-do="b-same" data-id="${esc(i.id)}" data-e="${esc(dup.id)}">C'est la même</button><button type="button" data-do="b-other" data-id="${esc(i.id)}">Non, une autre</button></div>`
        : `<div class="acts">${i.partner ? `<button type="button"${on('pay')} data-do="b-pay" data-id="${esc(i.id)}">Remboursement</button>` : `<button type="button"${on('share')} data-do="b-share" data-id="${esc(i.id)}">Commun, ${esc(splitText(p))}</button>`}<button type="button"${on('perso')} data-do="b-perso" data-id="${esc(i.id)}">Perso</button><button type="button" data-do="b-edit" data-id="${esc(i.id)}">Détailler</button></div>`}</div>`;
    }
    paint($('bank'), out || `<p class="empty">Tout est trié. Les prochaines lignes apparaîtront ici.</p>`);
    const rs = Object.entries(S.rules);
    $('rulesbox').hidden = !rs.length;
    paint($('rules'), rs.map(([k, r]) => `<div class="setrow"><div><b>${esc(r.label || k)}</b><p class="sub">${r.do === 'share' ? 'Commun, ' + esc(splitText({ split: r.split || 'pct', pctA: Number.isFinite(r.pctA) ? r.pctA : pctDef() })) : 'Perso'}</p></div><button type="button" class="ghost" data-do="rule-del" data-k="${esc(k)}">Oublier</button></div>`).join(''));
  }
  // S.seen et S.rules suivent la base : on écrit la nouvelle valeur, elle revient aussitôt dans S
  const saveSeen = ids => { const min = L.addDays(today(), -400); return write('set', priv('seen'), { ids: Object.fromEntries(Object.entries(ids).filter(e => e[1] >= min)) }); };
  const saveRules = map => write('set', priv('rules'), { map });
  // Classe une ligne de banque, sans message ; renvoie de quoi annuler
  async function classify(i, p) {
    if (p.do === 'perso') return 'perso';
    const pay = p.do === 'pay', payer = pay && !i.out ? you() : S.me;
    return saveExp({ type: pay ? 'remboursement' : 'depense', label: pay ? 'Remboursement' : p.label, amount: i.amount, date: i.date, payer, split: p.split || 'pct', pctA: p.pctA, shareA: p.shareA, cat: p.cat, project: pay ? p.project ?? payEsp(payer, i.amount) : p.project ?? '', note: p.note, src: 'banque', ps: i.id });
  }
  const ruleOf = p => (p.do === 'perso' ? { do: 'perso', label: p.label } : { do: 'share', cat: p.cat, label: p.label, split: p.split === 'amt' ? 'pct' : p.split || 'pct', ...(p.split === 'pct' && p.pctA !== pctDef() ? { pctA: p.pctA } : {}), ...(p.project !== L.spaceFor(p.cat, S.proj) ? { project: p.project || '' } : {}) });
  // Espace d'un remboursement : celui dont c'est exactement le solde, sinon le plus gros dû dans ce sens
  const payEsp = (payer, amount) => { const due = L.settlements(list(), S.proj).filter(r => r.payer === payer).sort((x, y) => y.amount - x.amount); return (due.find(r => r.amount === amount) || due[0])?.project || ''; };
  async function bankDo(pairs, msg) {
    const made = [];
    for (const [i, p] of pairs) { const r = await classify(i, p); if (r) made.push([i, r]); }
    if (!made.length) return draw();
    await saveSeen({ ...S.seen, ...Object.fromEntries(made.map(([i]) => [i.id, i.date])) });
    // Une règle ne s'apprend que d'un choix fait sur une seule ligne, pas d'une validation en bloc
    const [i, p] = pairs[0], k = pairs.length === 1 && p.do !== 'pay' && !i.partner && L.ruleKey(i.label), before = k && S.rules[k];
    if (k) await saveRules({ ...S.rules, [k]: ruleOf(p) });
    toast(msg, async () => {
      for (const [, r] of made) if (r !== 'perso') { const e = S.exp.find(x => x.id === r); if (e) await dropExp({ ...e, ps: '' }); }
      const gone = new Set(made.map(m => m[0].id)); await saveSeen(Object.fromEntries(Object.entries(S.seen).filter(e => !gone.has(e[0]))));
      if (k) { const { [k]: _, ...rest } = S.rules; await saveRules(before ? { ...rest, [k]: before } : rest); }
    });
  }

  // ---- bilan ----
  function vStats() {
    const ym = S.month || (S.month = L.ymOf(today())), whole = list(), all = scoped(whole), m = L.monthStats(all, ym);
    $('mname').textContent = monthName(ym);
    const months = Array.from({ length: 6 }, (_, k) => L.monthStats(all, L.addMonths(ym, k - 5))), max = Math.max(1, ...months.map(x => x.total));
    const cats = Object.entries(m.cats).sort((x, y) => y[1].total - x[1].total), cm = cats[0]?.[1].total || 1;
    const leg = `<div class="leg"><span><i></i>payé par ${esc(name('a'))}</span><span><i class="b"></i>payé par ${esc(name('b'))}</span></div>`;
    const seg = (c, dim) => ['a', 'b'].filter(p => c[p] > 0).map(p => `<i class="${p === 'b' ? 'b' : ''}" style="${dim}:${(c[p] / (dim === 'width' ? cm : max) * 100).toFixed(2)}%"></i>`).join('');
    const prev = months[4].total, diff = m.total - prev;
    paint($('stats'), `<div class="figs"><div><b>${eur(m.total)}</b>dépensés${prev ? `, ${eur0(Math.abs(diff))} de ${diff > 0 ? 'plus' : 'moins'} que le mois d'avant` : ''}</div><div><b>${eur(m.share[S.me])}</b>pour ta part</div><div><b>${eur(m.paid[S.me])}</b>que tu as avancés</div></div>
      <div class="cols"><div><h3>Par catégorie</h3>${cats.length ? leg + cats.map(([k, c]) => `<div class="bar" title="${esc(`${name('a')} ${eur(c.a)}, ${name('b')} ${eur(c.b)}`)}"><span>${EMO[k] || EMO.autre} ${esc(L.CAT_NAME[k] || k)}</span><em>${eur(c.total)}</em><div class="t">${seg(c, 'width')}</div></div>`).join('') : '<p class="empty">Aucune dépense ce mois-ci.</p>'}</div>
      <div><h3>Six derniers mois</h3><div class="trend">${months.map(x => `<button type="button" data-do="pick" data-ym="${x.ym}" aria-pressed="${x.ym === ym}" aria-label="${esc(monthName(x.ym) + ' : ' + eur(x.total))}"><span>${x.total ? eur0(x.total) : ''}</span><span class="k">${seg(x.paid, 'height')}</span><span>${esc(SM.format(L.toDate(x.ym + '-01')))}</span></button>`).join('')}</div>
      <details><summary>Voir en tableau</summary><table><thead><tr><th>Mois</th><th>${esc(name('a'))}</th><th>${esc(name('b'))}</th><th>Total</th></tr></thead><tbody>${months.map(x => `<tr><td>${esc(monthName(x.ym))}</td><td>${eur(x.paid.a)}</td><td>${eur(x.paid.b)}</td><td>${eur(x.total)}</td></tr>`).join('')}</tbody></table></details></div></div>`);
    paint($('projs'), S.proj.length ? L.balances(whole, S.proj).map(x => ({ ...x, p: S.proj.find(p => p.id === x.id) || {} })).sort((x, y) => !!x.p.closed - !!y.p.closed).map(({ id, n, p }) => {
      const spent = whole.reduce((t, e) => t + (e.type === 'depense' && espOf(e) === id ? e.amount : 0), 0);
      return `<button type="button" class="row" style="grid-template-columns:minmax(0,1fr) auto" data-do="proj" data-id="${esc(id)}"><span><span class="l">${espEmo(id)} ${esc(espName(id))}</span><small>${p.closed ? 'Terminé, ' : ''}${says(mine(n))}</small>${p.budget ? `<span class="prog" style="display:block"><i style="width:${Math.min(100, spent / p.budget * 100).toFixed(1)}%"></i></span>` : ''}</span><span class="r">${eur(spent)}<small>${p.budget ? (spent > p.budget ? 'dépassé de ' + eur(spent - p.budget) : 'sur ' + eur(p.budget)) : 'dépensés'}</small></span></button>`;
    }).join('') : '<p class="empty">Appart, voyages, bébé : chaque espace a son solde, ses remboursements et, si tu veux, son budget.</p>');
  }
  // ---- réglages ----
  function vSettings() {
    if (!S.cfg) return;
    paint($('recs'), S.rec.length ? [...S.rec].sort((a, b) => (a.day || 1) - (b.day || 1)).map(r => {
      const off = r.to && r.to < L.ymOf(today()), every = { 1: 'chaque mois', 2: 'tous les 2 mois', 3: 'chaque trimestre', 6: 'tous les 6 mois', 12: 'chaque année' }[r.every || 1] || `tous les ${r.every} mois`;
      return `<button type="button" class="row" data-do="edit-rec" data-id="${esc(r.id)}">${icon(r.cat, r.payer)}<span><span class="l">${esc(r.label)}</span><small>${off ? 'Arrêtée' : `Le ${r.day}, ${every}`}, payé par ${esc(who(r.payer))}, ${esc(splitText({ split: r.split === 'amt' ? 'pct' : r.split, pctA: r.pctA ?? 50 }))}</small></span><span class="r">${eur(L.stepAmount(r, L.ymOf(today())) || r.steps?.[0]?.amount || 0)}</span></button>`;
    }).join('') : '<p class="empty">Aucune charge fixe pour le moment.</p>');
    if (!$('couple').contains(document.activeElement) && !$('couple').dataset.dirty) { $('na').value = name(S.me); $('nb').value = name(you()); $('pct').value = S.me === 'a' ? pctDef() : 100 - pctDef(); pctLabel(); }
    const st = S.exp.filter(e => e.type === 'solde' && !e.deleted);
    $('startt').textContent = st.length ? st.map(e => `${S.proj.length ? espName(espOf(e)) + ' : au' : 'Au'} ${DM.format(L.toDate(e.date))}, ${name(L.other(e.payer))} devait ${eur(e.amount)} à ${name(e.payer)}.`).join(' ') : 'Ce que vous vous deviez avant de commencer ici.';
    $('invrow').hidden = !S.owner; $('invt').textContent = Base.moi.binome ? `L'accès de ${name('b')}` : `Inviter ${name('b')}`; $('invb').textContent = Base.moi.binome ? 'Nouveau lien' : 'Créer le lien';
    $('invs').textContent = Base.moi.binome ? 'Mot de passe oublié ou téléphone perdu : un nouveau lien refait son accès et ferme les anciens appareils.' : 'Un lien personnel, à envoyer par message.';
  }
  const pctLabel = () => { const v = +$('pct').value; $('pctt').textContent = `Partage habituel : ${v} % pour toi, ${100 - v} % pour ${$('nb').value || name(you())}`; };
  function recapText() {
    const now = espNow(), all = scoped(list()), n = mine(L.balance(all)), m = L.monthStats(all, L.ymOf(today())), dit = x => (x > 0 ? 'tu me dois ' : 'je te dois ') + eur(Math.abs(x));
    const due = now === null ? L.balances(all, S.proj).filter(x => x.n) : [];
    return `Point sur nos comptes${now === null ? '' : ', ' + espName(now)} : ${dit(n)}.${due.length > 1 ? '\n' + due.map(x => `${espName(x.id)} : ${dit(mine(x.n))}`).join('\n') : ''}\nCe mois-ci, ${eur(m.total)} de dépenses à deux : ${eur(m.paid[S.me])} avancés par moi, ${eur(m.paid[you()])} par toi.`;
  }
  async function copy(text, ok) {
    try { await navigator.clipboard.writeText(text); toast(ok); } catch { sheet('text', { text }); }
  }

  // ---- fenêtres de saisie ----
  const seg = (n, cur, opts) => `<div class="seg">${opts.map(([v, t]) => `<label><input type="radio" name="${n}" value="${v}"${cur === v ? ' checked' : ''}><span>${esc(t)}</span></label>`).join('')}</div>`;
  const head = t => `<div class="hrow"><h2>${esc(t)}</h2><button type="button" class="ghost sq" data-do="close" aria-label="Fermer">×</button></div>`;
  const amount = c => `<input id="f-amount" class="big" inputmode="decimal" placeholder="0,00" aria-label="Montant en euros" value="${inp(c)}">`;
  const payer = (cur, legend = 'Qui a payé ?') => `<fieldset><legend>${legend}</legend>${seg('payer', cur, [[S.me, 'Toi'], [you(), name(you())]].sort())}</fieldset>`;
  const field = (id, t, h) => `<label class="fld" for="${id}">${esc(t)}${h}</label>`;
  const text = (id, t, v, x = '') => field(id, t, `<input id="${id}" value="${esc(v)}" maxlength="80" ${x}>`);
  const cats = cur => field('f-cat', 'Catégorie', `<select id="f-cat">${L.CATS.map(c => opt(c[0], EMO[c[0]] + ' ' + c[1], cur || 'autre')).join('')}</select>`);
  const projs = cur => (S.proj.some(p => !p.closed || p.id === cur) ? field('f-proj', 'Espace', `<select id="f-proj">${opt('', espEmo('') + ' ' + espName(''), cur)}${S.proj.filter(p => !p.closed || p.id === cur).map(p => opt(p.id, espEmo(p.id) + ' ' + p.name, cur)).join('')}</select>`) : '');
  const espVal = d => ($('f-proj') ? $('f-proj').value : d.project || '');
  const split = d => {
    const mode = d.split === 'a' || d.split === 'b' ? d.split : d.split === 'amt' || (Number.isFinite(d.pctA) && d.pctA !== pctDef()) ? 'x' : 'pct', p = Number.isFinite(d.pctA) ? d.pctA : pctDef();
    return `<fieldset><legend>Pour qui ?</legend>${seg('split', mode, [['pct', 'Nous deux'], ['a', S.me === 'a' ? 'Toi' : name('a')], ['b', S.me === 'b' ? 'Toi' : name('b')], ['x', 'Autre']])}
      <div id="f-x" class="grid2" style="margin-top:12px"><label for="f-pct" class="full"><span id="f-pctt"></span><input id="f-pct" type="range" min="0" max="100" value="${S.me === 'a' ? p : 100 - p}"></label>
      <label for="f-exact" class="full">Ou ta part exacte, en euros<input id="f-exact" inputmode="decimal" placeholder="0,00" value="${d.split === 'amt' ? (S.me === 'a' ? inp(d.shareA) : inp(d.amount - d.shareA)) || '0,00' : ''}"></label></div></fieldset><p class="part" id="f-part" role="status"></p>`;
  };
  const foot = (ok, del) => `<p class="err" id="f-err" role="alert" hidden></p><div class="foot">${del ? `<button type="button" class="ghost" data-do="${del[0]}">${del[1]}</button>` : ''}<button type="submit" class="go">${ok}</button></div>`;
  const point = () => (L.balance(scoped(list())) ? `<button type="button" class="ghost" data-do="recap">Copier le point pour ${esc(name(you()))}</button>` : '');
  const FORMS = {
    exp: d => head(d.id ? 'Modifier' : 'Nouvelle dépense') + (d.rule ? `<p class="sub">Charge fixe : tu ne changes que ${esc(monthName(L.ymOf(d.date)).toLowerCase())}. <button type="button" class="ghost" data-do="edit-rec" data-id="${esc(d.rule)}">Changer tous les mois</button></p>` : '')
      + amount(d.amount) + text('f-label', 'Quoi ?', d.label, 'placeholder="Facultatif, sinon le nom de la catégorie"') + payer(d.payer) + split(d)
      + `<div class="grid2">${field('f-date', 'Date', `<input id="f-date" type="date" value="${esc(d.date)}" required>`)}${cats(d.cat)}</div>${projs(d.project)}${text('f-note', 'Note', d.note, 'placeholder="Facultatif"')}`
      + (d.id || S.tx ? '' : '<label class="tick"><input type="checkbox" id="f-monthly">Revient chaque mois</label>') + foot(d.id ? 'Enregistrer' : 'Ajouter', d.id && ['del', 'Supprimer']),
    pay: d => head('Remboursement') + amount(d.amount) + payer(d.payer, 'Qui a rendu l\'argent ?') + projs(d.project) + '<p class="part" id="f-part" role="status"></p>' + `${field('f-date', 'Date', `<input id="f-date" type="date" value="${esc(d.date)}" required>`)}` + foot(d.id ? 'Enregistrer' : 'C\'est réglé', d.id && ['del', 'Supprimer']) + (d.id ? '' : point()),
    start: d => head('Solde de départ') + '<p class="sub">Recopie ce qu\'affiche votre Tricount aujourd\'hui. Les anciennes dépenses restent là-bas, seul le solde est repris.</p>' + projs(d.project) + amount(d.amount) + `<fieldset><legend>Qui doit cette somme ?</legend>${seg('debtor', L.other(d.payer), [[S.me, 'Toi'], [you(), name(you())]].sort())}</fieldset>${field('f-date', 'Au', `<input id="f-date" type="date" value="${esc(d.date)}" required>`)}` + foot('Enregistrer', d.id && ['del', 'Supprimer']),
    rec: d => head(d.id ? 'Charge fixe' : 'Nouvelle charge fixe') + amount(d.amount) + text('f-label', 'Quoi ?', d.label, 'required placeholder="Loyer, internet"') + payer(d.payer, 'Qui paie ?') + split(d)
      + `<div class="grid2">${field('f-day', 'Jour du mois', `<input id="f-day" type="number" inputmode="numeric" min="1" max="31" value="${esc(d.day)}" required>`)}${field('f-every', 'Rythme', `<select id="f-every">${[[1, 'Chaque mois'], [2, 'Tous les 2 mois'], [3, 'Chaque trimestre'], [6, 'Tous les 6 mois'], [12, 'Chaque année']].map(o => opt(o[0], o[1], d.every || 1)).join('')}</select>`)}
      ${field('f-from', d.id ? 'Montant valable dès' : 'À partir de', `<input id="f-from" type="month" placeholder="2027-01" value="${esc(d.id ? L.ymOf(today()) : d.from)}" required>`)}${cats(d.cat)}</div>${projs(d.project)}` + (d.id ? '<p class="sub">Si tu changes le montant, les mois d\'avant gardent l\'ancien.</p>' : '')
      + foot(d.id ? 'Enregistrer' : 'Ajouter', d.id && ['rec-stop', d.to && d.to < L.ymOf(today()) ? 'Reprendre' : 'Arrêter']) + (d.id ? '<button type="button" class="ghost" data-do="rec-del">Supprimer, même les mois passés</button>' : ''),
    proj: d => (d.main ? head('Espace de base') + '<p class="sub">Tout ce qui n\'est rangé nulle part ailleurs arrive ici.</p>' + text('f-label', 'Nom', d.name, 'required') + foot('Enregistrer')
      : head(d.id ? 'Espace' : 'Nouvel espace') + text('f-label', 'Nom', d.name, 'required placeholder="Appart et charges, Voyage à Lisbonne"')
      + `<fieldset><legend>Y ranger d'office, si tu veux</legend><div class="tags">${L.CATS.filter(c => c[0] !== 'autre').map(c => `<label><input type="checkbox" name="cats" value="${c[0]}"${d.cats?.includes(c[0]) ? ' checked' : ''}><span>${EMO[c[0]]} ${esc(court(c[0]))}</span></label>`).join('')}</div></fieldset>`
      + field('f-amount', 'Budget en euros, facultatif', `<input id="f-amount" inputmode="decimal" value="${inp(d.budget)}">`) + (d.id ? `<label class="tick"><input type="checkbox" id="f-closed"${d.closed ? ' checked' : ''}>Espace terminé</label>` : '') + foot('Enregistrer', d.id && ['proj-del', 'Supprimer'])),
    regler: d => { const n = mine(d.due.reduce((t, r) => t + L.effectA(r), 0)); return head('Tout régler') + d.due.map(r => `<div class="setrow"><b>${esc(espName(r.project))}</b><span>${says(-mine(L.effectA(r)))}</span></div>`).join('')
      + `<p>${n === 0 ? 'Les espaces se compensent : personne ne verse rien.' : n > 0 ? `En tout, tu verses <b>${eur(n)}</b> à ${esc(name(you()))}.` : `En tout, ${esc(name(you()))} te verse <b>${eur(-n)}</b>.`} Chaque espace repart à zéro.</p>` + foot('C\'est réglé') + point(); },
    text: d => head('Copie ce message') + `<label class="fld" for="f-text">Message<textarea id="f-text" rows="5" readonly>${esc(d.text)}</textarea></label>`,
    lien: d => head(Base.moi.binome ? 'Nouveau lien' : `Inviter ${name('b')}`) + `<p class="sub">Envoie ce lien à ${esc(name('b'))}, à personne d'autre. Il marche une fois, pendant 7 jours. En créer un autre annule celui-ci.</p>${field('f-text', 'Lien personnel', `<input id="f-text" readonly value="${esc(d.lien)}">`)}<div class="foot">${navigator.share ? '<button type="button" class="ghost" data-do="lien-copie">Copier</button><button type="button" class="go" data-do="lien-envoi">Envoyer</button>' : '<button type="button" class="go" data-do="lien-copie">Copier</button>'}</div>`,
    all: d => head('Tout valider ?') + `<p>${d.text}</p>` + foot('Valider'),
  };
  function sheet(kind, d, tx) {
    S.draft = { kind, d }; S.tx = tx || null;
    $('f').innerHTML = FORMS[kind](d); $('f')._s = null;
    if (!$('dlg').open) $('dlg').showModal();
    $('dlg').scrollTop = 0; $('dlg').focus(); live();
    const am = $('f-amount'); if (am && !d.amount && kind !== 'proj') am.focus();
  }
  const closeSheet = () => $('dlg').close();
  const pick = n => $('f').querySelector(`[name="${n}"]:checked`)?.value;
  function readSplit(amt) {
    const m = pick('split');
    if (m !== 'x') return { split: m, pctA: pctDef(), shareA: undefined };
    const ex = $('f-exact').value.trim() ? L.toCents($('f-exact').value) : null, p = +$('f-pct').value;
    if (ex != null) { const v = Math.min(amt, Math.max(0, ex)); return { split: 'amt', pctA: undefined, shareA: S.me === 'a' ? v : amt - v }; }
    return { split: 'pct', pctA: S.me === 'a' ? p : 100 - p, shareA: undefined };
  }
  // Recalcule l'effet de la saisie sans jamais reconstruire le formulaire
  function live() {
    const { kind, d } = S.draft || {}; if (!kind) return;
    const amt = L.toCents($('f-amount')?.value) || 0, part = $('f-part');
    if ($('f-x')) { $('f-x').hidden = pick('split') !== 'x'; const p = +$('f-pct').value; $('f-pctt').textContent = `${p} % pour toi, ${100 - p} % pour ${name(you())}`; }
    if (!part) return;
    if (!amt) { part.textContent = ''; return; }
    if (kind === 'pay') { const x = espVal(d), n = mine(L.balance(list().filter(e => e.id !== d.id && (!S.proj.length || espOf(e) === x))) + (pick('payer') === 'a' ? amt : -amt)); part.textContent = (S.proj.length ? espName(x) + '. ' : '') + (n === 0 ? 'Après ça, vous êtes quittes.' : n > 0 ? `Après ça, ${name(you())} te devra ${eur(n)}.` : `Après ça, tu devras ${eur(-n)} à ${name(you())}.`); return; }
    const e = { type: 'depense', amount: amt, payer: pick('payer'), ...readSplit(amt) }, sa = L.shareA(e), my = S.me === 'a' ? sa : amt - sa;
    part.textContent = `Ta part : ${eur(my)}. Celle de ${name(you())} : ${eur(amt - my)}.`;
  }
  const fail = (m, el) => { const x = $('f-err'); x.textContent = m; x.hidden = false; el?.focus(); return false; };
  async function submit() {
    const { kind, d } = S.draft, tx = S.tx, amt = L.toCents($('f-amount')?.value), label = $('f-label')?.value.trim() || (kind === 'exp' ? court($('f-cat').value) : ''), date = $('f-date')?.value;
    if ($('f-amount') && kind !== 'proj' && !(amt > 0 && amt < 1e9)) return fail('Indique un montant, par exemple 12,50.', $('f-amount'));
    if ($('f-label') && !label) return fail('Donne un nom.', $('f-label'));
    if ($('f-date') && !L.validDate(date)) return fail('Choisis une date.', $('f-date'));
    const common = () => ({ label, amount: amt, payer: pick('payer'), cat: $('f-cat')?.value || 'autre', ...readSplit(amt) });
    const prev = d.id && S.exp.find(e => e.id === d.id);
    if (kind === 'exp') {
      const e = { ...d, ...common(), type: 'depense', date, project: espVal(d), note: $('f-note').value.trim() };
      if ($('f-monthly')?.checked) { closeSheet(); return saveRec({ ...common(), day: +date.slice(8), from: L.ymOf(date), every: 1, project: e.project }); }
      closeSheet();
      if (tx) return bankDo([[tx, { ...e, do: 'share' }]], `${label} en commun, ${eur(amt)}`);
      if (!d.id) vider();
      return saveExp({ src: 'app', ...e }, d.id ? 'Modifié' : `Ajouté : ${label}, ${eur(amt)}`, prev || null);
    }
    if (kind === 'pay') { if (!d.id) vider(); const project = espVal(d); closeSheet(); return saveExp({ src: 'app', ...d, type: 'remboursement', label: 'Remboursement', amount: amt, payer: pick('payer'), date, project }, 'Remboursement noté' + dans(project), prev || null); }
    if (kind === 'start') { const project = espVal(d); closeSheet(); return saveExp({ ...d, project, id: d.id || 'start' + (project && '_' + project), type: 'solde', label: 'Solde de départ', amount: amt, payer: L.other(pick('debtor')), date, src: 'app' }, 'Solde repris', prev || null); }
    if (kind === 'rec') {
      const day = +$('f-day').value, from = $('f-from').value, c = common();
      if (!(day >= 1 && day <= 31)) return fail('Le jour va de 1 à 31.', $('f-day'));
      if (!/^\d{4}-\d{2}$/.test(from)) return fail('Choisis un mois.', $('f-from'));
      const project = espVal(d); closeSheet(); return saveRec({ ...d, ...c, project, day, every: +$('f-every').value, from: d.id ? d.from : from }, from);
    }
    if (kind === 'proj') {
      if (d.main) { closeSheet(); return await write('update', 'config/couple', { main: label }) && toast('Espace renommé'); }
      const id = d.id || newId('p'), cats = [...$('f').querySelectorAll('[name=cats]:checked')].map(c => c.value), old = d.id && S.proj.find(p => p.id === id), closed = !!$('f-closed')?.checked;
      closeSheet(); if (!await write('set', 'projects/' + id, { ...(old ? body(old) : {}), name: label, budget: amt > 0 ? amt : 0, closed, cats })) return;
      // Une catégorie ne se range qu'à un endroit : le dernier choix l'emporte
      for (const p of S.proj) if (p.id !== id && p.cats?.some(c => cats.includes(c))) await write('update', 'projects/' + p.id, { cats: p.cats.filter(c => !cats.includes(c)) });
      if (!old) { S.esp = id; draw(); }
      return toast(old ? 'Espace enregistré' : `Espace ${label} créé`);
    }
    if (kind === 'regler') {
      closeSheet(); const made = [];
      for (const r of d.due) { const id = await saveExp({ ...r, date: today(), src: 'app' }); if (id) made.push(id); }
      return made.length && toast('Tout est réglé', async () => { for (const id of made) { const e = S.exp.find(x => x.id === id); if (e) await dropExp(e); } });
    }
    if (kind === 'all') { closeSheet(); return bankDo(d.pairs, `${d.pairs.length} lignes triées`); }
  }
  async function saveRec(r, from) {
    const id = r.id || newId('c'), old = S.rec.find(x => x.id === id), start = from || r.from;
    let steps = [...(old?.steps || [])];
    if (!old) steps = [{ from: r.from, amount: r.amount }];
    else if (L.stepAmount(old, start) !== r.amount) steps = [...steps.filter(s => s.from !== start), { from: start, amount: r.amount }].sort((x, y) => (x.from < y.from ? -1 : 1));
    if (old && start < old.from) r.from = start;
    const doc = { label: r.label, cat: r.cat, payer: r.payer, split: r.split, day: r.day, from: r.from, to: r.to || '', every: r.every || 1, project: r.project || '', steps };
    if (r.split === 'amt') { doc.split = 'pct'; doc.pctA = Math.round(r.shareA / r.amount * 1000) / 10; } else if (r.split === 'pct') doc.pctA = r.pctA;
    if (await write('set', 'recurring/' + id, doc)) { if (!old) vider(); toast(old ? 'Charge fixe modifiée' : `${r.label} reviendra tout seul`, () => (old ? write('set', 'recurring/' + id, body(old)) : write('delete', 'recurring/' + id))); }
  }

  // ---- actions ----
  const startDraft = id => { const e = S.exp.find(x => x.type === 'solde' && !x.deleted && espOf(x) === id); return e ? { ...e, project: id } : { amount: 0, payer: S.me, date: today(), project: id }; };
  const payDraft = id => { const r = L.settlements(list(), S.proj).find(x => x.project === id); return { amount: r?.amount || 0, payer: r?.payer || S.me, date: today(), project: id }; };
  const ACT = {
    touche: b => setAmt(b.dataset.k === '<' ? $('amt').value.slice(0, -1) : $('amt').value + b.dataset.k), tuile: b => quickAdd(b.dataset.cat),
    payeur: b => { S.pay = b.dataset.p; saisie(); }, pour: b => { S.pour = S.pour === 'pct' ? L.other(b.dataset.p) : 'pct'; saisie(); },
    esp: b => { S.esp = b.dataset.id === '*' ? null : b.dataset.id; window.scrollTo(0, 0); draw(); },
    close: closeSheet, go: b => { location.hash = '#' + b.dataset.v; },
    new: () => { const o = quickOf(), pay = o.type === 'remboursement'; sheet(pay ? 'pay' : 'exp', { label: o.label, amount: o.amount, date: o.date, payer: o.payer, split: o.split, pctA: o.pctA, cat: o.cat, project: pay ? espNow() ?? payEsp(o.payer, o.amount) : espFor(o.cat) }); },
    'new-pay': () => sheet('pay', payDraft(espNow() ?? L.settlements(list(), S.proj).sort((x, y) => y.amount - x.amount)[0]?.project ?? '')), 'new-rec': () => sheet('rec', { label: '', amount: 0, day: 1, from: L.ymOf(today()), every: 1, payer: S.me, split: 'pct', pctA: pctDef(), cat: 'logement', project: espFor('logement') }),
    settle: () => { const due = L.settlements(list(), S.proj); if (espNow() === null && due.length > 1) return sheet('regler', { due }); sheet('pay', payDraft(espNow() ?? due[0]?.project ?? '')); },
    recap: () => copy(recapText(), 'Message copié, colle-le où tu veux'),
    more: () => { S.max += 300; draw(); },
    skip: b => write('update', 'config/couple', { [b.dataset.k]: true }),
    start: b => { const e = S.exp.find(x => x.type === 'solde' && !x.deleted); sheet('start', startDraft(b.dataset.id ?? (e ? espOf(e) : ''))); },
    edit: b => { const e = list().find(x => x.id === b.dataset.id); if (e) sheet({ solde: 'start', remboursement: 'pay' }[e.type] || 'exp', { ...e }); },
    del: async () => { const e = S.draft.d, was = S.exp.find(x => x.id === e.id); closeSheet(); if (await dropExp(e)) toast('Supprimé', () => (was ? write('set', 'expenses/' + e.id, body(was)) : write('delete', 'expenses/' + e.id))); },
    'edit-rec': b => { const r = S.rec.find(x => x.id === b.dataset.id); if (r) sheet('rec', { ...r, amount: L.stepAmount(r, L.ymOf(today())) || r.steps?.[0]?.amount }); },
    'rec-stop': async () => { const r = S.rec.find(x => x.id === S.draft.d.id), ym = L.ymOf(today()), off = r.to && r.to < ym; closeSheet(); if (await write('update', 'recurring/' + r.id, { to: off ? '' : L.addMonths(ym, -1) })) toast(off ? 'Charge fixe reprise' : 'Arrêtée dès ce mois-ci', () => write('update', 'recurring/' + r.id, { to: r.to || '' })); },
    'rec-del': async () => { const r = S.rec.find(x => x.id === S.draft.d.id); closeSheet(); if (await write('delete', 'recurring/' + r.id)) toast('Charge fixe supprimée', () => write('set', 'recurring/' + r.id, body(r))); },
    proj: b => { const p = S.proj.find(x => x.id === b.dataset.id); sheet('proj', p ? { ...p } : b.dataset.id === '' ? { main: true, name: espName('') } : { name: '', budget: 0 }); },
    'proj-del': async () => { const p = S.proj.find(x => x.id === S.draft.d.id); closeSheet(); if (await write('delete', 'projects/' + p.id)) toast(`Espace supprimé, ses lignes passent dans ${espName('')}`, () => write('set', 'projects/' + p.id, body(p))); },
    invite: async () => { if (!S.lien || Base.moi.binome) try { S.lien = location.origin + '/#invite=' + await Base.inviter(); } catch { return toast('Il faut du réseau pour créer le lien.'); } sheet('lien', { lien: S.lien }); },
    'lien-copie': () => navigator.clipboard.writeText(S.lien).then(() => toast('Lien copié'), () => { $('f-text').focus(); $('f-text').select(); }),
    'lien-envoi': () => navigator.share({ text: `Rejoins-moi sur nos comptes à deux : ${S.lien}` }).catch(() => {}),
    month: b => { S.month = L.addMonths(S.month || L.ymOf(today()), +b.dataset.n); draw(); }, pick: b => { S.month = b.dataset.ym; draw(); },
    'b-share': b => one(b, 'share'), 'b-perso': b => one(b, 'perso'), 'b-pay': b => one(b, 'pay'),
    'b-edit': b => { const i = item(b); if (i) { const p = proposal(i); sheet('exp', { label: p.label, amount: i.amount, date: i.date, payer: i.out ? S.me : you(), split: p.split || 'pct', pctA: p.pctA, cat: p.cat, project: p.project ?? '' }, i); } },
    'b-same': async b => { const i = item(b), e = S.exp.find(x => x.id === b.dataset.e) || list().find(x => x.id === b.dataset.e); if (i && e && await write('set', 'expenses/' + e.id, { ...body(e), ps: i.id })) { await saveSeen({ ...S.seen, [i.id]: i.date }); toast('Reliée, elle ne comptera qu\'une fois'); draw(); } },
    'b-other': b => { S.other.add(b.dataset.id); draw(); },
    'b-all': () => { const all = list(), pairs = bankItems().slice(0, 80).filter(i => S.other.has(i.id) || !L.twin(i, all)).map(i => [i, proposal(i)]), sh = pairs.filter(p => p[1].do === 'share'), pay = pairs.filter(p => p[1].do === 'pay');
      sheet('all', { pairs, text: `<b>${sh.length}</b> en commun, soit ${eur(sh.reduce((n, p) => n + p[0].amount, 0))}. ${pay.length ? `<b>${pay.length}</b> remboursement${pay.length > 1 ? 's' : ''}. ` : ''}<b>${pairs.length - sh.length - pay.length}</b> perso, que ${esc(name(you()))} ne verra pas.` }); },
    'rule-del': b => { const { [b.dataset.k]: _, ...rest } = S.rules; saveRules(rest); },
  };
  const item = b => bankItems().find(i => i.id === b.dataset.id);
  function one(b, k) { const i = item(b); if (!i) return; const p = { ...proposal(i), do: k }; bankDo([[i, p]], k === 'perso' ? `${p.label} : perso` : k === 'pay' ? 'Remboursement noté' : `${p.label} en commun, ${eur(i.amount)}`); }

  document.addEventListener('click', ev => {
    const b = ev.target.closest('[data-do]'); if (b && ACT[b.dataset.do]) { ev.preventDefault(); ACT[b.dataset.do](b); }
    if (ev.target === $('dlg')) closeSheet();
  });
  $('quick').onsubmit = ev => { ev.preventDefault(); quickAdd(); };
  $('q').oninput = preview; $('amt').oninput = () => setAmt($('amt').value);
  $('q').onfocus = () => document.body.classList.add('ecrit'); $('q').onblur = () => document.body.classList.remove('ecrit');
  // Toucher une catégorie ne doit pas fermer le clavier avant d'être pris en compte
  $('saisie').addEventListener('mousedown', ev => { if (ev.target.closest('button')) ev.preventDefault(); });
  document.addEventListener('keydown', ev => { if (S.view === 'accueil' && !$('dlg').open && document.activeElement === document.body && /^[\d.,]$/.test(ev.key) && !ev.ctrlKey && !ev.metaKey) $('amt').focus(); });
  $('fs').oninput = () => { S.fs = $('fs').value; draw(); };
  $('fc').onchange = () => { S.fc = $('fc').value; draw(); };
  $('fp').onchange = () => { S.fp = $('fp').value; draw(); };
  $('since').onchange = () => { const v = $('since').value; if (!L.validDate(v)) return; S.prefs = { ...S.prefs, since: v }; write('set', priv('prefs'), S.prefs); draw(); };
  $('pct').oninput = $('nb').oninput = $('na').oninput = () => { $('couple').dataset.dirty = '1'; pctLabel(); };
  $('couple').onsubmit = async ev => {
    ev.preventDefault(); const v = +$('pct').value, na = $('na').value.trim(), nb = $('nb').value.trim(); if (!na || !nb) return;
    if (await write('update', 'config/couple', { [S.me]: { name: na }, [you()]: { name: nb }, pctA: S.me === 'a' ? v : 100 - v })) { delete $('couple').dataset.dirty; toast('Enregistré'); }
  };
  $('init').onsubmit = ev => { ev.preventDefault(); const a = $('ia').value.trim(), b = $('ib').value.trim(); if (a && b) write('set', 'config/couple', { a: { name: a }, b: { name: b }, pctA: 50 }); };
  $('csv').onclick = async () => {
    const f = new File([L.toCsv(list(), { a: name('a'), b: name('b') }, e => (S.proj.length ? espName(espOf(e)) : ''))], 'nos-comptes-' + today() + '.csv', { type: 'text/csv' });
    // Dans l'appli installée sur iPhone, un téléchargement classique ne marche pas : on passe par la feuille de partage
    if (navigator.standalone && navigator.canShare?.({ files: [f] })) return navigator.share({ files: [f] }).catch(() => {});
    const a = document.createElement('a'); a.href = URL.createObjectURL(f); a.download = f.name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1e4);
  };
  $('f').onsubmit = ev => { ev.preventDefault(); submit(); };
  $('f').oninput = ev => {
    const t = ev.target, { kind, d } = S.draft;
    if (t.id === 'f-pct') $('f-exact').value = '';
    if (t.id === 'f-proj') {
      // Chaque espace a son solde : le montant proposé suit, sauf si tu en as tapé un autre
      if (kind === 'start' || kind === 'pay' && !d.id && (L.toCents($('f-amount').value) || 0) === d.amount) { sheet(kind, kind === 'start' ? startDraft(t.value) : payDraft(t.value)); $('f-proj').focus(); return; }
      S.draft.choisi = true;
    }
    if (t.name === 'cats') S.draft.choisi = true;
    // Tant que tu n'as rien choisi toi-même : l'espace suit la catégorie, et les catégories d'un nouvel espace suivent son nom
    if (t.id === 'f-cat' && $('f-proj') && !d.id && !S.draft.choisi) $('f-proj').value = espFor(t.value);
    if (t.id === 'f-label' && kind === 'proj' && !d.id && !d.main && !S.draft.choisi) { const g = L.guessCat(t.value); for (const c of $('f').querySelectorAll('[name=cats]')) c.checked = c.value === g || g === 'logement' && c.value === 'factures'; }
    live();
  };
  $('dlg').onclose = () => { if ($('dlg').open) return; S.draft = null; S.tx = null; poser(); draw(); };
  function route() { const v = location.hash.slice(1); S.view = VIEWS.includes(v) ? v : 'accueil'; window.scrollTo(0, 0); poser(); draw(); }
  addEventListener('hashchange', route);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) draw(); });

  // ---- démarrage, une fois la personne reconnue ----
  function start() {
    S.me = Base.moi.cote; S.owner = S.me === 'a'; S.uid = S.owner ? S.me : null; db = Base.db;
    S.view = VIEWS.includes(location.hash.slice(1)) ? location.hash.slice(1) : 'accueil';
    let late = setTimeout(() => notice('Les comptes tardent à charger. Vérifie ta connexion.'), 10000);
    const ok = k => { S.got[k] = true; if (S.got.cfg && S.got.exp && late) { clearTimeout(late); late = null; notice(''); } draw(); };
    const rows = s => s.docs.map(d => ({ ...d.data(), id: d.id }));
    db.doc('config/couple').onSnapshot(s => { S.cfg = s.exists ? s.data() : null; if (s.exists || !s.metadata.fromCache) ok('cfg'); });
    db.collection('expenses').onSnapshot(s => { S.exp = rows(s).filter(e => L.validDate(e.date) && Number.isFinite(e.amount)); if (S.exp.length || !s.metadata.fromCache) ok('exp'); });
    db.collection('recurring').onSnapshot(s => { S.rec = rows(s).filter(r => r.from && Array.isArray(r.steps)); if (S.rec.length || !s.metadata.fromCache) ok('rec'); });
    db.collection('projects').onSnapshot(s => { S.proj = rows(s).filter(p => p.name).sort((x, y) => (x.id < y.id ? -1 : 1)); ok('proj'); });
    if (S.uid) {
      db.collection('data/users/' + S.uid).onSnapshot(s => {
        const o = Object.fromEntries(s.docs.map(d => [d.id, d.data()]));
        S.prefs = { ...o.prefs }; S.rules = { ...o.rules?.map }; S.seen = { ...o.seen?.ids }; S.inbox = Array.isArray(o.inbox?.items) ? o.inbox.items : [];
        if (!s.metadata.fromCache) S.got.priv = true; draw();
      });
    }
  }
  return { start, draw, toast, occupe: () => $('dlg').open || !!$('q').value || !!$('amt').value, saisir: () => { location.hash = '#accueil'; } };
})();
