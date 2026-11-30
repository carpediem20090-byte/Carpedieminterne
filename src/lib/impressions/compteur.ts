// Nombre de demandes d'impression « à imprimer » (pastille du menu, accueil).
import { useEffect, useState } from 'react'
import { supabase } from '../supabase'

export function useImpressionsEnAttente(): number {
  const [n, setN] = useState(0)
  useEffect(() => {
    let actif = true
    const charger = async () => {
      const { count } = await supabase
        .from('impressions_demandes')
        .select('id', { count: 'exact', head: true })
        .eq('statut', 'nouvelle')
      if (actif && typeof count === 'number') setN(count)
    }
    charger()
    const t = setInterval(charger, 60000)
    const auRetour = () => document.visibilityState === 'visible' && charger()
    document.addEventListener('visibilitychange', auRetour)
    return () => {
      actif = false
      clearInterval(t)
      document.removeEventListener('visibilitychange', auRetour)
    }
  }, [])
  return n
}
