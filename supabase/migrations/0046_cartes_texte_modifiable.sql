-- Carpe Diem — Gestion interne
-- Texte des cartes modifiable après coup (12 déc. 2026) :
--   * fond_chemin : l'image d'origine sans texte (illustration IA ou image importée) ;
--   * reglages : texte, police, taille, couleur, position… utilisés pour redessiner la carte.
-- `chemin` reste l'image finale (avec texte), celle qui est imprimée.
alter table public.cartes_voeux add column if not exists fond_chemin text;
alter table public.cartes_voeux add column if not exists reglages jsonb;
