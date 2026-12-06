-- Carpe Diem — Gestion interne
-- Inventaires par famille : valo d'avant + listing d'inventaire déposés dans l'appli,
-- analyse des écarts, suivi des lignes vérifiées, et liste des références mortes à supprimer de la caisse.
-- Ajouté le 6 déc. 2026.

create table if not exists public.inventaires (
  id uuid primary key default gen_random_uuid(),
  famille text not null,
  date_inventaire date not null default current_date,
  -- lignes fusionnées valo + listing : [{code, designation, prix_v, pa_ht, stock_valo, theorique, reel, compte}]
  lignes jsonb not null default '[]'::jsonb,
  -- totaux lus en tête de la valo d'avant (facultatifs, servent au contrôle)
  avant_articles integer, avant_refs integer, avant_pv numeric(12,2), avant_pa numeric(12,2),
  -- totaux de la valo d'après (tapés à la main)
  apres_articles integer, apres_refs integer, apres_pv numeric(12,2), apres_pa numeric(12,2),
  -- suivi ligne par ligne : { "<code>": { "etat": "ok"|"oubli"|"famille", "note": "...", "par": "Prénom" } }
  suivi jsonb not null default '{}'::jsonb,
  notes text,
  cree_par uuid references public.profiles(id),
  cree_le timestamptz not null default now(),
  modifie_le timestamptz not null default now()
);

create index if not exists inventaires_date_idx on public.inventaires (date_inventaire desc);

alter table public.inventaires enable row level security;
create policy "Inventaires visibles par l'équipe" on public.inventaires for select to authenticated using (true);
create policy "Inventaires : ajout par l'équipe" on public.inventaires for insert to authenticated with check (auth.uid() = cree_par);
create policy "Inventaires : modification par l'équipe" on public.inventaires for update to authenticated using (true) with check (true);
create policy "Inventaires : suppression par les patrons" on public.inventaires for delete to authenticated using (public.is_patron());

-- Références mortes (stock 0, plus vendues) : à supprimer de la caisse, ou bloquées par Logista.
-- Gardé d'une année sur l'autre : une référence « bloquée Logista » ne revient plus comme « à faire ».
create table if not exists public.references_mortes (
  code text primary key,
  designation text,
  famille text,
  -- a_trier : à zéro mais encore actif dans la liste produits de la caisse (peut-être juste en rupture)
  -- a_supprimer : à zéro et absent de la liste produits → vieille référence
  statut text not null default 'a_trier' check (statut in ('a_trier', 'a_supprimer', 'supprimee', 'bloquee_logista', 'a_garder')),
  maj_par uuid references public.profiles(id),
  maj_le timestamptz not null default now()
);

alter table public.references_mortes enable row level security;
create policy "Références mortes visibles par l'équipe" on public.references_mortes for select to authenticated using (true);
create policy "Références mortes : ajout par l'équipe" on public.references_mortes for insert to authenticated with check (auth.uid() = maj_par);
create policy "Références mortes : modification par l'équipe" on public.references_mortes for update to authenticated using (true) with check (auth.uid() = maj_par);
create policy "Références mortes : suppression par les patrons" on public.references_mortes for delete to authenticated using (public.is_patron());
