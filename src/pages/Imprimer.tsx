// Carpe Diem — Page publique « Imprimer » (sans compte).
// Les clients y arrivent par le QR code du comptoir ou par l'icône gardée sur
// leur téléphone. Pensée pour des personnes peu à l'aise : gros boutons, peu
// de choix, tout est automatique.
import { useEffect, useRef, useState } from 'react'
import { traiterFichierImage, type ModeImpression, type PageTraitee } from '../lib/impressions/traitement'
import { empreinteFichier, envoyerDemande, estWord, MAX_FICHIERS, MAX_TAILLE_PDF } from '../lib/impressions/envoi'

type Element =
  | { id: string; fichier: File; type: 'image'; etat: 'travail' | 'pret' | 'erreur'; page?: PageTraitee; empreinte?: string }
  | { id: string; fichier: File; type: 'pdf' | 'word'; etat: 'pret' | 'erreur'; erreur?: string; empreinte?: string }

const CLE_CLIENT = 'cd_impression_client'

function lireClient(): { nom: string; telephone: string } {
  try {
    const v = JSON.parse(localStorage.getItem(CLE_CLIENT) ?? '{}')
    return { nom: v.nom ?? '', telephone: v.telephone ?? '' }
  } catch {
    return { nom: '', telephone: '' }
  }
}

function useApparenceClient() {
  // Icône « Carpe Diem Impression » si le client ajoute la page à son écran d'accueil.
  useEffect(() => {
    const lien = document.querySelector<HTMLLinkElement>('link[rel="manifest"]')
    const ancienManifest = lien?.href
    if (lien) lien.href = '/manifest-imprimer.webmanifest'
    const titreApple = document.querySelector<HTMLMetaElement>('meta[name="apple-mobile-web-app-title"]')
    const ancienTitreApple = titreApple?.content
    if (titreApple) titreApple.content = 'Impression'
    const ancienTitre = document.title
    document.title = 'Carpe Diem — Impression'
    return () => {
      if (lien && ancienManifest) lien.href = ancienManifest
      if (titreApple && ancienTitreApple) titreApple.content = ancienTitreApple
      document.title = ancienTitre
    }
  }, [])
}

const LIBELLE_MODE: Record<ModeImpression, string> = {
  document: 'Noir et blanc',
  photo: 'Couleur',
  original: 'Sans retouche',
}

