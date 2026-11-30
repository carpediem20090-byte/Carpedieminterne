// Carpe Diem — Service d'impression : envoi d'une demande et outils communs.
import { supabase } from '../supabase'
import type { ModeImpression } from './traitement'

export const BUCKET_IMPRESSIONS = 'impressions'
/** Les demandes et leurs fichiers sont effacés 48 h après leur arrivée. */
export const DUREE_CONSERVATION_HEURES = 48
export const MAX_FICHIERS = 60
export const MAX_TAILLE_PDF = 15 * 1024 * 1024

export type FichierDemande = {
  chemin: string
  type: 'image' | 'pdf' | 'word'
  mode: ModeImpression | null // null pour un PDF
  encre: number | null // part d'encre de la page (images)
  nom: string
  largeur?: number
  hauteur?: number
  a_traiter?: boolean // image reçue par mail, pas encore nettoyée
  empreinte?: string // SHA-256 du fichier d'origine : repère les doublons
  a_convertir?: boolean // fichier Word pas encore converti en PDF
  converti?: boolean // PDF obtenu à partir d'un fichier Word (original = le Word)
  couleurs?: boolean[] // pour chaque page : en couleur ? (détecté par l'appli, pour le prix)
  original?: string // pièce jointe d'origine (mail), pour changer de mode
  illisible?: boolean // format que le navigateur ne sait pas ouvrir (ex. HEIC)
}

export type DemandeImpression = {
  id: string
  nom: string
  telephone: string | null
  message: string | null
  copies: number
  fichiers: FichierDemande[]
  statut: 'nouvelle' | 'imprimee'
  source: 'page' | 'mail'
  expediteur?: string | null
  nb_mails?: number
  cree_le: string
  imprimee_le: string | null
  imprimee_par: string | null
  profiles?: { full_name: string } | null
}

export type ElementAEnvoyer = {
  blob: Blob
  type: 'image' | 'pdf' | 'word'
  mode: ModeImpression | null
  encre: number | null
  nom: string
  largeur?: number
  hauteur?: number
  empreinte?: string
}

export const TYPES_WORD: Record<string, string> = {
  doc: 'application/msword',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  odt: 'application/vnd.oasis.opendocument.text',
  rtf: 'application/rtf',
}
export const estWord = (nom: string, type = '') =>
  /\.(docx?|odt|rtf)$/i.test(nom) || Object.values(TYPES_WORD).includes(type)

const pause = (ms: number) => new Promise((r) => setTimeout(r, ms))

/** Dépose un fichier en réessayant (réseau faible dans le tabac). */
async function deposerAvecReprises(chemin: string, blob: Blob, type: string) {
  let derniereErreur: unknown = null
  for (let essai = 0; essai < 6; essai++) {
    if (essai > 0) await pause(Math.min(15000, 1500 * 2 ** (essai - 1)))
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      derniereErreur = new Error('Pas de réseau')
      continue
    }
    const { error } = await supabase.storage.from(BUCKET_IMPRESSIONS).upload(chemin, blob, {
      contentType: type,
      upsert: false,
    })
    if (!error) return
    // Déjà déposé lors d'un essai précédent coupé en route : c'est bon.
    if (/exists|duplicate/i.test(error.message)) return
    derniereErreur = error
  }
  throw derniereErreur instanceof Error ? derniereErreur : new Error("L'envoi n'a pas abouti")
}

/**
 * Envoie tous les fichiers puis enregistre la demande. La demande n'apparaît
 * côté équipe qu'une fois TOUS les fichiers arrivés.
 */
export async function envoyerDemande(
  infos: { nom: string; telephone: string; message: string; copies: number },
  elements: ElementAEnvoyer[],
  surProgression: (faits: number, total: number) => void
): Promise<string> {
  const id = crypto.randomUUID()
  const fichiers: FichierDemande[] = []
  surProgression(0, elements.length)
  for (let i = 0; i < elements.length; i++) {
    const e = elements[i]
    const ext =
      e.type === 'pdf' ? 'pdf' : e.type === 'word' ? (e.nom.match(/\.(docx?|odt|rtf)$/i)?.[1] ?? 'docx').toLowerCase() : 'jpg'
    const mime =
      e.type === 'pdf' ? 'application/pdf' : e.type === 'image' ? 'image/jpeg' : TYPES_WORD[ext] ?? TYPES_WORD.docx
    const chemin = `${id}/${String(i + 1).padStart(2, '0')}${e.type === 'word' ? '-origine' : ''}.${ext}`
    await deposerAvecReprises(chemin, e.blob, mime)
    fichiers.push({
      chemin,
      type: e.type,
      mode: e.mode,
      encre: e.encre === null ? null : Math.round(e.encre * 100) / 100,
      nom: e.nom.slice(0, 80),
      largeur: e.largeur,
      hauteur: e.hauteur,
      empreinte: e.empreinte,
      a_convertir: e.type === 'word' ? true : undefined,
    })
    surProgression(i + 1, elements.length)
  }

  let derniereErreur: unknown = null
  for (let essai = 0; essai < 6; essai++) {
    if (essai > 0) await pause(Math.min(15000, 1500 * 2 ** (essai - 1)))
    const { error } = await supabase.from('impressions_demandes').insert({
      id,
      nom: infos.nom.trim().slice(0, 60),
      telephone: infos.telephone.trim().slice(0, 20) || null,
      message: infos.message.trim().slice(0, 300) || null,
      copies: Math.min(20, Math.max(1, infos.copies)),
      fichiers,
    })
    if (!error) return id
    if (/duplicate key/i.test(error.message)) return id // déjà enregistrée
    derniereErreur = error
  }
  throw derniereErreur instanceof Error ? derniereErreur : new Error("L'envoi n'a pas abouti")
}

/** Empreinte SHA-256 (hexadécimal) d'un fichier : deux fichiers identiques ont la même. */
export async function empreinteFichier(donnees: Blob | ArrayBuffer): Promise<string> {
  const octets = donnees instanceof Blob ? await donnees.arrayBuffer() : donnees
  const h = await crypto.subtle.digest('SHA-256', octets)
  return Array.from(new Uint8Array(h), (b) => b.toString(16).padStart(2, '0')).join('')
}

/** Pour chaque page : numéro (1, 2…) de la première page identique, ou null. */
export function reperesDoublons(fichiers: { empreinte?: string }[]): (number | null)[] {
  const premiere = new Map<string, number>()
  return fichiers.map((f, i) => {
    if (!f.empreinte) return null
    const p = premiere.get(f.empreinte)
    if (p === undefined) {
      premiere.set(f.empreinte, i)
      return null
    }
    return p + 1
  })
}
