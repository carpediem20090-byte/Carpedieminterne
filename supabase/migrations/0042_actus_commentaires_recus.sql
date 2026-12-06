-- Commentaires des clients sous le fil d'actus (appli cigares) → alerte + notification à l'équipe.
-- L'appli cigares appelle recevoir_commentaire_actu() avec la même clé partagée que les messages (coffre).
create table if not exists public.actus_commentaires_recus (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null,
  post_titre text,
  client_nom text,
  numero integer,
  apercu text,
  recu_le timestamptz not null default now(),
  lu_le timestamptz
);
alter table public.actus_commentaires_recus enable row level security;
create policy actus_comm_equipe_lecture on public.actus_commentaires_recus for select to authenticated
  using (exists (select 1 from public.profiles p where p.id = auth.uid()));
create policy actus_comm_equipe_lu on public.actus_commentaires_recus for update to authenticated
  using (exists (select 1 from public.profiles p where p.id = auth.uid()))
  with check (exists (select 1 from public.profiles p where p.id = auth.uid()));

create or replace function public.recevoir_commentaire_actu(_cle text, _post uuid, _post_titre text, _nom text, _numero integer, _apercu text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if _cle is null or _cle <> (select decrypted_secret from vault.decrypted_secrets where name = 'messages_clients_cle') then
    raise exception 'clé invalide';
  end if;
  insert into public.actus_commentaires_recus (post_id, post_titre, client_nom, numero, apercu)
  values (_post, left(_post_titre, 120), left(_nom, 120), _numero, left(_apercu, 200));
end;
$$;
revoke all on function public.recevoir_commentaire_actu(text, uuid, text, text, integer, text) from public;
grant execute on function public.recevoir_commentaire_actu(text, uuid, text, text, integer, text) to anon, authenticated;

drop trigger if exists notifier_push_actus_commentaires on public.actus_commentaires_recus;
create trigger notifier_push_actus_commentaires after insert on public.actus_commentaires_recus
  for each row execute function public.notifier_push_trigger();