export default function Imprimer() {
  useApparenceClient()
  const { ouvrir: fenetreInstall, setOuvrir: setFenetreInstall } = useFenetreInstallationAuto()
  const client = lireClient()
  const [elements, setElements] = useState<Element[]>([])
  const [nom, setNom] = useState(client.nom)
  const [telephone, setTelephone] = useState(client.telephone)
  const [copies, setCopies] = useState(1)
  const [message, setMessage] = useState('')
  const [montrerMessage, setMontrerMessage] = useState(false)
  const [envoi, setEnvoi] = useState<{ faits: number; total: number } | null>(null)
  const [erreur, setErreur] = useState<string | null>(null)
  const [termine, setTermine] = useState<number | null>(null)
  const champFichiers = useRef<HTMLInputElement>(null)
  const file = useRef<Promise<void>>(Promise.resolve())

  const enTraitement = elements.some((e) => e.etat === 'travail')
  const prets = elements.filter((e) => e.etat === 'pret')

  function majElement(id: string, maj: (e: Element) => Element) {
    setElements((liste) => liste.map((e) => (e.id === id ? maj(e) : e)))
  }

  function traiter(el: Element & { type: 'image' }, mode?: ModeImpression) {
    // Une image à la fois : les vieux téléphones ont peu de mémoire.
    file.current = file.current.then(async () => {
      try {
        const page = await traiterFichierImage(el.fichier, mode)
        majElement(el.id, (e) => {
          if (e.type === 'image' && e.page) URL.revokeObjectURL(e.page.url)
          return { ...el, etat: 'pret', page }
        })
      } catch {
        majElement(el.id, () => ({ ...el, etat: 'erreur' }))
      }
    })
  }

  async function ajouter(fichiers: FileList | null) {
    if (!fichiers) return
    setErreur(null)
    const liste = Array.from(fichiers)
    if (champFichiers.current) champFichiers.current.value = ''
    const places = MAX_FICHIERS - elements.length
    const choisis = liste.slice(0, Math.max(0, places))
    if (liste.length > places) setErreur(`Maximum ${MAX_FICHIERS} documents par envoi.`)
    // Doublons : le même fichier choisi deux fois n'est gardé qu'une fois.
    const dejaLa = new Set(elements.map((e) => e.empreinte).filter(Boolean) as string[])
    let doublons = 0
    const nouveaux: Element[] = []
    for (const f of choisis) {
      let empreinte: string | undefined
      try {
        empreinte = await empreinteFichier(f)
      } catch {
        empreinte = undefined
      }
      if (empreinte && dejaLa.has(empreinte)) {
        doublons++
        continue
      }
      if (empreinte) dejaLa.add(empreinte)
      const id = crypto.randomUUID()
      const sorte = f.type === 'application/pdf' || /\.pdf$/i.test(f.name) ? 'pdf' : estWord(f.name, f.type) ? 'word' : null
      if (sorte) {
        nouveaux.push(
          f.size > MAX_TAILLE_PDF
            ? { id, fichier: f, type: sorte, etat: 'erreur', erreur: 'Fichier trop lourd : montrez-le au comptoir.', empreinte }
            : { id, fichier: f, type: sorte, etat: 'pret', empreinte }
        )
      } else if (f.type.startsWith('image/') || /\.(jpe?g|png|heic|heif|webp)$/i.test(f.name)) {
        nouveaux.push({ id, fichier: f, type: 'image', etat: 'travail', empreinte })
      }
    }
    if (doublons) {
      setErreur(
        doublons > 1
          ? `${doublons} documents étaient déjà dans la liste : on ne les a pas ajoutés deux fois.`
          : 'Ce document était déjà dans la liste : on ne l’a pas ajouté deux fois.'
      )
    }
    setElements((l) => [...l, ...nouveaux])
    for (const n of nouveaux) if (n.type === 'image') traiter(n)
  }

  function changerMode(el: Element, mode: ModeImpression) {
    if (el.type !== 'image') return
    majElement(el.id, (e) => ({ ...e, etat: 'travail' }) as Element)
    traiter(el, mode)
  }

  function retirer(id: string) {
    setElements((l) => {
      const e = l.find((x) => x.id === id)
      if (e?.type === 'image' && e.page) URL.revokeObjectURL(e.page.url)
      return l.filter((x) => x.id !== id)
    })
  }

  async function envoyer() {
    setErreur(null)
    if (!nom.trim()) {
      setErreur('Indiquez votre prénom ou votre nom, pour qu’on vous reconnaisse au comptoir.')
      return
    }
    if (prets.length === 0) return
    try {
      localStorage.setItem(CLE_CLIENT, JSON.stringify({ nom: nom.trim(), telephone: telephone.trim() }))
    } catch {
      /* stockage indisponible : pas grave */
    }
    setEnvoi({ faits: 0, total: prets.length })
    try {
      await envoyerDemande(
        { nom, telephone, message, copies },
        prets.map((e) =>
          e.type !== 'image'
            ? { blob: e.fichier, type: e.type, mode: null, encre: null, nom: e.fichier.name, empreinte: e.empreinte }
            : {
                blob: e.page!.blob,
                type: 'image' as const,
                mode: e.page!.mode,
                encre: e.page!.encre,
                nom: e.fichier.name,
                largeur: e.page!.largeur,
                hauteur: e.page!.hauteur,
                empreinte: e.empreinte,
              }
        ),
        (faits, total) => setEnvoi({ faits, total })
      )
      setTermine(prets.length)
      elements.forEach((e) => e.type === 'image' && e.page && URL.revokeObjectURL(e.page.url))
      setElements([])
      setMessage('')
      setCopies(1)
    } catch {
      setErreur(
        "Le réseau ne passe pas bien. Vos documents sont toujours là : réessayez dans un instant en touchant « Envoyer au tabac »."
      )
    } finally {
      setEnvoi(null)
    }
  }

  return (
    <div className="min-h-screen bg-creme/40 text-encre">
      <header
        className="bg-havane text-white px-4 py-4 flex items-center gap-3"
        style={{ paddingTop: 'max(1rem, env(safe-area-inset-top))' }}
      >
        <img src="/etiquettes/logo.jpg" alt="" className="w-11 h-11 rounded-full bg-white object-contain" />
        <div>
          <div className="text-xl font-semibold leading-tight">Carpe Diem</div>
          <div className="text-white/80 text-base">Impression de documents</div>
        </div>
      </header>

      <main className="max-w-lg mx-auto px-4 py-5 space-y-5 text-lg" style={{ paddingBottom: 'calc(2rem + env(safe-area-inset-bottom))' }}>
        {termine !== null ? (
          <Confirmation nb={termine} nom={nom} encore={() => setTermine(null)} />
        ) : (
          <>
            <input
              ref={champFichiers}
              type="file"
              multiple
              accept="image/*,application/pdf,.pdf,.doc,.docx,.odt,.rtf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
              className="hidden"
              onChange={(e) => ajouter(e.target.files)}
            />

            {elements.length === 0 ? (
              <div className="space-y-4">
                <p className="text-xl font-medium">Envoyez-nous ce que vous voulez imprimer.</p>
                <p className="text-encre/70">
                  Photos, captures d’écran, fichiers PDF ou Word. On s’occupe du recadrage.
                </p>
                <button
                  onClick={() => champFichiers.current?.click()}
                  className="w-full bg-havane text-white rounded-2xl py-6 text-2xl font-semibold shadow"
                >
                  📄 Choisir mes documents
                </button>
              </div>
            ) : (
              <>
                <section className="space-y-3">
                  <h2 className="text-xl font-semibold">
                    {elements.length} document{elements.length > 1 ? 's' : ''}
                  </h2>
                  <ul className="space-y-3">
                    {elements.map((e, i) => (
                      <li key={e.id} className="bg-white rounded-2xl shadow-sm p-3 flex gap-3">
                        <div className="w-24 h-32 flex-none bg-gray-100 rounded-lg overflow-hidden flex items-center justify-center border border-gray-200">
                          {e.type !== 'image' ? (
                            <span className="text-4xl">{e.type === 'word' ? '📝' : '📄'}</span>
                          ) : e.etat === 'travail' ? (
                            <span className="text-sm text-encre/60 text-center px-1">Préparation…</span>
                          ) : e.page ? (
                            <img src={e.page.url} alt="" className="w-full h-full object-contain bg-white" />
                          ) : (
                            <span className="text-3xl">⚠️</span>
                          )}
                        </div>
                        <div className="flex-1 min-w-0 space-y-2">
                          <div className="flex items-start justify-between gap-2">
                            <span className="font-medium">Page {i + 1}</span>
                            <button onClick={() => retirer(e.id)} className="text-corail text-base underline">
                              Retirer
                            </button>
                          </div>
                          {e.type !== 'image' && (
                            <p className="text-base text-encre/70 break-words">
                              {e.etat === 'erreur' ? e.erreur : e.type === 'word' ? 'Fichier Word' : 'Fichier PDF'}
                            </p>
                          )}
                          {e.type === 'image' && e.etat === 'erreur' && (
                            <p className="text-base text-corail">Image illisible. Essayez une autre.</p>
                          )}
                          {e.type === 'image' && e.page && e.etat !== 'erreur' && (
                            <div className="flex flex-wrap gap-1.5">
                              {(['document', 'photo', 'original'] as ModeImpression[]).map((m) => (
                                <button
                                  key={m}
                                  disabled={e.etat === 'travail'}
                                  onClick={() => changerMode(e, m)}
                                  className={`text-sm rounded-full px-3 py-1.5 border ${
                                    e.page!.mode === m
                                      ? 'bg-havane text-white border-havane'
                                      : 'bg-white text-encre/70 border-gray-300'
                                  }`}
                                >
                                  {LIBELLE_MODE[m]}
                                </button>
                              ))}
                            </div>
                          )}
                        </div>
                      </li>
                    ))}
                  </ul>
                  {elements.length < MAX_FICHIERS && (
                    <button
                      onClick={() => champFichiers.current?.click()}
                      className="w-full border-2 border-dashed border-havane/40 text-havane rounded-2xl py-4 font-medium"
                    >
                      ➕ Ajouter d’autres documents
                    </button>
                  )}
                </section>

                <section className="bg-white rounded-2xl shadow-sm p-4 space-y-4">
                  <label className="block">
                    <span className="block font-medium mb-1">Votre prénom ou nom</span>
                    <input
                      value={nom}
                      onChange={(e) => setNom(e.target.value)}
                      maxLength={60}
                      autoComplete="name"
                      className="w-full rounded-xl border border-gray-300 px-4 py-3 text-lg"
                      placeholder="Ex. : Mme Santoni"
                    />
                  </label>
                  <label className="block">
                    <span className="block font-medium mb-1">
                      Téléphone <span className="text-encre/50 font-normal">(facultatif)</span>
                    </span>
                    <input
                      value={telephone}
                      onChange={(e) => setTelephone(e.target.value)}
                      maxLength={20}
                      type="tel"
                      autoComplete="tel"
                      className="w-full rounded-xl border border-gray-300 px-4 py-3 text-lg"
                    />
                  </label>
                  <div>
                    <span className="block font-medium mb-1">Nombre d’exemplaires</span>
                    <div className="flex items-center gap-4">
                      <button
                        onClick={() => setCopies((c) => Math.max(1, c - 1))}
                        className="w-14 h-14 rounded-full bg-creme text-3xl font-semibold"
                        aria-label="Moins"
                      >
                        −
                      </button>
                      <span className="text-3xl font-semibold w-10 text-center">{copies}</span>
                      <button
                        onClick={() => setCopies((c) => Math.min(20, c + 1))}
                        className="w-14 h-14 rounded-full bg-creme text-3xl font-semibold"
                        aria-label="Plus"
                      >
                        +
                      </button>
                    </div>
                  </div>
                  {montrerMessage ? (
                    <label className="block">
                      <span className="block font-medium mb-1">Un mot pour le tabac</span>
                      <textarea
                        value={message}
                        onChange={(e) => setMessage(e.target.value)}
                        maxLength={300}
                        rows={2}
                        className="w-full rounded-xl border border-gray-300 px-4 py-3 text-lg"
                        placeholder="Ex. : en couleur s’il vous plaît"
                      />
                    </label>
                  ) : (
                    <button onClick={() => setMontrerMessage(true)} className="text-havane underline text-base">
                      Ajouter un mot pour le tabac
                    </button>
                  )}
                </section>

                {erreur && <p className="bg-corail/10 text-corail rounded-xl p-3 text-base">{erreur}</p>}

                <button
                  onClick={envoyer}
                  disabled={!!envoi || enTraitement || prets.length === 0}
                  className="w-full bg-laiton text-white rounded-2xl py-6 text-2xl font-semibold shadow disabled:opacity-60"
                >
                  {envoi
                    ? `Envoi en cours… ${envoi.faits}/${envoi.total}`
                    : enTraitement
                      ? 'Préparation des pages…'
                      : '📨 Envoyer au tabac'}
                </button>
                {envoi && (
                  <p className="text-center text-base text-encre/60">
                    Gardez cette page ouverte jusqu’au message de confirmation.
                  </p>
                )}
              </>
            )}
            {elements.length === 0 && erreur && (
              <p className="bg-corail/10 text-corail rounded-xl p-3 text-base">{erreur}</p>
            )}
          </>
        )}
        <AideEcranAccueil ouvrirFenetre={() => setFenetreInstall(true)} />
      </main>
      <FenetreInstallation ouvrir={fenetreInstall} fermer={() => setFenetreInstall(false)} />
    </div>
  )
}

