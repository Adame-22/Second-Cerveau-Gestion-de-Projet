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
\i supabase/migrations/0003_categories_et_tri.sql

\set banque `cat tests/banque.json`
create schema t; grant usage on schema t to public;
create table t.banque as select :'banque'::jsonb as j;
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

-- Catégories, et achats de la banque reçus chaque matin
do $$ declare
  au text := 'authenticated'; ua uuid := (select user_id from interne.places where cote = 'a'); ub uuid := (select user_id from interne.places where cote = 'b'); auj date := (now() at time zone 'Europe/Paris')::date;
  ins text := 'insert into public.commun (col,id,data) values (''categories'',%L,%L) returning id'; j jsonb := (select t.banque.j from t.banque); r jsonb; e jsonb; f text;
  l text := '{"id":%s,"date":"%s","amount":%s,"payee":"%s","cat":"%s"}';
begin
  perform t.dit(t.fait(au, ub, format(ins, 'c1', '{"name":"Sport","emoji":"🏋️","budget":6000,"mots":["piscine"]}')) = 'c1' and t.fait(au, ua, 'select data->>''name'' from public.commun where col=''categories''') = 'Sport', 'catégorie créée par b, vue par a');
  perform t.dit(t.fait(au, ua, format(ins, 'c' || n, v)) = 'refus', 'catégorie refusée ' || v) from (values (2, '{}'), (3, '{"name":"  "}'), (4, '{"name":"X","budget":-1}'), (5, '{"name":"X","mots":"a"}'), (6, jsonb_build_object('name', repeat('x', 81))::text)) z(n, v);

  perform t.dit(interne.nom_propre(x ->> 0) = x ->> 1 and interne.cle(x ->> 1) = x ->> 2 and interne.marque(x ->> 1) = x ->> 3, format('nom de magasin %s : %s / %s / %s', x, interne.nom_propre(x ->> 0), interne.cle(x ->> 1), interne.marque(x ->> 1))) from jsonb_array_elements(j -> 'noms') x;
  perform t.dit((interne.regle_auto(k, j -> 'regles') is not null) = v::boolean, 'toujours en commun : ' || k) from jsonb_each_text(j -> 'auto') x(k, v);
  perform t.dit((interne.parlants(x ->> 0) && interne.parlants(x ->> 1)) = (x -> 2)::boolean, 'même nom ' || x::text) from jsonb_array_elements(j -> 'charges') x;
  perform t.dit(interne.marchand(k) = v::boolean, 'payé à un magasin : ' || k) from jsonb_each_text(j -> 'marchands') x(k, v);
  perform t.dit(interne.jour('2027-02-28') = '2027-02-28' and interne.jour('2027-02-30') is null and interne.jour('demain') is null and interne.jour(null) is null, 'une date, ou rien');

  -- Le premier matin, rien n'existe encore chez "a"
  delete from public.perso; delete from public.commun where col in ('expenses', 'recurring', 'projects');
  insert into public.commun (col, id, data) values ('projects', 'p1', '{"name":"Appart","cats":["factures"]}'), ('projects', 'p2', '{"name":"Fini","cats":["courses"],"closed":true}');
  r := interne.tri_etat(); perform t.dit(r ->> 'depuis' = (auj - 14)::text and r -> 'modifie_depuis' = 'null' and r ->> 'binome' = 'B' and r -> 'connus' = '[]' and r -> 'espaces' = '[{"id":"p1","nom":"Appart"}]' and r -> 'categories' -> 0 ->> 'nom' = 'Sport', 'état au premier matin ' || r::text);
  update public.commun set data = '{"a":{"name":"Sam"},"b":{"name":"Léa"},"pctA":60}' where col = 'config';
  insert into public.perso (cote, id, data) values ('a', 'prefs', jsonb_build_object('since', auj - 20)), ('b', 'seen', '{"ids":{"r1":"2026-01-01"}}'),
    ('a', 'rules', '{"map":{"carrefour":{"do":"share","cat":"courses","label":"Carrefour","split":"pct","auto":true},"jow":{"do":"share","cat":"courses","auto":false},"station lune":{"do":"share","cat":"factures","label":"Essence","split":"a","pctA":30,"auto":true}}}');
  r := interne.recevoir(format('[' || l || ',' || l || ',' || l || ',' || l || ',' || l || ',' || l || ',' || l || ',' || l || ']', 1, auj - 1, -54.3, 'CB CARREFOUR VALMONT FACT 010127', 'courses', 2, auj - 2, -12, 'CB LE BISTROT FACT 010127', 'resto', 3, auj - 3, -281.32, 'VIR INST LEA MARTIN', 'autre', 4, auj - 3, 1500, 'VIR SALAIRE', 'autre',
    5, auj - 4, 20, 'VIR DE LÉA', 'autre', 6, auj - 25, -9, 'CB TROP VIEUX', 'autre', 7, auj - 1, -30.005, 'CB STATION LUNE FACT 010127', 'inconnue', 8, auj - 1, -7474, 'CB JOW FACT 010127', 'c1')::jsonb);
  perform t.dit(r = '{"en_attente":4,"nouveaux_a_trier":4,"ranges_tout_seuls":[{"nom":"Carrefour","euros":54.3},{"nom":"Essence","euros":30.01}]}', 'premier tri ' || r::text);
  select data into e from public.commun where id = 'ps1'; perform t.dit(e - 'at' = jsonb_build_object('type', 'depense', 'label', 'Carrefour', 'amount', 5430, 'date', (auj - 1)::text, 'payer', 'a', 'split', 'pct', 'pctA', 60, 'cat', 'courses', 'project', '', 'src', 'banque', 'ps', '1', 'auto', true, 'by', 'a', 'deleted', false), 'rangé comme dans l''appli ' || e::text);
  select data into e from public.commun where id = 'ps7'; perform t.dit(e ->> 'split' = 'pct' and e -> 'pctA' = '60' and e ->> 'project' = 'p1' and e ->> 'cat' = 'factures', 'catégorie de la règle, son espace, et toujours le partage habituel ' || e::text);
  select data -> 'items' into e from public.perso where cote = 'a' and id = 'inbox'; perform t.dit((select string_agg(i ->> 'id', ',') from jsonb_array_elements(e) i) = '8,2,3,5', 'les plus récents d''abord ' || e::text);
  perform t.dit(e -> 0 = jsonb_build_object('id', '8', 'date', (auj - 1)::text, 'amount', 747400, 'out', true, 'partner', false, 'label', 'Jow', 'show', 'Jow', 'cat', 'c1'), 'ligne à trier ' || (e ->> 0)); perform t.dit(e -> 2 ->> 'show' = 'Virement à Léa' and e -> 2 ->> 'do' = 'pay' and e -> 2 -> 'partner' = 'true' and e -> 3 ->> 'show' = 'Virement de Léa' and e -> 3 -> 'out' = 'false', 'virements reconnus');
  perform t.dit((select data -> 'ids' from public.perso where cote = 'a' and id = 'seen') = jsonb_build_object('1', (auj - 1)::text, '7', (auj - 1)::text), 'rangés, donc vus');

  -- Le lendemain : l'appli a trié entre-temps, la banque renvoie les mêmes lignes, et des doublons possibles
  update public.perso set data = jsonb_set(data, '{ids,2}', to_jsonb((auj - 2)::text)) where cote = 'a' and id = 'seen'; update public.commun set data = data || '{"deleted":true}' where id = 'ps1';
  insert into public.commun (col, id, data) values ('expenses', 'main', jsonb_build_object('type', 'depense', 'label', 'Marché', 'amount', 2000, 'date', (auj - 3)::text, 'payer', 'a')), ('expenses', 'lea', jsonb_build_object('type', 'depense', 'label', 'Marché', 'amount', 3000, 'date', (auj - 3)::text, 'payer', 'b')),
    ('recurring', 'r1', '{"label":"Panier Carrefour","cat":"courses","payer":"a","from":"2020-01","to":"2020-02","steps":[{"from":"2020-01","amount":4000}]}'), ('recurring', 'r2', '{"label":"Box","cat":"abos","payer":"a","from":"2020-01","to":"","steps":[{"from":"2020-01","amount":4500}]}');
  r := interne.recevoir(format('[' || l || ',' || l || ',' || l || ',' || l || ',' || l || ']', 1, auj - 1, -54.3, 'CB CARREFOUR VALMONT FACT 010127', 'courses', 2, auj - 2, -12, 'CB LE BISTROT FACT 010127', 'resto', 11, auj - 1, -20, 'CB CARREFOUR CITY FACT 010127', 'courses', 12, auj - 1, -30, 'CB CARREFOUR CITY FACT 010127', 'courses', 13, auj, -45, 'CB CARREFOUR CITY FACT 010127', 'courses')::jsonb);
  perform t.dit(r = '{"en_attente":5,"nouveaux_a_trier":2,"ranges_tout_seuls":[{"nom":"Carrefour","euros":30}]}', 'déjà noté à la main ou charge fixe : à trier ' || r::text); perform t.dit((select data -> 'deleted' = 'true' from public.commun where id = 'ps1'), 'un achat supprimé ne revient pas');
  select data -> 'items' into e from public.perso where cote = 'a' and id = 'inbox'; perform t.dit((select string_agg(i ->> 'id', ',') from jsonb_array_elements(e) i) = '13,8,11,3,5', 'la ligne triée est partie, les autres attendent ' || (select string_agg(i ->> 'id', ',') from jsonb_array_elements(e) i));
  perform interne.recevoir('[]'); perform t.dit((select data -> 'items' from public.perso where cote = 'a' and id = 'inbox') = e and (select data from public.perso where cote = 'b' and id = 'seen') = '{"ids":{"r1":"2026-01-01"}}', 'rien de neuf : rien ne bouge, et rien chez b');
  r := interne.tri_etat(); perform t.dit(r ->> 'depuis' = (auj - 20)::text and (select string_agg(k, ',' order by k::int) from jsonb_array_elements_text(r -> 'connus') k) = '1,2,3,5,7,8,11,12,13' and (extract(isodow from auj) = 7 or (r ->> 'modifie_depuis')::timestamptz between now() - interval '37 hours' and now() - interval '35 hours'), 'état le lendemain ' || r::text);

  -- Une ligne abîmée dans la base n'arrête pas le tri, et la date de départ se fixe toute seule
  delete from public.perso; delete from public.commun where col in ('expenses', 'recurring', 'categories');
  insert into public.commun (col, id, data) values ('expenses', 'abime1', '{"type":"depense","label":"X","amount":5430.00,"date":"2026-02-30","payer":"a","deleted":"peut-être"}'), ('recurring', 'abime2', '{"payer":"a","from":"2020-01","steps":[{"from":"2020-01","amount":"cent"}]}'), ('categories', 'c9', '{"name":"Jardin","off":"oui"}'), ('projects', 'p9', '{"name":"Lune","closed":"non"}');
  insert into public.perso (cote, id, data) values ('a', 'prefs', '{"since":"hier","x":1}'), ('a', 'rules', '{"map":{"carrefour":{"do":"share","cat":"courses","label":"Carrefour","split":"b","pctA":10,"project":"p1","auto":true},"solmar":{"do":"share","cat":"partie","auto":true}}}');
  r := interne.tri_etat(); perform t.dit(r ->> 'depuis' = (auj - 14)::text and jsonb_array_length(r -> 'espaces') = 2 and r -> 'categories' -> 0 -> 'masquee' = 'false', 'état malgré des fiches abîmées ' || r::text);
  r := interne.recevoir(format('[' || l || ',' || l || ',' || l || ']', 21, auj - 1, -54.3, 'CB CARREFOUR VALMONT FACT 010127', 'courses', 22, auj - 1, -8, 'CB LEA PIZZA FACT 010127', 'resto', 23, auj - 1, -9, 'CB SOLMAR', 'x')::jsonb);
  perform t.dit(r = '{"en_attente":1,"nouveaux_a_trier":1,"ranges_tout_seuls":[{"nom":"Carrefour","euros":54.3},{"nom":"Solmar","euros":9}]}', 'tri malgré des fiches abîmées ' || r::text);
  perform t.dit((select data = jsonb_build_object('since', (auj - 14)::text, 'x', 1) from public.perso where cote = 'a' and id = 'prefs'), 'date de départ fixée une fois');
  select data into e from public.commun where id = 'ps21'; perform t.dit(e ->> 'split' = 'pct' and e -> 'pctA' = '60' and e ->> 'project' = '', 'un partage exceptionnel ne se répète pas ' || e::text);
  perform t.dit((select data ->> 'cat' = 'autre' from public.commun where id = 'ps23'), 'catégorie partie : Autre');
  perform t.dit((select data -> 'items' -> 0 -> 'partner' = 'false' and data -> 'items' -> 0 ->> 'label' = 'Lea Pizza' from public.perso where cote = 'a' and id = 'inbox'), 'un magasin au prénom de b n''est pas un virement');

  -- Charges fixes : autour du changement de mois, par le nom, la catégorie ou le montant
  insert into public.commun (col, id, data) values ('recurring', 'r3', jsonb_build_object('label', 'Cantines', 'cat', 'bebe', 'payer', 'a', 'from', left((auj - 6)::text, 7), 'to', left((auj - 6)::text, 7), 'steps', '[{"from":"2020-01","amount":7000}]'::jsonb));
  update public.perso set data = '{"map":{"cantine lune":{"do":"share","cat":"resto","auto":true},"solmar":{"do":"share","cat":"courses","auto":true}}}' where cote = 'a' and id = 'rules';
  r := interne.recevoir(format('[' || l || ',' || l || ',' || l || ']', 31, auj, -12, 'CB CANTINE LUNE', 'resto', 32, auj, -70, 'CB SOLMAR', 'courses', 33, auj, -71, 'CB SOLMAR', 'courses')::jsonb);
  perform t.dit(r -> 'ranges_tout_seuls' = '[{"nom":"Solmar","euros":71}]', 'même nom ou même montant qu''une charge fixe : à trier ' || r::text);

  -- Rangé, puis annulé dans l'appli : la ligne peut resservir. Supprimé exprès, jamais.
  update public.commun set data = data || '{"deleted":true,"ps":""}' where id = 'ps33'; update public.commun set data = data || '{"deleted":true}' where id = 'ps23'; update public.perso set data = '{"ids":{}}' where cote = 'a' and id = 'seen';
  r := interne.recevoir(format('[' || l || ',' || l || ']', 33, auj, -71, 'CB SOLMAR', 'courses', 23, auj - 1, -9, 'CB SOLMAR', 'x')::jsonb);
  perform t.dit((select data -> 'deleted' = 'false' and data ->> 'ps' = '33' from public.commun where id = 'ps33') and (select data -> 'deleted' = 'true' from public.commun where id = 'ps23'), 'annulé, puis rangé de nouveau');

  perform t.dit(t.fait('postgres', null, format('select interne.recevoir(%L)', v)) = 'refus', 'réception refusée ' || v) from (values ('{}'), ('[{"id":1}]'), ('[{"id":"r1","date":"2027-01-01","amount":-1,"payee":"X"}]'), ('[{"id":9,"date":"2027-02-31","amount":-1,"payee":"X"}]')) z(v);
  foreach f in array array['sans_accent(text)', 'nom_propre(text)', 'cle(text)', 'marque(text)', 'parlants(text)', 'marchand(text)', 'jour(text)', 'regle_auto(text, jsonb)', 'tri_etat()', 'recevoir(jsonb)'] loop
    perform t.dit(not has_function_privilege('authenticated', 'interne.' || f, 'execute') and not has_function_privilege('anon', 'interne.' || f, 'execute'), 'fermée à l''appli : ' || f); end loop;
end $$;
\pset tuples_only on
select 'ÉCHEC : ' || quoi from t.vu where not ok;
select count(*) filter (where ok) || ' vérifications passées sur ' || count(*) from t.vu;
do $$ begin if exists (select 1 from t.vu where not ok) then raise exception 'droits incorrects'; end if; end $$;
