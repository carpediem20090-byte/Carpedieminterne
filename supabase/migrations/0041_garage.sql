-- Carpe Diem — Gestion interne
-- Garage : catalogue de la caisse (liste produits Bimedia) + stock rangé au garage.
-- Ajouté le 5 déc. 2026. N'utilise ni ne modifie aucune table existante.

-- 1. Catalogue caisse : copie de l'export « ListeDesProduits » de Bimedia.
--    Sert à reconnaître un produit scanné (nom, famille, prix). Remplacé à chaque nouvel export.
create table if not exists public.catalogue_caisse (
  code text primary key,                 -- code-barres tel que dans la caisse
  designation text not null,
  famille text,
  groupe text,
  fournisseur text,
  pv_ttc numeric(10,2),
  pa_ht numeric(10,2),
  stock_caisse integer,                  -- stock théorique de la caisse au moment de l'export
  importe_le timestamptz not null default now()
);

alter table public.catalogue_caisse enable row level security;

create policy "Catalogue lisible par l'équipe"
  on public.catalogue_caisse for select to authenticated using (true);
create policy "Catalogue : import par les patrons"
  on public.catalogue_caisse for insert to authenticated with check (public.is_patron());
create policy "Catalogue : mise à jour par les patrons"
  on public.catalogue_caisse for update to authenticated using (public.is_patron()) with check (public.is_patron());
create policy "Catalogue : suppression par les patrons"
  on public.catalogue_caisse for delete to authenticated using (public.is_patron());

-- 2. Stock du garage : une ligne par produit et par carton.
create table if not exists public.stock_garage (
  id uuid primary key default gen_random_uuid(),
  code text not null,                    -- code-barres (lien avec catalogue_caisse.code, sans contrainte :
                                         -- un produit peut ne pas être dans la liste caisse)
  designation_libre text,                -- nom tapé à la main si le produit n'est pas dans le catalogue
  carton text not null default '',       -- n° ou nom du carton / de l'étagère ('' = sans carton)
  quantite integer not null default 0 check (quantite >= 0),
  modifie_par uuid references public.profiles(id),
  modifie_le timestamptz not null default now(),
  unique (code, carton)
);

create index if not exists stock_garage_code_idx on public.stock_garage (code);

alter table public.stock_garage enable row level security;

create policy "Garage visible par l'équipe"
  on public.stock_garage for select to authenticated using (true);
create policy "Garage : ajout par l'équipe"
  on public.stock_garage for insert to authenticated with check (auth.uid() = modifie_par);
create policy "Garage : modification par l'équipe"
  on public.stock_garage for update to authenticated using (true) with check (auth.uid() = modifie_par);
create policy "Garage : suppression par l'équipe"
  on public.stock_garage for delete to authenticated using (true);