function Confirmation({ nb, nom, encore }: { nb: number; nom: string; encore: () => void }) {
  return (
    <div className="space-y-5 text-center py-4">
      <div className="text-7xl">✅</div>
      <p className="text-2xl font-semibold">C’est envoyé !</p>
      <p className="text-xl">
        Le tabac a bien reçu {nb > 1 ? `vos ${nb} documents` : 'votre document'}.
      </p>
      <p className="text-lg text-encre/70">
        Au comptoir, donnez simplement votre nom : <strong>{nom.trim()}</strong>.
      </p>
      <button onClick={encore} className="w-full bg-havane text-white rounded-2xl py-5 text-xl font-semibold">
        Envoyer d’autres documents
      </button>
    </div>
  )
}

// ───────────────────────── Installation de l'icône ─────────────────────────

type EvenementInstall = Event & { prompt: () => Promise<void>; userChoice?: Promise<{ outcome: string }> }
type FenetreAvecInstall = Window & { __propositionInstallation?: EvenementInstall | null }

const CLE_REFUS = 'cd_impression_install_plus_tard'

function estInstallee() {
  return (
    window.matchMedia?.('(display-mode: standalone)').matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  )
}

function plateforme(): 'iphone' | 'iphone-autre' | 'android' {
  const ua = navigator.userAgent
  const ios = /iphone|ipad|ipod/i.test(ua) || (/macintosh/i.test(ua) && navigator.maxTouchPoints > 1)
  if (!ios) return 'android'
  // Sur iPhone, seul Safari sait ajouter une page à l'écran d'accueil facilement.
  return /crios|fxios|edgios|opios|gsa\//i.test(ua) ? 'iphone-autre' : 'iphone'
}

