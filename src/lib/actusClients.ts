// Fil d'actus des clients (appli cigares) : l'équipe publie ici, les clients réagissent et commentent là-bas.
// Tout passe par le relais sécurisé de l'appli cigares (actions actus_*).
import { useEffect, useState } from 'react'
import { supabase } from './supabase'
import { relais } from './collectionClients'
import { CAVE_KEY, CAVE_URL } from './etiquettes/cave'

export type PostActu = {
  id: string; titre: string | null; texte: string; photos: string[]; statut: 'brouillon' | 'publie'
  source: 'equipe' | 'assistant'; auteur: string | null; publie_le: string | null; cree_le: string
  reactions: Record<string, number>; nb_commentaires: number
}
export type CommentaireActu = { id: string; contenu: string; nom_affiche: string | null; equipe: boolean; cree_le: string }

export const photoActu = (path: string) => `${CAVE_URL}/storage/v1/object/public/actus/${path}`

export const listeActus = async () => (await relais<{ posts: PostActu[] }>({ action: 'actus_liste' })).posts
export type Reaction = { emoji: string; nom: string; numero: number | null; le: string }
export const detailActu = (id: string) =>
  relais<{ post: PostActu; commentaires: CommentaireActu[]; reactions: Record<string, number>; qui?: Reaction[] }>({ action: 'actus_post', id })
export const enregistrerActu = (p: { id?: string; titre: string; texte: string; photos: string[]; publier: boolean }) =>
  relais<{ id: string; notifies: number }>({ action: 'actus_enregistrer', ...p })
export const supprimerActu = (id: string) => relais({ action: 'actus_supprimer', id })
export const commenterActu = (id: string, texte: string) => relais({ action: 'actus_commenter', id, texte })
export const supprimerCommentaireActu = (id: string) => relais({ action: 'actus_supprimer_commentaire', id })

/** Réduit la photo (1600 px max, JPEG) puis la dépose directement dans l'appli cigares. Renvoie son chemin. */
export async function deposerPhotoActu(fichier: File): Promise<string> {
  const img = await createImageBitmap(fichier)
  const k = Math.min(1, 1600 / Math.max(img.width, img.height))
  const c = document.createElement('canvas')
  c.width = Math.round(img.width * k); c.height = Math.round(img.height * k)
  c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height)
  const blob: Blob = await new Promise((ok, ko) => c.toBlob(b => (b ? ok(b) : ko(new Error('Photo illisible'))), 'image/jpeg', 0.85))
  const { path, signedUrl } = await relais<{ path: string; signedUrl: string }>({ action: 'actus_photo', nom: 'photo.jpg' })
  const rep = await fetch(signedUrl, { method: 'PUT', headers: { 'Content-Type': 'image/jpeg', apikey: CAVE_KEY }, body: blob })
  if (!rep.ok) throw new Error(`Photo non envoyée (${rep.status})`)
  return path
}

export const estVideo = (path: string) => /\.(mp4|mov|webm)$/i.test(path)
export const VIDEO_MAX_MO = 50

/** Envoie une vidéo telle quelle (50 Mo max), avec l'avancement en % pour la barre de progression. */
export async function deposerVideoActu(fichier: File, avancement: (pct: number) => void): Promise<string> {
  if (fichier.size > VIDEO_MAX_MO * 1024 * 1024)
    throw new Error(`Vidéo trop lourde (${Math.round(fichier.size / 1048576)} Mo, maximum ${VIDEO_MAX_MO} Mo). Coupez-la ou filmez plus court.`)
  const ext = /quicktime/.test(fichier.type) || /\.mov$/i.test(fichier.name) ? 'mov' : /webm/.test(fichier.type) ? 'webm' : 'mp4'
  const type = ext === 'mov' ? 'video/quicktime' : ext === 'webm' ? 'video/webm' : 'video/mp4'
  const { path, signedUrl } = await relais<{ path: string; signedUrl: string }>({ action: 'actus_photo', nom: `video.${ext}` })
  await new Promise<void>((ok, ko) => {
    const xhr = new XMLHttpRequest()
    xhr.open('PUT', signedUrl)
    xhr.setRequestHeader('Content-Type', type)
    xhr.setRequestHeader('apikey', CAVE_KEY)
    xhr.upload.onprogress = (e) => e.lengthComputable && avancement(Math.round((e.loaded / e.total) * 100))
    xhr.onload = () => (xhr.status < 300 ? ok() : ko(new Error(`Vidéo non envoyée (${xhr.status})`)))
    xhr.onerror = () => ko(new Error('Vidéo non envoyée : connexion coupée. Réessayez en Wi-Fi.'))
    xhr.send(fichier)
  })
  return path
}

/** Commentaires de clients pas encore vus par l'équipe (pastille). */
export function useCommentairesNonLus(): number {
  const [n, setN] = useState(0)
  useEffect(() => {
    let actif = true
    const charger = async () => {
      const { count } = await supabase.from('actus_commentaires_recus').select('id', { count: 'exact', head: true }).is('lu_le', null)
      if (actif && typeof count === 'number') setN(count)
    }
    charger()
    const t = setInterval(charger, 60000)
    window.addEventListener('cd-actus-lus', charger)
    return () => { actif = false; clearInterval(t); window.removeEventListener('cd-actus-lus', charger) }
  }, [])
  return n
}

export async function marquerCommentairesLus(postId?: string) {
  let q = supabase.from('actus_commentaires_recus').update({ lu_le: new Date().toISOString() }).is('lu_le', null)
  if (postId) q = q.eq('post_id', postId)
  await q
  window.dispatchEvent(new Event('cd-actus-lus'))
}
