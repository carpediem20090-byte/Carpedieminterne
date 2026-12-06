// Messages des clients (appli cigares, page « Nous écrire »).
// La conversation vit dans l'appli cigares ; on la lit et on répond par le relais sécurisé.
// La table locale `messages_clients` reçoit une ligne par message client (notification push + pastille « non lu »).
import { useEffect, useState } from 'react'
import { supabase } from './supabase'
import { relais } from './collectionClients'

export type Conversation = {
  id: string; nom: string | null; numero: number | null; member_code: string | null; telephone: string | null
  dernier: string | null; dernier_le: string | null; non_lu: boolean
  /** réponse préparée par l'assistant, à relire avant d'envoyer */
  brouillon?: string | null
}
export type MessageFil = { id: string; du_client: boolean; auteur: string | null; contenu: string; le: string }

export const listeConversations = async () => (await relais<{ conversations: Conversation[] }>({ action: 'messages' })).conversations
export const filConversation = async (conversation: string) => (await relais<{ messages: MessageFil[] }>({ action: 'fil', conversation })).messages
export const repondre = (conversation: string, texte: string) => relais<{ ok: true }>({ action: 'repondre', conversation, texte })

/** Marque comme lus (pour toute l'équipe) les messages reçus de cette conversation. */
export async function marquerLu(conversation: string, profilId?: string) {
  await supabase.from('messages_clients').update({ lu_le: new Date().toISOString(), lu_par: profilId ?? null })
    .eq('conversation_id', conversation).is('lu_le', null)
  window.dispatchEvent(new Event('cd-messages-lus'))
}

/** Nombre de messages clients pas encore lus (pastille), rafraîchi toutes les 30 s et en direct. */
export function useMessagesNonLus(): number {
  const [n, setN] = useState(0)
  useEffect(() => {
    let actif = true
    const charger = async () => {
      const { count } = await supabase.from('messages_clients').select('id', { count: 'exact', head: true }).is('lu_le', null)
      if (actif && typeof count === 'number') setN(count)
    }
    charger()
    const t = setInterval(charger, 30000)
    const auRetour = () => document.visibilityState === 'visible' && charger()
    document.addEventListener('visibilitychange', auRetour)
    window.addEventListener('cd-messages-lus', charger)
    return () => {
      actif = false; clearInterval(t)
      document.removeEventListener('visibilitychange', auRetour)
      window.removeEventListener('cd-messages-lus', charger)
    }
  }, [])
  return n
}
