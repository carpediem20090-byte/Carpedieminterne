# Carpe Diem — Gestion interne : état du projet

> Fiche à lire en premier dans toute nouvelle conversation avec Claude.
> Elle est mise à jour à chaque séance de travail.
> Dernière mise à jour : 29 décembre 2026.

## Où sont les choses

| Quoi | Où |
|---|---|
| Site en ligne (production) | https://carpedieminterne.vercel.app — déployé automatiquement par Vercel depuis la branche `main` |
| Code | GitHub `carpediem20090-byte/Carpedieminterne` (⚠️ dépôt **public** : à passer en privé) |
| Base de données + comptes | Supabase, projet « carpediem20090-byte's Project » (`esfykhlnpvtkbrvthzep`, région eu-west-1) |
| Variables Vercel | `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `VITE_VAPID_PUBLIC_KEY` |
| Notifications push | Edge Function `notifier-push` (+ webhook base de données) |

Ne pas confondre avec :
- **l'appli clients cigares** (« Carpe Diem Cigars », dépôt `cigar-diary`, autre projet Supabase « Carpe-diem ») ;
- les projets bridge (comptes séparés, ne jamais mélanger).

## Technique

- React 18 + TypeScript + Vite + Tailwind (couleurs : havane `#123A6B`, laiton `#B8892E`, corail `#C1503A`, crème `#F1E6CD`, encre `#23180D`).
- Mobile d'abord. **Menu simplifié le 30 nov. 2026 (demande du patron)** : barre du bas = Accueil · 🛒 Cave · 🖨️ Impressions (pastille rouge = nb à imprimer) · 🏷️ Étiquettes · Plus (5 onglets, le maximum) ; l'accueil n'affiche que 3 grandes tuiles (Panier cave, Impressions clients, Étiquettes prix) + « Tous les autres outils ». Tout le reste (Relève, Colis, Planning, Marchés, Étiquettes, Commandes…) est dans **Plus**. Réglage dans `src/lib/menu.ts` : listes `ACCUEIL` et `BARRE` (5 onglets max) — pour remettre un outil en avant quand l'équipe s'en sert, ajouter son adresse.
- Supabase : authentification par e-mail + mot de passe, un compte par personne.
- Rôles dans `profiles.role` : `patron` (accès complet) / `employe` (accès restreint). Fonction SQL `is_patron()`.
- Migrations dans `supabase/migrations/` (numérotées, à appliquer dans l'ordre).

## Rubriques

Relève · Colis clients (point relais : Mondial Relay, Chronopost, La Poste, DHL, GLS, UPS) · Commandes fournisseurs · Factures (patrons) · Stock & rangement · Carnet téléphonique · Demandes clients · Avoirs & échanges · Fournisseurs / marques · Planning (absences, heures) · Produits à booster · Actus · Équipe (patrons) · **Étiquettes prix** (nouveau).

## Étiquettes prix (ajouté le 2 nov. 2026)

- Page `/etiquettes` (menu « Plus » → « 🏷️ Étiquettes prix »). Code : `src/pages/Etiquettes.tsx` + moteur de dessin `src/lib/etiquettes/dessin.ts`.
- Table `etiquettes_articles` (migration 0027) : code-barres unique (EAN-13 / UPC-A), n°, rayon, marque, modèle, prix, et pour les cigares origine, temps, force sur 5 niveaux depuis la migration 0029 (1 léger · 2 léger à moyen · 3 moyen · 4 moyen à corsé · 5 corsé, comme le classement Habanos), source de la force, composition [cape, sous-cape, tripe] ; pour les autres rayons 3 lignes d'info libres.
- Droits : toute l'équipe lit / crée / modifie ; **seuls les patrons suppriment**.
- 612 cigares importés (migration 0028), préparés avec Claude à partir des listes de stock, du Cigaroscope 2026 et du classement officiel Habanos.
- Deux modèles d'étiquette 50 × 40 mm : **cigare** (rayon « Cigares ») et **article** (tous les autres rayons). PDF A4 (28 par page) ou rouleau 50 × 40.
- Polices Poppins et logo dans `public/etiquettes/`.
- **Rayon « Enfants »** (7 nov.) : modèle coloré, 8 couleurs vives (une par article, jamais deux identiques à la suite sur le PDF), logo + prix en bulle, carte blanche, code-barres sur fond blanc. Déjà saisis : 13 Squishy Voom, 6 jeux Legami.
- Option « Articles (hors cigares) : Classique / 🎨 Coloré » dans la barre d'impression (11 nov.) : applique le modèle coloré à tous les articles non-cigares cochés. Choix mémorisé sur l'appareil ; par défaut Classique. Les cigares gardent toujours leur modèle.
- Composition partielle possible (ex. cape seule) : affichée « Cape : … », l'article reste dans « Incomplets ».
- Le PDF attend le chargement des polices avant de mesurer les textes (sinon les noms débordaient) ; en cas d'échec il affiche l'erreur précise et se rabat sur une police standard.
- Cigare ajouté le 8 nov. : N° 312 Cumpay Volcán Maduro (absent des listes d'origine). D'autres cigares de la cave manquent peut-être : comparer avec un export caisse.

### Pont avec l'appli cigares (« la cave »)

- Fichier `src/lib/etiquettes/cave.ts`. Lecture seule de la fonction `label_info(codes)` de l'appli cigares (projet Supabase `ralnsnfdtkmqtvfubzml`, clé publique), lien par **code-barres**.
- Bouton « Compléter depuis l'appli cigares » (en masse) et « Remplir les cases vides » dans la fiche d'un article.
- Ne touche jamais au n°, au prix, à la marque ni au modèle. Cases vides cochées d'office ; différences décochées, sauf la force des cubains (classement Habanos dans l'appli cigares).
- Le temps de l'étiquette (estimation) n'est jamais contesté, seulement rempli s'il est vide.

### Règles à respecter pour les étiquettes

- **Ne rien mettre quand l'info n'est pas sûre** (règle du patron).
- Temps de fumage = toujours une **estimation** d'après le format, affichée « ≈ 45 min ».
- Sources de force (`force_source`) : `guide` (Cigaroscope, même cigare même format), `habanos` (classement officiel par marque/ligne), `web` (avis majoritaire de vendeurs, moins sûr), `gamme` (étendu depuis un autre format de la même gamme, moins sûr), `perso` (saisi dans l'appli), `cave` (repris de l'appli cigares).
- N° 121 (Oliva World Cup) et N° 133 (La Flor Dominicana Reserva Toro) : code-barres lu sur photo floue → `a_verifier = true`, à scanner en caisse.

- **Scan pour imprimer (26 nov. 2026)** : bouton « 📷 Scanner les articles à étiqueter » (même scanner que le Panier cave, réglage du nombre d'étiquettes sans sortir, saisie n°/nom). Chaque scan coche l'article (+1 étiquette s'il l'est déjà). À la fermeture, filtre « Cochés ». Douchette sur ordinateur : biper dans le champ de recherche (code + Entrée) coche l'article. Codes inconnus listés avec bouton « Créer la fiche » (code prérempli).

## Cartes de vœux (12 déc. 2026)

- Demande du patron : il envoie des images faites avec ChatGPT (une image = une carte, proportions 10 × 15) ; l'équipe choisit une carte et appuie sur **Imprimer** → ça sort sur le cartonné 300 g du **plateau auxiliaire** de la Sharp.
- Page `/cartes-voeux` (tuile sur l'accueil + menu Plus). Code : `src/pages/CartesVoeux.tsx`, dessin `src/lib/cartesVoeux.ts`. Galerie (table `cartes_voeux`, bucket privé `cartes-voeux`, migration 0043), « + Ajouter » (plusieurs images d'un coup), fiche : aperçu, nombre de feuilles, Imprimer, renommer, supprimer (auteur ou patron).
- Mise en page : **A4 paysage**, 2 cartes **debout 10 × 15** côte à côte, **1 cm d'écart**, centrées (marges ≈ 4,9 cm gauche/droite, 3 cm haut/bas), petits traits de coupe. Image en mode « remplir » (rognée si pas exactement 2:3), tournée si elle est couchée. JPEG 300 dpi (3508 × 2480).
- **Imprimer** = une ligne dans `cartes_impressions` (attente → en_cours → imprimee / erreur / annulee, temps réel activé). Le **PC du tabac (Windows, allumé pendant l'ouverture)** garde ouverte la page `/poste-impression` dans Chrome : elle prend les demandes et imprime sur l'imprimante Windows **« Sharp Cartes »** (2e file de la même Sharp, préférences = plateau auxiliaire + papier épais). Raccourci Chrome avec `--kiosk-printing` pour imprimer sans fenêtre. Pas de programme installé.
- Pourquoi : depuis un téléphone (Android), impossible de choisir le plateau auxiliaire de la Sharp.
- Plan B dans la fiche (PC éteint) : enregistrer la feuille JPG + ouvrir `http://192.168.1.13/submit_print.html` ; cocher « Fichier temp. » (une épreuve sort du bac normal, le fichier reste dans la Sharp) puis sur l'écran de la Sharp : Archivage de documents → Dossier de fichiers temporaires → Papier → Plateau aux. → Imprimer (testé OK le 12 déc.). Le PDF n'y passe pas sans kit PostScript, le JPG oui.
- **Dossiers** (12 déc. soir, migration 0044, table `cartes_dossiers`, `cartes_voeux.dossier_id`) : l'écran d'accueil de la rubrique montre les dossiers (Décès, Anniversaire, Baptême, Naissance, Communion, Mariage, Fêtes de fin d'année, Remerciements, + « Nouveau dossier »), puis les cartes du dossier. « + Ajouter » dans un dossier y range les images. Changement de dossier dans la fiche d'une carte. Supprimer un dossier garde ses cartes (« Sans dossier »).
- **Sélection de plusieurs cartes** (migration 0045 : `cartes_impressions.cartes` jsonb, `carte_id` facultatif) : dans un dossier, « ☑️ Sélectionner plusieurs cartes », toucher les cartes (2 par défaut chacune, ✓ n sur la vignette), la sélection est gardée en changeant de dossier ; barre « Imprimer → » puis panier (− / + par modèle, nb impair = une place vide). Le poste place les cartes 2 par feuille dans l'ordre (A A A B → [A A] [A B]). Le poste se recharge tout seul toutes les 6 h pour prendre les nouvelles versions.
- **Création avec l'IA** (12 déc. soir) : bouton « ✨ Créer une carte avec l'IA » dans un dossier (`src/components/GenerateurCarte.tsx`). Occasion (préremplie d'après le nom du dossier) + style + idée → fonction Supabase **`generer-carte`** (`supabase/functions/generer-carte`, JWT + fiche `profiles` obligatoires) → **Cloudflare Workers AI, modèle `@cf/black-forest-labs/flux-2-klein-9b`**, 1280 × 1920 (2:3), illustration demandée **sans texte**. Le texte (« Sincères condoléances »…) et la signature « By Carpe Diem » sont écrits par l'appli en police **Great Vibes** (`@fontsource/great-vibes`), haut/bas, encre/blanc/doré, voile léger derrière. « Garder » → JPEG 1280 × 1920 rangé dans le dossier. Secrets Supabase : `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_API_TOKEN` (jeton « Workers AI »). Offre gratuite Cloudflare : 10 000 neurones/jour. Le 12 déc., avec klein-9b en 1280 × 1920 (≈ 1 600 neurones l'image), limite atteinte après 5-6 images → **klein-4b par défaut** (≈ 310 neurones, une trentaine d'images/jour) et case « Qualité supérieure » = klein-9b. Au-delà : offre Workers Paid (5 $/mois + 0,011 $ / 1 000 neurones).
- **Variété des images IA** (12 déc. soir) : chaque occasion a 8 à 15 sujets différents (ex. Naissance : lune et étoiles, cigogne, petits pieds, faon, baleine, renard… le nounours n'est plus qu'un sujet parmi d'autres), tirés au hasard et affichés (« Sujet : … 🎲 Autre »), + palette, cadrage et lumière au hasard. Style « 🎲 Surprise » par défaut (10 styles : photo, aquarelle, doré, peinture, pastel, papier découpé, gravure, illustration douce, minimaliste, art déco). « Votre idée à la place » remplace le sujet tiré.
- **Éditeur de texte** (12 déc. soir, `src/components/EditeurTexteCarte.tsx`, migration 0046 : `cartes_voeux.fond_chemin` = image sans texte, `reglages` jsonb) : texte multi-lignes, 4 écritures (Calligraphie Great Vibes, Manuscrite Dancing Script, Classique Playfair italique, Moderne Montserrat 300), taille (curseur), couleur (7 rapides + choix libre), position au doigt sur l'aperçu (aimant au centre, raccourcis haut/milieu/bas), signature « By Carpe Diem » au-dessus / en dessous / sans, voile de lisibilité réglable, ombre. Utilisé à la création IA et via « ✏️ Modifier le texte » dans la fiche d'une carte (aussi pour les images importées : l'image d'origine devient le fond). Les cartes IA créées avant cet éditeur n'ont pas de fond sans texte.
- **Signature indépendante** (17 déc.) : « By Carpe Diem » est un élément à part (`sigVisible`, `sigX`, `sigY`, `sigTaille`, `sigCouleur` dans `reglages`), déplaçable au doigt comme le texte (on attrape l'élément le plus proche ; boutons « Texte / By Carpe Diem » pour les raccourcis haut/milieu/bas), avec sa taille, sa couleur (ou « comme le texte ») et des boutons « Juste au-dessus / en dessous du texte ». Les anciennes cartes (`signature: dessus/dessous/aucune`) sont converties à la volée par `normaliser()` sans changer leur rendu.
- **Aperçu collant** (17 déc.) : dans l'éditeur de texte, l'aperçu (38 % de la hauteur d'écran) + les boutons Texte / By Carpe Diem restent collés en haut de la fenêtre (`sticky -top-4`, à cause du `p-4` de la fenêtre) pendant qu'on descend dans les réglages.
- **Petites cartes de pub pour les cadeaux** (22 déc., migration 0047 : `cartes_voeux.format` = `grand` | `petit`) : ce sont des cartes **publicitaires** glissées sur les paquets cadeaux, d'après les planches Canva du tabac (A4 paysage, 4 × 2 cartes ≈ 7 × 10 cm). Carte dessinée **couchée (10 × 7, image 1600 × 1120)** puis tournée dans son emplacement 70 × 100 mm de la feuille (8 par feuille, 3 mm d'écart, sans traits de coupe, marges ≈ 4 mm). Contenu type (`src/components/EditeurPubCarte.tsx`, réglages `type: 'pub'` dans `reglages`) : « TABAC • PRESSE • CONCEPT STORE » / **Carpe Diem** (Great Vibes) / accroche (« Vous souhaite de », « Vous remercie »…, Dancing Script) / **message en grand** couleur d'accent (« Belles Fêtes », « Joyeux Anniversaire »…) / complément (« de fin d'année ! ») / 📍 **27 boulevard Dominique Paoli** (Playfair). Textes proposés par occasion (`TEXTES_PUB`), tout modifiable, bloc placé au doigt (défaut : à gauche, l'IA laisse la place et met les décors sur le côté opposé). Dans un dossier : bascule « Grandes cartes 10 × 15 / Petites cartes pub (cadeaux) » ; générateur : choix de la taille ; fiche : changement de taille, PDF. Panier : `enFeuilles()` range 2 grandes ou 8 petites par feuille, tailles sur feuilles séparées ; « 📄 Télécharger en PDF ». Le poste d'impression gère les deux tailles (F5 après la mise à jour).
- **Document sur carton** (29 déc., migration 0048 : `cartes_impressions.document_chemins` jsonb + `document_nom`) : bouton « 🖨️ Imprimer un document sur carton » à l'accueil de la rubrique Cartes. Un PDF (30 pages max, rendu pdf.js) ou une image est préparé sur le téléphone en JPEG A4 paysage 3508 × 2480 (`src/lib/documentCarton.ts` ; une page debout est tournée d'un quart de tour, la page entière est gardée sans recadrage), envoyé dans `cartes-voeux/documents/`, puis imprimé tel quel par le poste du PC (× exemplaires) sur le plateau auxiliaire ; le poste supprime les images après impression. Premier usage : un bon cadeau A4 paysage (« lucas.pdf »).
- **Thèmes du générateur** (31 déc.) : rangée « Thème » au-dessus du sujet — Classique (sujets de l'occasion), 📅 Selon la saison (un des thèmes du mois, tiré au hasard), 23 thèmes (Début d'année, Hiver cosy, Saint-Valentin, Printemps, Pâques, Fête des mères/pères, Été, Corse & Méditerranée, Automne, Halloween, Noël, Festif, Chic & doré, Cigare & lounge, Presse & rétro, Café, Nature, Bord de mer, Rétro 50-70, Moderne graphique, Nuit étoilée, Enfants), chacun avec ses sujets, et ✍️ Mon thème (texte libre envoyé à l'IA). L'occasion garde le texte (Merci, Anniversaire…). Sujets de « Merci » enrichis.
- **Sous-dossiers** (31 déc., migration 0049 : `cartes_dossiers.parent_id`, un seul niveau, nom unique par parent) : dans un dossier, pastilles des sous-dossiers (ex. Anniversaire › Enfant / Adulte) + « + Sous-dossier » ; retour « ← Anniversaire » ; l'accueil ne montre que les dossiers principaux, avec le total des cartes de la famille ; supprimer un dossier supprime ses sous-dossiers (les cartes vont dans « Sans dossier ») ; la fiche propose les sous-dossiers en retrait. Le générateur devine l'occasion avec « parent + sous-dossier » et part sur le thème Enfants si le nom contient « enfant ».
- Imprimante : **Sharp BP-55C26**, IP `192.168.1.13`.
- **Installé et testé OK le 12 déc. 2026 au soir** sur le PC du patron (Windows 11, Acer) : imprimante Windows « Sharp Cartes » = copie de la Sharp (port existant `sca11adc.home`, même pilote « SHARP BP-55C26 PCL6 »), plateau auxiliaire + épais réglés aussi dans Propriétés → Avancé → Paramètres par défaut. Raccourci bureau « Carte de Voeux » : `chrome.exe --user-data-dir="C:\PosteCartes" --kiosk-printing https://carpedieminterne.vercel.app/poste-impression` (Chrome séparé, celui du patron n'est pas touché), copié dans `shell:startup`. La fenêtre est rangée sur le **Bureau 2** (Windows + Tab) pour ne pas apparaître dans la barre des tâches du patron ; après un redémarrage du PC, elle revient sur le Bureau 1 et il faut l'y remettre. En mode kiosque, Chrome imprime sur la dernière imprimante réellement utilisée dans ce profil : si un jour ça sort du bac normal, enlever `--kiosk-printing`, imprimer une fois en choisissant Sharp Cartes, le remettre.

## Panier cave (16 nov. 2026, en production)

- Page `/panier` (menu « Plus » → « 🛒 Panier cave »). Code : `src/pages/PanierCave.tsx`. Onglets **Panier** et **Historique**.
- Scan à l'appareil photo : détecteur intégré du téléphone (`BarcodeDetector`, Android) sinon `@zxing/browser` (iPhone) ; caméra HD, mise au point continue, bouton lampe si dispo. EAN-13 / UPC-A / EAN-8 ; chaque lecture ajoute 1 article. Recherche manuelle par n° / marque / modèle en secours.
- Articles et prix lus dans `etiquettes_articles` (lecture seule). Plusieurs paniers en parallèle (un par client), paniers **en cours** gardés sur le téléphone (localStorage `cd_paniers_cave`).
- « Passer en caisse » : un code-barres à la fois, dessiné sur canvas **au pixel près** (lecture douchette fiable), avec la quantité. Ou **QR code unique** : tous les codes séparés par un retour chariot (`\r`), chaque article répété selon sa quantité ; la douchette Bimedia les « tape » à la suite → **testé OK le 16 nov.** Nombre d’articles par QR réglable (Auto / 10 / 20 / 30 / Tout, mémorisé sur le téléphone). **Auto par défaut** (depuis le 16 nov. soir, après un échec sur iPhone avec « Tout ») : autant d’articles que possible tant que chaque case du QR fait au moins 5 px CSS à l’écran (≈ 29 articles sur un écran de 375 px, ≈ 39 sur 412 px, ≈ 42 sur 430 px). « Tout » plafonné à 150 articles.
- iPhone : QR toujours illisible le 16 nov. au soir même en Auto. Correctif tenté (« affichage v4 ») : taille des cases en multiple de la densité d’écran (`tailleCase`) pour que Safari n’agrandisse/lisse pas l’image. Petit texte « affichage v4 · densité X » sous le QR pour vérifier la version. À confirmer.
- Anciennes étiquettes du magasin (même numéro, autre type de code-barres) non lues au scan téléphone → le scan accepte maintenant aussi UPC-E, Code 128, Code 39, Code 93, ITF, Codabar ; recherche de l’article tolérante (UPC-E converti en UPC-A, zéros de tête ignorés). Le message « Code inconnu » affiche le format lu entre crochets pour diagnostiquer.
- Dans le scanner (17 nov.) : après chaque lecture, un panneau en bas montre le cigare scanné avec − / champ / + et des raccourcis 1 · 2 · 3 · 5 · 10 · 25 ; on règle la quantité puis on scanne le suivant sans quitter la caméra. Le bouton « Terminé » affiche le nombre d’articles et le total.
- (25 nov.) Saisie manuelle **dans le scanner** : champ « Le scan ne passe pas ? Tapez le n° ou le nom » en bas de la caméra (4 résultats, n° exacts d'abord, Entrée si un seul résultat) ; même chose dans le scanner des Marchés. Fonction commune `chercherProduits` (sans doublons).
- (25 nov.) Fin de passage en caisse : dès que « Terminé » est validé (codes ou QR), la vente part dans l'historique, **le panier est supprimé** et on revient sur un panier vide pour le client suivant, avec un bandeau « ✅ Vente enregistrée · Un problème ? Voir l'historique ». Si l'enregistrement échoue : écran d'erreur avec Réessayer / Vider sans enregistrer / Garder le panier.
- **Bug corrigé le 2 déc. 2026 (grave)** : les 24 articles dont le code caisse a **12 chiffres** (UPC, ex. Oliva G Robusto `814539011624`) partaient dans le QR avec un 0 devant (clé interne `norm()` = `0814539011624`), code inconnu de Bimedia → la caisse **ignorait l'article sans rien dire** (vente du 2 déc. : 4 Oliva perdus, seul l'Heritage 0 passé). Désormais QR, historique et relais envoient `codeCaisse()` = le code exact de la fiche (liste Bimedia). L'écran QR liste aussi chaque ligne (qté × article × prix) pour contrôler la caisse avant d'encaisser. Côté appli cigares, `shop_unlock` / `shop_record_visit` ignorent les zéros de tête. Vente du 2 déc. corrigée dans `ventes_cave` et la fiche du client.
- **Écran QR refait le 3 déc. 2026** (marché d'Appieto : 441 articles, « Tout » illisible, et en Auto les boutons du bas étaient poussés hors de l'écran par la liste → bloqué sur le QR 1) : boutons toujours visibles en bas (« Bipé ✓ · QR suivant → » / « Terminé »), une case par QR en haut (vert = bipé, bleu = à l'écran, touchable), la liste ne montre que le contenu du QR affiché, option « Tout » supprimée (Auto, 10, 20, 30), **avancement gardé sur le téléphone** (`cd_qr_suivi_<empreinte>`) pour reprendre au bon QR si l'écran se ferme. Testé : 400 articles = 13 QR de 33 sur un écran de 390 px, QR relu par jsQR.
- Quantité modifiable au clavier dans le panier (champ numérique, 0 = retirer après confirmation), en plus des boutons − / +.
- **Historique** (migration 0030, table `ventes_cave`) : chaque vente terminée est enregistrée (vendeur = compte connecté, client, détail des lignes figé, nb articles, total, mode codes/qr). Employé : voit ses ventes ; patrons : tout, totaux par vendeur, suppression. Filtres aujourd'hui / 7 jours / mois / tout.
- Idée possible : demander à Bimedia un ticket en attente par API (sans scan en caisse).

## Collection client (17 nov. 2026, branche `collection-client`)

- Dans le Panier cave : bouton « 👤 Client (collection) » → scanner la carte client (QR `CDCLIENT:XXXXXXXX` affiché dans l'appli cigares, page « Ma carte ») ou chercher par nom / téléphone / e-mail. Le panier prend le nom du client.
- Vente terminée → les cigares du panier allument leurs cartes dans la collection du client (appli cigares, table `shop_unlocks`), sans prix ni quantité. Message sur l'écran de fin.
- (30 nov.) Chaque vente au nom d'un client envoie aussi le passage en caisse (id de la vente `ventes_cave`, lignes, total, nb articles) : historique des visites du client dans l'admin de l'appli cigares (table `shop_visits`, relais v2).
- Passe par le relais `collection-relais` (fonction Supabase de l'appli cigares) : il vérifie le jeton de l'appli interne (compte avec fiche `profiles`), puis agit avec la clé serveur. Aucune clé secrète dans ce dépôt. Code : `src/lib/collectionClients.ts`, `src/components/ChoixClientCollection.tsx`.

## Clients (1er déc. 2026, en production)

- Demande du patron : **une seule appli pour l'équipe** (l'interne) ; l'appli cigares ne sert plus qu'aux clients (carnet, cave, collection, carte). Le fichier clients reste dans l'appli cigares (comptes clients) et l'interne y accède par le relais `collection-relais` **v3** (réservé aux comptes de l'équipe, clé serveur côté cigares).
- Page `/clients` (`src/pages/Clients.tsx`, tuile sur l'accueil) : **retrouver un client sans lui demander son nom** — 📷 scanner sa carte (QR `CDCLIENT:` de l'appli ou de la carte papier), **n° client court** (1001, 1002… colonne `profiles.numero_client` dans l'appli cigares, affiché en grand sur « Ma carte »), **4 derniers chiffres du téléphone** (ou le n° entier, +33 compris), nom ; sans rien taper : « Vus récemment en caisse ».
- (2 déc.) Choix du client (Panier cave + page Clients) : 2 gros boutons **📷 Flasher son QR** (il a l'appli) / **＋ Créer son compte** (pas d'appli, **pas de mot de passe** affiché) + champ numérique « son code (4 chiffres) ou les 4 derniers chiffres de son téléphone ». Création : prénom, nom, **téléphone obligatoire** ; si ce téléphone existe déjà → « c'est lui » (pas de doublon) ; écran final = son **code client** en très gros à lui redonner à chaque passage.
- (1er déc.) Carte papier mise en pause (constante `CARTE_PAPIER = false` dans `src/components/NouveauClient.tsx`) : priorité à l'appli cigares.
- Fiche : n° en gros, téléphone, appli oui/non, nb visites + total dépensé ; « Ce qu'il aime » (force moyenne, pays, marque d'après ses achats) ; « 💡 À lui proposer » (fiches étiquettes rayon Cigares : même pays ou même marque, force ±1, jamais acheté) ; « Ses visites » (date, heure, montant, lignes) ; « Ses cigares » ; boutons 🛒 Faire son panier (ouvre le Panier cave avec un panier déjà à son nom, via `location.state.client`), 🪪 Sa carte (PDF A4 : 2 cartes 85,6 × 54 mm à découper, logo + nom + n° + QR, `src/lib/clients/carte.ts`), ✏️ modifier nom/téléphone, 🔑 nouveau mot de passe appli.
- **Client créé par l'équipe** (clientèle âgée sans appli) : « ＋ Nouveau client » (page Clients ou choix du client dans le Panier cave, `src/components/NouveauClient.tsx`) → vrai compte dans l'appli cigares (identifiant prenom.nom, mot de passe 6 chiffres affiché, `cree_par_equipe`), n° client tout de suite, carte à imprimer.
- Côté appli cigares : fonctions `shop_find_client` (n° / carte / nom sans accents / téléphone / e-mail, admins exclus), `shop_recent_clients`, `shop_client_file`, `shop_update_client` (service_role seulement) ; migration `20261201_fichier_clients_interne.sql` dans le dépôt La-Cave-du-Carpe-Diem.

## Marchés (24 nov. 2026, en production)

- Pour la patronne qui vend sur des marchés (souvent plusieurs jours). Page `/marche` (menu « Plus » → « 🧺 Marchés »). Code : `src/pages/Marche.tsx` (réutilise scanner, quantité, QR du Panier cave, exportés depuis `PanierCave.tsx`).
- Migration 0031 : table `marches` (nom, créé par, passé en caisse le / par) ; `ventes_cave` gagne `marche_id` et `paiement` (especes / cb / autre), mode `marche`. Toute l'équipe voit les ventes d'un marché ; le vendeur (ou un patron) peut annuler une vente tant que le marché n'est pas passé en caisse.
- Sur place : « Nouvelle vente » → scan (quantité réglable dans le scanner) ou recherche → « Encaisser » : total en grand, choix Espèces / CB / Autre, calcul de la monnaie à rendre → vente enregistrée.
- Sans réseau : la vente est gardée sur le téléphone (`cd_marche_attente`) et envoyée dès que ça capte (toutes les 30 s et au retour du réseau) ; les articles sont copiés sur le téléphone (`cd_produits_cache`). Limite : l'appli doit déjà être ouverte (pas de mode hors ligne complet ; créer le marché demande du réseau).
- Écran du marché : total, puis **jour par jour** (nb ventes, articles, total, espèces / CB), détail des ventes.
- **Fond de caisse** (migration 0032 : `marches.fond_caisse`, `comptage`, `comptage_le`) : demandé à la création du marché, modifiable. Carte « 💶 Caisse espèces » : fond + ventes en espèces = espèces attendues ; ventes CB à part ; bouton « Compter la caisse » → écart (juste / en trop / il manque). Paiement « Espèces » présélectionné à l'encaissement.
- **Bouton « 🎄 Santon »** (25 nov.) dans « Nouvelle vente » : on touche la couleur de la pastille → ajouté au prix de la fiche caisse de cette couleur (demande du patron : prix = liste caisse, pas de saisie manuelle ; le champ `LigneMarche.prix` reste prévu pour un prix libre mais n'est plus utilisé). Couleurs (patron) : S vert · SP bleu foncé · AA bleu (entre foncé et clair) · M bleu clair · DSP noir · A blanc · D jaune · O orange · SSP rouge · DD marron ; codes = fiches caisse 3100000000066 / 097 / 8895 / 134 / 127 / 073 / 103 / 158 / 080 / 110 (noms mis à jour dans `etiquettes_articles`, ex. « Santon S · vert »). Prix actuels de la liste : S 14,50 · SP 22,40 · AA 9,90 · M 15,50 · DSP 40,20 · A 7,90 · D 27,50 · O 10,90 · SSP 16,90 · DD 52,20.
- **Santon à prix libre** (25 nov.) : dans le même panneau, « ✏️ Santon à prix libre » → prix tapé → ligne code `SANTON-LIBRE` avec prix (pas de fiche caisse). Au passage en caisse, ces santons sont **exclus des QR** et listés à part (« à taper à la main en caisse, famille Santon », regroupés par prix). Piste à confirmer avec Bimedia : codes-barres EAN-13 à prix intégré (préfixe 2, comme les balances) pour que le QR envoie directement « Santon + prix » dans la famille Santon.
- **Bouton « 🎁 Cadeau »** (27 nov.) à côté de « 🎄 Santon » : pour les articles pas entrés en caisse, prix tapé → ligne code `CADEAU-LIBRE` avec prix. Comme les santons à prix libre : exclus des QR, listés à part au passage en caisse (« à taper à la main en caisse, famille Cadeau », regroupés par prix), comptés dans la ligne de contrôle.
- **Totaux à taper** (27 nov.) : au passage en caisse, carte « Après les QR, à taper à la main en caisse » = total famille Santon (santons prix libre), total famille Cadeau (cadeaux prix libre), remise, total du marché. Affichée dans le récap et sous le dernier QR (prop `apres` de `QrUnique`).
- **Remise** (25 nov.) à l'écran « Encaisser » : montant en € ou en % (raccourcis 5/10/15/20 %), plafonnée au total ; le total de la vente enregistré = net (gains du jour et caisse espèces justes) ; la remise est une ligne `REMISE` au prix négatif dans la vente. Au passage en caisse : exclue des QR, listée « Remises accordées — à faire en caisse » (jour, vente, montant) + ligne de contrôle QR + prix libres − remises = total encaissé.
- Retour au tabac : « Passer le marché en caisse » → récap par jour + articles regroupés → QR codes (même système que le Panier cave, découpage Auto) → « Terminé » marque le marché « passé en caisse » (plus de nouvelles ventes ni d'annulation).

## Impressions clients (27 nov. 2026, en production)

- But : fini les e-mails (spams, 4G faible, 50 fichiers à ouvrir, captures pleines de noir). Les clients envoient depuis une **page publique sans compte** `/imprimer` (QR code au comptoir, ou icône sur leur téléphone pour envoyer de chez eux). Pas de Wi-Fi client (choix du patron).
- Code : `src/pages/Imprimer.tsx` (page client), `src/pages/Impressions.tsx` (onglet équipe, menu « Plus » → « 🖨️ Impressions clients »), `src/lib/impressions/` (`traitement.ts` nettoyage d'image, `envoi.ts`, `pdf.ts`).
- Nettoyage **sur le téléphone du client avant l'envoi** (pages allégées ≈ 100-400 Ko, passent en 4G) : capture d'écran (PNG) → barre d'état et barre du bas coupées ; photo d'une feuille → feuille repérée et redressée ; bandes unies coupées ; mode « Noir et blanc » = fond blanchi par zones (ombres, fonds gris, grandes zones noires, mode sombre inversé). Choix automatique N&B / Couleur, modifiable par le client (Noir et blanc · Couleur · Sans retouche). PDF envoyés tels quels (15 Mo max).
- Envoi avec reprises automatiques ; la demande n'apparaît côté équipe qu'une fois tous les fichiers arrivés. Prénom/téléphone retenus sur le téléphone du client (`cd_impression_client`).
- Équipe : liste « À imprimer / Imprimées », aperçus, ⚠️ si page très chargée en encre (> 35 %), pivoter, ✂️ recadrer (curseurs), retirer une page, exemplaires → **un seul PDF A4** (pdf-lib) → « Imprimer / Partager » (feuille de partage du téléphone) ou « Ouvrir le PDF ». « Marquer imprimée », Supprimer. Bouton « 📄 Affiche QR code » (A4 pour le comptoir) et « 📷 Envoyer pour un client ».
- Effacement : demandes + fichiers de plus de **48 h** supprimés à l'ouverture de l'onglet.
- Base : migration `0033_impressions.sql` — table `impressions_demandes`, bucket privé `impressions` (JPEG/PDF, 15 Mo), anonymes = dépôt seul (jamais de lecture), équipe = lecture/modif/suppression ; trigger `notifier_push_impressions` (notification « 🖨️ Impression à faire », ouvre `/impressions`). La fonction push déployée s'appelle **`smart-worker`** (le dossier du dépôt s'appelle `notifier-push`) ; version 4 (27 nov.) gère `impressions_demandes`. Droits vérifiés le 27 nov. (anonyme : dépôt OK, aucune lecture, rien ailleurs).
- Adresse client : https://carpedieminterne.vercel.app/imprimer
- **Fenêtre « Gardez Carpe Diem sur votre téléphone » (30 nov.)** : s'ouvre toute seule 1 s après l'arrivée sur /imprimer (sauf appli déjà installée ou « J'ai compris / Plus tard » il y a moins de 7 jours, `cd_impression_install_plus_tard`). Android : bouton « 📲 Installer » (événement `beforeinstallprompt` gardé dès `index.html` dans `window.__propositionInstallation`), sinon gestes ⋮ → « Ajouter à l'écran d'accueil ». iPhone : Apple interdit l'installation automatique → gestes Partager (ou ••• sur iOS récents) → « Sur l'écran d'accueil » → « Ajouter ». `index.html` choisit le manifeste `manifest-imprimer.webmanifest` dès le chargement quand l'adresse commence par /imprimer (icône « Impression » qui ouvre directement /imprimer).
- **Nettoyage simplifié et fiabilisé (30 nov., après un billet d'avion coupé)** : la découpe « intelligente » de l'interface des applis (traits gris, boutons pilule, barre d'outils) a été **supprimée** — elle prenait les séparations d'un billet pour des barres d'appli et coupait l'en-tête et le bas. Règle du patron : captures = enlever seulement le **contour du téléphone** (barre d'état ≈ 5,5 % en haut, barre de navigation ≈ 4 % en bas, bandes unies) ; fonds noirs = enlever le **noir autour** (zones sombres reliées au bord de l'image + petits textes/icônes clairs posés dessus, `effacerSombreAutour`) ; **jamais toucher au contenu intérieur** (QR codes, codes-barres, logos, bandeaux noirs : plancher du fond à 70 % du blanc de référence dans `filtreDocument`). Testé avec de vrais QR codes décodés (jsQR) avant/après : billet clair, billet dans une appli sombre, texte en mode sombre, photo de feuille.
  - Recadrage manuel : cadre à tirer au doigt (coins, bords, déplacement) à la place des 4 curseurs.
- **Mails d'impression (27 nov. soir)** : boîte **Outlook** (compte Microsoft personnel) qui ne reçoit que des impressions (+ mails ChatGPT, ignorés). Migration `0034_impressions_mails.sql` : colonne `source` ('page' | 'mail', les anonymes ne peuvent créer que 'page'), bucket élargi (PNG, WebP, HEIC, 25 Mo), tables `outlook_connexion` (jeton Microsoft, aucune règle RLS = invisible depuis l'appli), `outlook_connexion_etats`, `impressions_mails` (mails déjà traités / réservés), **pg_cron** `impressions-releve-outlook` toutes les 20 s (seulement si une boîte est connectée), clé dans le coffre (`outlook_releve_cle`, lue par `outlook_cle_releve()`, service_role seulement).
  - Edge Functions (verify_jwt = false) : `outlook-connexion` (lien de connexion Microsoft pour les patrons, retour OAuth, état, relève à la demande, déconnexion) et `outlook-releve` (protégée par la clé ; Microsoft Graph **Mail.Read seulement**, boîte de réception, mails avec pièces jointes reçus après la connexion, 10 par relève ; PDF/images importés, autres formats signalés dans le message ; expéditeurs openai/chatgpt/microsoft exclus). Secrets à créer : `MS_CLIENT_ID`, `MS_CLIENT_SECRET` (application enregistrée sur portal.azure.com, comptes Microsoft personnels, adresse de retour `https://esfykhlnpvtkbrvthzep.supabase.co/functions/v1/outlook-connexion`).
  - Appli : encadré « 📧 Mails » dans Impressions clients (`src/components/ConnexionOutlook.tsx`) ; demandes mail marquées 📧 ; images `a_traiter` nettoyées à la 1re ouverture puis enregistrées (`NN.jpg`, l'original `NN-origine.ext` gardé pour changer de mode N&B / Couleur / Brut) ; formats illisibles (HEIC sur Android/PC) signalés « à imprimer depuis le mail ».
- Appli coupée en deux morceaux chargés à part (`src/App.tsx` → `pages/Imprimer` et `EspacePrive.tsx`) : la page client ne charge que ≈ 120 Ko. `vercel.json` ajouté (renvoi de toutes les adresses vers l'appli, nécessaire pour ouvrir `/imprimer` directement).
- **Fichiers Word (30 nov., migration 0036)** : .doc / .docx / .odt / .rtf acceptés (mails et page /imprimer, bucket élargi). Conversion en PDF **par Microsoft** (Graph : dépôt dans le dossier privé de l'appli sur le OneDrive de la boîte `/me/drive/special/approot`, `content?format=pdf`, puis suppression). Droit `Files.ReadWrite.AppFolder` ajouté à la connexion → **il faut reconnecter la boîte une fois** (colonne `outlook_connexion.droits` ; l'encadré 📧 le rappelle aux patrons). La relève convertit tout de suite si le droit est là, sinon fichier `type: 'word'`, `a_convertir` → l'appli appelle `outlook-connexion` action `convertir` à l'ouverture de la demande. PDF obtenu : `NN.pdf`, `original` = le Word, `converti: true`. Boîte reconnectée le 30 nov. 13 h 43 avec ce droit. La reconnexion de la même boîte **garde maintenant `connecte_le`** (sinon les mails reçus avant étaient oubliés ; corrigé le 30 nov., date remise à 09:23 UTC). Conversion pour les comptes Microsoft **personnels** pas encore vérifiée (doc Microsoft muette) : à confirmer au 1er essai ; plan B = service de conversion externe.
- **Doublons (30 nov.)** : chaque fichier a une `empreinte` (SHA-256 du fichier d'origine) : calculée par la relève pour les mails, par le téléphone du client sur /imprimer (le même fichier choisi 2 fois n'est ajouté qu'une fois, message au client), et par l'appli à l'ouverture pour les demandes plus anciennes (puis enregistrée). Les copies identiques sont marquées « ⚠️ Doublon de la page X » et **retirées d'office** de l'impression (bouton « Remettre ») ; bandeau dans la demande et « ⚠️ N doublons » dans la liste. Seuls les fichiers strictement identiques sont repérés (pas une 2e photo du même papier).
- **Spams (30 nov.)** : la relève lit aussi le dossier « Courrier indésirable » (`junkemail`) ; ces demandes portent « ⚠️ arrivé dans les spams » dans leur message (vérifier que c'est un vrai client).
- **Regroupement des mails (30 nov., migration 0035)** : colonnes `expediteur` et `nb_mails`. Un mail d'une adresse qui a déjà une demande mail **pas encore imprimée** créée il y a **moins de 6 h** est ajouté à cette demande (fichiers à la suite, message « 📧 N mails regroupés »), sinon nouvelle demande. Pas de nouvelle notification pour un ajout. Côté appli : une demande ouverte récupère les pages arrivées entre-temps, et l'enregistrement des pages nettoyées repart de la liste en base (aucun fichier perdu).
- **Connectée le 30 nov. 2026** : boîte `carpediemajaccio@outlook.fr`. Application Azure « Carpe Diem Impressions » (ID client `65e14cde-0dce-42b1-a68b-ebcad968a44b`, comptes Microsoft personnels) créée sur le **compte Microsoft perso d'Agathe** (accord : c'est elle qui gère l'appli). **Secret client expire le 29/11/2028** → en créer un nouveau dans Azure (Inscriptions d'applications → Carpe Diem Impressions → Certificats et secrets) et le remettre dans Supabase (`MS_CLIENT_SECRET`) ; l'encadré 📧 passera en « ⚠️ problème » à l'échéance. Pas d'abonnement Azure (essai gratuit refusé : « déjà un compte ») : inutile, l'inscription d'appli est gratuite. 1er test OK (photo envoyée depuis Gmail).
- **Prix & caisse (30 nov.)** : grille dans `src/lib/impressions/tarifs.ts` = famille caisse « Photocopies » (liste Bimedia du 30 nov.) : A4 N&B 0,40 / 6-15 0,30 / 15+ 0,25 ; A4 couleur 0,80 / 0,60 / 0,50 ; A4 N&B RV 0,60 / 0,50 / 0,40 (« A4 RECTO-VERSO » = N&B) ; A4 couleur RV 1,20 / 1,00 / 0,80 ; A3 N&B 0,60, RV 0,80, couleur 1,00, RV 1,40 (pas de tranches) ; codes 3100000000196/…20040/…20057, …0202/…20064/…20071, …0226/…20095/…20088, …18627/…20101/…20118, A3 …18658/…18665/…18672/…18689. Règles retenues (à confirmer par le patron) : on compte les feuilles (exemplaires compris, RV = 2 pages/feuille, feuille RV couleur si une face l'est), N&B et couleur séparément, toutes les feuilles au prix de la tranche atteinte, « 15 plus » = 16 et plus. Couleur détectée par l'appli (`couleur.ts` : > 0,3 % de pixels vraiment colorés ; PDF rendus en petit avec pdf.js), enregistrée dans `fichiers[].couleurs` ; badge 🎨/⚫ par fichier, touchable pour forcer. Options A4/A3, Recto-verso, « ⚫ Tout en N&B » (images imprimées en gris ; PDF : choisir N&B à l'impression). « 🧾 Passer en caisse » = même QR que le Panier cave (`QrUnique`) ; « Terminé » marque la demande imprimée.
- **Prévu** : règle dédiée pour enlever la pub des bordereaux Vinted (attendre des exemples réels).
- À faire : connaître le modèle d'imprimante (envoi automatique du PDF à l'adresse e-mail de l'imprimante ?) ; éventuellement « imprimé, à récupérer » visible par le client ; limiter les envois abusifs si besoin.

## Points de vigilance connus

- Avertissements de sécurité Supabase **antérieurs** aux étiquettes : fonctions `SECURITY DEFINER` appelables par API (`handle_new_user`, `is_patron`, `marquer_commande_recue`, `notifier_push_trigger`), search_path non fixé sur `notifier_push_trigger`, protection mots de passe compromis désactivée. À traiter un jour (non urgent, rien d'exposé de grave).
- Dépôt GitHub public.

## À faire / idées

- Importer la valorisation du stock (export caisse **Bimedia**, Excel/CSV : code-barres, désignation, prix de vente TTC, famille) pour créer les étiquettes de tous les rayons.
- Éventuellement : modèle d'étiquette spécifique par rayon (ex. e-liquides avec taux de nicotine).
- Relier les étiquettes aux emplacements produits ou aux réceptions fournisseurs.
- Factures : reconnaissance automatique du contenu (prévu, pas fait).

## Ajout de nouveaux cigares (règle depuis le 12 nov.)

- Le patron envoie une photo de la fiche ou de la liste produits de la caisse (code-barres, désignation avec n°, prix).
- Claude ajoute le cigare **dans les deux applis** :
  1. appli interne : table `etiquettes_articles` (projet `esfykhlnpvtkbrvthzep`) ;
  2. appli cigares (catalogue clients, projet `ralnsnfdtkmqtvfubzml`) : chercher d'abord la fiche existante dans `cigars` (≈ 3 300 fiches, souvent archivées), sinon la créer ; relier le code-barres dans `cigar_barcodes` (barcode, cigar_id, num) ; mettre prix, `in_stock = true`, `is_archived = false`, `is_catalog_visible = true`. Ne jamais laisser « à vérifier » visible des clients (mettre vide).
- Toujours la règle « pas sûr = vide ». Ne toucher à rien d'autre dans l'appli cigares.
- **Règle du patron (11 déc. 2026)** : à chaque nouveau cigare ajouté, Claude fait des recherches sur le cigare (sources fiables : Habanos, fabricant, presse cigare) et écrit un **article de présentation en brouillon** dans le fil d'actus clients (`actus_posts`, statut `brouillon`, source `assistant`). **Ton VENDEUR, pas scolaire** (patron, 11 déc.) : accroche forte, l'occasion ou l'émotion (fêtes, cadeau, se faire plaisir), seulement 1 ou 2 caractéristiques pour appuyer, exclusivité si elle est vraie, appel à l'action (passer, réserver, faire mettre de côté), 80 à 160 mots, 2 à 4 emojis, ligne finale « N° xxx – prix € ». Rien d'inventé. L'équipe relit, ajoute une photo et publie depuis Actus clients. Si la recherche apporte des infos sûres (format, origine), compléter aussi les fiches.
- Fait le 12 nov. : Esteli Club N°1 (463), N°5 (464), N°6 (466) ; n° 312 ajouté au code-barres du Cumpay Volcán Maduro.
- **Import des listes produits Bimedia (25 nov.)** — PDF « ListeDesProduits » (cigares 758 lignes, Legami 443 lignes) :
  - Cigares : 162 ajoutés dans `etiquettes_articles` (nom = désignation caisse, sans marque/origine → dans « Incomplets »), prix N° 121 (28 → 26 €) et N° 133 (18 → 16 €) corrigés et codes confirmés (`a_verifier = false`).
  - **Règle du patron : les listes caisse Bimedia sont LA référence** (codes-barres, n°, prix). Après l'import, les 28 cigares dont le code n'était pas dans la liste ont été supprimés (anciens codes ; leurs infos avaient été recopiées sur la ligne au code caisse), n° alignés sur la liste. Rayon Cigares = la liste du 25 nov. (758 lignes, puis 756 après les corrections ci-dessous).
  - N° en double réglés le 25 nov. par le patron : Black Label NBK Corona Larga → n° 370 ; A Eternita Noir (778) et Plasencia Azacualpa (521) supprimés (plus vendus). Rayon Cigares = 756 cigares, plus aucun n° en double.
  - Legami : 403 articles ajoutés (rayon « Cadeaux & divers », marque Legami) ; 40 existaient déjà, prix identiques.
  - Appli cigares (catalogue clients) **non mise à jour** pour ces 162 cigares.
  - 3e liste (25 nov., groupe CADEAU, familles STC 213 + SANTONS 19) : 222 articles ajoutés (rayon « Cadeaux & divers », nom = désignation caisse, santons nommés « Santon A / AA / D… ») ; 1 existait déjà (Boxer Noël). **9 codes à 14 chiffres non importables** (la table n'accepte que 12-13 chiffres) : 8 santons `20080730…` (doublons des santons en 3100000000…, prix différents) et `33609810122406` « Boxer rugby M » (sûrement une faute de frappe dans Bimedia : un 3 en trop).
  - 4e liste (25 nov.) = **tout le groupe CADEAU** de Bimedia (1 668 lignes : Legami, STC, STC chaussettes, Yankee Candle, Bleu de Chine, Arabesk, Akinod, Deejo, Cookut, Voom, Toybox, santons, déco Noël…). 960 articles ajoutés (rayon « Cadeaux & divers », marque = famille caisse quand c'est une marque) ; tous les autres y étaient déjà, prix identiques. 2 anciennes fiches absentes de la liste supprimées (Plaid Silje, Squishy Viennoiserie ancien code). **29 lignes non importables** (code-barres hors format 12-13 chiffres) : 8 santons `20080730…`, Boxer rugby M `33609810122406`, 18 articles Shinie for Her avec codes courts (3138, 3140… bonnets mitaines, écharpes, gilets ; `/J22513`, `/J2999/J2513`), YC GM Houx étincelant `250385038581153995`.
- **Liste caisse cigares du 30 nov. 2026** (760 lignes) comparée à l'appli : aucun prix ni n° changé. 33 cigares ont dans la liste un **autre code-barres** que dans l'appli : d'après le patron, un même cigare peut avoir 2 codes valables en caisse (code créé par le tabac 3100… + code fabricant). Migration 0037 : colonne `etiquettes_articles.autres_codes text[]` (codes secondaires reconnus au scan : Panier cave, Marchés, Étiquettes via `indexerProduit` dans PanierCave.tsx) ; les 33 codes de la liste y sont ajoutés, le code principal (étiquettes, QR caisse) ne change pas. N° 747 = « Flores y Rodríguez Mille Fleurs » (la caisse dit « 10th Anniversary », même cigare). N° 521 Plasencia Azacualpa : encore dans la liste caisse (stock 0) mais **reste retiré** (patron).
- Fait le 19 nov. : Davidoff Year of Sheep (édition 2027, pyramide 171 × 52) — n° 467, code 3100000025663, 62 €. Origine Rép. dom., compo Équateur / Équateur / Rép. dom. (1 vendeur + cohérent avec Year of the Horse 2026), force laissée vide, temps ≈ 75 min. Appli cigares : fiche existante « Year of the Sheep » complétée (était vide) + code-barres relié.
- Fait le 27 nov. : Diplomáticos Cancilleres — n° 495, code 3100000026080, 15,90 € (famille caisse CIGARES AUTRE). Cuba, compo Cuba ×3, force 4 reprise de l'appli cigares, temps ≈ 50 min (Centro Finos 130 × 50). Appli cigares : fiche existante reliée au code, remise en stock.
- Fait le 28 nov. : Esteli Club N°0 — n° 497, code 3100000026103, 7,50 € ; Esteli Club N°3 — n° 500, code 3100000026110, 6,20 €. Nicaragua seulement (format, force, compo inconnus → vides). Appli cigares : fiches archivées « Esteli Club No.0 » et « No.3 » réactivées, « à vérifier » vidés, code relié.
- Fait le 2 déc. : liste caisse CBD (famille PAPY CBD, 26 lignes) → 26 articles ajoutés, nouveau rayon **« CBD »**, marque « Papy CBD », nom = désignation caisse sans le préfixe « Papy CBD » (poids écrit « 5 g »). Deux codes différents pour « Hash Nitro 2 g » (…463 et …456), gardés tous les deux.
- **Liste caisse cigares du 3 déc. 2026** (762 lignes) comparée à l'appli : aucun prix ni n° changé. 14 cigares avec un autre code-barres dans la liste (n° 191, 192, 194, 195, 198, 217, 244, 390, 437, 440, 685, 727, 829, 841) → code ajouté dans `autres_codes`. 2 nouveaux : n° 504 Silencio Los Rios Pequeños étui de 6 (3100000026127, 30 €) et n° 505 Macanudo Café Ascot boîte de 10 (8720400712113, 30 €), ajoutés dans les deux applis (fiches catalogue existantes « Los Rios Pequenos » — prix laissé à 5 € l'unité — et « Connecticut Ascots 10 » — prix mis à 30 €). N° 521 Plasencia Azacualpa toujours retiré.
- 3 déc. (patron) : **Zino bague jaune = gamme « Zino Nicaragua » → origine Nicaragua** sur l'étiquette (n° 130, 131, 132, 468, 584) ; Zino Red = Honduras. **San Pedro : Red et Vert sont deux gammes** (Red = cape Équateur, Vert = cape Brésil), origine Rép. dom. pour les deux ; n° 162 Red Corona complété. Prix n° 706 et n° 462 : le patron donnera les vrais prix plus tard.
- **Valo cigares du 29 déc. 2026** (767 lignes, inventaire / réétiquetage complet) : n° 792 Romeo y Julieta Amantes 90 → **75 €** ; comme le 9 déc., le code de la liste devient le **code principal** (ancien code gardé dans `autres_codes`) pour n° 183 (814539011594), 184 (3100000003128), 203 (682621314027), 312 (3100000004576) ; codes 184 et 203 reliés aussi dans l'appli cigares. N° 521 = maintenant **Flor de Copán Corona** (la caisse garde aussi Plasencia Azacualpa en 521, stock 0, toujours retiré). Montecristo Club (8500001540113, sans n°, stock 0) pas dans l'appli. PDF faits par Claude dans l'ordre de la valo : tout (766) et en stock seulement (621), code-barres = code de la liste.

## Hors appli (fichiers faits par Claude)

- Bandeaux de tiroirs (19 × 3 cm, logo + texte, A4) : ECG ×3, Cartes Panini ×2, Wpuff, Veev • bluPod / OMP Vuse, Humidificateurs / Tabac à pipe, X-Bar, Elf Bar.
- Export `Cigares_Carpe_Diem.csv` (8 nov.) : 613 cigares + stock des feuilles caisse du 31 oct. + fournisseur.

## Façon de travailler

- Avant toute modification importante : expliquer ce qui change, pourquoi, quelles données sont touchées, et le risque pour l'existant.
- Les nouveautés passent d'abord par une **branche** (lien de test Vercel), puis sont fusionnées dans `main` après validation.
- **Une seule conversation à la fois** sur l'appli interne. Toute conversation commence par récupérer la dernière version du code (`git pull`) et relire cette fiche, et la met à jour en fin de séance.

## Enrichissement cigares (02/11/2026)
- Origines ajoutées pour 54 cigares (sans origine : 102 → 48), via Cigaroscope + fiches fabricants/vendeurs.
- D8 : Costa Rica + composition (guide) ; El Gordo = Léger, Short Salomon = Moyen (guide).
- La Estrella : Honduras + compo ; Gigante = Moyen (guide).
- Rép. dom. : Valentino Siesto, Silencio, Patoro, Angelenos, AVO, Davidoff, A. Flores, E.P. Carrillo, Pledge, Macanudo Vintage/Estate Reserve.
- Nicaragua : Schizo, CAO Cameroon/Gold, Gurkha Treinta. Honduras : Alec Bradley Filthy Hooligan, Zamorano. Cuba : Edmundo Reserva, Epicure Especial.
- Restent vides (pas sûr à 100 %) : Gadjo, Criolito, Final 8, Don Tomás/Fagot Don Tomas, Macanudo Red/Inspirado, Gurkha Koi/21 Solara, Kingdom, Historia, Osok, Nueva, Maca, Villa Vieja, Aroma, VegaFina Cheval, No Name, Edito, Chateau Diadem, Brevas, AJ 20th, CAO Firewalker.
- Les mises à jour ont été faites en base uniquement là où le champ était vide (rien d'écrasé).

- Impressions : demandes + fichiers effacés 48 h après arrivée (outlook-releve v8 toutes les 20 s, migration 0038 ; aussi à l’ouverture de l’onglet). Journal impressions_mails gardé 7 j.
- **Bug corrigé 3 déc.** : la relève lisait les 50 mails les plus ANCIENS de la fenêtre → au-delà de 50 mails dans la boîte (atteint le 1er déc. 18 h), plus rien de nouveau. Maintenant les 100 plus récents par dossier (outlook-releve v9). 32 mails en retard récupérés.
- **Impressions N&B et A3 (5 déc.)** : `construirePdf(pages, copies, format)`. Chaque page a `gris` : « Tout en N&B », badge passé à ⚫ à la main, ou image vue N&B → page réellement en niveaux de gris (images : canvas ; PDF : pages redessinées par pdf.js ≈ 250 ppp A4 / 200 ppp A3 puis gris). Format A3 : le PDF est fait en A3, chaque page (image ou PDF A4) agrandie pour remplir la feuille (`embedPages` + `drawPage`, rotations gérées). Testé navigateur (tailles, aucun pixel couleur en N&B, rotation 90°).

## 05/12/2026 — N° client dans l'historique des ventes cave
- Colonne `ventes_cave.client_numero` (migration 0040). Elle est remplie à l'enregistrement d'un panier lié à un client (`ClientPanier.numero`).
- Les 16 ventes passées liées à un client ont été complétées depuis `shop_visits`. Les 230 autres n'avaient pas de client.
- Dans l'Historique, une pastille « n° 1009 » s'affiche devant le nom du client.

## 05/12/2026 — Garage (branche `garage`)
- Page `/garage` (menu Plus → 🏠 Garage). Code : `src/pages/Garage.tsx`, codes-barres écran/PDF : `src/lib/codebarres.ts` (EAN-13, sinon Code 128 jeu B/C — vérifié au décodage zxing pour codes courts « 3138 », « /J22513 », « . », 14 et 18 chiffres).
- Migration 0041 (appliquée en base) : `catalogue_caisse` (copie de l'export Bimedia « ListeDesProduits » : code, désignation, famille, groupe, fournisseur, PV TTC, PA HT, stock caisse ; lecture équipe, écriture patrons) et `stock_garage` (code, carton, quantité, qui/quand ; unique code+carton ; toute l'équipe).
- 3 onglets : **Ranger** (n° de carton facultatif + scan, chaque scan +1, quantité réglable dans le scanner) · **Contenu** (recherche « où est… », par famille, par carton) · **Inventaire** (par famille : défilé des codes-barres pour la douchette avec la quantité au garage, cases « déjà passé » gardées sur le téléphone ; PDF à imprimer).
- Bouton patron « Importer la liste produits de la caisse » (CSV `;` UTF-8 ou Excel, upsert par code, ne touche pas au garage). Liste du 5 déc. : 6 241 produits (sans presse ni cigarettes — les cigarettes ne sortent pas dans cet export). **À importer par le patron depuis l'appli** (l'environnement de Claude n'atteint pas Supabase en direct).
- Scanner : nouvelle option `garage` (textes « pièces », « Retiré du garage »). `useLargeurEcran` et `tailleCase` exportés depuis PanierCave.
- Constat sur l'export : colonne « Localisation » de Bimedia vide partout ; PA HT à 0 pour 3 836 produits (gênant pour une valo au prix d'achat).

## 06/12/2026 — Inventaire par famille (branche `garage`)
- Page `/inventaire` (menu Plus → 📊 Inventaire). Code : `src/pages/Inventaire.tsx`, analyse : `src/lib/inventaire.ts`, lecture CSV/Excel : `src/lib/tableur.ts` (aussi utilisé par Garage).
- Migration 0042 (+ 0042b en base : statut `a_trier`) : `inventaires` (une ligne par famille ; `lignes` jsonb = valo + listing fusionnés ; totaux valo avant/après ; `suivi` jsonb par code : ok / oubli / famille + note) et `references_mortes` (code, statut a_trier / a_supprimer / supprimee / bloquee_logista / a_garder ; gardé d'une année sur l'autre).
- **Logique Bimedia découverte sur la famille PUFF** : en tête de valo, « Total PVTTC » = valeur au prix de vente des produits SANS prix d'achat ; « Total PAHT » = valeur au prix d'achat des produits AVEC prix d'achat. Le contrôle de l'appli refait exactement ce calcul (prix d'achat pris dans la valo si colonne présente, sinon dans `catalogue_caisse`) → PUFF du 06/12 : attendu 429 / 146 / 4 190,80 € / 178,50 € = valo d'après, au centime.
- Alertes : écart rond ≥ 5 (livraison pas saisie ?), produit à 0 en théorie trouvé en rayon, perte ou surplus ≥ 50 €, inversion (un + et un − au même prix avec ≥ 2 mots en commun hors marque, ex. Kit 2400 Myrtille Framboyante 1.7 −4 / 2400P Myrtille Framboyante 0.9 +1). « Pas comptés » = en stock dans la valo mais absents du listing (oubli / changé de famille / normal).
- Références à zéro : « à supprimer » si absentes de la liste produits caisse (vieilles réf.), « à trier » si encore dans la liste (peut-être en rupture).
- PDF non lus par l'appli (les exports PUFF étaient des photos) : CSV/Excel uniquement. L'inventaire PUFF n° 98 a été chargé à la main par Claude depuis les PDF.

## 06/12/2026 — Messages des clients (appli cigares → appli interne)
- Côté client : « Nous écrire » remis dans le menu de l'appli cigares (mode simple : Ma collection · Ma carte · Nous écrire · Profil). La conversation reste dans l'appli cigares (tables `conversations` / `messages`).
- Chaque message d'un client déclenche, dans l'appli cigares, le trigger `messages_vers_interne` (pg_net). Il appelle `recevoir_message_client()` ici avec une clé partagée, stockée dans le coffre Supabase des deux côtés : `messages_clients_cle` ici, `messages_interne_cle` côté cigares, même valeur, jamais dans le code.
- Ici, la table `messages_clients` (migration 0041) garde une ligne par message reçu : nom, n° client, aperçu, `lu_le`. Le trigger `notifier_push_messages_clients` appelle `smart-worker` v6, qui envoie la notification « 💬 Nom (n° 1009) » + l'aperçu ; elle ouvre `/messages`.
- Page `/messages` (`src/pages/Messages.tsx`, tuile sur l'accueil + ✉️ sur l'onglet Accueil si non lu) :
  - liste des conversations par le relais `collection-relais` v4 (actions `messages`, `fil`, `repondre`) ;
  - ouvrir une conversation la marque lue pour toute l'équipe ;
  - la réponse part du compte du tabac (carpediem20090@gmail.com), signée du prénom de l'équipier (colonne `messages.auteur`, affichée au client « Pascal · Carpe Diem ») ;
  - lien « Sa fiche » vers /clients.
- Testé le 6 déc. : message → ligne reçue ici → push envoyé (smart-worker « ok »). Message de test supprimé des deux côtés.
- Pas encore de notification au client quand l'équipe répond : il voit la réponse en ouvrant « Nous écrire ».

## 06/12/2026 — Fil d'actus clients (« petit réseau social ») + assistant
- Demande du patron : remplacer le groupe WhatsApp des nouveautés. Seule l'équipe publie ; les clients réagissent (👍 ❤️ 🔥 😋, une réaction par publication) et commentent (visible tout de suite, l'équipe peut supprimer). Photos des clients : plus tard.
- **Appli cigares** :
  - onglet **Actus** (`/actus`, 1er onglet du menu simple : Actus · Collection · Ma carte · Écrire · Profil) ;
  - bandeau « 🔔 Être prévenu ? » (iPhone : seulement si l'appli est installée → lien /installer) ;
  - commentaires signés « Prénom N. ».
  - Tables `actus_posts`, `actus_reactions`, `actus_commentaires`, `push_abonnements`, `messages_brouillons`, bucket public `actus`, RPC `actus_fil` / `actus_abonner`.
  - Notifications web push : clé VAPID publique dans le code, clé privée dans le coffre (`vapid_cle_privee`) ; `public/sw.js` gère push et clic.
- **Relais `collection-relais` v5** :
  - actions `actus_liste`, `actus_post`, `actus_enregistrer` (publier = notification à tous les clients abonnés), `actus_supprimer`, `actus_photo` (dépôt direct, photo réduite à 1600 px), `actus_commenter` (réponse « Prénom · Carpe Diem »), `actus_supprimer_commentaire` ;
  - `messages` renvoie aussi la réponse préparée (`brouillon`) ;
  - `repondre` efface le brouillon et **notifie le client** (« 💬 Pascal · Carpe Diem vous a répondu »).
- **Appli interne** : page `/actus-clients` (`src/pages/ActusClients.tsx`, tuile sur l'accueil ; `/actus` existait déjà pour les actus de l'équipe) :
  - écrire titre, texte et jusqu'à 6 photos ;
  - « Garder en brouillon » / « 📣 Publier » ;
  - section « À relire avant de publier » (✨ brouillons de l'assistant) ;
  - détail avec réactions, commentaires, réponse et suppression ;
  - rappel quand rien n'a été publié depuis 7 jours ou plus.
- **Commentaire client** → trigger côté cigares → `recevoir_commentaire_actu` ici (migration 0042, table `actus_commentaires_recus`) → push « 🗨️ Prénom N. a commenté » (smart-worker v8, ouvre /actus-clients).
- **Messages** : carte « ✨ Réponse proposée par l'assistant », avec le bouton « Reprendre ce texte » (modifiable avant « Envoyer »).
- **Assistant = 2 tâches planifiées Claude** (compte de Pascal ; elles écrivent seulement des brouillons, jamais visibles des clients ni envoyés) :
  1. « Carpe Diem – brouillon de publication hebdo » : le mardi à 10 h 17. Il rédige un brouillon si rien n'a été publié depuis 6 jours et si aucun brouillon de l'assistant n'attend. Il n'utilise que les articles et prix de `etiquettes_articles`, et prévient Pascal sur son téléphone.
  2. « Carpe Diem – réponses proposées aux messages clients » : à 10 h 43, 14 h 43 et 18 h 43. Il écrit dans `messages_brouillons` pour chaque message client sans réponse.
- 1er brouillon écrit le 6 déc. : « Du nouveau dans la cave 🎄 » (n° 495, 497, 500, 504, 505).
- Testé en base, avec une transaction annulée : publication, réaction, commentaire, nom affiché, fil client. Pas encore testé sur un vrai téléphone : notification client, dépôt de photo.

## 09/12/2026 — Cartes de collection manquantes après une vente (corrigé)
- **Cause** :
  - 168 des 762 cigares de la liste caisse n'avaient **aucune fiche reliée à leur code-barres** dans l'appli cigares (`cigar_barcodes`) ;
  - `shop_unlock` ignorait donc ces cigares sans rien dire ;
  - ce n'était pas un problème de « plusieurs cigares par vente ».
  - 6 cartes manquaient chez 6 clients : Quai d'Orsay N°54 (×2), Timón Perla, Criolito Robusto, Don Tomás Blanc Robusto, Gurkha Master Class.
- **Réparé** :
  - les 168 sont reliés : 27 par n° caisse, 113 par nom (paires vérifiées une par une, les douteuses écartées), 1 nom identique, 27 fiches créées proprement (marque / modèle, origine seulement si sûre) ;
  - les fiches reliées sont désarchivées et mises en stock ;
  - les 6 cartes manquantes sont ajoutées à partir de l'historique des visites (date et nombre d'achats justes).
  - Vérifié : tous les cigares achetés par tous les clients sont reliés, visibles et allumés.
  - Table de travail `_caisse_a_relier_20261209`, gardée pour trace dans l'appli cigares.
- **Filet de sécurité** (`shop_record_visit`, appli cigares) : si un article avec n° caisse est vendu sans fiche, son code est relié à la fiche du même n°. Sinon une fiche « À compléter » est créée (invisible du catalogue, visible dans la collection). Dans les deux cas, la carte du client s'allume. Testé dans une transaction annulée. Les articles sans n° (cadeaux, briquets…) sont ignorés.
- À faire de temps en temps : compléter les fiches « À compléter » (`cigars.description like 'À compléter%'`).

## 09/12/2026 — Collection client : photos et nouvelles cartes (appli cigares)
- **Photo du client sur ses cartes** :
  - sur une carte allumée, il touche « 📷 Ajouter ma photo » (appareil photo ou galerie) ; ensuite « Changer » ou « Retirer la photo » ;
  - une photo par carte, réduite à 1600 px ;
  - stockée dans le bucket privé `tastings`, dossier du client : personne d'autre ne la voit ;
  - table `shop_photos` (une carte non obtenue ne peut pas recevoir de photo), fonctions dans `src/modules/boutique/api.ts`.
- **Nouvelles cartes** :
  - tuiles avec cadre doré, fond bois de boîte à cigares avec lueur aux couleurs du pays, **cigare dessiné** (`src/components/CigareDessin.tsx`, bague dorée aux couleurs du pays, braise) ;
  - n° caisse, pastille du pays, marque en or, nom en police serif, **force en 5 traits** ;
  - la photo du client remplace le dessin ;
  - carte non obtenue : cigare gris et cadenas ;
  - grande carte : même fond, cigare dessiné dans la fenêtre photo, bloc d'infos sombre et or.
- Pas encore testé sur un vrai téléphone (rendu vérifié sur un aperçu).
- **Liste caisse cigares du 9 déc. 2026** (765 lignes) :
  - aucun prix ni n° changé ;
  - **2 nouveaux** : n° 510 Las Villas By The Book Toro Gordo (3100000026141, 16,50 €) et n° 511 Las Villas Selection 1939 Robusto (3100000026158, 14,50 €), ajoutés dans l'appli interne et reliés aux fiches existantes de l'appli cigares (origine et force vides) ;
  - **6 cigares avec un autre code dans la liste** (n° 179, 210, 221, 253, 275, 519) : le code de la liste devient le **code principal** (c'est lui qui part dans le QR) et l'ancien passe dans `autres_codes` (étiquettes déjà collées toujours lues) ;
  - 11 codes secondaires (n° 031, 038, 185, 195, 199, 205, 217, 229, 252, 309, 509) reliés dans l'appli cigares ;
  - **les 764 codes de la liste sont maintenant tous reliés à une fiche dans l'appli cigares** ;
  - n° 521 Plasencia Azacualpa : toujours dans la liste, **reste retiré**.

## 09/12/2026 — Impressions : « Préparation du PDF… » sans fin sur un iPhone
- Constaté sur le téléphone de Matteo (iPhone) : demande avec 2 pages N&B, le PDF ne sortait jamais.
- Cause probable : pdf.js 4 (mise en gris des PDF, ajoutée le 5 déc.) utilise des fonctions de Safari récentes (iOS 17.4 et plus) ; sur un iPhone moins à jour, il se bloque sans erreur.
- **Correctif** :
  1. version « legacy » de pdf.js (`pdfjs-dist/legacy/build/pdf.mjs` et son worker), dans `pdf.ts` et `couleur.ts` ;
  2. mise en gris d'un PDF abandonnée au bout de 30 s : le PDF est gardé tel quel et l'appli affiche « ⚫ Pas passé en gris sur ce téléphone… choisissez Noir et blanc dans les réglages de l'imprimante » (`r.enCouleur`) ;
  3. délai maximum de 90 s pour toute la préparation, puis message d'erreur.
- Testé sous Chrome (2 pages en gris en moins d'une seconde). WebKit/Safari pas testable ici : à confirmer sur le téléphone de Matteo.
- Nouveau compte équipe (9 déc.) : Matteo, `matteo@carpediem.com`, employé.

## 09/12/2026 — Écran blanc (Delphine) : filet de sécurité
- Cause probable : après une mise en ligne, un téléphone qui avait gardé l'appli ouverte réclamait un morceau de code de l'ancienne version (supprimé par Vercel). `vercel.json` renvoyait alors `index.html` à la place, l'import échouait et rien ne s'affichait.
- **Correctif** :
  - `src/components/FiletSecurite.tsx` : `lazySur()` remplace `lazy()` dans `App.tsx` et recharge la page une fois par minute au plus si un morceau manque (y compris l'événement `vite:preloadError`) ;
  - le composant `FiletSecurite` entoure toute l'appli et affiche « L'appli doit être rechargée », avec un bouton et le message d'erreur ;
  - `index.html` : si rien n'est affiché au bout de 10 s (erreur au démarrage), écran « L'appli n'a pas pu démarrer », avec la dernière erreur ;
  - `vercel.json` : `/assets/*` n'est plus réécrit vers `index.html` (vrai 404).
- Testé : morceau supprimé → rechargement auto, puis écran « Recharger » si ça manque toujours, sans boucle ; erreur au démarrage → écran de secours au bout de 10 s.
- Si l'écran de secours apparaît : la capture montre le message d'erreur exact, ce qui permet de corriger.
- Fait le 11 déc. : n° 508 Montecristo Elba, code 3100000026165, 95 € (famille caisse CIGARES AUTRE). Origine Cuba ; format, force, compo inconnus, donc vides. Appli cigares : relié à la fiche existante « Montecristo Elba E.L 2025 » (même prix), mise en stock.
- 11 déc. : n° 508 Montecristo Elba = Edición Limitada 2025 (90 ans de Montecristo), grand robusto 146 × 54 (sources : Habanos, Cigar Aficionado, cigars-connect). Fiche appli cigares complétée (format, longueur, bague), temps ≈ 60 min. Brouillon « Nouveau en cave : Montecristo Elba 🇨🇺 » à relire dans Actus clients. Le prix de 95 € est-il celui d'un cigare ou d'un coffret ? À confirmer par le patron.

## 11/12/2026 — Vidéos dans le fil d'actus clients
- Une vidéo par publication, en plus des photos ; elle est rangée dans `actus_posts.photos` (reconnue à son extension .mp4/.mov/.webm, `estVideo()` dans les deux applis).
- Bucket `actus` : 50 Mo max, types image + `video/mp4`, `video/quicktime`, `video/webm`. Relais v6 : `actus_photo` garde l'extension (png/jpg/mp4/mov/webm).
- Appli interne (`ActusClients.tsx`, `deposerVideoActu` dans `actusClients.ts`) :
  - bouton « 🎬 Vidéo » ;
  - fichier envoyé tel quel (pas de compression), barre d'avancement ;
  - message clair si la vidéo dépasse 50 Mo.
- Appli cigares (`/actus`) : lecteur vidéo dans la page (`playsInline`, 1re image affichée).
- À savoir : par défaut, l'iPhone filme en HEVC (.mov), que certains Android lisent mal. Pour être lisible partout : Réglages > Appareil photo > Formats > « Le plus compatible ». Pas encore testé avec une vraie vidéo.
- 11 déc. : publication Montecristo Elba réécrite en version vendeuse (« Le cigare des fêtes est arrivé 🎄✨ »), photo gardée, pas de nouvelle notification. La tâche planifiée hebdo applique le même ton.
- 11 déc. : dans Actus clients, le détail d'une publication montre maintenant **« Qui a réagi »** (emoji, « Prénom N. », n° client, date). Fourni par le relais v7 (`actus_post` → `qui`), réservé à l'équipe ; les clients ne voient que les compteurs.

## 11/12/2026 — Page Clients : tous les clients + recherche par nom
- Avant, « Vus récemment en caisse » ne montrait que les 15 derniers clients passés en caisse. Un client venu plus tôt, ou jamais venu, n'apparaissait pas (cas de Pascal Dionisi, n° 1011, compte intact).
- `shop_recent_clients` (appli cigares) renvoie maintenant **tous les clients** (comptes admin exclus, 500 max) : les derniers venus en premier, puis ceux jamais venus. Champs `nb_visites` et `cree_le` ajoutés. Le relais n'a pas changé (action `recents`).
- Page Clients : titre « Tous nos clients (N) · derniers venus en premier ». Chaque ligne indique « pas encore venu en caisse » ou « N visites ».
- Champ de recherche (page Clients et choix du client dans le Panier cave) : **clavier normal** (n'était plus numérique seul), libellé « Son nom, son code (4 chiffres) ou les 4 derniers chiffres de son téléphone ». La recherche par nom existait déjà côté serveur (nom partiel, sans accents ni majuscules) ; testée : « dion », « pascal dio », « francois ».

## Scan en cave plus rapide + piste QR sur les étiquettes (17 déc. 2026)
- Scanner (PanierCave.tsx, utilisé aussi par Étiquettes/Garage) : Android = détecteur natif ; iPhone = ZXing-C++ en WebAssembly
  (paquets barcode-detector + zxing-wasm, fichier .wasm servi par l'appli, pas de CDN) ; ancienne lib zxing JS en dernier recours.
  On ne lit que la bande autour du cadre doré (1 image sur 5 en entier). Boucle toutes les 40 ms. Lit aussi les QR.
  Bouton 🔍 ×2 si le téléphone accepte le zoom (Android surtout). Conseil affiché : 15–20 cm, reculer si flou.
- Test sur images simulées : le code-barres des étiquettes (barres de 0,29 mm, hauteur 7 mm) ne passe presque plus dès que
  l'étiquette est penchée de plus de ~10° ; un QR de 10 mm du même code passe ~5 fois plus souvent (50/60 contre 4/60).
- dessin.ts : option setAvecQR(true) = code-barres décalé à gauche + QR 10,2 mm à droite (même code Bimedia).
  PAS ENCORE ACTIVÉE (false par défaut) : en attente de l'accord du patron + test d'une planche (douchette caisse inchangée : elle garde le code-barres).

## 21/12/2026 — Journal de dégustation des clients
- Appli cigares : sur chaque carte allumée de la collection (BoutiqueCollection → JournalDegustation.tsx), section « Mon journal »
  (🔒 rien que pour vous) : date, note 1–10, moment, accords, impressions. Table `tastings` existante, is_public=false.
  Règles d'accès déjà en place : le client voit/modifie les siennes, les admins lisent tout.
- Appli interne : la fiche client (page Clients) montre « 📝 Son journal de dégustation » + les photos de cartes du client.
  shop_client_file renvoie journal + photos ; collection-relais v8 signe les liens des photos (1 h).
- **Couleur gardée (30 déc.)** : une image couleur avec des bords noirs partait en « Noir et blanc » (les bords noirs faisaient baisser la saturation moyenne). `traiterImg` : au-delà de 3 % de pixels vraiment colorés (`partColoree`, `SEUIL_COULEUR`), mode conseillé = couleur ; les bords sont toujours coupés. Une lettre N&B avec un petit logo reste en N&B.