/** Proposition d'installation Android (gardée dès le chargement dans index.html). */
function useInstallation() {
  const [proposition, setProposition] = useState<EvenementInstall | null>(
    () => (window as FenetreAvecInstall).__propositionInstallation ?? null
  )
  const [installee, setInstallee] = useState(estInstallee)
  useEffect(() => {
    const dispo = () => setProposition((window as FenetreAvecInstall).__propositionInstallation ?? null)
    const fini = () => {
      setInstallee(true)
      ;(window as FenetreAvecInstall).__propositionInstallation = null
      setProposition(null)
    }
    window.addEventListener('installation-possible', dispo)
    window.addEventListener('appinstalled', fini)
    return () => {
      window.removeEventListener('installation-possible', dispo)
      window.removeEventListener('appinstalled', fini)
    }
  }, [])
  async function installer() {
    if (!proposition) return false
    await proposition.prompt()
    const choix = await proposition.userChoice?.catch(() => null)
    ;(window as FenetreAvecInstall).__propositionInstallation = null
    setProposition(null)
    if (choix?.outcome === 'accepted') setInstallee(true)
    return true
  }
  return { proposition, installee, installer }
}

/** Icône « Partager » d'iOS (carré avec flèche vers le haut). */
function IconePartager() {
  return (
    <svg viewBox="0 0 24 24" className="inline w-6 h-6 -mt-1 text-[#007AFF]" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-label="Partager">
      <path d="M12 3v12" />
      <path d="M8 7l4-4 4 4" />
      <path d="M6 11H5a1 1 0 0 0-1 1v8a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-8a1 1 0 0 0-1-1h-1" />
    </svg>
  )
}

