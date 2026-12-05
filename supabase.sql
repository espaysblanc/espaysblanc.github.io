-- =====================================================================
--  ES Pays Blanc : base de données de l'Espace club (Supabase)
--  À coller UNE FOIS dans Supabase > SQL Editor > New query, puis « Run ».
--  AVANT : remplace ton.adresse@exemple.fr (tout en bas) par TON e-mail.
-- =====================================================================

-- Personnes autorisées et leurs droits ---------------------------------
create table if not exists public.members (
  email text primary key check (email = lower(email)),
  name text,
  is_owner boolean not null default false,
  can_affiches boolean not null default false,
  can_documents boolean not null default false,
  can_buteurs boolean not null default false,
  created_at timestamptz not null default now()
);

-- Droit de la personne connectée (vérifié par le serveur, pas par la page)
create or replace function public.can(what text) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((
    select case what
      when 'owner' then m.is_owner
      when 'affiches' then m.is_owner or m.can_affiches
      when 'documents' then m.is_owner or m.can_documents
      when 'buteurs' then m.is_owner or m.can_buteurs
      else false end
    from public.members m
    where m.email = lower(coalesce(auth.jwt() ->> 'email', ''))
  ), false)
$$;
revoke all on function public.can(text) from public;
grant execute on function public.can(text) to anon, authenticated;

alter table public.members enable row level security;
drop policy if exists "members lecture" on public.members;
create policy "members lecture" on public.members for select to authenticated
  using (email = lower(auth.jwt() ->> 'email') or public.can('owner'));
drop policy if exists "members gestion" on public.members;
create policy "members gestion" on public.members for all to authenticated
  using (public.can('owner')) with check (public.can('owner'));

-- Affiches et actus ------------------------------------------------------
create table if not exists public.posts (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(title) between 1 and 140),
  category text not null default 'Club' check (category in ('Événement','Match','Jeunes','Boutique','Partenaires','Club')),
  date_text text check (char_length(date_text) <= 160),
  place text check (char_length(place) <= 140),
  body text check (char_length(body) <= 3000),
  image_path text not null check (image_path like 'affiches/%'),
  author_email text not null default lower(auth.jwt() ->> 'email'),
  created_at timestamptz not null default now()
);
alter table public.posts enable row level security;
drop policy if exists "posts lecture" on public.posts;
create policy "posts lecture" on public.posts for select using (true);
drop policy if exists "posts ajout" on public.posts;
create policy "posts ajout" on public.posts for insert to authenticated
  with check (public.can('affiches') and author_email = lower(auth.jwt() ->> 'email'));
drop policy if exists "posts modif" on public.posts;
create policy "posts modif" on public.posts for update to authenticated
  using (public.can('owner') or (public.can('affiches') and author_email = lower(auth.jwt() ->> 'email')))
  with check (public.can('owner') or (public.can('affiches') and author_email = lower(auth.jwt() ->> 'email')));
drop policy if exists "posts suppression" on public.posts;
create policy "posts suppression" on public.posts for delete to authenticated
  using (public.can('owner') or (public.can('affiches') and author_email = lower(auth.jwt() ->> 'email')));

-- Documents ----------------------------------------------------------------
create table if not exists public.docs (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(title) between 1 and 140),
  category text not null default 'Autres' check (category in ('Licences','Convocations','Règlements','Comptes rendus','Féminines GFP44','Autres')),
  body text check (char_length(body) <= 600),
  file_path text not null check (file_path like 'documents/%'),
  content_type text,
  size_bytes bigint,
  author_email text not null default lower(auth.jwt() ->> 'email'),
  created_at timestamptz not null default now()
);
alter table public.docs enable row level security;
drop policy if exists "docs lecture" on public.docs;
create policy "docs lecture" on public.docs for select using (true);
drop policy if exists "docs ajout" on public.docs;
create policy "docs ajout" on public.docs for insert to authenticated
  with check (public.can('documents') and author_email = lower(auth.jwt() ->> 'email'));
drop policy if exists "docs suppression" on public.docs;
create policy "docs suppression" on public.docs for delete to authenticated
  using (public.can('owner') or (public.can('documents') and author_email = lower(auth.jwt() ->> 'email')));

-- Buteurs seniors (classement tenu par le club) ---------------------------
create table if not exists public.buteurs (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 80),
  team text not null default 'ESPB' check (team in ('ESPB','ESPB 2')),
  goals int not null default 0 check (goals between 0 and 200),
  detail text check (char_length(detail) <= 200),
  updated_at timestamptz not null default now()
);
alter table public.buteurs enable row level security;
drop policy if exists "buteurs lecture" on public.buteurs;
create policy "buteurs lecture" on public.buteurs for select using (true);
drop policy if exists "buteurs gestion" on public.buteurs;
create policy "buteurs gestion" on public.buteurs for all to authenticated
  using (public.can('buteurs')) with check (public.can('buteurs'));

