-- Carpe Diem — Gestion interne
-- Fichiers Word (.doc, .docx, .odt, .rtf) dans les impressions : gardés tels
-- quels puis convertis en PDF par Microsoft (OneDrive de la boîte des
-- impressions, dossier privé de l'appli, fichier effacé juste après).
update storage.buckets
  set allowed_mime_types = array[
    'image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif', 'application/pdf',
    'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.oasis.opendocument.text',
    'application/rtf', 'text/rtf'
  ]
  where id = 'impressions';

-- Autorisations accordées par Microsoft à la connexion (pour savoir s'il faut
-- reconnecter la boîte afin d'avoir la conversion Word → PDF).
alter table public.outlook_connexion add column if not exists droits text;
