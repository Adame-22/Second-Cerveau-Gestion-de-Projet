// Faux client Supabase en mémoire, pour tester sans réseau : mêmes appels que base.js, pannes et refus à la demande.
(g => {
  g.fauxSupabase = (o = {}) => {
    const store = new Map(Object.entries(o.seed || {})), dates = new Map(), f = { store, calls: [], panne: false, refuse: null, place: o.place === undefined ? { cote: 'a', binome: true } : o.place, connecte: o.connecte !== false, code: null, evt: null, etatAuth: null };
    let horloge = Date.now(); const maj = () => new Date(horloge++).toISOString();
    for (const k of store.keys()) dates.set(k, maj());
    const cop = v => JSON.parse(JSON.stringify(v)), K = (t, l) => (t === 'commun' ? l.col + '/' + l.id : 'data/users/' + l.cote + '/' + l.id);
    const ligne = k => { const s = k.split('/'); return { ...(s[0] === 'data' ? { cote: s[2], id: s[3] } : { col: s[0], id: s[1] }), data: cop(store.get(k)), maj: dates.get(k) }; };
    const diffuser = (type, table, k, old) => setTimeout(() => f.evt?.({ eventType: type, table, new: type === 'DELETE' ? {} : ligne(k), old }), 0);
    f.ecrire = (k, d) => { store.set(k, cop(d)); dates.set(k, maj()); diffuser('UPDATE', k.startsWith('data/') ? 'perso' : 'commun', k); }; // quelqu'un d'autre écrit
    const net = r => async () => { await new Promise(z => setTimeout(z, f.delai || 1)); if (f.panne) return { data: null, error: { message: 'Failed to fetch' }, status: 0 }; return r(); };
    const suite = (run, m = {}) => ({ then: (a, b) => net(run)().then(a, b), ...m });
    const from = t => ({
      select: () => { const q = { order: () => q, range: (a, z) => suite(() => ({ data: [...store.keys()].filter(k => k.startsWith('data/') === (t === 'perso') && (t === 'commun' || k.startsWith('data/users/' + f.place.cote + '/'))).sort().slice(a, z + 1).map(ligne), error: null, status: 200 })) }; return q; },
      upsert: r => { const l = Array.isArray(r) ? r : [r], run = () => {
        if (t === 'appareils') { f.calls.push(['appareil', r]); return { data: null, error: null, status: 201 }; }
        f.calls.push(['upsert', l.length]); if (l.some(x => f.refuse?.(x))) return { data: null, error: { code: '23514' }, status: 400 };
        const cles = l.map(x => { const k = K(t, x); store.set(k, cop(x.data)); dates.set(k, maj()); diffuser('UPDATE', t, k); return ligne(k); }); return { data: cles, error: null, status: 201 }; };
        return suite(run, { select: () => suite(run) }); },
      delete: () => ({ eq: () => suite(() => ({ error: null, status: 204 })), match: c => suite(() => { const k = K(t, c); store.delete(k); diffuser('DELETE', t, k, c); return { error: null, status: 204 }; }) }),
    });
    const session = () => (f.connecte ? { access_token: 'jeton', user: { email: 'moi@exemple.fr' } } : null);
    const canal = { on: (_, __, cb) => { f.evt = cb; return canal; }, subscribe: cb => { setTimeout(() => !f.panne && cb('SUBSCRIBED'), 2); return canal; } };
    f.client = {
      from, channel: () => canal, functions: { invoke: async () => ({ data: { cle: 'x' } }) },
      rpc: n => suite(() => (n === 'inviter' ? { data: 'C'.repeat(24), status: 200 } : f.connecte ? { data: f.place, error: null, status: 200 } : { data: null, error: {}, status: 401 })),
      auth: {
        getSession: async () => ({ data: { session: session() } }), refreshSession: async () => (f.connecte ? { data: {} } : { error: { name: 'AuthApiError' } }), signOut: async () => { f.connecte = false; return {}; },
        onAuthStateChange: cb => { f.etatAuth = cb; setTimeout(() => cb('INITIAL_SESSION', session()), 0); },
        signInWithPassword: async ({ email, password }) => { if (f.panne) return { error: { name: 'AuthRetryableFetchError' } }; if (password !== 'bonmotdepasse') return { error: { status: 400 } }; f.connecte = true; f.email = email; f.etatAuth?.('SIGNED_IN', session()); try { localStorage.setItem('nc:session', '{}'); } catch { /* */ } return { error: null }; },
      },
    };
    return f;
  };
})(typeof window === 'undefined' ? globalThis : window);
