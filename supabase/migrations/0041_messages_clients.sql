-- Messages des clients (appli cigares, page « Écrire à l'équipe ») reçus dans l'appli interne.
-- La conversation reste dans l'appli cigares ; ici on garde une ligne par message reçu,
-- pour la notification push et la pastille « non lu ». L'appli cigares appelle
-- recevoir_message_client() avec une clé partagée (coffre Supabase, des deux côtés).
create table if not exists public.messages_clients (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null,
  client_nom text,
  numero integer,
  apercu text,
  recu_le timestamptz not null default now(),
  lu_le timestamptz,
  lu_par uuid references public.profiles(id) on delete set null
);
create index if not exists messages_clients_conv_idx on public.messages_clients (conversation_id, recu_le desc);
alter table public.messages_clients enable row level security;
drop policy if exists messages_clients_equipe_lecture on public.messages_clients;
create policy messages_clients_equipe_lecture on public.messages_clients for select to authenticated
  using (exists (select 1 from public.profiles p where p.id = auth.uid()));
drop policy if exists messages_clients_equipe_lu on public.messages_clients;
create policy messages_clients_equipe_lu on public.messages_clients for update to authenticated
  using (exists (select 1 from public.profiles p where p.id = auth.uid()))
  with check (exists (select 1 from public.profiles p where p.id = auth.uid()));

-- Clé partagée avec l'appli cigares (valeur dans le coffre, jamais dans le code)
select vault.create_secret('__CLE__', 'messages_clients_cle', 'Clé appli cigares → messages clients')
where not exists (select 1 from vault.secrets where name = 'messages_clients_cle');

create or replace function public.recevoir_message_client(_cle text, _conversation uuid, _nom text, _numero integer, _apercu text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if _cle is null or _cle <> (select decrypted_secret from vault.decrypted_secrets where name = 'messages_clients_cle') then
    raise exception 'clé invalide';
  end if;
  insert into public.messages_clients (conversation_id, client_nom, numero, apercu)
  values (_conversation, left(_nom, 120), _numero, left(_apercu, 200));
end;
$$;
revoke all on function public.recevoir_message_client(text, uuid, text, integer, text) from public;
grant execute on function public.recevoir_message_client(text, uuid, text, integer, text) to anon, authenticated;

drop trigger if exists notifier_push_messages_clients on public.messages_clients;
create trigger notifier_push_messages_clients after insert on public.messages_clients
  for each row execute function public.notifier_push_trigger();
