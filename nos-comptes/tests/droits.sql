-- Vérifie les droits de la base sur un Postgres vide : createdb essai && psql -v ON_ERROR_STOP=1 -d essai -f tests/droits.sql
\set QUIET on
\set VERBOSITY terse
-- Décor minimal de Supabase
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon; create role authenticated; create role service_role bypassrls; end if;
end $$;
create schema auth; create schema extensions; create extension pgcrypto schema extensions;
create table auth.users (id uuid primary key default gen_random_uuid(), email text);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
grant usage on schema auth, public to anon, authenticated, service_role; grant execute on function auth.uid() to public;
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant execute on functions to anon, authenticated, service_role;
create publication supabase_realtime;
\i supabase/migrations/0001_base.sql
\i supabase/migrations/0002_espaces.sql

create schema t; grant usage on schema t to public;
create table t.vu (n int generated always as identity, ok boolean, quoi text); grant all on t.vu to public;
create function t.dit(ok boolean, quoi text) returns void language sql security definer as $$ insert into t.vu (ok, quoi) values (coalesce(ok, false), quoi) $$;
-- Exécute une requête au nom de quelqu'un ; renvoie le résultat, ou 'refus' si la base dit non
create function t.fait(role text, qui uuid, q text) returns text language plpgsql as $$ declare r text; begin
  perform set_config('request.jwt.claim.sub', coalesce(qui::text, ''), true); execute 'set local role ' || role;
  begin execute q into r; exception when others then r := 'refus'; end;
  reset role; return coalesce(r, 'null'); end $$;

do $$ declare
  ca text := interne.creer_code('a'); cb text; ua uuid; ub uuid; intrus uuid; au text := 'authenticated';
  dep text := $q${"type":"depense","label":"Essai","amount":%s,"date":"2027-01-02","payer":"a","split":"pct","pctA":50}$q$;
  ins text := 'insert into public.commun (col,id,data) values (''expenses'',%L,%L) returning id';
