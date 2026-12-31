-- Carpe Diem — Gestion interne
-- Sous-dossiers de cartes (31 déc. 2026) : ex. Anniversaire › Enfant, Anniversaire › Adulte.
-- Un seul niveau dans l'appli. Supprimer un dossier supprime ses sous-dossiers ;
-- les cartes, elles, sont gardées (dossier_id → null : « Sans dossier »).
-- Le nom n'est plus unique partout, seulement dans un même dossier parent.
alter table public.cartes_dossiers add column if not exists parent_id uuid references public.cartes_dossiers(id) on delete cascade;
alter table public.cartes_dossiers drop constraint if exists cartes_dossiers_nom_key;
alter table public.cartes_dossiers drop constraint if exists cartes_dossiers_parent_nom_key;
alter table public.cartes_dossiers add constraint cartes_dossiers_parent_nom_key unique nulls not distinct (parent_id, nom);
alter table public.cartes_dossiers drop constraint if exists cartes_dossiers_pas_soi_meme;
alter table public.cartes_dossiers add constraint cartes_dossiers_pas_soi_meme check (parent_id is distinct from id);
create index if not exists cartes_dossiers_parent on public.cartes_dossiers (parent_id);