function IconeAjouter() {
  return (
    <svg viewBox="0 0 24 24" className="inline w-6 h-6 -mt-1" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-label="Ajouter">
      <rect x="3" y="3" width="18" height="18" rx="4" />
      <path d="M12 8v8M8 12h8" />
    </svg>
  )
}

/**
 * Fenêtre qui s'ouvre toute seule à l'arrivée (QR code) pour proposer de
 * garder l'appli sur le téléphone. Android : bouton « Installer » direct.
 * iPhone : Apple ne permet pas l'installation automatique, on montre les gestes.
 * « Plus tard » : on ne redemande pas pendant 7 jours sur ce téléphone.
 */
function FenetreInstallation({ ouvrir, fermer }: { ouvrir: boolean; fermer: () => void }) {
  const { proposition, installee, installer } = useInstallation()
  if (!ouvrir || installee) return null
  const p = plateforme()

  const plusTard = () => {
    try {
      localStorage.setItem(CLE_REFUS, String(Date.now()))
    } catch {
      /* rien */
    }
    fermer()
  }

  return (
    <div className="fixed inset-0 z-50 bg-black/50 flex items-end justify-center" onClick={plusTard}>
      <div
        className="bg-white w-full max-w-lg rounded-t-3xl p-6 space-y-5 text-lg shadow-2xl"
        style={{ paddingBottom: 'calc(1.5rem + env(safe-area-inset-bottom))' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-4">
          <img src="/icon-192.png" alt="" className="w-16 h-16 rounded-2xl shadow" />
          <div>
            <p className="text-xl font-semibold text-havane leading-tight">Gardez Carpe Diem sur votre téléphone</p>
            <p className="text-base text-encre/70 mt-1">
              Une icône sur votre écran pour nous envoyer vos documents, même de chez vous.
            </p>
          </div>
        </div>

        {p === 'android' && proposition ? (
          <button
            onClick={async () => {
              await installer()
              fermer()
            }}
            className="w-full bg-havane text-white rounded-2xl py-5 text-2xl font-semibold shadow"
          >
            📲 Installer
          </button>
        ) : p === 'android' ? (
          <ol className="space-y-3 bg-creme/60 rounded-2xl p-4">
            <li>
              1. Touchez les <strong>3 petits points ⋮</strong> en haut à droite.
            </li>
            <li>
              2. Touchez <strong>« Ajouter à l’écran d’accueil »</strong> (ou « Installer l’application »).
            </li>
          </ol>
        ) : p === 'iphone' ? (
          <ol className="space-y-3 bg-creme/60 rounded-2xl p-4">
            <li>
              1. Touchez <IconePartager /> <strong>Partager</strong>, en bas de l’écran
              <span className="block text-base text-encre/60">(sur les iPhone récents : touchez d’abord <strong>•••</strong> en bas à droite)</span>
            </li>
            <li>
              2. Descendez et touchez <IconeAjouter /> <strong>« Sur l’écran d’accueil »</strong>.
            </li>
            <li>
              3. Touchez <strong>« Ajouter »</strong> en haut à droite.
            </li>
          </ol>
        ) : (
          <p className="bg-creme/60 rounded-2xl p-4">
            Ouvrez cette page dans <strong>Safari</strong> (la boussole bleue), puis touchez <IconePartager />{' '}
            <strong>Partager</strong> → <strong>« Sur l’écran d’accueil »</strong>.
          </p>
        )}

        <button onClick={plusTard} className="w-full text-encre/60 text-base py-2 underline">
          {p === 'android' && proposition ? 'Plus tard' : 'J’ai compris'}
        </button>
      </div>
    </div>
  )
}

/** Ouverture automatique à l'arrivée, sauf si déjà installée ou refusée il y a moins de 7 jours. */
function useFenetreInstallationAuto() {
  const [ouvrir, setOuvrir] = useState(false)
  useEffect(() => {
    if (estInstallee()) return
    let refus = 0
    try {
      refus = Number(localStorage.getItem(CLE_REFUS) || 0)
    } catch {
      /* rien */
    }
    if (Date.now() - refus < 7 * 86400000) return
    const t = setTimeout(() => setOuvrir(true), 1200)
    return () => clearTimeout(t)
  }, [])
  return { ouvrir, setOuvrir }
}

/** Lien discret en bas de page pour rouvrir la fenêtre. */
function AideEcranAccueil({ ouvrirFenetre }: { ouvrirFenetre: () => void }) {
  if (estInstallee()) return null
  return (
    <button
      onClick={ouvrirFenetre}
      className="w-full bg-white/70 rounded-2xl p-4 text-base text-havane font-medium border border-havane/10"
    >
      📲 Garder cette page sur mon téléphone
    </button>
  )
}
