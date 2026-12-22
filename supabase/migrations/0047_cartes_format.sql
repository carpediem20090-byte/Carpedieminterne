-- Carpe Diem — Gestion interne
-- Deux tailles de cartes (22 déc. 2026) :
--   * grand : carte 10 × 15 cm, 2 par A4 paysage ;
--   * petit : petite carte cadeau 7 × 10 cm (à glisser sur les cadeaux), 8 par A4 paysage (4 × 2).
alter table public.cartes_voeux add column if not exists format text not null default 'grand';
alter table public.cartes_voeux drop constraint if exists cartes_voeux_format_check;
alter table public.cartes_voeux add constraint cartes_voeux_format_check check (format in ('grand', 'petit'));
