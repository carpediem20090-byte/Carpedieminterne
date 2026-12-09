// Filet de sécurité (9 déc. 2026) : plus jamais d'écran blanc.
// 1) Après une mise en ligne, un téléphone resté ouvert peut chercher un morceau de l'ancienne
//    version (supprimé) → on recharge une fois la page pour prendre la nouvelle version.
// 2) Toute autre erreur affiche un écran « Recharger » avec le message, au lieu d'une page blanche.
import { Component, lazy, type ComponentType, type ReactNode } from 'react'

const CLE = 'cd_rechargement_maj'

const estMorceauManquant = (e: unknown) =>
  /dynamically imported module|Importing a module script failed|Failed to fetch|error loading dynamically|ChunkLoadError|Load failed/i.test(
    String((e as Error)?.message ?? e)
  )

/** Recharge la page une seule fois par minute (évite une boucle si le réseau est coupé). */
export function rechargerPourMiseAJour(): boolean {
  try {
    const dernier = Number(sessionStorage.getItem(CLE) || 0)
    if (Date.now() - dernier < 60_000) return false
    sessionStorage.setItem(CLE, String(Date.now()))
  } catch {
    /* stockage indisponible : on recharge quand même */
  }
  window.location.reload()
  return true
}

/** Comme React.lazy, mais recharge la page si le morceau de code n'existe plus (nouvelle version en ligne). */
export function lazySur<T extends ComponentType<object>>(charger: () => Promise<{ default: T }>) {
  return lazy(() =>
    charger().catch((e) => {
      if (estMorceauManquant(e) && rechargerPourMiseAJour()) return new Promise<{ default: T }>(() => {})
      throw e
    })
  )
}

// Vite signale aussi les échecs de préchargement
if (typeof window !== 'undefined') {
  window.addEventListener('vite:preloadError', (ev) => {
    if (rechargerPourMiseAJour()) ev.preventDefault()
  })
}

export class FiletSecurite extends Component<{ children: ReactNode }, { erreur: Error | null }> {
  state = { erreur: null as Error | null }

  static getDerivedStateFromError(erreur: Error) {
    return { erreur }
  }

  componentDidCatch(erreur: Error) {
    if (estMorceauManquant(erreur)) rechargerPourMiseAJour()
  }

  render() {
    const { erreur } = this.state
    if (!erreur) return this.props.children
    return (
      <div className="min-h-screen flex flex-col items-center justify-center gap-4 p-6 text-center bg-creme">
        <div className="text-4xl">🔄</div>
        <h1 className="text-lg font-semibold text-havane">L'appli doit être rechargée</h1>
        <p className="text-sm text-encre/70 max-w-xs">
          Une nouvelle version vient sûrement d'être mise en ligne. Touchez « Recharger ». Si ça recommence, envoyez une capture de cet écran.
        </p>
        <button
          onClick={() => {
            try { sessionStorage.removeItem(CLE) } catch { /* rien */ }
            window.location.reload()
          }}
          className="rounded-xl bg-havane text-white px-6 py-3 font-semibold"
        >
          Recharger
        </button>
        <p className="text-[11px] text-encre/40 break-all max-w-xs">{String(erreur.message || erreur).slice(0, 200)}</p>
      </div>
    )
  }
}
