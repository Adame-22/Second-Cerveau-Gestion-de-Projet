-- Nos comptes : deux places (a et b), des données communes, des données privées par personne.
-- Tout passe par RLS : sans place attribuée, un compte ne voit rien.

create schema if not exists interne;
revoke all on schema interne from public, anon, authenticated;
grant usage on schema interne to authenticated;

-- Les deux places. Un code d'invitation (haché, 7 jours, usage unique) permet d'en prendre une.
create table interne.places (
  cote text primary key check (cote in ('a', 'b')),
  user_id uuid unique references auth.users (id) on delete set null,
  code_hash text unique,
  code_expire timestamptz,
  email_attendu text
);
alter table interne.places enable row level security;
insert into interne.places (cote) values ('a'), ('b');

-- Clés d'envoi des notifications, créées par la fonction "notifier" et jamais exposées par l'API.
create table interne.cles (id text primary key, valeur jsonb not null);
alter table interne.cles enable row level security;

create function interne.cote() returns text
language sql stable security definer set search_path = ''
as $$ select cote from interne.places where user_id = (select auth.uid()) $$;

-- Une ligne mal formée fausserait le solde des deux : la base la refuse.
create function interne.valide(col text, d jsonb) returns boolean
language sql immutable set search_path = ''
as $$
  select coalesce(jsonb_typeof(d) = 'object' and length(d::text) < 20000 and case col
    when 'expenses' then
      d ->> 'type' in ('depense', 'remboursement', 'solde')
      and case when jsonb_typeof(d -> 'amount') = 'number' then (d ->> 'amount')::numeric between 1 and 999999999 and (d ->> 'amount')::numeric % 1 = 0 else false end
      and d ->> 'date' ~ '^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$'
      and d ->> 'payer' in ('a', 'b')
      and coalesce(d ->> 'split', 'pct') in ('pct', 'a', 'b', 'amt')
      and case when d -> 'pctA' is null then true when jsonb_typeof(d -> 'pctA') = 'number' then (d ->> 'pctA')::numeric between 0 and 100 else false end
      and case when d ->> 'split' is distinct from 'amt' then true when jsonb_typeof(d -> 'shareA') = 'number' then (d ->> 'shareA')::numeric between 0 and (d ->> 'amount')::numeric else false end
    when 'recurring' then d ->> 'payer' in ('a', 'b') and d ->> 'from' ~ '^\d{4}-\d{2}$' and jsonb_typeof(d -> 'steps') = 'array'
    when 'projects' then jsonb_typeof(d -> 'name') = 'string'
    when 'config' then jsonb_typeof(d -> 'a' -> 'name') = 'string' and jsonb_typeof(d -> 'b' -> 'name') = 'string'
    else false end, false)
$$;

create table public.commun (
  col text not null check (col in ('config', 'expenses', 'recurring', 'projects')),
  id text not null check (id ~ '^[A-Za-z0-9_-]{1,80}$'),
  data jsonb not null,
  maj timestamptz not null default now(),
  par text,
  primary key (col, id),
  constraint donnee_valide check (interne.valide(col, data))
);

create table public.perso (
  cote text not null check (cote in ('a', 'b')),
  id text not null check (id in ('prefs', 'rules', 'seen', 'inbox')),
  data jsonb not null check (jsonb_typeof(data) = 'object' and length(data::text) < 500000),
  maj timestamptz not null default now(),
  primary key (cote, id)
);

-- Téléphones qui reçoivent les notifications. Seuls les vrais services de push sont acceptés.
create table public.appareils (
  endpoint text primary key check (length(endpoint) < 1000 and endpoint ~ '^https://(fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|web\.push\.apple\.com|[a-z0-9.-]+\.notify\.windows\.com)/'),
  cote text not null default interne.cote() check (cote in ('a', 'b')),
  p256dh text not null check (length(p256dh) < 200),
  auth text not null check (length(auth) < 100),
  maj timestamptz not null default now()
);
create index on public.appareils (cote);

create function interne.date_maj() returns trigger
language plpgsql security definer set search_path = ''
as $$ begin
  new.maj := clock_timestamp();
  if tg_table_name = 'commun' then new.par := coalesce(interne.cote(), 'claude'); end if;
  return new;
end $$;
create trigger maj before insert or update on public.commun for each row execute function interne.date_maj();
create trigger maj before insert or update on public.perso for each row execute function interne.date_maj();

alter table public.commun enable row level security;
alter table public.perso enable row level security;
alter table public.appareils enable row level security;
revoke all on public.commun, public.perso, public.appareils from anon, authenticated;
grant select, insert, update, delete on public.commun, public.perso, public.appareils to authenticated;

create policy "les deux" on public.commun for all to authenticated
  using ((select interne.cote()) is not null) with check ((select interne.cote()) is not null);
create policy "chacun le sien" on public.perso for all to authenticated
  using (cote = (select interne.cote())) with check (cote = (select interne.cote()));
create policy "chacun les siens" on public.appareils for all to authenticated
  using (cote = (select interne.cote())) with check (cote = (select interne.cote()));

alter publication supabase_realtime add table public.commun, public.perso;

-- ---- entrer dans l'appli ----
create function interne.hache(code text) returns text language sql immutable set search_path = ''
as $$ select encode(sha256(convert_to(code, 'UTF8')), 'hex') $$;

create function interne.creer_code(p_cote text) returns text
language plpgsql security definer set search_path = ''
as $$ declare c text := translate(encode(extensions.gen_random_bytes(18), 'base64'), '+/', '-_'); begin
  update interne.places set code_hash = interne.hache(c), code_expire = now() + interval '7 days', email_attendu = null where cote = p_cote;
  return c;
