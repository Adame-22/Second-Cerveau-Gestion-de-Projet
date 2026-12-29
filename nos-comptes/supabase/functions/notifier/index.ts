// Prévient l'autre personne d'une ligne qui vient d'être ajoutée. L'appelant ne donne que des identifiants :
// le texte est relu dans la base, avec ses propres droits, donc rien d'autre ne peut être envoyé.
import { createClient } from 'npm:@supabase/supabase-js@2';
import webpush from 'npm:web-push@3.6.7';

const url = Deno.env.get('SUPABASE_URL')!;
const lire = (n: string) => JSON.parse(Deno.env.get(n) ?? '{}').default;
const publique = lire('SUPABASE_PUBLISHABLE_KEYS') ?? Deno.env.get('SUPABASE_ANON_KEY')!;
const admin = createClient(url, lire('SUPABASE_SECRET_KEYS') ?? Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false, autoRefreshToken: false } });
const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info', 'Access-Control-Allow-Methods': 'POST' };
const dire = (o: unknown, status = 200) => Response.json(o, { status, headers: CORS });
const eur = (c: number) => new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR' }).format(c / 100);

// La paire de clés naît ici au premier appel et ne quitte jamais le serveur.
async function cles(): Promise<{ publicKey: string; privateKey: string }> {
  const { data, error } = await admin.rpc('cle_push');
  if (error) throw error;
  if (data) return data;
  const neuve = await admin.rpc('cle_push', { p_valeur: webpush.generateVAPIDKeys() });
  if (neuve.error) throw neuve.error;
  return neuve.data;
}

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: CORS });
  try {
    const jeton = req.headers.get('Authorization') ?? '';
    const moi = createClient(url, publique, { global: { headers: { Authorization: jeton } }, auth: { persistSession: false, autoRefreshToken: false } });
    const { data: place, error } = await moi.rpc('ma_place');
    if (error || !place) return dire({ erreur: 'refus' }, 403);
    const cote: 'a' | 'b' = place.cote;

    const { cle, ids } = await req.json().catch(() => ({}));
    const k = await cles();
    if (cle) return dire({ cle: k.publicKey });
    if (!Array.isArray(ids) || !ids.length) return dire({ envoyes: 0 });

    const autre = cote === 'a' ? 'b' : 'a';
    const [lignes, couple, tels] = await Promise.all([
      moi.from('commun').select('data').eq('col', 'expenses').in('id', ids.map(String).slice(0, 50)).eq('par', cote).gte('maj', new Date(Date.now() - 6e5).toISOString()),
      moi.from('commun').select('data').eq('col', 'config').eq('id', 'couple').maybeSingle(),
      admin.from('appareils').select('endpoint, p256dh, auth').eq('cote', autre),
    ]);
    const vues = (lignes.data ?? []).map(l => l.data).filter(d => !d.deleted);
    if (!vues.length || !tels.data?.length) return dire({ envoyes: 0 });

    const nom = couple.data?.data?.[cote]?.name ?? 'Ton binôme', l = vues[0], total = vues.reduce((n, d) => n + d.amount, 0);
    const msg = vues.length > 1 && vues.every(d => d.type === 'remboursement') ? { title: `${nom} a noté ${vues.length} remboursements`, body: 'Un par espace' }
      : vues.length > 1 ? { title: `${nom} a ajouté ${vues.length} lignes`, body: eur(total) + ' en tout' }
      : l.type === 'depense' ? { title: `${nom} a ajouté ${eur(l.amount)}`, body: String(l.label ?? 'Dépense').slice(0, 80) }
      : { title: l.type === 'solde' ? `${nom} a noté le solde de départ` : `${nom} a noté un remboursement`, body: eur(l.amount) };

    webpush.setVapidDetails(url, k.publicKey, k.privateKey);
    let envoyes = 0;
    await Promise.all(tels.data.map(async t => {
      try { await webpush.sendNotification({ endpoint: t.endpoint, keys: { p256dh: t.p256dh, auth: t.auth } }, JSON.stringify(msg), { TTL: 86400 }); envoyes++; }
      catch (e) {
        const statut = (e as { statusCode?: number }).statusCode;
        console.error('push', statut ?? String(e));
        if (statut === 404 || statut === 410) await admin.from('appareils').delete().eq('endpoint', t.endpoint); // téléphone désabonné
      }
    }));
    return dire({ envoyes });
  } catch (e) {
    console.error(e);
    return dire({ erreur: 'serveur' }, 500);
  }
});
