-- Carpe Diem — Gestion interne
-- Impression d'un document quelconque (PDF ou image, ex. un bon cadeau) sur le carton
-- du plateau auxiliaire, par le même poste d'impression que les cartes (29 déc. 2026).
--   * document_chemins : pages déjà préparées en JPEG A4 paysage (bucket « cartes-voeux », dossier documents/) ;
--   * document_nom : nom du fichier d'origine, pour la file d'impression.
-- Le poste supprime les images une fois imprimées.
alter table public.cartes_impressions add column if not exists document_chemins jsonb;
alter table public.cartes_impressions add column if not exists document_nom text;
alter table public.cartes_impressions drop constraint if exists cartes_impressions_contenu;
alter table public.cartes_impressions add constraint cartes_impressions_contenu check (
  carte_id is not null
  or (cartes is not null and jsonb_typeof(cartes) = 'array' and jsonb_array_length(cartes) between 1 and 100)
  or (document_chemins is not null and jsonb_typeof(document_chemins) = 'array' and jsonb_array_length(document_chemins) between 1 and 30)
);
