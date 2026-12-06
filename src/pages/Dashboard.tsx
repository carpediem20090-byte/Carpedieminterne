// Carpe Diem — Accueil.
// Volontairement simple (30 nov. 2026) : seulement les outils vraiment
// utilisés par l'équipe (liste ACCUEIL dans src/lib/menu.ts). Tout le reste
// est dans « Plus ».
import { Link } from 'react-router-dom'
import { useAuth } from '../contexts/AuthContext'
import { ACCUEIL, outil } from '../lib/menu'
import { useImpressionsEnAttente } from '../lib/impressions/compteur'
import { useMessagesNonLus } from '../lib/messagesClients'
import { useCommentairesNonLus } from '../lib/actusClients'

function resumePanier(): string {
  try {
    const ps = JSON.parse(localStorage.getItem('cd_paniers_cave') || '[]') as { lignes: { qte: number }[] }[]
    const n = ps.reduce((s, p) => s + p.lignes.reduce((t, l) => t + l.qte, 0), 0)
    return n ? `${n} article${n > 1 ? 's' : ''} en cours` : outil('/panier').description!
  } catch {
    return outil('/panier').description!
  }
}

export default function Dashboard() {
  const { profile } = useAuth()
  const aImprimer = useImpressionsEnAttente()
  const nonLus = useMessagesNonLus()
  const commentaires = useCommentairesNonLus()

  const sousTitre = (to: string) => {
    if (to === '/panier') return resumePanier()
    if (to === '/messages') return nonLus ? `${nonLus} message${nonLus > 1 ? 's' : ''} non lu${nonLus > 1 ? 's' : ''}` : 'Aucun nouveau message'
    if (to === '/actus-clients') return commentaires ? `${commentaires} nouveau${commentaires > 1 ? 'x' : ''} commentaire${commentaires > 1 ? 's' : ''}` : outil(to).description!
    if (to === '/impressions')
      return aImprimer ? `${aImprimer} demande${aImprimer > 1 ? 's' : ''} à imprimer` : 'Rien à imprimer pour le moment'
    return outil(to).description ?? ''
  }

  const couleurs = ['bg-laiton text-white', 'bg-havane text-white', 'bg-white text-encre']

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-lg font-semibold text-havane">
          Bonjour{profile ? ` ${profile.full_name.split(' ')[0]}` : ''}
        </h1>
        <p className="text-sm text-encre/60">
          {new Date().toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })}
        </p>
      </div>

      {ACCUEIL.map((to, i) => {
        const o = outil(to)
        const alerte = (to === '/impressions' && aImprimer > 0) || (to === '/messages' && nonLus > 0) || (to === '/actus-clients' && commentaires > 0)
        return (
          <Link
            key={to}
            to={to}
            className={`flex items-center gap-4 rounded-2xl shadow-sm p-5 ${couleurs[i % couleurs.length]}`}
          >
            <span className="text-4xl">{o.icon}</span>
            <span className="flex-1">
              <span className="block text-lg font-semibold">{o.court === 'Cave' ? 'Panier cave' : o.label}</span>
              <span className={`block text-sm ${alerte ? 'font-semibold' : 'opacity-90'}`}>
                {alerte && '🔴 '}
                {sousTitre(to)}
              </span>
            </span>
            <span className="text-3xl opacity-80">›</span>
          </Link>
        )
      })}

      <Link
        to="/plus"
        className="block bg-white rounded-2xl shadow-sm p-4 text-center text-sm font-medium text-havane"
      >
        ➕ Tous les autres outils
      </Link>
    </div>
  )
}
