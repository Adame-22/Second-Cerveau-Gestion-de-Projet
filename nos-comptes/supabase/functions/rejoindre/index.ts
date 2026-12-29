// Prendre sa place dans l'appli avec un code d'invitation : crée le compte, ou refait l'accès s'il existe déjà.
// Aucun e-mail n'est envoyé. Le code (144 bits, haché en base, 7 jours, usage unique) est la seule porte d'entrée.
import { createClient } from 'npm:@supabase/supabase-js@2';

const admin = createClient(Deno.env.get('SUPABASE_URL')!, JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') ?? '{}').default ?? Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false, autoRefreshToken: false } });
const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info', 'Access-Control-Allow-Methods': 'POST' };
const dire = (o: unknown, status = 200) => Response.json(o, { status, headers: CORS });

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: CORS });
  try {
    const { code, email, mdp } = await req.json().catch(() => ({}));
    if (typeof code !== 'string' || code.length !== 24) return dire({ erreur: 'code' }, 400);
    const { data: place, error } = await admin.rpc('place_voir', { p_code: code });
    if (error) throw error;
    if (!place) return dire({ erreur: 'code' }, 400);
    if (email === undefined) return dire({ cote: place.cote, noms: place.noms, existe: !!place.user_id });

    const adresse = String(email).trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(adresse) || adresse.length > 200) return dire({ erreur: 'email' }, 400);
    if (typeof mdp !== 'string' || mdp.length < 8 || mdp.length > 72) return dire({ erreur: 'mdp' }, 400);

    let id = place.user_id as string | null;
    if (id) {
      const { error } = await admin.auth.admin.updateUserById(id, { email: adresse, password: mdp, email_confirm: true });
      if (error) { console.error('maj', error.code, error.message); return dire({ erreur: error.code === 'weak_password' ? 'faible' : 'compte' }, 400); }
    } else {
      const attente = await admin.rpc('place_attendre', { p_code: code, p_email: adresse });
      if (attente.error) throw attente.error;
      const { data, error } = await admin.auth.admin.createUser({ email: adresse, password: mdp, email_confirm: true });
      if (error) { console.error('creation', error.code, error.message); return dire({ erreur: error.code === 'weak_password' ? 'faible' : 'compte' }, 400); }
      id = data.user.id;
    }
    const pris = await admin.rpc('place_prendre', { p_code: code, p_user: id });
    if (pris.error) throw pris.error;
    if (!pris.data) { if (!place.user_id) await admin.auth.admin.deleteUser(id!); return dire({ erreur: 'code' }, 400); }
    return dire({ ok: true });
  } catch (e) {
    console.error(e);
    return dire({ erreur: 'serveur' }, 500);
  }
});
