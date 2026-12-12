// Carpe Diem — Organisation du menu.
// Pour l'instant (30 nov. 2026, demande du patron) l'équipe n'utilise que la
// cave, les impressions et les étiquettes : ce sont les seuls outils de la barre du bas et de
// l'accueil. Tout le reste est dans « Plus ».
// Pour remettre un outil en avant plus tard : ajouter son adresse dans
// ACCUEIL (tuile sur l'accueil) et/ou BARRE (onglet en bas, 5 au maximum).

export type Outil = { to: string; label: string; court: string; icon: string; patron?: boolean; description?: string }

export const OUTILS: Outil[] = [
  { to: '/panier', label: 'Panier cave (scan cigares)', court: 'Cave', icon: '🛒', description: 'Scanner les cigares d’un client' },
  { to: '/clients', label: 'Clients (fichier, visites, idées)', court: 'Clients', icon: '👤', description: 'Retrouver un client sans lui demander son nom' },
  { to: '/messages', label: 'Messages clients', court: 'Messages', icon: '✉️', description: 'Les clients vous écrivent depuis l’appli cigares' },
  { to: '/actus-clients', label: 'Actus clients (fil de l’appli cigares)', court: 'Actus clients', icon: '📰', description: 'Publier une nouveauté, voir les réactions' },
  { to: '/impressions', label: 'Impressions clients', court: 'Impressions', icon: '🖨️', description: 'Documents envoyés par QR code ou par mail' },
  { to: '/releve', label: 'Relève (messages de l’équipe)', court: 'Relève', icon: '📋' },
  { to: '/colis', label: 'Colis clients (point relais)', court: 'Colis', icon: '📦' },
  { to: '/planning', label: 'Planning (absences, heures)', court: 'Planning', icon: '🗓️' },
  { to: '/marche', label: 'Marchés (ventes hors tabac)', court: 'Marchés', icon: '🧺' },
  { to: '/cartes-voeux', label: 'Cartes (vœux, décès, anniversaire…)', court: 'Cartes', icon: '💌', description: 'Choisir une carte et l’imprimer sur du cartonné' },
  { to: '/etiquettes', label: 'Étiquettes prix', court: 'Étiquettes', icon: '🏷️', description: 'Scanner et imprimer les étiquettes' },
  { to: '/commandes', label: 'Commandes fournisseurs', court: 'Commandes', icon: '🚚' },
  { to: '/fournisseurs', label: 'Fournisseurs', court: 'Fournisseurs', icon: '🏭' },
  { to: '/factures', label: 'Factures', court: 'Factures', icon: '🧾', patron: true },
  { to: '/inventaire', label: 'Inventaire (écarts par famille)', court: 'Inventaire', icon: '📊', description: 'Déposer valo + listing, voir les écarts à vérifier' },
  { to: '/garage', label: 'Garage (stock rangé, inventaire)', court: 'Garage', icon: '🏠', description: 'Scanner ce qu’on range, le retrouver, le passer en caisse' },
  { to: '/stock', label: 'Stock & rangement', court: 'Stock', icon: '🗂️' },
  { to: '/contacts', label: 'Carnet téléphonique', court: 'Contacts', icon: '📞' },
  { to: '/demandes', label: 'Demandes clients', court: 'Demandes', icon: '💬' },
  { to: '/avoirs', label: 'Avoirs & échanges', court: 'Avoirs', icon: '🔄' },
  { to: '/booster', label: 'Produits à booster', court: 'Booster', icon: '🚀' },
  { to: '/actus', label: 'Actus & nouveautés', court: 'Actus', icon: '📰' },
  { to: '/equipe', label: 'Équipe', court: 'Équipe', icon: '👥', patron: true },
]

/** Grandes tuiles de l'accueil. */
export const ACCUEIL = ['/clients', '/messages', '/actus-clients', '/panier', '/impressions', '/etiquettes', '/cartes-voeux']
/** Onglets de la barre du bas (entre « Accueil » et « Plus »). */
export const BARRE = ['/panier', '/impressions', '/etiquettes']

export const outil = (to: string) => OUTILS.find((o) => o.to === to)!
