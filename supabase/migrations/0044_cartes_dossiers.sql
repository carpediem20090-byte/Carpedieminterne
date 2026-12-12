-- Carpe Diem — Gestion interne
-- Dossiers de cartes (12 déc. 2026) : Décès, Anniversaire, Baptême…
-- Toute l'équipe crée / renomme ; suppression d'un dossier : les cartes restent (sans dossier).

create table if not exists public.cartes_dossiers (
  id uuid primary key default gen_random_uuid(),
  nom text not null unique check (char_length(btrim(nom)) between 1 and 40),
  icone text not null default '📁' check (char_length(icone) <= 8),
  ordre int not null default 100,
  cree_le timestamptz not null default now()
);

alter table public.cartes_dossiers enable row level security;

drop policy if exists cartes_dossiers_select on public.cartes_dossiers;
create policy cartes_dossiers_select on public.cartes_dossiers for select to authenticated using (true);
drop policy if exists cartes_dossiers_insert on public.cartes_dossiers;
create policy cartes_dossiers_insert on public.cartes_dossiers for insert to authenticated with check (true);
drop policy if exists cartes_dossiers_update on public.cartes_dossiers;
create policy cartes_dossiers_update on public.cartes_dossiers for update to authenticated using (true) with check (true);
drop policy if exists cartes_dossiers_delete on public.cartes_dossiers;
create policy cartes_dossiers_delete on public.cartes_dossiers for delete to authenticated using (true);

alter table public.cartes_voeux
  add column if not exists dossier_id uuid references public.cartes_dossiers(id) on delete set null;

create index if not exists cartes_voeux_dossier on public.cartes_voeux (dossier_id);

insert into public.cartes_dossiers (nom, icone, ordre) values
  ('Décès', '🕊️', 10),
  ('Anniversaire', '🎂', 20),
  ('Baptême', '👶', 30),
  ('Naissance', '🍼', 40),
  ('Communion', '✝️', 50),
  ('Mariage', '💍', 60),
  ('Fêtes de fin d''année', '🎄', 70),
  ('Remerciements', '🙏', 80)
on conflict (nom) do nothing;
