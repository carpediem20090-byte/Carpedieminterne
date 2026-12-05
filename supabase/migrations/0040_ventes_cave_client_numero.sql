-- N° client (appli cigares) gardé avec chaque vente cave, affiché dans l'historique.
-- Les 16 ventes déjà liées à un client ont été complétées depuis shop_visits (appli cigares) le 05/12/2026.
alter table public.ventes_cave add column if not exists client_numero integer;
