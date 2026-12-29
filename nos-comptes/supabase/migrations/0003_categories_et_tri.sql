-- Catégories du couple, et achats de la banque qui se rangent tout seuls. Aucune donnée existante n'est modifiée.

-- ---- catégories : public.commun, col = 'categories' ----
create or replace function interne.valide(col text, d jsonb) returns boolean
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
    when 'categories' then jsonb_typeof(d -> 'name') = 'string' and length(btrim(d ->> 'name')) between 1 and 80
      and case when d -> 'budget' is null then true when jsonb_typeof(d -> 'budget') = 'number' then (d ->> 'budget')::numeric between 0 and 999999999 else false end
      and coalesce(jsonb_typeof(d -> 'mots'), 'array') = 'array'
    when 'config' then jsonb_typeof(d -> 'a' -> 'name') = 'string' and jsonb_typeof(d -> 'b' -> 'name') = 'string'
    else false end, false)
$$;
alter table public.commun drop constraint commun_col_check;
alter table public.commun add constraint commun_col_check check (col in ('config', 'expenses', 'recurring', 'projects', 'categories'));

-- ---- noms de magasin : mêmes règles que l'appli (logic.js : cleanLabel, ruleKey, marque, memeNom, auto), vérifiées par tests/banque.json ----
create function interne.sans_accent(t text) returns text
language sql immutable set search_path = ''
as $$ select regexp_replace(normalize(coalesce(t, ''), NFD), '[\u0300-\u036f]', '', 'g') $$;