begin
  perform t.dit(t.fait('postgres', null, 'insert into auth.users(email) values (''x@y.zz'') returning email') = 'refus', 'inscription sans code refusée');
  perform t.dit(public.place_voir('mauvais') is null, 'mauvais code refusé');
  perform t.dit(public.place_voir(ca) ->> 'cote' = 'a', 'code reconnu');
  perform public.place_attendre(ca, 'A@Test.fr'); insert into auth.users (email) values ('a@test.fr') returning id into ua;
  perform t.dit(public.place_prendre(ca, ua), 'place a prise'); perform t.dit(not public.place_prendre(ca, ua), 'code à usage unique');
  perform t.dit(t.fait('postgres', null, 'insert into auth.users(email) values (''a2@test.fr'') returning email') = 'refus', 'porte refermée après');
  cb := t.fait(au, ua, 'select public.inviter()'); perform t.dit(length(cb) = 24, 'a invite b');
  perform public.place_attendre(cb, 'b@test.fr'); insert into auth.users (email) values ('b@test.fr') returning id into ub; perform public.place_prendre(cb, ub);
  alter table auth.users disable trigger filtre_inscription; insert into auth.users (email) values ('i@test.fr') returning id into intrus; alter table auth.users enable trigger filtre_inscription;
  perform t.dit(t.fait(au, ub, 'select public.inviter()') = 'refus', 'b ne peut pas créer de lien vers a');
  perform t.dit(t.fait(au, intrus, 'select public.inviter()') = 'refus', 'intrus ne peut pas inviter');
  perform t.dit(t.fait(au, ua, 'select public.ma_place()') = '{"cote": "a", "binome": true}' and t.fait(au, ub, 'select public.ma_place()->>''cote''') = 'b' and t.fait(au, intrus, 'select public.ma_place()') = 'null', 'chacun sa place');

  perform t.dit(t.fait(au, ua, format(ins, 'e1', format(dep, 5430))) = 'e1', 'a ajoute');
  perform t.dit(t.fait(au, ub, 'select data->>''amount'' from public.commun where id=''e1''') = '5430', 'b voit');
  perform t.dit(t.fait(au, ub, 'update public.commun set data = data || ''{"amount":100}'' where id=''e1'' returning par') = 'b', 'b modifie, signé b');
  perform t.dit(t.fait(au, intrus, 'select count(*) from public.commun') = '0', 'intrus ne voit rien');
  perform t.dit(t.fait(au, intrus, format(ins, 'e2', format(dep, 1))) = 'refus', 'intrus n''écrit pas');
  perform t.dit(t.fait(au, intrus, 'delete from public.commun returning id') = 'null' and (select count(*) = 1 from public.commun), 'intrus n''efface pas');
  perform t.dit(t.fait('anon', null, 'select count(*) from public.commun') = 'refus' and t.fait('anon', null, 'select public.ma_place()') = 'refus', 'sans compte : rien');
  perform t.dit(t.fait(au, ua, format(ins, 'x' || n, format(dep, v))) = 'refus', 'montant refusé ' || v) from (values (1, '0'), (2, '-5'), (3, '1.5'), (4, '"12"'), (5, 'null')) z(n, v);
  perform t.dit(t.fait(au, ua, format(ins, 'x9', '{"type":"depense","amount":100,"date":"2027-13-02","payer":"a"}')) = 'refus', 'date impossible refusée');
  perform t.dit(t.fait(au, ua, format(ins, 'x8', '{"type":"depense","amount":100,"date":"2027-01-02","payer":"a","split":"amt","shareA":101}')) = 'refus', 'part plus grande que le total refusée');

  perform t.dit(t.fait(au, ua, 'insert into public.perso (cote,id,data) values (''a'',''inbox'',''{"items":[]}'') returning id') = 'inbox', 'a range sa banque');
  perform t.dit(t.fait(au, ub, 'select count(*) from public.perso') = '0', 'b ne voit pas la banque de a');
  perform t.dit(t.fait(au, ub, 'insert into public.perso (cote,id,data) values (''a'',''prefs'',''{}'') returning id') = 'refus', 'b n''écrit pas chez a');
  perform t.dit(t.fait(au, ua, 'insert into public.appareils (endpoint,p256dh,auth) values (''https://web.push.apple.com/abc'',''k'',''s'') returning cote') = 'a', 'téléphone enregistré');
  perform t.dit(t.fait(au, ua, 'insert into public.appareils (endpoint,p256dh,auth) values (''https://exemple.fr/abc'',''k'',''s'') returning cote') = 'refus', 'faux service de notification refusé');
  perform t.dit(t.fait(au, ub, 'select count(*) from public.appareils') = '0', 'b ne voit pas le téléphone de a');
  perform t.dit(t.fait(au, ua, 'select ' || f) = 'refus', 'réservé au serveur : ' || f) from unnest(array['public.cle_push()', 'public.place_voir(''x'')', 'public.place_prendre(''x'', gen_random_uuid())', 'interne.creer_code(''a'')', '(select count(*) from interne.places)', 'interne.ajouter(''x'', 1, ''a'')']) f;

  cb := t.fait(au, ua, 'select public.inviter()');
  perform t.dit((public.place_voir(cb) ->> 'user_id')::uuid = ub, 'nouvel accès : compte reconnu');
  perform t.dit(not public.place_prendre(cb, ua) and public.place_prendre(cb, ub), 'la place de b ne va qu''à b');
  insert into public.commun (col, id, data) values ('config', 'couple', '{"a":{"name":"A"},"b":{"name":"B"},"pctA":60}');
  perform set_config('request.jwt.claim.sub', '', true); perform interne.ajouter('Courses', 54.30, 'b');
  perform t.dit((select data ->> 'amount' = '5430' and data ->> 'pctA' = '60' and par = 'claude' from public.commun where data ->> 'src' = 'claude'), 'ajout par Claude');
  insert into public.commun (col, id, data) values ('projects', 'p1', '{"name":"Appart","cats":["logement","factures"]}'), ('projects', 'p2', '{"name":"Ancien","cats":["voyage"],"closed":true}');
  perform interne.ajouter('Électricité', 60, 'a', categorie => 'factures'); perform interne.ajouter('Train', 40, 'a', categorie => 'voyage');
  perform t.dit((select data ->> 'project' = 'p1' from public.commun where data ->> 'label' = 'Électricité'), 'rangée dans son espace');
  perform t.dit((select data ->> 'project' = '' from public.commun where data ->> 'label' = 'Train'), 'espace fermé ignoré');
  perform interne.espace((select id from public.commun where data ->> 'label' = 'Train'), 'APPART');
  perform t.dit((select data ->> 'project' = 'p1' and data ->> 'amount' = '4000' from public.commun where data ->> 'label' = 'Train'), 'déplacée par nom');
  begin perform interne.espace('x', 'Inconnu'); perform t.dit(false, 'espace inconnu refusé'); exception when others then perform t.dit(true, 'espace inconnu refusé'); end;
  perform t.dit(not has_function_privilege('authenticated', 'interne.espace(text, text)', 'execute') and not has_function_privilege('anon', 'interne.espace(text, text)', 'execute')
    and not has_function_privilege('authenticated', 'interne.ajouter(text, numeric, text, date, text, text, text)', 'execute'), 'fonctions de Claude fermées à l''appli');
end $$;
\pset tuples_only on
select 'ÉCHEC : ' || quoi from t.vu where not ok;
select count(*) filter (where ok) || ' vérifications passées sur ' || count(*) from t.vu;
do $$ begin if exists (select 1 from t.vu where not ok) then raise exception 'droits incorrects'; end if; end $$;
