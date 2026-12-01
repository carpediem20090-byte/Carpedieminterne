import { useState } from 'react'
import { creerClient, type ClientCree } from '../lib/collectionClients'
import { carteFidelitePdf } from '../lib/clients/carte'

// Création d'un client au comptoir (sans appli) + impression de sa carte de fidélité.
// Utilisé par la page Clients et par le choix du client dans le Panier cave.

/** Carte de fidélité papier : en pause (demande du patron, 1er déc. 2026) — priorité à l'appli cigares. Mettre à true pour la réactiver. */
export const CARTE_PAPIER = false


export function NouveauClient({ fermer, cree }: { fermer: () => void; cree: (c: ClientCree) => void }) {
  const [prenom, setPrenom] = useState('')
  const [nom, setNom] = useState('')
  const [tel, setTel] = useState('')
  const [enCours, setEnCours] = useState(false)
  const [erreur, setErreur] = useState<string | null>(null)
  const [fait, setFait] = useState<ClientCree | null>(null)

  async function valider() {
    if (!prenom.trim() || !nom.trim()) { setErreur('Prénom et nom'); return }
    setEnCours(true); setErreur(null)
    try { setFait(await creerClient(prenom.trim(), nom.trim(), tel.trim())) }
    catch (e) { setErreur(e instanceof Error ? e.message : String(e)) }
    finally { setEnCours(false) }
  }

  return (
    <div className="fixed inset-0 z-50 bg-black/40 flex items-end sm:items-center justify-center" onClick={fermer}>
      <div className="bg-white w-full sm:max-w-md rounded-t-2xl sm:rounded-2xl p-4 space-y-3 max-h-[90vh] overflow-y-auto"
        style={{ paddingBottom: 'max(1rem, env(safe-area-inset-bottom))' }} onClick={e => e.stopPropagation()}>
        {fait ? (
          <>
            <h2 className="text-lg font-semibold text-havane">✅ {fait.nom} est enregistré</h2>
            <div className="rounded-xl bg-creme p-4 text-center">
              <p className="text-xs uppercase tracking-widest text-encre/60">N° client</p>
              <p className="text-5xl font-bold text-havane">{fait.numero}</p>
            </div>
            <p className="text-sm text-encre/70">
              Dites-lui son n° client. S'il veut l'appli un jour : il se connecte avec
              « {fait.nom} » et le mot de passe <b>{fait.mot_de_passe}</b>.
            </p>
            {CARTE_PAPIER && <button onClick={() => imprimerCarte({ nom: fait.nom, numero: fait.numero, member_code: fait.member_code })}
              className="w-full rounded-xl bg-laiton text-white font-semibold py-3">🪪 Imprimer sa carte</button>}
            <button onClick={() => cree(fait)} className="w-full rounded-xl bg-havane text-white font-semibold py-3">Ouvrir sa fiche</button>
          </>
        ) : (
          <>
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-semibold text-havane">＋ Nouveau client</h2>
              <button onClick={fermer} className="text-sm text-encre/60 underline">Fermer</button>
            </div>
            <p className="text-xs text-encre/60">Pour un client sans smartphone : il aura un n° client à donner au comptoir. Sinon, proposez-lui plutôt l'appli (affiche QR).</p>
            <div className="grid grid-cols-2 gap-2">
              <input value={prenom} onChange={e => setPrenom(e.target.value)} placeholder="Prénom" autoFocus autoCapitalize="words"
                className="rounded-lg border border-gray-300 px-3 py-3 focus:outline-none focus:ring-2 focus:ring-havane" />
              <input value={nom} onChange={e => setNom(e.target.value)} placeholder="Nom" autoCapitalize="words"
                className="rounded-lg border border-gray-300 px-3 py-3 focus:outline-none focus:ring-2 focus:ring-havane" />
            </div>
            <input value={tel} onChange={e => setTel(e.target.value)} placeholder="Téléphone (conseillé)" type="tel" inputMode="tel"
              className="w-full rounded-lg border border-gray-300 px-3 py-3 focus:outline-none focus:ring-2 focus:ring-havane" />
            {erreur && <p className="text-sm text-corail">{erreur}</p>}
            <button onClick={valider} disabled={enCours} className="w-full rounded-xl bg-havane text-white font-semibold py-3.5 disabled:opacity-50">
              {enCours ? 'Création…' : 'Créer le client'}
            </button>
          </>
        )}
      </div>
    </div>
  )
}


export async function imprimerCarte(c: { nom: string; numero: number | null; member_code: string }) {
  const fenetre = window.open('', '_blank') // ouverte tout de suite (sinon bloquée sur iPhone)
  try {
    const blob = await carteFidelitePdf(c)
    const url = URL.createObjectURL(blob)
    if (fenetre) fenetre.location.href = url
    else window.location.href = url
  } catch (e) {
    fenetre?.close()
    alert('Carte impossible : ' + (e instanceof Error ? e.message : String(e)))
  }
}

