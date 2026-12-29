-- Espaces : chaque ligne peut appartenir à un espace (public.commun, col = 'projects'). Aucune donnée existante n'est modifiée.

-- Même signature qu'avant : la ligne est maintenant rangée d'office selon sa catégorie, comme dans l'appli.
create or replace function interne.ajouter(quoi text, euros numeric, paye_par text, jour date default (now() at time zone 'Europe/Paris')::date, categorie text default 'autre', pour text default 'pct', note text default '')
returns text language plpgsql set search_path = ''
as $$ declare i text := 'k' || replace(gen_random_uuid()::text, '-', ''); begin
  insert into public.commun (col, id, data) values ('expenses', i, jsonb_build_object('type', 'depense', 'label', quoi, 'amount', round(euros * 100)::bigint, 'date', jour::text,
    'payer', paye_par, 'split', pour, 'pctA', (select coalesce((data ->> 'pctA')::numeric, 50) from public.commun where col = 'config' and id = 'couple'),
    'cat', categorie, 'project', coalesce((select p.id from public.commun p where p.col = 'projects' and p.data -> 'cats' ? categorie and not coalesce((p.data ->> 'closed')::boolean, false) order by p.id limit 1), ''),
    'note', note, 'src', 'claude', 'by', paye_par, 'at', (extract(epoch from clock_timestamp()) * 1000)::bigint, 'deleted', false));
  return i;
end $$;

-- Range une ligne ou une charge fixe dans un espace, par son nom ('' = espace de base).
create function interne.espace(ligne text, nom text)
returns text language plpgsql set search_path = ''
as $$ declare e text := ''; begin
  if nom <> '' then
    select id into e from public.commun where col = 'projects' and lower(data ->> 'name') = lower(nom) order by id limit 1;
    if e is null then raise exception 'Aucun espace ne s''appelle %', nom; end if;
  end if;
  update public.commun set data = data || jsonb_build_object('project', e) where col in ('expenses', 'recurring') and id = ligne;
  if not found then raise exception 'Ligne inconnue : %', ligne; end if;
  return e;
end $$;
revoke execute on function interne.espace(text, text) from public, anon, authenticated;
