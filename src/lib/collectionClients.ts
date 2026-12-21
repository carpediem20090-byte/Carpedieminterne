// Collection des clients (appli cigares) : quand un panier cave est validé au nom d'un client,
// les cartes de ces cigares s'allument dans son application.
// On passe par un relais sécurisé de l'appli cigares, qui vérifie qu'on est bien connecté à l'appli interne.
import { supabase } from './supabase'
import { CAVE_KEY, CAVE_URL } from './etiquettes/cave'

export type ClientCollection = {
  member_code: string
  numero?: number | null
  appli?: boolean
  derniere_visite?: string | null
  nb_visites?: number
  nom: string | null
  pseudo: string | null
  email: string | null
  telephone: string | null
  cartes: number
}

/** Ce qu'on garde dans le panier (sur le téléphone) pour savoir à qui il est. */
export type ClientPanier = { code: string; nom: string; numero?: number | null }

/** Préfixe du QR de la carte client affiché dans l'appli cigares. */
export const PREFIXE_QR_CLIENT = 'CDCLIENT:'

export function codeDepuisQr(texte: string): string | null {
  const t = texte.trim().toUpperCase()
  const brut = t.startsWith(PREFIXE_QR_CLIENT) ? t.slice(PREFIXE_QR_CLIENT.length) : t
  const code = brut.replace(/\s+/g, '')
  return /^[A-Z0-9]{8}$/.test(code) ? code : null
}

export const nomClient = (c: ClientCollection) => c.nom || c.pseudo || c.email || c.member_code

export async function relais<T>(corps: object): Promise<T> {
  const { data } = await supabase.auth.getSession()
  const jeton = data.session?.access_token
  if (!jeton) throw new Error('Session expirée : reconnectez-vous.')
  const rep = await fetch(`${CAVE_URL}/functions/v1/collection-relais`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${jeton}`, apikey: CAVE_KEY },
    body: JSON.stringify(corps),
  })
  const json = await rep.json().catch(() => ({}))
  if (!rep.ok) throw new Error((json as { error?: string }).error || `Appli cigares indisponible (${rep.status})`)
  return json as T
}

export async function chercherClients(q: string): Promise<ClientCollection[]> {
  const r = await relais<{ clients: ClientCollection[] }>({ action: 'chercher', q })
  return r.clients ?? []
}

/** Allume les cartes des cigares du panier. Renvoie le nombre de cigares reconnus et de nouvelles cartes. */
export type VisiteClient = { id: string | null; lignes: { code: string; num: string | null; nom: string; prix: number; qte: number }[]; total: number; nb_articles: number }

/** Allume les cartes des cigares du panier, et enregistre le passage en caisse (articles, montant) dans l'historique du client. */
export async function debloquerCartes(client: string, codes: string[], visite?: VisiteClient): Promise<{ cigares: number; nouveaux: number }> {
  return relais({ action: 'debloquer', client, codes, visite })
}

/* ---------- Fichier clients (page Clients) ---------- */

export type LigneVisite = { code: string; nom: string; num: string | null; qte: number; prix: number; cigar_id?: string | null }
export type Visite = { id: string; at: string; total: number; nb_articles: number; lignes: LigneVisite[] }
export type AchatCigare = {
  cigar_id: string; marque: string; nom: string; format: string | null; origine: string | null; force: number | null
  fois: number; dernier: string; codes: string[]
}
export type FicheClient = {
  member_code: string; numero: number | null; prenom: string | null; nom: string | null; pseudo: string | null
  telephone: string | null; identifiant: string | null; appli: boolean; cree_par_equipe: boolean; inscrit_le: string
  visites: Visite[]; achats: AchatCigare[]; degustations: number
  journal?: NoteJournal[]; photos?: PhotoCarte[]
}
/* Journal de dégustation du client (privé pour lui dans l'appli cigares, lisible par l'équipe). */
export type NoteJournal = {
  id: string; cigar_id: string; marque: string; nom: string; num: string | null
  le: string; note: number; moment: string | null; accords: string[] | null; commentaire: string | null
}
export type PhotoCarte = { cigar_id: string; path: string; url?: string; marque: string; nom: string }

export async function clientsRecents(): Promise<ClientCollection[]> {
  const r = await relais<{ clients: ClientCollection[] }>({ action: 'recents' })
  return r.clients ?? []
}

export async function ficheClient(code: string): Promise<FicheClient> {
  const r = await relais<{ fiche: FicheClient }>({ action: 'fiche', client: code })
  return { ...r.fiche, visites: (r.fiche.visites ?? []).map(v => ({ ...v, total: Number(v.total) || 0 })), achats: r.fiche.achats ?? [] }
}

export type ClientCree = { member_code: string; numero: number; nom: string; identifiant: string; mot_de_passe: string }

/** Client créé au comptoir (sans appli) : il a tout de suite un n° client et une carte. */
export async function creerClient(prenom: string, nom: string, telephone: string): Promise<ClientCree> {
  const r = await relais<{ client: ClientCree }>({ action: 'creer', prenom, nom, telephone })
  return r.client
}

export async function modifierClient(code: string, champs: { prenom?: string; nom?: string; telephone?: string | null }): Promise<void> {
  await relais({ action: 'modifier', client: code, ...champs })
}

/** Nouveau mot de passe (client qui a perdu son accès à l'appli). Renvoie l'identifiant de connexion. */
export async function motDePasseClient(code: string, motDePasse: string): Promise<string> {
  const r = await relais<{ identifiant: string }>({ action: 'motdepasse', client: code, mot_de_passe: motDePasse })
  return r.identifiant
}

export const nomFiche = (f: FicheClient) => [f.prenom, f.nom].filter(Boolean).join(' ') || f.pseudo || `Client ${f.numero ?? ''}`