-- Fichiers (affiches et documents) : lecture publique, envoi selon les droits
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('media', 'media', true, 15728640, array['image/jpeg','image/png','image/webp','application/pdf'])
on conflict (id) do update set public = true, file_size_limit = 15728640, allowed_mime_types = array['image/jpeg','image/png','image/webp','application/pdf'];
drop policy if exists "media lecture" on storage.objects;
create policy "media lecture" on storage.objects for select using (bucket_id = 'media');
drop policy if exists "media envoi" on storage.objects;
create policy "media envoi" on storage.objects for insert to authenticated with check (
  bucket_id = 'media' and (
    ((storage.foldername(name))[1] = 'affiches' and public.can('affiches')) or
    ((storage.foldername(name))[1] = 'documents' and public.can('documents'))
  ));
drop policy if exists "media suppression" on storage.objects;
create policy "media suppression" on storage.objects for delete to authenticated using (
  bucket_id = 'media' and (public.can('owner') or owner_id = auth.uid()::text));

-- Mises à jour en direct sur le site
do $$ begin
  begin alter publication supabase_realtime add table public.posts; exception when others then null; end;
  begin alter publication supabase_realtime add table public.docs; exception when others then null; end;
  begin alter publication supabase_realtime add table public.buteurs; exception when others then null; end;
end $$;

-- Buteurs de départ (saison 2026-2027) --------------------------------------
insert into public.buteurs (name, team, goals, detail)
select * from (values
  ('Omar Chamkhi', 'ESPB', 9, 'D3 : 5 · Coupe de France : 1 · Coupe du District : 3'),
  ('Sébastien Bolzec', 'ESPB 2', 8, 'D4 : 8'),
  ('Sandro Silva', 'ESPB', 7, 'D3 : 5 · Coupe du District : 2'),
  ('Théo Dumas', 'ESPB', 5, 'D3 : 3 · Coupe du District : 2'),
  ('Thomas Jumeaux', 'ESPB', 4, 'D3 : 1 · Coupe du District : 3'),
  ('Dorian Guyot', 'ESPB 2', 4, 'D4 : 4'),
  ('Arnaud Guillouche', 'ESPB', 3, 'D3 : 2 · Coupe du District : 1'),
  ('Anthonin Le Bohec', 'ESPB', 3, 'D3 : 1 · Coupe Pays de la Loire : 1 · Coupe du District : 1'),
  ('Clément Pean', 'ESPB', 3, 'D3 : 1 · Coupe du District : 2'),
  ('Matt Juchs', 'ESPB 2', 3, 'D4 : 2 · Coupe du District : 1'),
  ('Jonathan Bouyre', 'ESPB', 2, 'Coupe de France : 1 · Coupe du District : 1'),
  ('Emmanuel Coudrais', 'ESPB', 2, 'Coupe du District : 2'),
  ('Nicolas Macherez', 'ESPB 2', 2, 'D4 : 2'),
  ('Meddy Robert', 'ESPB 2', 2, 'D4 : 1 · Coupe du District : 1'),
  ('Maluenne Cadiet', 'ESPB 2', 2, 'D4 : 1 · Challenge du District : 1'),
  ('Olivier Catroux', 'ESPB 2', 2, 'D4 : 1 · Challenge du District : 1'),
  ('Wilson Juliard', 'ESPB 2', 2, 'D4 : 1 · Challenge du District : 1'),
  ('Alan Hebel', 'ESPB', 1, 'Coupe du District : 1'),
  ('Méven Bouilland', 'ESPB', 1, 'Coupe du District : 1'),
  ('Guillaume Lethiec', 'ESPB 2', 1, 'D4 : 1'),
  ('Mathis Proust', 'ESPB 2', 1, 'D4 : 1'),
  ('Owen Rosse', 'ESPB 2', 1, 'D4 : 1')) as v(name, team, goals, detail)
where not exists (select 1 from public.buteurs);

-- LE RESPONSABLE DU SITE : remplace l'adresse ci-dessous par la tienne ------
insert into public.members (email, name, is_owner, can_affiches, can_documents, can_buteurs)
values (lower('ton.adresse@exemple.fr'), 'Responsable du site', true, true, true, true)
on conflict (email) do update set is_owner = true;
