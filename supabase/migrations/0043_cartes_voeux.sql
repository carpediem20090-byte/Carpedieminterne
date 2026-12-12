-- Carpe Diem — Gestion interne
-- Cartes de vœux « by Carpe Diem » (12 déc. 2026).
--   * cartes_voeux : la galerie des visuels (une image = une carte 10 × 15) ;
--   * cartes_impressions : la file d'attente « Imprimer », vidée par le poste
--     d'impression (PC du tabac, page /poste-impression) qui imprime sur la
--     Sharp en plateau auxiliaire (imprimante Windows « Sharp Cartes ») ;
--   * bucket privé « cartes-voeux » pour les images.
-- Toute l'équipe connectée lit, ajoute, imprime ; suppression d'une carte :
-- la personne qui l'a ajoutée ou un patron.

create table if not exists public.cartes_voeux (
  id uuid primary key default gen_random_uuid(),
  titre text not null check (char_length(btrim(titre)) between 1 and 80),
  chemin text not null unique,
  largeur int,
  hauteur int,
  ajoute_par uuid references public.profiles(id) on delete set null,
  cree_le timestamptz not null default now()
);

create index if not exists cartes_voeux_cree_le on public.cartes_voeux (cree_le desc);

alter table public.cartes_voeux enable row level security;

drop policy if exists cartes_voeux_select on public.cartes_voeux;
create policy cartes_voeux_select on public.cartes_voeux for select to authenticated using (true);

drop policy if exists cartes_voeux_insert on public.cartes_voeux;
create policy cartes_voeux_insert on public.cartes_voeux for insert to authenticated
  with check (ajoute_par = auth.uid());

drop policy if exists cartes_voeux_update on public.cartes_voeux;
create policy cartes_voeux_update on public.cartes_voeux for update to authenticated
  using (true) with check (true);

drop policy if exists cartes_voeux_delete on public.cartes_voeux;
create policy cartes_voeux_delete on public.cartes_voeux for delete to authenticated
  using (ajoute_par = auth.uid() or public.is_patron());

create table if not exists public.cartes_impressions (
  id uuid primary key default gen_random_uuid(),
  carte_id uuid not null references public.cartes_voeux(id) on delete cascade,
  feuilles int not null default 1 check (feuilles between 1 and 50),
  statut text not null default 'attente' check (statut in ('attente', 'en_cours', 'imprimee', 'erreur', 'annulee')),
  erreur text,
  demande_par uuid references public.profiles(id) on delete set null,
  cree_le timestamptz not null default now(),
  pris_le timestamptz,
  imprimee_le timestamptz
);

create index if not exists cartes_impressions_statut on public.cartes_impressions (statut, cree_le);

alter table public.cartes_impressions enable row level security;

drop policy if exists cartes_impressions_select on public.cartes_impressions;
create policy cartes_impressions_select on public.cartes_impressions for select to authenticated using (true);

drop policy if exists cartes_impressions_insert on public.cartes_impressions;
create policy cartes_impressions_insert on public.cartes_impressions for insert to authenticated
  with check (statut = 'attente' and demande_par = auth.uid());

drop policy if exists cartes_impressions_update on public.cartes_impressions;
create policy cartes_impressions_update on public.cartes_impressions for update to authenticated
  using (true) with check (true);

drop policy if exists cartes_impressions_delete on public.cartes_impressions;
create policy cartes_impressions_delete on public.cartes_impressions for delete to authenticated using (true);

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('cartes-voeux', 'cartes-voeux', false, 15728640, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update
  set public = false,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists cartes_voeux_fichiers_select on storage.objects;
create policy cartes_voeux_fichiers_select on storage.objects for select
  to authenticated using (bucket_id = 'cartes-voeux');

drop policy if exists cartes_voeux_fichiers_insert on storage.objects;
create policy cartes_voeux_fichiers_insert on storage.objects for insert
  to authenticated with check (bucket_id = 'cartes-voeux');

drop policy if exists cartes_voeux_fichiers_delete on storage.objects;
create policy cartes_voeux_fichiers_delete on storage.objects for delete
  to authenticated using (bucket_id = 'cartes-voeux');

-- Le poste d'impression est prévenu tout de suite d'une nouvelle demande (temps réel),
-- même si l'onglet est en arrière-plan sur le PC.
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'cartes_impressions'
  ) then
    alter publication supabase_realtime add table public.cartes_impressions;
  end if;
end $$;
