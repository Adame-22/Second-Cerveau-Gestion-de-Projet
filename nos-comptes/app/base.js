// Données partagées au-dessus de Supabase, avec l'interface qu'attend app.js : doc(), collection(), onSnapshot().
// Ce qui est saisi s'affiche tout de suite, reste gardé sur l'appareil, et part dès que le réseau le permet.
const Base = (() => {
  const sb = supabase.createClient(CONFIG.url, CONFIG.cle, {
    auth: { storageKey: 'nc:session', detectSessionInUrl: false },
    global: { fetch: (u, o = {}) => fetch(u, { ...o, signal: o.signal || AbortSignal.timeout?.(15000) }) },
  });
  const lire = k => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } };
  const garder = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch { return false; } };
  const oublier = k => { try { localStorage.removeItem(k); } catch { /* stockage fermé */ } };

  const moi = { cote: null, binome: false, email: '' };
  const serveur = new Map(); // chemin -> { data, maj } : dernier état connu de la base
  let file = []; // écritures pas encore confirmées, dans l'ordre
  let charge = false, coupe = false, jeton = '', canal = null, enDirect = false, lu = 0;
  const abonnes = new Set(), ecoute = { etat: () => {}, refus: () => {}, sortie: () => {}, place: () => {} };

  // ---- chemins : "expenses/x" vit dans commun, "data/users/a/prefs" dans perso ----
  const versTable = p => { const s = p.split('/'); return s[0] === 'data' ? { table: 'perso', cle: { cote: s[2], id: s[3] } } : { table: 'commun', cle: { col: s[0], id: s[1] } }; };
  const chemin = (table, l) => (table === 'commun' ? l.col + '/' + l.id : 'data/users/' + l.cote + '/' + l.id);
  const objet = v => v && typeof v === 'object' && !Array.isArray(v);
  const fusion = (a, b) => { const r = { ...a }; for (const k in b) r[k] = objet(b[k]) && objet(r[k]) ? fusion(r[k], b[k]) : b[k]; return r; };
  const applique = (d, o) => (o.op === 'delete' ? undefined : o.op === 'update' ? fusion(d || {}, o.data) : o.data);
  const vue = p => { let d = serveur.get(p)?.data; for (const o of file) if (o.path === p) d = applique(d, o); return d; };

  function prevenir() { for (const f of abonnes) f(); }
  const dire = () => ecoute.etat({ coupe, attente: file.length });
  let tCache = 0;
  const cacher = () => { clearTimeout(tCache); tCache = setTimeout(cacherVite, 400); };
  const cacherVite = () => { clearTimeout(tCache); if (charge) garder('nc:cache', { cote: moi.cote, docs: [...serveur].map(([p, v]) => [p, v.data, v.maj]) }); };

  // ---- lecture ----
  async function tout(table, k1) {
    const l = [];
    for (let i = 0; ; i += 1000) {
      const { data, error, status } = await sb.from(table).select(k1 + ',id,data,maj').order(k1).order('id').range(i, i + 999);
      if (error) throw { status };
      l.push(...data); if (data.length < 1000) return l;
    }
  }
  let lecture = null, touches = new Set();
  function recharger() {
    return lecture ||= (async () => {
      touches = new Set();
      try {
        const [c, p] = await Promise.all([tout('commun', 'col'), tout('perso', 'cote')]), neuf = new Map();
        for (const l of c) neuf.set(chemin('commun', l), { data: l.data, maj: l.maj });
        for (const l of p) neuf.set(chemin('perso', l), { data: l.data, maj: l.maj });
        // Ce qui a bougé pendant la lecture est plus récent que ce qu'elle rapporte
        for (const k of [...serveur.keys()]) if (!neuf.has(k) && !touches.has(k)) serveur.delete(k);
        for (const [k, v] of neuf) if (!touches.has(k)) serveur.set(k, v);
        charge = true; coupe = false; lu = Date.now(); cacher(); prevenir();
      } catch (e) { if (e?.status === 401) verifier(); else coupe = true; }
      lecture = null; dire(); return !coupe;
    })();
  }
  function recu(e) {
    if (e.eventType === 'DELETE') { const k = chemin(e.table, e.old); touches.add(k); serveur.delete(k); }
    else {
      if (!e.new?.data) return recharger();
      const k = chemin(e.table, e.new); if (Date.parse(serveur.get(k)?.maj) > Date.parse(e.new.maj)) return;
      touches.add(k); serveur.set(k, { data: e.new.data, maj: e.new.maj });
    }
    cacher(); prevenir();
  }
  function ouvrirDirect() {
    if (canal) return;
    canal = sb.channel('comptes');
    for (const table of ['commun', 'perso']) canal.on('postgres_changes', { event: '*', schema: 'public', table }, recu);
    canal.subscribe(s => { enDirect = s === 'SUBSCRIBED'; if (enDirect) recharger(); });
  }

  // ---- écriture ----
  let n = 0;
  function ecrire(op, path, data) {
    const o = { op, path, data: data && JSON.parse(JSON.stringify(data)), cote: moi.cote, k: 'nc:file:' + Date.now().toString().padStart(15, '0') + ':' + String(n++).padStart(5, '0') };
    o.garde = garder(o.k, o); file.push(o); prevenir();
    const fin = new Promise((ok, non) => { o.ok = ok; o.non = non; }); fin.catch(() => {});
    vider(); dire();
    return o.garde ? Promise.resolve() : fin; // gardée sur l'appareil : inutile de faire attendre
  }
  const retirer = lot => { file = file.filter(o => !lot.includes(o)); for (const o of lot) oublier(o.k); };
  const ABSENT = r => !r.status || r.status >= 500 || [401, 408, 429].includes(r.status);
  async function envoyer(lot) {
    const { table, cle } = versTable(lot[0].path);
    if (lot[0].op === 'delete') { const r = await sb.from(table).delete().match(cle); if (!r.error) { touches.add(lot[0].path); serveur.delete(lot[0].path); } return r; }
    const lignes = lot.map(o => ({ ...versTable(o.path).cle, data: applique(serveur.get(o.path)?.data, o) }));
    const r = await sb.from(table).upsert(lignes).select(table === 'commun' ? 'col,id,maj' : 'cote,id,maj');
    if (r.error) return r;
    const maj = new Map(r.data.map(l => [chemin(table, l), l.maj]));
    lot.forEach((o, i) => {
      if (o.path.startsWith('expenses/') && !serveur.has(o.path) && !lignes[i].data.deleted) annoncer(o.path.slice(9));
      touches.add(o.path); serveur.set(o.path, { data: lignes[i].data, maj: maj.get(o.path) });
    });
    return r;
  }
  let vidage = false, tVider = 0;
  async function vider() {
    clearTimeout(tVider);
    if (vidage || !moi.cote) return;
    vidage = true; let seul = false;
    while (file.length) {
      // Un autre onglet a déjà envoyé cette ligne : ne pas la rejouer par-dessus une plus récente
      const parti = file.filter(o => o.garde && localStorage.getItem(o.k) === null); if (parti.length) { retirer(parti); continue; }
      const t = versTable(file[0].path).table, lot = [file[0]];
      if (!seul && file[0].op !== 'delete') for (const o of file.slice(1, 50)) { if (o.op === 'delete' || versTable(o.path).table !== t || lot.some(x => x.path === o.path)) break; lot.push(o); }
      // Une correction partielle s'ajoute à la version la plus récente : on relit d'abord, l'autre a pu écrire pendant une coupure
      const r = lot.some(o => o.op === 'update') && !await recharger() ? { error: {}, status: 0 } : await envoyer(lot);
      if (!r.error) { coupe = false; retirer(lot); lot.forEach(o => o.ok?.()); cacher(); continue; }
      if (ABSENT(r)) { coupe = r.status !== 401; if (r.status === 401) verifier(); lot.forEach(o => !o.garde && o.non?.({ code: 'unavailable' })); if (!lot[0].garde) retirer(lot); tVider = setTimeout(vider, 15000); break; }
      if (lot.length > 1) { seul = true; continue; } // une ligne du lot est refusée : les envoyer une par une pour savoir laquelle
      retirer(lot); prevenir(); lot[0].non?.({ code: 'invalid_argument' }); ecoute.refus(lot[0]);
    }
    vidage = false; dire();
  }

  // ---- prévenir l'autre : après le délai d'annulation, ou dès qu'on quitte l'appli ----
  const aAnnoncer = new Set(); let tAnnonce = 0;
  function annoncer(id) { aAnnoncer.add(id); clearTimeout(tAnnonce); tAnnonce = setTimeout(partir, 9000); }
  function partir() {
    clearTimeout(tAnnonce); if (!aAnnoncer.size || !jeton) return;
    const ids = [...aAnnoncer]; aAnnoncer.clear();
    fetch(CONFIG.url + '/functions/v1/notifier', { method: 'POST', keepalive: true, headers: { Authorization: 'Bearer ' + jeton, apikey: CONFIG.cle, 'content-type': 'application/json' }, body: JSON.stringify({ ids }) }).catch(() => {});
  }

  // ---- qui est là ----
  function adopter(p) {
    Object.assign(moi, p); garder('nc:moi', { cote: moi.cote, binome: moi.binome, email: moi.email });
    const c = lire('nc:cache'); if (c?.cote === moi.cote && !serveur.size) for (const [k, data, maj] of c.docs) serveur.set(k, { data, maj });
    let cles = []; try { cles = Object.keys(localStorage).filter(k => k.startsWith('nc:file:')).sort(); } catch { /* stockage fermé */ }
    for (const k of cles) { const o = lire(k); if (o?.cote !== moi.cote) oublier(k); else if (!file.some(x => x.k === k)) file.push({ ...o, garde: true }); }
    prevenir(); ouvrirDirect(); vider(); recharger(); dire();
  }
  async function identifier() {
    const { data, error, status } = await sb.rpc('ma_place');
    if (error) throw { reseau: !status || status >= 500 };
    if (!data) return false;
    const { data: s } = await sb.auth.getSession(); adopter({ ...data, email: s.session?.user?.email || '' }); return true;
  }
  let verif = null;
  function verifier() { // la session a-t-elle été fermée ailleurs ?
    return verif ||= sb.rpc('ma_place').then(async ({ data, error, status }) => {
      verif = null;
      if (status === 401) { const r = await sb.auth.refreshSession(); if (r.error && r.error.name !== 'AuthRetryableFetchError') partirDehors(); else if (!r.error) { vider(); recharger(); } }
      else if (!error && !data) partirDehors();
      else if (data) { Object.assign(moi, data); garder('nc:moi', { cote: moi.cote, binome: moi.binome, email: moi.email }); ecoute.place(); }
    });
  }
  let dehors = false;
  function partirDehors() { if (dehors || !moi.cote) return; dehors = true; oublier('nc:moi'); oublier('nc:session'); ecoute.sortie(); }
  sb.auth.onAuthStateChange((e, s) => { jeton = s?.access_token || ''; if (e === 'SIGNED_OUT') partirDehors(); });

  // 'ok' (ouvert, même hors ligne), 'entree' (pas connecté), 'sans-place', ou 'reseau'
  async function ouvrir() {
    const g = lire('nc:moi');
    if (g?.cote && lire('nc:session')) { adopter(g); verifier(); return 'ok'; }
    const { data } = await sb.auth.getSession(); if (!data.session) return 'entree';
    try { return await identifier() ? 'ok' : 'sans-place'; } catch { return 'reseau'; }
  }
  async function entrer(email, mdp) {
    const { error } = await sb.auth.signInWithPassword({ email: email.trim(), password: mdp });
    if (error) return error.name === 'AuthRetryableFetchError' ? 'reseau' : error.status === 429 ? 'trop' : 'refus';
    try { return await identifier() ? 'ok' : 'sans-place'; } catch { return 'reseau'; }
  }
  async function rejoindre(corps) {
    try {
      const r = await fetch(CONFIG.url + '/functions/v1/rejoindre', { method: 'POST', headers: { apikey: CONFIG.cle, 'content-type': 'application/json' }, body: JSON.stringify(corps) });
      return await r.json();
    } catch { return { erreur: 'reseau' }; }
  }
  async function sortir() {
    if (file.length) { await vider(); if (file.length) return false; }
    dehors = true; await notif.couper().catch(() => {}); await sb.auth.signOut({ scope: 'local' }).catch(() => {});
    clearTimeout(tCache); charge = false;
    try { for (const k of Object.keys(localStorage)) if (k.startsWith('nc:')) localStorage.removeItem(k); } catch { /* stockage fermé */ }
    return true;
  }

  // ---- notifications de ce téléphone ----
  const abonnement = async () => (notif.possible ? (await navigator.serviceWorker.getRegistration())?.pushManager.getSubscription() : null);
  const inscrire = async a => { const j = a.toJSON(); const { error } = await sb.from('appareils').upsert({ endpoint: j.endpoint, p256dh: j.keys.p256dh, auth: j.keys.auth }); if (error) throw error; };
  const notif = {
    possible: 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window,
    async active() { const a = await abonnement(); if (!a || Notification.permission !== 'granted') return false; inscrire(a).catch(() => {}); return true; },
    async activer() {
      if (await Notification.requestPermission() !== 'granted') return 'refus';
      try {
        const { data, error } = await sb.functions.invoke('notifier', { body: { cle: true } }); if (error) throw error;
        const reg = await Promise.race([navigator.serviceWorker.ready, new Promise((_, non) => setTimeout(non, 8000))]);
        await inscrire(await reg.pushManager.getSubscription() || await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: data.cle })); return 'ok';
      } catch { return 'erreur'; }
    },
    async couper() { const a = await abonnement(); if (!a) return; await sb.from('appareils').delete().eq('endpoint', a.endpoint); await a.unsubscribe(); },
  };

  addEventListener('online', () => { vider(); recharger(); });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { cacherVite(); partir(); return; }
    if (!moi.cote || dehors) return; vider(); if (Date.now() - lu > 20000) recharger();
    if (moi.cote === 'a' && !moi.binome) verifier(); // l'autre a peut-être rejoint entre-temps
  });
  setInterval(() => { if (moi.cote && !dehors && !document.hidden && (!enDirect || coupe)) recharger(); }, 60000);

  const suivre = f => { abonnes.add(f); f(); return () => abonnes.delete(f); };
  return {
    moi, ouvrir, entrer, sortir, rejoindre, notif, ecoute,
    async inviter() { const { data, error } = await sb.rpc('inviter'); if (error) throw error; return data; },
    db: {
      doc: path => ({
        set: d => ecrire('set', path, d), update: d => ecrire('update', path, d), delete: () => ecrire('delete', path),
        onSnapshot: f => suivre(() => { const d = vue(path); f({ exists: d !== undefined, data: () => d, metadata: { fromCache: !charge } }); }),
      }),
      collection: c => ({
        onSnapshot: f => suivre(() => {
          const tete = c + '/', cles = new Set([...serveur.keys(), ...file.map(o => o.path)].filter(p => p.startsWith(tete)));
          f({ docs: [...cles].map(p => ({ id: p.slice(tete.length), d: vue(p) })).filter(x => x.d !== undefined).map(x => ({ id: x.id, data: () => x.d })), metadata: { fromCache: !charge } });
        }),
      }),
    },
  };
})();
