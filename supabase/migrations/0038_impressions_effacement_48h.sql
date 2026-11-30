-- Carpe Diem — Gestion interne
-- Impressions effacées 48 h après leur arrivée (demandes + fichiers), par
-- l'Edge Function outlook-releve (toutes les 2 min). La tâche tourne désormais
-- même si aucune boîte Outlook n'est connectée.
select cron.unschedule('impressions-releve-outlook')
where exists (select 1 from cron.job where jobname = 'impressions-releve-outlook');

select cron.schedule(
  'impressions-releve-outlook',
  '*/2 * * * *',
  $cron$
  select net.http_post(
    url := 'https://esfykhlnpvtkbrvthzep.supabase.co/functions/v1/outlook-releve',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-cle-releve', (select decrypted_secret from vault.decrypted_secrets where name = 'outlook_releve_cle')
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 60000
  );
  $cron$
);
