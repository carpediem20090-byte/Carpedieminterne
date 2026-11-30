-- Carpe Diem — Gestion interne
-- Un même article peut avoir PLUSIEURS codes-barres valables en caisse (ex. le
-- code créé par le tabac « 3100… » ET le code du fabricant imprimé sur la
-- boîte). Le code principal reste `code` (celui des étiquettes) ; les autres
-- sont reconnus au scan (Panier cave, Marchés, Étiquettes).
alter table public.etiquettes_articles add column if not exists autres_codes text[] not null default '{}';

-- 30 nov. 2026 : liste caisse Bimedia « cigares » du jour — 33 cigares dont le
-- code de la liste diffère de celui de l'appli (les deux sont bons d'après le
-- patron). On ajoute le code de la liste comme second code.
with m(principal, autre) as (values
('3100000019921','8720400636464'),('8720400636549','3100000019938'),('3760098828487','3100000001537'),('3100000001544','3760098828388'),
('682621033942','3100000013691'),('3100000003159','814539011686'),('814539011648','3100000003135'),('3100000003210','609408965661'),
('3100000013677','682621915019'),('682621034178','3100000013707'),('3100000013714','682621314034'),('843182123354','3100000013844'),
('857021008252','3100000003357'),('3100000003432','7434004600769'),('3100000003517','636655226375'),('3100000003616','5404021007416'),
('7433200890080','3100000014780'),('3100000014872','810157350152'),('7425634100569','3100000015169'),('3760098828180','3100000004545'),
('7423834500035','3100000005054'),('3100000005559','879790008240'),('843182100607','3100000005962'),('3100000006044','843182123316'),
('3100000006808','814539014694'),('850007044336','3100000006914'),('7429457491477','3100000008246'),('3100000019716','8720400636563'),
('3100000009779','846261025648'),('3100000009793','846261011078'),('609408966682','3100000009908'),('8720400636587','3100000021580'),
('3760098827701','3100000001957'))
update public.etiquettes_articles e
  set autres_codes = array_append(e.autres_codes, m.autre)
  from m
  where e.code = m.principal and not (m.autre = any(e.autres_codes));
