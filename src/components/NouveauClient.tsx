import { useState } from 'react'
import { chercherClients, creerClient, nomClient, type ClientCollection, type ClientCree } from '../lib/collectionClients'
import { carteFidelitePdf } from '../lib/clients/carte'

// Création d'un client au comptoir (sans appli) + impression de sa carte de fidélité.
// Utilisé par la page Clients et par le choix du client dans le Panier cave.

/** Carte de fidélité papier : en pause (demande du patron, 1er déc. 2026) — priorité à l'appli cigares. Mettre à true pour la réactiver. */
export const CARTE_PAPIER = false


// Client qui ne veut pas de QR / d'appli (2 déc. 2026, demande du patron) : prénom, nom, téléphone, PAS de mot de passe.
// Il reçoit un code client à 4 chiffres à redonner à chaque passage ; sinon on le retrouve par les 4 derniers chiffres
// de son téléphone. (Un mot de passe est quand même tiré au hasard côté serveur : il ne sert que si un jour il veut l'appli,
// via « 🔑 Nouveau mot de passe » sur sa fiche.)
export function NouveauClient({ fermer, cree, existant }: {
  fermer: () => void; cree: (c: ClientCree) => void
  existant?: (c: ClientCollection) => void // « C'est lui » quand le téléphone est déjà enregistré
}) {
  const [prenom, setPrenom] = useState('')
  const [nom, setNom] = useState('')
  const [tel, setTel] = useState('')
  const [enCours, setEnCours] = useState(false)
  const [erreur, setErreur] = useState<string | null>(null)
  const [fait, setFait] = useState<ClientCree | null>(null)
  const [doublons, setDoublons] = useState<ClientCollection[] | null>(null)
  const chiffres = tel.replace(/\D/g, '')

  async function valider(forcer = false) {
    if (!prenom.trim() || !nom.trim()) { setErreur('Prénom et nom obligatoires'); return }
    if (chiffres.length < 10) { setErreur('Téléphone obligatoire (10 chiffres) : il sert à le retrouver'); return }
    setEnCours(true); setErreur(null)
    try {
      // Même téléphone déjà enregistré ? (évite les doublons quand le client a oublié qu'il avait un compte)
      if (!forcer) {
        const memes = (await chercherClients(chiffres)).filter(c => (c.telephone ?? '').replace(/\D/g, '').slice(-9) === chiffres.slice(-9))
        if (memes.length) { setDoublons(memes); return }
      }
      setFait(await creerClient(prenom.trim(), nom.trim(), tel.trim()))
    }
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
              <p className="text-xs uppercase tracking-widest text-encre/60">Son code client</p>
              <p className="text-6xl font-bold text-havane tracking-wider">{fait.numero}</p>
            </div>
            <p className="text-sm text-encre/80">
              Donnez-lui ce code : <b>il le redonne à chaque passage</b>. S'il l'oublie, on le retrouve avec les
              4 derniers chiffres de son téléphone (<b>{chiffres.slice(-4)}</b>).
            </p>
            {CARTE_PAPIER && <button onClick={() => imprimerCarte({ nom: fait.nom, numero: fait.numero, member_code: fait.member_code })}
              className="w-full rounded-xl bg-laiton text-white font-semibold py-3">🪪 Imprimer sa carte</button>}
            <button onClick={() => cree(fait)} className="w-full rounded-xl bg-havane text-white font-semibold py-3">Continuer</button>
          </>
        ) : (
          <>
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-semibold text-havane">＋ Créer son compte</h2>
              <button onClick={fermer} className="text-sm text-encre/60 underline">Fermer</button>
            </div>
            <p className="text-xs text-encre/60">Pour un client qui ne veut pas l'appli : pas de mot de passe, il aura un code client à 4 chiffres.</p>
            <div className="grid grid-cols-2 gap-2">
              <input value={prenom} onChange={e => setPrenom(e.target.value)} placeholder="Prénom" autoFocus autoCapitalize="words"
                className="rounded-lg border border-gray-300 px-3 py-3 focus:outline-none focus:ring-2 focus:ring-havane" />
              <input value={nom} onChange={e => setNom(e.target.value)} placeholder="Nom" autoCapitalize="words"
                className="rounded-lg border border-gray-300 px-3 py-3 focus:outline-none focus:ring-2 focus:ring-havane" />
            </div>
            <input value={tel} onChange={e => { setTel(e.target.value); setDoublons(null) }} placeholder="Téléphone" type="tel" inputMode="tel"
              className="w-full rounded-lg border border-gray-300 px-3 py-3 focus:outline-none focus:ring-2 focus:ring-havane" />
            {erreur && <p className="text-sm text-corail">{erreur}</p>}
            {doublons ? (
              <div className="rounded-xl border-2 border-laiton bg-creme p-3 space-y-2">
                <p className="text-sm font-semibold">Ce téléphone est déjà enregistré :</p>
                {doublons.map(c => (
                  <button key={c.member_code} onClick={() => existant?.(c)} disabled={!existant}
                    className="w-full text-left rounded-lg bg-white border px-3 py-2 text-sm">
                    <b className="text-havane">{c.numero}</b> · {nomClient(c)} {existant ? <span className="text-havane underline">— c'est lui</span> : null}
                  </button>
                ))}
                <button onClick={() => valider(true)} disabled={enCours} className="w-full text-sm underline text-encre/60">Non, créer quand même un nouveau client</button>
              </div>
            ) : (
              <button onClick={() => valider()} disabled={enCours} className="w-full rounded-xl bg-havane text-white font-semibold py-3.5 disabled:opacity-50">
                {enCours ? 'Création…' : 'Créer son compte'}
              </button>
            )}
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

