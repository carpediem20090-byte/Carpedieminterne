-- Carpe Diem — Gestion interne
-- Impression d'une sélection de cartes différentes (12 déc. 2026) :
-- `cartes` = liste ordonnée des id de cartes, une entrée par carte à imprimer ;
-- le poste les place 2 par feuille, dans l'ordre (une carte A et une carte B
-- peuvent partager la même feuille). `carte_id` + `feuilles` restent pour
-- l'impression d'une seule carte.

alter table public.cartes_impressions alter column carte_id drop not null;
alter table public.cartes_impressions add column if not exists cartes jsonb;
alter table public.cartes_impressions drop constraint if exists cartes_impressions_contenu;
alter table public.cartes_impressions add constraint cartes_impressions_contenu check (
  carte_id is not null
  or (cartes is not null and jsonb_typeof(cartes) = 'array' and jsonb_array_length(cartes) between 1 and 100)
);
