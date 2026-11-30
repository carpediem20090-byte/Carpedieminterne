-- Carpe Diem — Gestion interne
-- Impressions par mail : un client qui envoie 10 mails d'affilée (un fichier
-- par mail) → une seule demande. On garde l'adresse de l'expéditeur pour
-- regrouper (même adresse, demande pas encore imprimée, moins de 6 h).
alter table public.impressions_demandes add column if not exists expediteur text;
alter table public.impressions_demandes add column if not exists nb_mails int not null default 1;

-- Demandes mail déjà reçues : adresse retrouvée dans le message (« 📧 objet · adresse »).
update public.impressions_demandes
  set expediteur = lower(substring(message from '([A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,})'))
  where source = 'mail' and expediteur is null;

create index if not exists impressions_demandes_regroupement
  on public.impressions_demandes (expediteur, statut, cree_le desc)
  where source = 'mail';
