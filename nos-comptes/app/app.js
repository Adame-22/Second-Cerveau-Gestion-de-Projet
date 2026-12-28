// Interface de "Nos comptes". Le calcul est dans logic.js, la synchronisation dans base.js ; ici : les écrans.
const App = (() => {
  const L = Logic, $ = id => document.getElementById(id);
  const VIEWS = ['accueil', 'depenses', 'banque', 'bilan', 'reglages'];
  const S = {
    cfg: null, exp: [], rec: [], proj: [], got: {}, me: 'a', owner: false, uid: null,
    prefs: {}, rules: {}, seen: {}, inbox: [],
    view: 'accueil', month: null, fs: '', fc: '', fp: '', other: new Set(), draft: null, tx: null,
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
  const paint = (el, s) => { if (el._s !== s) { el._s = s; el.innerHTML = s; } };
  const newId = p => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const list = () => L.ledger(S.exp, S.rec, today());
  const opt = (v, t, cur) => `<option value="${esc(v)}"${String(cur ?? '') === String(v) ? ' selected' : ''}>${esc(t)}</option>`;
  const ICON = {
    courses: 'M3 4h2l2.5 11h10L20 7H6.5M9 20h.01M17 20h.01', resto: 'M7 3v7a2 2 0 0 0 4 0V3M9 12v9M17 3c-2 1-3 4-3 7h3zM17 10v11', logement: 'M4 11l8-7 8 7v8a1 1 0 0 1-1 1h-4v-6H9v6H5a1 1 0 0 1-1-1z',
    factures: 'M13 3L5 14h6l-1 7 8-11h-6z', maison: 'M5 11V7a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v4M3 13a2 2 0 0 1 4 0v2h10v-2a2 2 0 0 1 4 0v5H3zM6 18v2M18 18v2', transport: 'M4 16v-4l2-5h12l2 5v4zM4 12h16M7 16v2M17 16v2',
    sorties: 'M4 7h16v3a2 2 0 0 0 0 4v3H4v-3a2 2 0 0 0 0-4zM14 7v10', voyage: 'M3 13l18-9-7 17-3-7z', abos: 'M4 10a8 8 0 0 1 14-4l2 2M20 4v4h-4M20 14a8 8 0 0 1-14 4l-2-2M4 20v-4h4', sante: 'M9 4h6v5h5v6h-5v5H9v-5H4V9h5z',
    cadeaux: 'M4 11h16v9H4zM3 7h18v4H3zM12 7v13M12 7c-2-4-6-4-5-1 .3 1 2 1 5 1zM12 7c2-4 6-4 5-1-.3 1-2 1-5 1z', animaux: 'M7 10h.01M12 7h.01M17 10h.01M12 12c-3 0-5 3-5 5s2 2 5 2 5 0 5-2-2-5-5-5z', autre: 'M6 12h.01M12 12h.01M18 12h.01',
    pay: 'M4 8h14l-4-4M20 16H6l4 4', solde: 'M6 21V4h11l-2 4 2 4H6',
  };
  const icon = k => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${ICON[k] || ICON.autre}"/></svg>`;

  let toastT;
  function toast(msg, undo) {
    const t = $('toast');
    t.innerHTML = `<span>${esc(msg)}</span>` + (undo ? '<button type="button" id="undo">Annuler</button>' : '');
    t.hidden = false;
    // Une fenêtre ouverte passe au-dessus de tout : le message la suit.
    ($('dlg').open ? $('dlg') : document.body).append(t);
    if (undo) $('undo').onclick = () => { t.hidden = true; undo(); };
    clearTimeout(toastT); toastT = setTimeout(() => { t.hidden = true; }, undo ? 7000 : 4000);
  }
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
    for (const v of VIEWS) { $('v-' + v).hidden = !!setup || v !== S.view; document.querySelector(`nav [data-v="${v}"]`).toggleAttribute('aria-current', v === S.view); }
    document.querySelector('nav [aria-current]')?.setAttribute('aria-current', 'page');
    $('nav').hidden = !!setup; $('v-debut').hidden = !(setup && S.owner);
    document.querySelector('nav [data-v="banque"]').hidden = !S.owner;
    if (setup) { if (!S.owner) notice("Les comptes ne sont pas encore prêts. Reviens dans un instant."); return; }
    const todo = S.owner ? bankItems().length : 0;
    $('badge').hidden = !todo; $('badge').textContent = todo > 99 ? '99+' : todo;
    $('badge').setAttribute('aria-label', todo + ' à trier');
    ({ accueil: vHome, depenses: vList, banque: vBank, bilan: vStats, reglages: vSettings })[S.view]();
  }

  const rowHtml = (e, day = '') => {
    const n = mine(L.effectA(e)), dep = e.type === 'depense';
    const title = dep ? e.label || L.CAT_NAME[e.cat] || 'Dépense' : e.type === 'solde' ? 'Solde de départ' : `${name(e.payer)} a remboursé ${name(L.other(e.payer))}`;
    const how = { a: 'pour ' + who('a'), b: 'pour ' + who('b'), amt: 'parts exactes' }[e.split] || pctText(Number.isFinite(e.pctA) ? e.pctA : 50);
    const sub = dep ? `Payé par ${who(e.payer)}, ${how}${e.src === 'fixe' ? ', charge fixe' : ''}` : e.type === 'solde' ? 'Repris de votre ancien compte' : 'Remboursement';
    return `<button type="button" class="row" data-do="edit" data-id="${esc(e.id)}"><span class="ic ${e.payer === 'b' ? 'b' : ''}">${icon(dep ? e.cat : e.type === 'solde' ? 'solde' : 'pay')}</span>
      <span><span class="l">${esc(title)}</span><small>${esc(day ? day + sub[0].toLowerCase() + sub.slice(1) : sub)}</small></span>
      <span class="r">${eur(e.amount)}<small>${n ? signed(n) + ' pour toi' : 'sans effet'}</small></span></button>`;
  };
  function dayRows(rows) {
    let d = '', out = '';
    for (const e of rows) { if (e.date !== d) { d = e.date; out += `<div class="day">${esc(dayName(d))}</div>`; } out += rowHtml(e); }
    return out;
  }

  function vHome() {
    const el = $('hero'), all = list(), ym = L.ymOf(today());
    if (!ready() || !S.cfg) { el.className = 'hero w'; paint(el, '<div class="in"><div class="who">Vos comptes</div><div class="sum">…</div></div>'); return; }
    const n = mine(L.balance(all)), m = L.monthStats(all, ym), owed = n > 0 ? S.me : you();
    el.className = 'hero ' + (n === 0 ? 'z' : owed);
    const adv = p => `<div class="${p}" style="flex-grow:${Math.max(1, m.paid[p])}"><span>${esc(name(p))} a avancé</span><b>${eur(m.paid[p])}</b></div>`;
    paint(el, `<div class="in"><div class="who">${n === 0 ? 'Entre vous' : n > 0 ? esc(name(you())) + ' te doit' : 'Tu dois à ' + esc(name(you()))}</div>
      <div class="sum">${n === 0 ? 'Quittes' : eur(Math.abs(n))}</div>
      ${n === 0 ? '' : '<div class="acts"><button type="button" data-do="settle">C\'est réglé</button><button type="button" data-do="recap">Envoyer le point</button></div>'}</div>
      <div class="duo" title="Ce mois-ci">${adv('a')}${adv('b')}</div>`);
    const todo = S.owner ? bankItems().length : 0, nud = [];
    if (todo) nud.push(`<div class="nudge"><p><b>${todo} ligne${todo > 1 ? 's' : ''} de ta banque</b> à trier.</p><button type="button" class="ghost" data-do="go" data-v="banque">Trier</button></div>`);
    if (S.owner && !Base.moi.binome) nud.push(`<div class="nudge"><p><b>${esc(name('b'))}</b> n'a pas encore rejoint vos comptes.</p><button type="button" class="ghost" data-do="invite">Inviter</button></div>`);
    if (!S.exp.some(e => e.type === 'solde' && !e.deleted) && !S.cfg.noStart) nud.push('<div class="nudge"><p>Vous veniez de Tricount ? Reprends le solde où vous en étiez.</p><span><button type="button" class="ghost" data-do="start">Reprendre</button> <button type="button" class="ghost" data-do="skip" data-k="noStart">Passer</button></span></div>');
    else if (!S.rec.length && !S.cfg.noRec) nud.push('<div class="nudge"><p>Loyer, internet, abonnements : saisis-les une fois, ils reviendront tout seuls.</p><span><button type="button" class="ghost" data-do="new-rec">Ajouter</button> <button type="button" class="ghost" data-do="skip" data-k="noRec">Passer</button></span></div>');
    paint($('nudges'), nud.join(''));
    paint($('recent'), all.length ? dayRows(all.slice(0, 8)) + (all.length > 8 ? '<div class="acts"><button type="button" class="ghost" data-do="go" data-v="depenses">Tout voir</button></div>' : '') : '<p class="empty">Rien pour l\'instant. Écris par exemple « courses 54,30 » pour ajouter ta première dépense.</p>');
    preview();
  }

  const quickOf = () => L.parseQuick($('q').value, { me: S.me, names: { a: name('a'), b: name('b') }, today: today(), pctA: pctDef() });
  const splitText = o => (o.split === 'pct' ? pctText(o.pctA) : 'pour ' + who(o.split));
  function preview() {
    const el = $('qp');
    if (!$('q').value.trim()) return paint(el, 'Dis qui a payé, quand, pour qui : tout se comprend.');
    const o = quickOf();
    if (!o.amount) return paint(el, 'Il manque le montant.');
    if (o.type !== 'depense') return paint(el, `<b>${eur(o.amount)}</b> remboursés par ${esc(who(o.payer))}, ${esc(dayName(o.date).toLowerCase())}`);
    paint(el, `<b>${eur(o.amount)}</b> ${esc(o.label || 'Dépense')}, payé par ${esc(who(o.payer))}, ${esc(splitText(o))}, ${o.monthly ? 'chaque mois le ' + +o.date.slice(8) : esc(dayName(o.date).toLowerCase())}`);
  }
  async function quickAdd() {
    const o = quickOf(); if (!S.cfg) return;
    if (!o.amount) { preview(); $('q').focus(); return; }
    if (!o.label) return sheet('exp', { ...o, label: '' });
    if (o.monthly) return sheet('rec', { label: o.label, amount: o.amount, day: +o.date.slice(8), from: L.ymOf(o.date), every: 1, payer: o.payer, split: o.split, pctA: o.pctA, cat: o.cat });
    const text = $('q').value; $('q').value = ''; preview();
    const e = { type: o.type, label: o.label, amount: o.amount, date: o.date, payer: o.payer, split: o.split, pctA: o.pctA, cat: o.cat, src: 'app' };
    if (!await saveExp(e, `${o.label} ajouté, ${eur(o.amount)}`)) { $('q').value = text; preview(); }
  }

  function vList() {
    const f = S.fs.trim().toLowerCase();
    paint($('fc'), opt('', 'Toutes catégories', S.fc) + L.CATS.map(c => opt(c[0], c[1], S.fc)).join('') + S.proj.map(p => opt('p:' + p.id, 'Projet ' + p.name, S.fc)).join(''));
    paint($('fp'), opt('', 'Payé par', S.fp) + opt('a', name('a'), S.fp) + opt('b', name('b'), S.fp));
    const num = f.replace(',', '.');
    const rows = list().filter(e => (!S.fc || (S.fc.startsWith('p:') ? e.project === S.fc.slice(2) : e.type === 'depense' && (e.cat || 'autre') === S.fc)) && (!S.fp || e.payer === S.fp)
      && (!f || [e.label, e.note, L.CAT_NAME[e.cat], e.type].join(' ').toLowerCase().includes(f) || (e.amount / 100).toFixed(2).includes(num)));
    let out = '', ym = '';
    for (const e of rows.slice(0, 600)) {
      if (L.ymOf(e.date) !== ym) { ym = L.ymOf(e.date); const t = rows.reduce((n, x) => n + (x.type === 'depense' && L.ymOf(x.date) === ym ? x.amount : 0), 0); out += `<div class="day"><span>${esc(monthName(ym))}</span><span>${eur(t)}</span></div>`; }
      out += rowHtml(e, L.toDate(e.date).getDate() + ' ' + SM.format(L.toDate(e.date)) + ', ');
    }
    paint($('list'), out || `<p class="empty">${f || S.fc || S.fp ? 'Aucune ligne ne correspond.' : 'Aucune dépense pour le moment.'}</p>`);
  }

  // ---- banque (propriétaire seulement) ----
  const since = () => S.prefs.since || L.addDays(today(), -14);
  function bankItems() {
    const by = new Map(), used = new Set(S.exp.filter(e => e.ps && !e.deleted).map(e => String(e.ps)));
    for (const i of S.inbox) if (i && i.id && L.validDate(i.date) && i.amount > 0) by.set(String(i.id), { ...i, id: String(i.id) });
    return [...by.values()].filter(i => !S.seen[i.id] && !used.has(i.id) && i.date >= since()).sort((x, y) => (x.date < y.date ? 1 : -1));
  }
  const proposal = i => { const s = L.suggest(i, S.rules); return { split: 'pct', pctA: pctDef(), ...s, cat: s.cat || i.cat, label: s.label || i.show || i.label }; };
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
      out += `<div class="bk"><div class="h"><b>${esc(p.label)}</b><span>${eur(i.amount)}</span></div>
        <small>${esc(dayName(i.date))}, ${esc(i.partner ? (i.out ? 'virement vers ' : 'virement de ') + name(you()) : L.CAT_NAME[p.cat] || 'Autre')}${p.why === 'règle' ? ', règle apprise' : ''}</small>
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
    const pay = p.do === 'pay';
    return saveExp({ type: pay ? 'remboursement' : 'depense', label: pay ? 'Remboursement' : p.label, amount: i.amount, date: i.date, payer: pay ? (i.out ? S.me : you()) : S.me, split: p.split || 'pct', pctA: p.pctA, shareA: p.shareA, cat: p.cat, project: p.project, note: p.note, src: 'banque', ps: i.id });
  }
  const ruleOf = p => (p.do === 'perso' ? { do: 'perso', label: p.label } : { do: 'share', cat: p.cat, label: p.label, split: p.split === 'amt' ? 'pct' : p.split || 'pct', ...(p.split === 'pct' && p.pctA !== pctDef() ? { pctA: p.pctA } : {}) });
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
    const ym = S.month || (S.month = L.ymOf(today())), all = list(), m = L.monthStats(all, ym);
    $('mname').textContent = monthName(ym);
    const months = Array.from({ length: 6 }, (_, k) => L.monthStats(all, L.addMonths(ym, k - 5))), max = Math.max(1, ...months.map(x => x.total));
    const cats = Object.entries(m.cats).sort((x, y) => y[1].total - x[1].total), cm = cats[0]?.[1].total || 1;
    const leg = `<div class="leg"><span><i></i>payé par ${esc(name('a'))}</span><span><i class="b"></i>payé par ${esc(name('b'))}</span></div>`;
    const seg = (c, dim) => ['a', 'b'].filter(p => c[p] > 0).map(p => `<i class="${p === 'b' ? 'b' : ''}" style="${dim}:${(c[p] / (dim === 'width' ? cm : max) * 100).toFixed(2)}%"></i>`).join('');
    const prev = months[4].total, diff = m.total - prev;
    paint($('stats'), `<div class="figs"><div><b>${eur(m.total)}</b>dépensés à deux${prev ? `, ${eur0(Math.abs(diff))} de ${diff > 0 ? 'plus' : 'moins'} que le mois d'avant` : ''}</div><div><b>${eur(m.share[S.me])}</b>pour ta part</div><div><b>${eur(m.paid[S.me])}</b>que tu as avancés</div></div>
      <div class="cols"><div><h3>Par catégorie</h3>${cats.length ? leg + cats.map(([k, c]) => `<div class="bar" title="${esc(`${name('a')} ${eur(c.a)}, ${name('b')} ${eur(c.b)}`)}"><span>${esc(L.CAT_NAME[k] || k)}</span><em>${eur(c.total)}</em><div class="t">${seg(c, 'width')}</div></div>`).join('') : '<p class="empty">Aucune dépense ce mois-ci.</p>'}</div>
      <div><h3>Six derniers mois</h3><div class="trend">${months.map(x => `<button type="button" data-do="pick" data-ym="${x.ym}" aria-pressed="${x.ym === ym}" aria-label="${esc(monthName(x.ym) + ' : ' + eur(x.total))}"><span>${x.total ? eur0(x.total) : ''}</span><span class="k">${seg(x.paid, 'height')}</span><span>${esc(SM.format(L.toDate(x.ym + '-01')))}</span></button>`).join('')}</div>
      <details><summary>Voir en tableau</summary><table><thead><tr><th>Mois</th><th>${esc(name('a'))}</th><th>${esc(name('b'))}</th><th>Total</th></tr></thead><tbody>${months.map(x => `<tr><td>${esc(monthName(x.ym))}</td><td>${eur(x.paid.a)}</td><td>${eur(x.paid.b)}</td><td>${eur(x.total)}</td></tr>`).join('')}</tbody></table></details></div></div>`);
    paint($('projs'), S.proj.length ? [...S.proj].sort((a, b) => !!a.closed - !!b.closed).map(p => {
      const spent = all.reduce((n, e) => n + (e.type === 'depense' && e.project === p.id ? e.amount : 0), 0);
      return `<button type="button" class="row" style="grid-template-columns:minmax(0,1fr) auto" data-do="proj" data-id="${esc(p.id)}"><span><span class="l">${esc(p.name)}</span>${p.closed ? '<small>Terminé</small>' : ''}${p.budget ? `<span class="prog" style="display:block"><i style="width:${Math.min(100, spent / p.budget * 100).toFixed(1)}%"></i></span>` : ''}</span><span class="r">${eur(spent)}<small>${p.budget ? (spent > p.budget ? 'dépassé de ' + eur(spent - p.budget) : 'sur ' + eur(p.budget)) : ''}</small></span></button>`;
    }).join('') : '<p class="empty">Vacances, meubles, mariage : crée un projet pour suivre son budget à part.</p>');
  }
  // ---- réglages ----
  function vSettings() {
    if (!S.cfg) return;
    paint($('recs'), S.rec.length ? [...S.rec].sort((a, b) => (a.day || 1) - (b.day || 1)).map(r => {
      const off = r.to && r.to < L.ymOf(today()), every = { 1: 'chaque mois', 2: 'tous les 2 mois', 3: 'chaque trimestre', 6: 'tous les 6 mois', 12: 'chaque année' }[r.every || 1] || `tous les ${r.every} mois`;
      return `<button type="button" class="row" data-do="edit-rec" data-id="${esc(r.id)}"><span class="ic ${r.payer === 'b' ? 'b' : ''}">${icon(r.cat)}</span><span><span class="l">${esc(r.label)}</span><small>${off ? 'Arrêtée' : `Le ${r.day}, ${every}`}, payé par ${esc(who(r.payer))}, ${esc(splitText({ split: r.split === 'amt' ? 'pct' : r.split, pctA: r.pctA ?? 50 }))}</small></span><span class="r">${eur(L.stepAmount(r, L.ymOf(today())) || r.steps?.[0]?.amount || 0)}</span></button>`;
    }).join('') : '<p class="empty">Aucune charge fixe pour le moment.</p>');
    if (!$('couple').contains(document.activeElement) && !$('couple').dataset.dirty) { $('na').value = name(S.me); $('nb').value = name(you()); $('pct').value = S.me === 'a' ? pctDef() : 100 - pctDef(); pctLabel(); }
    const st = S.exp.find(e => e.type === 'solde' && !e.deleted);
    $('startt').textContent = st ? `Au ${DM.format(L.toDate(st.date))}, ${name(L.other(st.payer))} devait ${eur(st.amount)} à ${name(st.payer)}.` : 'Ce que vous vous deviez avant de commencer ici.';
    $('invrow').hidden = !S.owner; $('invt').textContent = Base.moi.binome ? `L'accès de ${name('b')}` : `Inviter ${name('b')}`; $('invb').textContent = Base.moi.binome ? 'Nouveau lien' : 'Créer le lien';
    $('invs').textContent = Base.moi.binome ? 'Mot de passe oublié ou téléphone perdu : un nouveau lien refait son accès et ferme les anciens appareils.' : 'Un lien personnel, à envoyer par message.';
  }
  const pctLabel = () => { const v = +$('pct').value; $('pctt').textContent = `Partage habituel : ${v} % pour toi, ${100 - v} % pour ${$('nb').value || name(you())}`; };
  function recapText() {
    const all = list(), n = mine(L.balance(all)), m = L.monthStats(all, L.ymOf(today()));
    return `Point sur nos comptes : ${n > 0 ? 'tu me dois' : 'je te dois'} ${eur(Math.abs(n))}.\nCe mois-ci, ${eur(m.total)} de dépenses à deux : ${eur(m.paid[S.me])} avancés par moi, ${eur(m.paid[you()])} par toi.`;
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
  const cats = cur => field('f-cat', 'Catégorie', `<select id="f-cat">${L.CATS.map(c => opt(c[0], c[1], cur || 'autre')).join('')}</select>`);
  const projs = cur => (S.proj.some(p => !p.closed || p.id === cur) ? field('f-proj', 'Projet', `<select id="f-proj">${opt('', 'Aucun', cur)}${S.proj.filter(p => !p.closed || p.id === cur).map(p => opt(p.id, p.name, cur)).join('')}</select>`) : '');
  const split = d => {
    const mode = d.split === 'a' || d.split === 'b' ? d.split : d.split === 'amt' || (Number.isFinite(d.pctA) && d.pctA !== pctDef()) ? 'x' : 'pct', p = Number.isFinite(d.pctA) ? d.pctA : pctDef();
    return `<fieldset><legend>Pour qui ?</legend>${seg('split', mode, [['pct', 'Nous deux'], ['a', S.me === 'a' ? 'Toi' : name('a')], ['b', S.me === 'b' ? 'Toi' : name('b')], ['x', 'Autre']])}
      <div id="f-x" class="grid2" style="margin-top:12px"><label for="f-pct" class="full"><span id="f-pctt"></span><input id="f-pct" type="range" min="0" max="100" value="${S.me === 'a' ? p : 100 - p}"></label>
      <label for="f-exact" class="full">Ou ta part exacte, en euros<input id="f-exact" inputmode="decimal" placeholder="0,00" value="${d.split === 'amt' ? (S.me === 'a' ? inp(d.shareA) : inp(d.amount - d.shareA)) || '0,00' : ''}"></label></div></fieldset><p class="part" id="f-part" role="status"></p>`;
  };
  const foot = (ok, del) => `<p class="err" id="f-err" role="alert" hidden></p><div class="foot">${del ? `<button type="button" class="ghost" data-do="${del[0]}">${del[1]}</button>` : ''}<button type="submit" class="go">${ok}</button></div>`;
  const FORMS = {
    exp: d => head(d.id ? 'Modifier' : 'Nouvelle dépense') + (d.rule ? `<p class="sub">Charge fixe : tu ne changes que ${esc(monthName(L.ymOf(d.date)).toLowerCase())}. <button type="button" class="ghost" data-do="edit-rec" data-id="${esc(d.rule)}">Changer tous les mois</button></p>` : '')
      + amount(d.amount) + text('f-label', 'Quoi ?', d.label, 'required placeholder="Courses, resto, ciné"') + payer(d.payer) + split(d)
      + `<div class="grid2">${field('f-date', 'Date', `<input id="f-date" type="date" value="${esc(d.date)}" required>`)}${cats(d.cat)}</div>${projs(d.project)}${text('f-note', 'Note', d.note, 'placeholder="Facultatif"')}`
      + (d.id || S.tx ? '' : '<label class="tick"><input type="checkbox" id="f-monthly">Revient chaque mois</label>') + foot(d.id ? 'Enregistrer' : 'Ajouter', d.id && ['del', 'Supprimer']),
    pay: d => head('Remboursement') + amount(d.amount) + payer(d.payer, 'Qui a rendu l\'argent ?') + '<p class="part" id="f-part" role="status"></p>' + `${field('f-date', 'Date', `<input id="f-date" type="date" value="${esc(d.date)}" required>`)}` + foot(d.id ? 'Enregistrer' : 'C\'est réglé', d.id && ['del', 'Supprimer']),
    start: d => head('Solde de départ') + '<p class="sub">Recopie ce qu\'affiche votre Tricount aujourd\'hui. Les anciennes dépenses restent là-bas, seul le solde est repris.</p>' + amount(d.amount) + `<fieldset><legend>Qui doit cette somme ?</legend>${seg('debtor', L.other(d.payer), [[S.me, 'Toi'], [you(), name(you())]].sort())}</fieldset>${field('f-date', 'Au', `<input id="f-date" type="date" value="${esc(d.date)}" required>`)}` + foot('Enregistrer', d.id && ['del', 'Supprimer']),
    rec: d => head(d.id ? 'Charge fixe' : 'Nouvelle charge fixe') + amount(d.amount) + text('f-label', 'Quoi ?', d.label, 'required placeholder="Loyer, internet"') + payer(d.payer, 'Qui paie ?') + split(d)
      + `<div class="grid2">${field('f-day', 'Jour du mois', `<input id="f-day" type="number" inputmode="numeric" min="1" max="31" value="${esc(d.day)}" required>`)}${field('f-every', 'Rythme', `<select id="f-every">${[[1, 'Chaque mois'], [2, 'Tous les 2 mois'], [3, 'Chaque trimestre'], [6, 'Tous les 6 mois'], [12, 'Chaque année']].map(o => opt(o[0], o[1], d.every || 1)).join('')}</select>`)}
      ${field('f-from', d.id ? 'Montant valable dès' : 'À partir de', `<input id="f-from" type="month" placeholder="2027-01" value="${esc(d.id ? L.ymOf(today()) : d.from)}" required>`)}${cats(d.cat)}</div>` + (d.id ? '<p class="sub">Si tu changes le montant, les mois d\'avant gardent l\'ancien.</p>' : '')
      + foot(d.id ? 'Enregistrer' : 'Ajouter', d.id && ['rec-stop', d.to && d.to < L.ymOf(today()) ? 'Reprendre' : 'Arrêter']) + (d.id ? '<button type="button" class="ghost" data-do="rec-del">Supprimer, même les mois passés</button>' : ''),
    proj: d => head(d.id ? 'Projet' : 'Nouveau projet') + text('f-label', 'Nom', d.name, 'required placeholder="Week-end à Lisbonne"') + field('f-amount', 'Budget en euros, facultatif', `<input id="f-amount" inputmode="decimal" value="${inp(d.budget)}">`) + (d.id ? `<label class="tick"><input type="checkbox" id="f-closed"${d.closed ? ' checked' : ''}>Projet terminé</label>` : '') + foot('Enregistrer', d.id && ['proj-del', 'Supprimer']),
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
    if (kind === 'pay') { const n = mine(L.balance(list().filter(e => e.id !== d.id)) + (pick('payer') === 'a' ? amt : -amt)); part.textContent = n === 0 ? 'Après ça, vous êtes quittes.' : n > 0 ? `Après ça, ${name(you())} te devra ${eur(n)}.` : `Après ça, tu devras ${eur(-n)} à ${name(you())}.`; return; }
    const e = { type: 'depense', amount: amt, payer: pick('payer'), ...readSplit(amt) }, sa = L.shareA(e), my = S.me === 'a' ? sa : amt - sa;
    part.textContent = `Ta part : ${eur(my)}. Celle de ${name(you())} : ${eur(amt - my)}.`;
  }
  const fail = (m, el) => { const x = $('f-err'); x.textContent = m; x.hidden = false; el?.focus(); return false; };
  async function submit() {
    const { kind, d } = S.draft, tx = S.tx, amt = L.toCents($('f-amount')?.value), label = $('f-label')?.value.trim(), date = $('f-date')?.value;
    if ($('f-amount') && kind !== 'proj' && !(amt > 0 && amt < 1e9)) return fail('Indique un montant, par exemple 12,50.', $('f-amount'));
    if ($('f-label') && !label) return fail('Donne un nom.', $('f-label'));
    if ($('f-date') && !L.validDate(date)) return fail('Choisis une date.', $('f-date'));
    const common = () => ({ label, amount: amt, payer: pick('payer'), cat: $('f-cat')?.value || 'autre', ...readSplit(amt) });
    const prev = d.id && S.exp.find(e => e.id === d.id);
    if (kind === 'exp') {
      const e = { ...d, ...common(), type: 'depense', date, project: $('f-proj')?.value || d.project || '', note: $('f-note').value.trim() };
      if ($('f-monthly')?.checked) { closeSheet(); return saveRec({ ...common(), day: +date.slice(8), from: L.ymOf(date), every: 1, project: e.project }); }
      closeSheet();
      if (tx) return bankDo([[tx, { ...e, do: 'share' }]], `${label} en commun, ${eur(amt)}`);
      if (!d.id) $('q').value = '';
      return saveExp({ src: 'app', ...e }, d.id ? 'Modifié' : `${label} ajouté, ${eur(amt)}`, prev || null);
    }
    if (kind === 'pay') { closeSheet(); return saveExp({ src: 'app', ...d, type: 'remboursement', label: 'Remboursement', amount: amt, payer: pick('payer'), date }, 'Remboursement noté', prev || null); }
    if (kind === 'start') { closeSheet(); return saveExp({ ...d, id: d.id || 'start', type: 'solde', label: 'Solde de départ', amount: amt, payer: L.other(pick('debtor')), date, src: 'app' }, 'Solde repris', prev || null); }
    if (kind === 'rec') {
      const day = +$('f-day').value, from = $('f-from').value, c = common();
      if (!(day >= 1 && day <= 31)) return fail('Le jour va de 1 à 31.', $('f-day'));
      if (!/^\d{4}-\d{2}$/.test(from)) return fail('Choisis un mois.', $('f-from'));
      closeSheet(); return saveRec({ ...d, ...c, day, every: +$('f-every').value, from: d.id ? d.from : from }, from);
    }
    if (kind === 'proj') { const id = d.id || newId('p'); closeSheet(); return await write('set', 'projects/' + id, { name: label, budget: amt > 0 ? amt : 0, closed: !!$('f-closed')?.checked }) && toast('Projet enregistré'); }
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
    if (await write('set', 'recurring/' + id, doc)) { $('q').value = ''; preview(); toast(old ? 'Charge fixe modifiée' : `${r.label} reviendra tout seul`, () => (old ? write('set', 'recurring/' + id, body(old)) : write('delete', 'recurring/' + id))); }
  }

  // ---- actions ----
  const ACT = {
    close: closeSheet, go: b => { location.hash = '#' + b.dataset.v; },
    new: () => { const o = $('q').value.trim() ? quickOf() : { label: '', amount: 0, date: today(), payer: S.me, split: 'pct', pctA: pctDef(), cat: 'autre' }; sheet(o.type === 'remboursement' ? 'pay' : 'exp', { label: o.label, amount: o.amount, date: o.date, payer: o.payer, split: o.split, pctA: o.pctA, cat: o.cat }); },
    'new-pay': () => ACT.settle(), 'new-rec': () => sheet('rec', { label: '', amount: 0, day: 1, from: L.ymOf(today()), every: 1, payer: S.me, split: 'pct', pctA: pctDef(), cat: 'logement' }),
    settle: () => { const n = L.balance(list()); sheet('pay', { amount: Math.abs(n), payer: n > 0 ? 'b' : n < 0 ? 'a' : S.me, date: today() }); },
    recap: () => copy(recapText(), 'Message copié, colle-le où tu veux'),
    skip: b => write('update', 'config/couple', { [b.dataset.k]: true }),
    start: () => { const e = S.exp.find(x => x.type === 'solde' && !x.deleted); sheet('start', e ? { ...e } : { amount: 0, payer: S.me, date: today() }); },
    edit: b => { const e = list().find(x => x.id === b.dataset.id); if (e) sheet({ solde: 'start', remboursement: 'pay' }[e.type] || 'exp', { ...e }); },
    del: async () => { const e = S.draft.d, was = S.exp.find(x => x.id === e.id); closeSheet(); if (await dropExp(e)) toast('Supprimé', () => (was ? write('set', 'expenses/' + e.id, body(was)) : write('delete', 'expenses/' + e.id))); },
    'edit-rec': b => { const r = S.rec.find(x => x.id === b.dataset.id); if (r) sheet('rec', { ...r, amount: L.stepAmount(r, L.ymOf(today())) || r.steps?.[0]?.amount }); },
    'rec-stop': async () => { const r = S.rec.find(x => x.id === S.draft.d.id), ym = L.ymOf(today()), off = r.to && r.to < ym; closeSheet(); if (await write('update', 'recurring/' + r.id, { to: off ? '' : L.addMonths(ym, -1) })) toast(off ? 'Charge fixe reprise' : 'Arrêtée dès ce mois-ci', () => write('update', 'recurring/' + r.id, { to: r.to || '' })); },
    'rec-del': async () => { const r = S.rec.find(x => x.id === S.draft.d.id); closeSheet(); if (await write('delete', 'recurring/' + r.id)) toast('Charge fixe supprimée', () => write('set', 'recurring/' + r.id, body(r))); },
    proj: b => { const p = S.proj.find(x => x.id === b.dataset.id); sheet('proj', p ? { ...p } : { name: '', budget: 0 }); },
    'proj-del': async () => { const p = S.proj.find(x => x.id === S.draft.d.id); closeSheet(); if (await write('delete', 'projects/' + p.id)) toast('Projet supprimé, ses dépenses restent', () => write('set', 'projects/' + p.id, body(p))); },
    invite: async () => { if (!S.lien || Base.moi.binome) try { S.lien = location.origin + '/#invite=' + await Base.inviter(); } catch { return toast('Il faut du réseau pour créer le lien.'); } sheet('lien', { lien: S.lien }); },
    'lien-copie': () => navigator.clipboard.writeText(S.lien).then(() => toast('Lien copié'), () => { $('f-text').focus(); $('f-text').select(); }),
    'lien-envoi': () => navigator.share({ text: `Rejoins-moi sur nos comptes à deux : ${S.lien}` }).catch(() => {}),
    month: b => { S.month = L.addMonths(S.month || L.ymOf(today()), +b.dataset.n); draw(); }, pick: b => { S.month = b.dataset.ym; draw(); },
    'b-share': b => one(b, 'share'), 'b-perso': b => one(b, 'perso'), 'b-pay': b => one(b, 'pay'),
    'b-edit': b => { const i = item(b); if (i) { const p = proposal(i); sheet('exp', { label: p.label, amount: i.amount, date: i.date, payer: i.out ? S.me : you(), split: p.split || 'pct', pctA: p.pctA, cat: p.cat }, i); } },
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
  $('q').oninput = preview;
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
    const f = new File([L.toCsv(list(), { a: name('a'), b: name('b') })], 'nos-comptes-' + today() + '.csv', { type: 'text/csv' });
    // Dans l'appli installée sur iPhone, un téléchargement classique ne marche pas : on passe par la feuille de partage
    if (navigator.standalone && navigator.canShare?.({ files: [f] })) return navigator.share({ files: [f] }).catch(() => {});
    const a = document.createElement('a'); a.href = URL.createObjectURL(f); a.download = f.name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1e4);
  };
  $('f').onsubmit = ev => { ev.preventDefault(); submit(); };
  $('f').oninput = ev => { if (ev.target.id === 'f-pct') $('f-exact').value = ''; live(); };
  $('dlg').onclose = () => { if ($('dlg').open) return; S.draft = null; S.tx = null; document.body.append($('toast')); draw(); };
  function route() { const v = location.hash.slice(1); S.view = VIEWS.includes(v) ? v : 'accueil'; window.scrollTo(0, 0); draw(); }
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
    db.collection('projects').onSnapshot(s => { S.proj = rows(s); ok('proj'); });
    if (S.uid) {
      db.collection('data/users/' + S.uid).onSnapshot(s => {
        const o = Object.fromEntries(s.docs.map(d => [d.id, d.data()]));
        S.prefs = { ...o.prefs }; S.rules = { ...o.rules?.map }; S.seen = { ...o.seen?.ids }; S.inbox = Array.isArray(o.inbox?.items) ? o.inbox.items : [];
        if (!s.metadata.fromCache) S.got.priv = true; draw();
      });
    }
  }
  return { start, draw, toast, occupe: () => $('dlg').open || !!$('q').value, saisir: () => { location.hash = '#accueil'; $('q').focus(); } };
})();