end $$;

-- La personne a invite la personne b (ou lui refait un accès). L'inverse est refusé : la banque est du côté a.
create function interne.inviter() returns text
language plpgsql security definer set search_path = ''
as $$ begin
  if interne.cote() is distinct from 'a' then raise exception 'refusé' using errcode = '42501'; end if;
  return interne.creer_code('b');
end $$;

create function interne.ma_place() returns jsonb
language sql stable security definer set search_path = ''
as $$ select jsonb_build_object('cote', p.cote, 'binome', exists (select 1 from interne.places x where x.cote <> p.cote and x.user_id is not null))
  from interne.places p where p.user_id = (select auth.uid()) $$;

create function public.ma_place() returns jsonb language sql stable set search_path = '' as $$ select interne.ma_place() $$;
create function public.inviter() returns text language sql set search_path = '' as $$ select interne.inviter() $$;

-- Réservées à la fonction "rejoindre" (clé serveur).
create function public.place_voir(p_code text) returns jsonb
language sql stable security definer set search_path = ''
as $$ select jsonb_build_object('cote', p.cote, 'user_id', p.user_id, 'noms', (select jsonb_build_object('a', data -> 'a' -> 'name', 'b', data -> 'b' -> 'name') from public.commun where col = 'config' and id = 'couple'))
  from interne.places p where p.code_hash = interne.hache(p_code) and p.code_expire > now() $$;

create function public.place_attendre(p_code text, p_email text) returns void
language sql security definer set search_path = ''
as $$ update interne.places set email_attendu = lower(p_email) where code_hash = interne.hache(p_code) and code_expire > now() $$;

create function public.place_prendre(p_code text, p_user uuid) returns boolean
language plpgsql security definer set search_path = ''
as $$ begin
  update interne.places set user_id = p_user, code_hash = null, code_expire = null, email_attendu = null
    where code_hash = interne.hache(p_code) and code_expire > now() and (user_id is null or user_id = p_user);
  if not found then return false; end if;
  delete from auth.sessions where user_id = p_user; -- un accès refait ferme les anciens appareils
  return true;
end $$;

create function public.cle_push(p_valeur jsonb default null) returns jsonb
language plpgsql security definer set search_path = ''
as $$ begin
  if p_valeur is not null then insert into interne.cles values ('vapid', p_valeur) on conflict do nothing; end if;
  return (select valeur from interne.cles where id = 'vapid');
end $$;

-- Personne ne peut créer de compte sans code : l'e-mail doit venir d'être réservé par "rejoindre".
create function interne.filtre_inscription() returns trigger
language plpgsql security definer set search_path = ''
as $$ begin
  if not exists (select 1 from interne.places where email_attendu = lower(new.email) and code_expire > now()) then
    raise exception 'inscription fermée' using errcode = '42501';
  end if;
  return new;
end $$;
create trigger filtre_inscription before insert on auth.users for each row execute function interne.filtre_inscription();

-- ---- pour Claude, en SQL (jamais exposé par l'API) ----
create function interne.ajouter(quoi text, euros numeric, paye_par text, jour date default (now() at time zone 'Europe/Paris')::date, categorie text default 'autre', pour text default 'pct', note text default '')
returns text language plpgsql set search_path = ''
as $$ declare i text := 'k' || replace(gen_random_uuid()::text, '-', ''); begin
  insert into public.commun (col, id, data) values ('expenses', i, jsonb_build_object('type', 'depense', 'label', quoi, 'amount', round(euros * 100)::bigint, 'date', jour::text,
    'payer', paye_par, 'split', pour, 'pctA', (select coalesce((data ->> 'pctA')::numeric, 50) from public.commun where col = 'config' and id = 'couple'),
    'cat', categorie, 'note', note, 'src', 'claude', 'by', paye_par, 'at', (extract(epoch from clock_timestamp()) * 1000)::bigint, 'deleted', false));
  return i;
end $$;

-- ---- droits d'appel : fermés par défaut ----
revoke execute on all functions in schema interne from public, anon, authenticated;
revoke execute on all functions in schema public from public, anon, authenticated;
grant execute on function interne.cote(), interne.valide(text, jsonb), interne.inviter(), interne.ma_place() to authenticated;
grant execute on function public.ma_place(), public.inviter() to authenticated;
grant execute on function public.place_voir(text), public.place_attendre(text, text), public.place_prendre(text, uuid), public.cle_push(jsonb) to service_role;

comment on table public.commun is 'Données partagées. col=expenses : {type depense|remboursement|solde, label, amount en CENTIMES, date AAAA-MM-JJ, payer a|b, split pct|a|b|amt, pctA, shareA, cat, project, note, src, ps, by, at, deleted}. Supprimer = deleted:true, jamais de delete. Un solde de départ a l''id "start" et payer = la personne à qui on doit. col=recurring : charges fixes, montants dans steps[{from AAAA-MM, amount}] ; leurs échéances sont calculées par l''appli et ne sont pas stockées ici. col=config id=couple : prénoms de a et b, pctA. Pour ajouter une dépense : select interne.ajouter(''Courses'', 54.30, ''a'').';
comment on table public.perso is 'Données privées d''une seule personne (cote a ou b). inbox = lignes de banque proposées au tri ; seen = lignes déjà triées ; rules = règles apprises ; prefs = réglages. Ne jamais recopier une ligne de banque dans commun sans accord de la personne.';