-- "CB CARREFOUR CITY FACT 221226" -> "Carrefour City"
create function interne.nom_propre(brut text) returns text
language plpgsql immutable set search_path = ''
as $$ declare s text := coalesce(brut, ''); begin
  s := regexp_replace(s, '\yFACT \d{6}.*$', '', 'i');
  s := regexp_replace(s, '\s-\s.*$', '');
  s := regexp_replace(s, '\d{4,}\*+\d*', '', 'g');
  s := regexp_replace(s, '^[\s*]*(CB|PRLV|PRELEVEMENT|VIR(?:EMENT)?|PAIEMENT|ACHAT)\y\.?\s*', '', 'i');
  s := regexp_replace(s, '^(INST|SEPA|VERS|DE)\y\s*', '', 'i');
  s := regexp_replace(s, '^(INST|SEPA|VERS|DE)\y\s*', '', 'i');
  s := regexp_replace(s, '^\d{4,}\s+', '');
  s := regexp_replace(s, '^(SAS|SARL|EURL|SASU)\s+', '', 'i');
  s := btrim(regexp_replace(replace(s, '*', ' '), '\s+', ' ', 'g'));
  if s = '' then s := btrim(brut); end if;
  return left((select string_agg(case when n = 1 or avant in (' ', '-', '''', '’') then upper(c) else c end, '' order by n)
    from (select c, n, lag(c) over (order by n) as avant from regexp_split_to_table(lower(s), '') with ordinality t(c, n)) x), 60);
end $$;

-- Un magasin se reconnaît à ses deux premiers mots
create function interne.cle(nom text) returns text
language sql immutable set search_path = ''
as $$ select array_to_string((string_to_array(btrim(regexp_replace(lower(interne.sans_accent(nom)), '[^a-z]+', ' ', 'g')), ' '))[1:2], ' ') $$;

-- L'enseigne, quand son nom suffit : "carrefour" vaut pour tous les Carrefour. Mêmes listes que ENSEIGNES et A_PART dans logic.js.
create function interne.marque(nom text) returns text
language sql immutable set search_path = ''
as $$ select case when m = any (string_to_array('aldi auchan biocoop bricomarche bricorama carrefour castorama centrakor conforama darty decathlon deliveroo esso franprix gifi ikea intermarche jardiland kfc leclerc lidl mcdonald mcdonalds monop monoprix naturalia netto picard shell spar starbucks stokomani subway thiriet totalenergies truffaut vival', ' '))
    and n <> all (string_to_array('assurance assurances banque bijoux bijouterie location mobile optique parfumerie pass pharmacie spectacle spectacles telecom voyage voyages', ' ')) then m else '' end
  from (select split_part(interne.cle(nom), ' ', 1) as m, split_part(interne.cle(nom), ' ', 2) as n) x $$;

-- Les mots qui comptent dans un nom, pour rapprocher une charge fixe d'un prélèvement. Même liste que FADES dans logic.js.
create function interne.parlants(nom text) returns text[]
language sql immutable set search_path = ''
as $$ select coalesce(array_agg(m), '{}') from (select regexp_replace(x, 's$', '') as m from regexp_split_to_table(lower(interne.sans_accent(nom)), '[^a-z0-9]+') x) y
  where length(m) > 2 and m !~ '^\d' and m <> all (string_to_array('les des une pour avec charge appart sepa facture paris france client particulier', ' ')) $$;

-- Payé par carte ou prélevé : c'est un magasin, même s'il porte le prénom de l'autre. Même test que MARCHAND dans releve.js.
create function interne.marchand(brut text) returns boolean
language sql immutable set search_path = ''
as $$ select brut ~* '^\W*((paiement|achat|facture|facturette|op[ée]ration|d[ée]pense)s?\s+((par|de|en)\s+)?)?(carte|cb|psc)\y|^\W*(achats?|prlv|pr[ée]l[èe]vements?)\y' $$;

-- Une date, ou rien : une valeur abîmée ne doit pas arrêter le tri du matin
create function interne.jour(t text) returns date
language plpgsql stable set search_path = ''
as $$ begin return case when t ~ '^\d{4}-\d\d-\d\d$' then t::date end; exception when others then return null; end $$;

-- La règle d'un magasin "toujours en commun", ou rien. Une règle propre au magasin passe avant celle de son enseigne.
create function interne.regle_auto(nom text, regles jsonb) returns jsonb
language sql immutable set search_path = ''
as $$
  select case
    when r is null then case when m ->> 'do' = 'share' and m -> 'auto' = 'true' then m end
    when r ->> 'do' is distinct from 'share' then null
    when coalesce(r ->> 'auto', case when m ->> 'do' = 'share' then m ->> 'auto' end) = 'true' then r end
  from (select nullif(regles -> interne.cle(nom), 'null') as r,
    (select case when x -> 'tout' = 'true' or interne.marque(nom) <> '' then x end from (select nullif(regles -> split_part(interne.cle(nom), ' ', 1), 'null') as x) y) as m) z
$$;

-- ---- pour Claude, chaque matin (jamais exposé par l'API) ----
-- Ce qu'il faut lire dans la banque de "a". Tout relire une fois par semaine rattrape un achat arrivé en retard.
create function interne.tri_etat() returns jsonb
language sql stable set search_path = ''
as $$
  with p as (
    select (now() at time zone 'Europe/Paris')::date as auj,
      (select data ->> 'since' from public.perso where cote = 'a' and id = 'prefs') as since,
      (select data -> 'ids' from public.perso where cote = 'a' and id = 'seen') as vus,
      (select data -> 'items' from public.perso where cote = 'a' and id = 'inbox') as attente,
      (select maj from public.perso where cote = 'a' and id = 'inbox') as fait
  ), d as (select *, greatest(coalesce(interne.jour(since), auj - 14), auj - 35) as depuis from p)
  select jsonb_build_object(
    'depuis', depuis,
    'modifie_depuis', case when extract(isodow from auj) <> 7 and fait > now() - interval '6 days' then to_char(fait at time zone 'UTC' - interval '36 hours', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') end,
    'binome', (select data -> 'b' ->> 'name' from public.commun where col = 'config' and id = 'couple'),
    'connus', (select coalesce(jsonb_agg(distinct k), '[]') from (
      select key as k from jsonb_each_text(coalesce(vus, '{}')) where value >= depuis::text
      union all select i ->> 'id' from jsonb_array_elements(coalesce(attente, '[]')) i
      union all select data ->> 'ps' from public.commun where col = 'expenses' and data ->> 'ps' ~ '^\d+$' and data ->> 'date' >= depuis::text) x),
    'categories', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'nom', data ->> 'name', 'mots', coalesce(data -> 'mots', '[]'), 'masquee', coalesce(data -> 'off' = 'true', false)) order by id), '[]') from public.commun where col = 'categories'),
    'espaces', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'nom', data ->> 'name') order by id), '[]') from public.commun where col = 'projects' and data -> 'closed' is distinct from 'true'))
  from d
$$;

-- Reçoit des lignes de PocketSmith : [{id, date, amount (euros, négatif = dépensé), payee (libellé brut), show?, cat?, do?, project?}].
-- Un magasin "toujours en commun" va dans les comptes, avec le partage habituel et l'espace de sa catégorie ; tout le reste attend dans l'onglet
-- privé de "a". Une ligne connue n'est jamais reprise.
create function interne.recevoir(lignes jsonb) returns jsonb
language plpgsql set search_path = ''
as $$ declare
  auj date := (now() at time zone 'Europe/Paris')::date; cfg jsonb := (select data from public.commun where col = 'config' and id = 'couple'); elle text := btrim(cfg -> 'b' ->> 'name');
  depuis text; regles jsonb := coalesce((select data -> 'map' from public.perso where cote = 'a' and id = 'rules'), '{}');
  vus jsonb; attente jsonb; l record; r jsonb; nom text; avec boolean; centimes bigint; c text; faits jsonb := '{}'; ranges jsonb := '[]'; neufs int := 0;
begin
  if jsonb_typeof(lignes) is distinct from 'array' then raise exception 'Il faut un tableau JSON de lignes'; end if;
  insert into public.perso (cote, id, data) values ('a', 'inbox', '{"items":[]}'), ('a', 'seen', '{"ids":{}}'), ('a', 'prefs', jsonb_build_object('since', (auj - 14)::text)) on conflict do nothing;
  perform 1 from public.perso where cote = 'a' and id in ('inbox', 'seen') order by id for update; -- l'appli peut trier au même moment
  -- La date de départ est fixée une fois pour toutes, sinon ce qui attend depuis deux semaines disparaîtrait de l'écran
  update public.perso set data = data || jsonb_build_object('since', (auj - 14)::text) where cote = 'a' and id = 'prefs' and interne.jour(data ->> 'since') is null;
  select data ->> 'since' into depuis from public.perso where cote = 'a' and id = 'prefs';
  select coalesce(data -> 'ids', '{}') into vus from public.perso where cote = 'a' and id = 'seen';
  select coalesce(jsonb_object_agg(i ->> 'id', i), '{}') into attente from public.perso p, jsonb_array_elements(p.data -> 'items') i
    where p.cote = 'a' and p.id = 'inbox' and i ->> 'id' <> '' and not vus ? (i ->> 'id')
      and not exists (select 1 from public.commun e where e.col = 'expenses' and e.data ->> 'ps' = i ->> 'id' and e.data -> 'deleted' is distinct from 'true');

  for l in select distinct on (e ->> 'id') e, e ->> 'id' as id, (e ->> 'date')::date as jour, (e ->> 'amount')::numeric as euros, coalesce(e ->> 'payee', '') as payee from jsonb_array_elements(lignes) e order by e ->> 'id' loop
    if l.id is null or l.id !~ '^\d{1,20}$' or l.jour is null or l.euros is null or btrim(l.payee) = '' then raise exception 'Ligne incomplète : %', l.e; end if;
    avec := elle <> '' and not interne.marchand(l.payee) and interne.sans_accent(l.payee) ~* ('(^|[^[:alpha:]])' || regexp_replace(interne.sans_accent(elle), '([^[:alnum:] ])', '\\\1', 'g') || '([^[:alpha:]]|$)');
    centimes := round(abs(l.euros) * 100);
    continue when centimes = 0 or vus ? l.id or attente ? l.id or l.jour::text < depuis or l.jour > auj + 1 or (l.euros > 0 and not avec)
      or exists (select 1 from public.commun e where e.col = 'expenses' and e.data ->> 'ps' = l.id and e.data -> 'deleted' is distinct from 'true');
    nom := case when avec then 'Virement ' || case when l.euros < 0 then 'à ' else 'de ' end || elle else interne.nom_propre(l.payee) end;
    r := case when not avec then interne.regle_auto(nom, regles) end;
    c := coalesce(r ->> 'cat', l.e ->> 'cat', 'autre');
    if c not in ('courses', 'resto', 'logement', 'factures', 'maison', 'transport', 'sorties', 'voyage', 'abos', 'sante', 'bebe', 'cadeaux', 'animaux') and not exists (select 1 from public.commun x where x.col = 'categories' and x.id = c) then c := 'autre'; end if;
    -- Déjà noté à la main, ou peut-être une charge fixe (chargeFixe dans logic.js) : c'est "a" qui tranche dans l'appli
    if r is not null and (exists (select 1 from public.commun e where e.col = 'expenses' and e.data ->> 'type' = 'depense' and e.data ->> 'payer' = 'a' and e.data -> 'deleted' is distinct from 'true'
        and coalesce(e.data ->> 'ps', '') = '' and (e.data ->> 'amount')::numeric = centimes and e.data ->> 'date' between (l.jour - 4)::text and (l.jour + 4)::text)
      or exists (select 1 from public.commun f where f.col = 'recurring' and f.data ->> 'payer' = 'a' and f.data ->> 'from' <= left((l.jour + 6)::text, 7) and (coalesce(f.data ->> 'to', '') = '' or f.data ->> 'to' >= left((l.jour - 6)::text, 7))
        and ((f.data ->> 'cat' in ('logement', 'factures', 'abos') and f.data ->> 'cat' = c) or exists (select 1 from jsonb_array_elements(f.data -> 'steps') s where s ->> 'amount' = centimes::text)
          or interne.parlants(f.data ->> 'label') && interne.parlants(nom)))) then r := null; end if;
    if r is not null then
      nom := coalesce(nullif(r ->> 'label', ''), nullif(btrim(l.e ->> 'show'), ''), nom);
      insert into public.commun (col, id, data) values ('expenses', 'ps' || l.id, jsonb_build_object('type', 'depense', 'label', nom, 'amount', centimes, 'date', l.jour::text, 'payer', 'a',
        'split', 'pct', 'pctA', coalesce(cfg -> 'pctA', '50'), 'cat', c, 'project', coalesce((select p.id from public.commun p where p.col = 'projects' and p.data -> 'cats' ? c and p.data -> 'closed' is distinct from 'true' order by p.id limit 1), ''),
        'src', 'banque', 'ps', l.id, 'auto', true, 'by', 'a', 'at', (extract(epoch from clock_timestamp()) * 1000)::bigint, 'deleted', false))
        on conflict (col, id) do update set data = excluded.data where commun.data -> 'deleted' = 'true' and coalesce(commun.data ->> 'ps', '') = ''; -- rangé puis annulé dans l'appli
      faits := faits || jsonb_build_object(l.id, l.jour::text); ranges := ranges || jsonb_build_object('nom', nom, 'euros', round(centimes / 100.0, 2));
    else
      attente := attente || jsonb_build_object(l.id, jsonb_strip_nulls(jsonb_build_object('id', l.id, 'date', l.jour::text, 'amount', centimes, 'out', l.euros < 0, 'partner', avec, 'label', nom,
        'show', case when avec then nom else coalesce(nullif(left(btrim(l.e ->> 'show'), 60), ''), nom) end, 'cat', c, 'do', case when avec then 'pay' when l.e ->> 'do' in ('share', 'perso') then l.e ->> 'do' end,
        'project', case when avec and (l.e ->> 'project' = '' or exists (select 1 from public.commun p where p.col = 'projects' and p.id = l.e ->> 'project')) then l.e ->> 'project' end)));
      neufs := neufs + 1;
    end if;
  end loop;

  update public.perso set data = data || jsonb_build_object('ids', vus || faits) where cote = 'a' and id = 'seen' and faits <> '{}';
  update public.perso set data = jsonb_build_object('at', to_char(now() at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'), 'items',
    (select coalesce(jsonb_agg(i order by i ->> 'date' desc, i ->> 'id' desc), '[]') from (select value as i from jsonb_each(attente) order by value ->> 'date' desc, value ->> 'id' desc limit 300) x)) where cote = 'a' and id = 'inbox';
  return jsonb_build_object('nouveaux_a_trier', neufs, 'ranges_tout_seuls', ranges, 'en_attente', (select count(*) from jsonb_each(attente) where value ->> 'date' >= depuis));
end $$;

revoke execute on function interne.sans_accent(text), interne.nom_propre(text), interne.cle(text), interne.marque(text), interne.parlants(text), interne.marchand(text), interne.jour(text), interne.regle_auto(text, jsonb), interne.tri_etat(), interne.recevoir(jsonb) from public, anon, authenticated;

comment on table public.commun is 'Données partagées. col=expenses : {type depense|remboursement|solde, label, amount en CENTIMES, date AAAA-MM-JJ, payer a|b, split pct|a|b|amt, pctA, shareA, cat, project, note, src, ps, lot, auto, by, at, deleted}. Supprimer = deleted:true, jamais de delete. Un solde de départ a l''id "start" et payer = la personne à qui on doit. col=recurring : charges fixes, montants dans steps[{from AAAA-MM, amount}] ; leurs échéances sont calculées par l''appli et ne sont pas stockées ici. col=projects : espaces. col=categories : catégories créées ou modifiées par le couple {name, emoji, hue, budget en centimes par mois, mots reconnus, off} ; celles d''origine sont dans l''appli. col=config id=couple : prénoms de a et b, pctA. Pour ajouter une dépense : select interne.ajouter(''Courses'', 54.30, ''a'').';
comment on table public.perso is 'Données privées d''une seule personne (cote a ou b). inbox = lignes de banque proposées au tri ; seen = lignes déjà triées ; rules = règles apprises, auto = toujours en commun ; prefs = réglages. Ne jamais recopier une ligne de banque dans commun sans accord de la personne : passer par interne.recevoir, qui ne range que les magasins qu''elle a choisis.';
