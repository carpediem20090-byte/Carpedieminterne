// Carpe Diem — Onglet équipe « Impressions » : les demandes envoyées par les
// clients depuis /imprimer, déjà nettoyées. On vérifie, on retouche si besoin
// et on imprime un seul PDF.
import { useCallback, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useAuth } from '../contexts/AuthContext'
import {
  BUCKET_IMPRESSIONS,
  DUREE_CONSERVATION_HEURES,
  empreinteFichier,
  reperesDoublons,
  type DemandeImpression,
  type FichierDemande,
} from '../lib/impressions/envoi'
import { afficheQrCode, construirePdf, AUCUN_RECADRAGE, type PagePourPdf, type Recadrage } from '../lib/impressions/pdf'
import { traiterFichierImage, type ModeImpression } from '../lib/impressions/traitement'
import ConnexionOutlook from '../components/ConnexionOutlook'
import { calculerPrix, type Format } from '../lib/impressions/tarifs'
import { imageEnCouleur, pdfEnCouleur } from '../lib/impressions/couleur'
import { QrUnique, eur } from './PanierCave'

const SEUIL_ENCRE = 0.35
const URL_PUBLIQUE = 'https://carpedieminterne.vercel.app/imprimer'

function depuis(date: string) {
  const min = Math.round((Date.now() - new Date(date).getTime()) / 60000)
  if (min < 1) return "à l'instant"
  if (min < 60) return `il y a ${min} min`
  const h = Math.round(min / 60)
  if (h < 24) return `il y a ${h} h`
  return new Date(date).toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' })
}

/** Efface les demandes de plus de 48 h (et leurs fichiers). Le relais mail le fait aussi toutes les 20 s. */
async function nettoyerAnciennes() {
  const limite = new Date(Date.now() - DUREE_CONSERVATION_HEURES * 3600000).toISOString()
  const { data } = await supabase.from('impressions_demandes').select('id, fichiers').lt('cree_le', limite)
  for (const d of (data ?? []) as Pick<DemandeImpression, 'id' | 'fichiers'>[]) {
    await supprimerDemande(d)
  }
}

async function supprimerDemande(d: Pick<DemandeImpression, 'id' | 'fichiers'>) {
  const chemins = d.fichiers.flatMap((f) => (f.original && f.original !== f.chemin ? [f.chemin, f.original] : [f.chemin]))
  if (chemins.length) await supabase.storage.from(BUCKET_IMPRESSIONS).remove(chemins)
  await supabase.from('impressions_demandes').delete().eq('id', d.id)
}

export default function Impressions() {
  const [demandes, setDemandes] = useState<DemandeImpression[]>([])
  const [chargement, setChargement] = useState(true)
  const [erreur, setErreur] = useState<string | null>(null)
  const [vue, setVue] = useState<'nouvelle' | 'imprimee'>('nouvelle')
  const [ouverte, setOuverte] = useState<string | null>(null)
  const [affiche, setAffiche] = useState(false)

  const charger = useCallback(async () => {
    const { data, error } = await supabase
      .from('impressions_demandes')
      .select('*, profiles:imprimee_par(full_name)')
      .order('cree_le', { ascending: false })
    if (error) setErreur(error.message)
    else {
      setErreur(null)
      setDemandes((data ?? []) as DemandeImpression[])
    }
    setChargement(false)
  }, [])

  useEffect(() => {
    nettoyerAnciennes().finally(charger)
    const t = setInterval(charger, 30000) // nouvelles demandes sans recharger
    return () => clearInterval(t)
  }, [charger])

  async function telechargerAffiche() {
    setAffiche(true)
    try {
      const blob = await afficheQrCode(URL_PUBLIQUE)
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = 'Affiche-impressions-Carpe-Diem.pdf'
      a.click()
      setTimeout(() => URL.revokeObjectURL(url), 60000)
    } finally {
      setAffiche(false)
    }
  }

  const liste = demandes.filter((d) => d.statut === vue)
  const nbNouvelles = demandes.filter((d) => d.statut === 'nouvelle').length

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-lg font-semibold text-havane">🖨️ Impressions clients</h1>
        <p className="text-sm text-encre/60">
          Envoyées par les clients avec le QR code ou leur lien. Effacées automatiquement après{' '}
          {DUREE_CONSERVATION_HEURES} heures.
        </p>
      </div>

      <div className="grid grid-cols-2 gap-2">
        <button
          onClick={telechargerAffiche}
          disabled={affiche}
          className="bg-white rounded-xl shadow-sm p-3 text-sm font-medium text-havane"
        >
          {affiche ? 'Préparation…' : '📄 Affiche QR code'}
        </button>
        <Link to="/imprimer" className="bg-white rounded-xl shadow-sm p-3 text-sm font-medium text-havane text-center">
          📷 Envoyer pour un client
        </Link>
      </div>

      <ConnexionOutlook apresReleve={charger} />

      <div className="flex gap-2">
        {(['nouvelle', 'imprimee'] as const).map((v) => (
          <button
            key={v}
            onClick={() => setVue(v)}
            className={`flex-1 rounded-full py-2 text-sm font-medium ${
              vue === v ? 'bg-havane text-white' : 'bg-white text-encre/70'
            }`}
          >
            {v === 'nouvelle' ? `À imprimer${nbNouvelles ? ` (${nbNouvelles})` : ''}` : 'Imprimées'}
          </button>
        ))}
      </div>

      {erreur && <p className="text-sm text-corail">{erreur}</p>}
      {chargement ? (
        <p className="text-sm text-encre/50">Chargement…</p>
      ) : liste.length === 0 ? (
        <p className="text-sm text-encre/50 bg-white rounded-xl p-4">
          {vue === 'nouvelle' ? 'Aucune demande en attente.' : 'Aucune demande imprimée ces derniers jours.'}
        </p>
      ) : (
        <ul className="space-y-3">
          {liste.map((d) => (
            <li key={d.id} className="bg-white rounded-xl shadow-sm">
              <button
                onClick={() => setOuverte(ouverte === d.id ? null : d.id)}
                className="w-full text-left p-4 flex items-start justify-between gap-3"
              >
                <div className="min-w-0">
                  <div className="font-semibold">
                    {d.source === 'mail' && <span title="Reçu par mail">📧 </span>}
                    {d.nom}
                  </div>
                  <div className="text-sm text-encre/60">
                    {d.fichiers.length} document{d.fichiers.length > 1 ? 's' : ''}
                    {(d.nb_mails ?? 1) > 1 && ` (${d.nb_mails} mails)`}
                    {(() => {
                      const n = reperesDoublons(d.fichiers).filter((x) => x !== null).length
                      return n > 0 ? <strong className="text-corail"> · ⚠️ {n} doublon{n > 1 ? 's' : ''}</strong> : null
                    })()}
                    {d.copies > 1 && <strong className="text-corail"> · {d.copies} exemplaires</strong>} ·{' '}
                    {depuis(d.cree_le)}
                  </div>
                  {d.message && <div className="text-sm mt-1 italic">« {d.message} »</div>}
                  {d.statut === 'imprimee' && d.imprimee_le && (
                    <div className="text-xs text-encre/50 mt-1">
                      Imprimée {depuis(d.imprimee_le)}
                      {d.profiles?.full_name ? ` par ${d.profiles.full_name}` : ''}
                    </div>
                  )}
                </div>
                <span className="text-encre/40">{ouverte === d.id ? '▲' : '▼'}</span>
              </button>
              {ouverte === d.id && (
                <DetailDemande
                  demande={d}
                  apresChangement={() => {
                    charger()
                  }}
                  apresSuppression={() => {
                    setOuverte(null)
                    charger()
                  }}
                />
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

type EtatPage = { rotation: number; recadrage: Recadrage | null; retiree: boolean }

export function DetailDemande({
  demande,
  apresChangement,
  apresSuppression,
}: {
  demande: DemandeImpression
  apresChangement: () => void
  apresSuppression: () => void
}) {
  const { profile } = useAuth()
  const [urls, setUrls] = useState<Record<string, string>>({})
  const [etats, setEtats] = useState<EtatPage[]>(() =>
    demande.fichiers.map(() => ({ rotation: 0, recadrage: null, retiree: false }))
  )
  const [copies, setCopies] = useState(demande.copies)
  const ETAT_VIDE: EtatPage = { rotation: 0, recadrage: null, retiree: false }
  const etat = (i: number) => etats[i] ?? ETAT_VIDE
  const [pdf, setPdf] = useState<{ blob: Blob; url: string; nbPages: number; ignores: string[]; enCouleur: string[] } | null>(null)
  const [travail, setTravail] = useState<string | null>(null)
  const [erreur, setErreur] = useState<string | null>(null)
  const [recadrer, setRecadrer] = useState<number | null>(null)
  const [fichiers, setFichiers] = useState<FichierDemande[]>(demande.fichiers)
  const [versionUrls, setVersionUrls] = useState(0)

  // Liens temporaires vers les fichiers (rechargés après un nettoyage).
  useEffect(() => {
    supabase.storage
      .from(BUCKET_IMPRESSIONS)
      .createSignedUrls(
        fichiers.map((f) => f.chemin),
        3600
      )
      .then(({ data }) => {
        const r: Record<string, string> = {}
        for (const x of data ?? []) if (x.path && x.signedUrl) r[x.path] = `${x.signedUrl}&v=${versionUrls}`
        setUrls(r)
      })
  }, [demande.id, versionUrls]) // eslint-disable-line react-hooks/exhaustive-deps

  /** Nettoie une image (reçue par mail) et remplace la version imprimable. */
  async function nettoyer(liste: FichierDemande[], i: number, mode?: ModeImpression): Promise<FichierDemande[]> {
    const f = liste[i]
    const source = f.original ?? f.chemin
    const { data, error } = await supabase.storage.from(BUCKET_IMPRESSIONS).download(source)
    if (error || !data) throw new Error(`Fichier ${i + 1} introuvable`)
    const copie = [...liste]
    try {
      const page = await traiterFichierImage(new File([data], f.nom || source, { type: data.type }), mode)
      URL.revokeObjectURL(page.url)
      const chemin = `${demande.id}/${String(i + 1).padStart(2, '0')}.jpg`
      const { error: e2 } = await supabase.storage
        .from(BUCKET_IMPRESSIONS)
        .upload(chemin, page.blob, { contentType: 'image/jpeg', upsert: true })
      if (e2) throw e2
      copie[i] = {
        ...f,
        chemin,
        original: source,
        mode: page.mode,
        encre: Math.round(page.encre * 100) / 100,
        largeur: page.largeur,
        hauteur: page.hauteur,
        a_traiter: false,
        illisible: false,
        couleurs: undefined,
      }
    } catch {
      // Format que ce téléphone ne sait pas ouvrir (souvent une photo iPhone HEIC).
      copie[i] = { ...f, original: source, a_traiter: false, illisible: true }
    }
    return copie
  }

  /**
   * Enregistre les pages nettoyées SANS perdre les fichiers arrivés entre-temps
   * (mails regroupés pendant que la demande est ouverte) : on repart de la
   * liste actuelle en base et on n'y remplace que les pages qu'on a retouchées.
   */
  async function enregistrerFichiers(liste: FichierDemande[]) {
    const { data } = await supabase.from('impressions_demandes').select('fichiers').eq('id', demande.id).maybeSingle()
    const enBase = ((data?.fichiers as FichierDemande[] | undefined) ?? liste).map((f) => {
      const notre = liste.find((l) => l.chemin === f.chemin || (l.original && l.original === f.chemin) || (f.original && f.original === l.original))
      return notre ?? f
    })
    setFichiers(enBase)
    await supabase.from('impressions_demandes').update({ fichiers: enBase }).eq('id', demande.id)
    setVersionUrls((v) => v + 1)
  }

  // Nouveaux fichiers arrivés pendant que la demande est ouverte (mails regroupés).
  useEffect(() => {
    if (demande.fichiers.length <= fichiers.length) return
    setFichiers((l) => [...l, ...demande.fichiers.slice(l.length)])
    setVersionUrls((v) => v + 1)
  }, [demande.fichiers.length]) // eslint-disable-line react-hooks/exhaustive-deps

  // Images arrivées par mail : nettoyées une fois, à la première ouverture
  // (et quand de nouvelles pages arrivent pendant que la demande est ouverte).
  useEffect(() => {
    const aFaire = fichiers.map((f, i) => (f.a_traiter ? i : -1)).filter((i) => i >= 0)
    if (!aFaire.length) return
    let annule = false
    ;(async () => {
      setTravail('Recadrage des pièces jointes…')
      let liste = fichiers
      try {
        for (const i of aFaire) {
          if (annule) return
          liste = await nettoyer(liste, i)
        }
        if (!annule) await enregistrerFichiers(liste)
      } catch (e) {
        setErreur(e instanceof Error ? e.message : 'Nettoyage impossible')
      } finally {
        if (!annule) setTravail(null)
      }
    })()
    return () => {
      annule = true
    }
  }, [demande.id, fichiers.length]) // eslint-disable-line react-hooks/exhaustive-deps

  // Doublons : empreinte de chaque fichier d'origine (calculée une fois puis
  // enregistrée) ; les copies identiques sont retirées d'office de l'impression.
  const doublons = reperesDoublons(fichiers)
  const dejaRetires = useRef(new Set<number>())
  useEffect(() => {
    const manquants = fichiers.map((f, i) => (f.empreinte ? -1 : i)).filter((i) => i >= 0)
    if (!manquants.length) return
    let annule = false
    ;(async () => {
      const calcules: { chemin: string; empreinte: string }[] = []
      for (const i of manquants) {
        const f = fichiers[i]
        const { data } = await supabase.storage.from(BUCKET_IMPRESSIONS).download(f.original ?? f.chemin)
        if (!data || annule) continue
        calcules.push({ chemin: f.chemin, empreinte: await empreinteFichier(data) })
      }
      if (annule || !calcules.length) return
      const avec = (l: FichierDemande[]) =>
        l.map((f) => {
          const c = calcules.find((x) => x.chemin === f.chemin)
          return c ? { ...f, empreinte: c.empreinte } : f
        })
      setFichiers((l) => avec(l))
      const { data: enBase } = await supabase.from('impressions_demandes').select('fichiers').eq('id', demande.id).maybeSingle()
      if (enBase?.fichiers) {
        await supabase.from('impressions_demandes').update({ fichiers: avec(enBase.fichiers as FichierDemande[]) }).eq('id', demande.id)
      }
    })()
    return () => {
      annule = true
    }
  }, [demande.id, fichiers.length]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    doublons.forEach((d, i) => {
      if (d !== null && !dejaRetires.current.has(i)) {
        dejaRetires.current.add(i)
        majEtat(i, { retiree: true })
      }
    })
  }, [doublons.join(',')]) // eslint-disable-line react-hooks/exhaustive-deps
  const nbDoublons = doublons.filter((d) => d !== null).length

  // Fichiers Word : convertis en PDF par Microsoft (fonction outlook-connexion).
  const conversionLancee = useRef(false)
  const [erreurWord, setErreurWord] = useState<string | null>(null)
  useEffect(() => {
    if (conversionLancee.current || !fichiers.some((f) => f.type === 'word')) return
    conversionLancee.current = true
    ;(async () => {
      setTravail('Conversion du fichier Word en PDF…')
      try {
        const { data, error } = await supabase.functions.invoke('outlook-connexion', {
          body: { action: 'convertir', demande_id: demande.id },
        })
        let message: string | null = null
        if (error) {
          message = error.message
          try {
            const corps = await (error as { context?: Response }).context?.json()
            if (corps?.erreur) message = corps.erreur
          } catch {
            /* message par défaut */
          }
        } else if (data?.erreur) message = data.erreur
        else if (data?.erreurs?.length) message = data.erreurs.join(' · ')
        if (message) setErreurWord(message)
        const { data: d } = await supabase.from('impressions_demandes').select('fichiers').eq('id', demande.id).maybeSingle()
        if (d?.fichiers) {
          setFichiers(d.fichiers as FichierDemande[])
          setVersionUrls((v) => v + 1)
        }
      } finally {
        setTravail(null)
      }
    })()
  }, [demande.id, fichiers.length]) // eslint-disable-line react-hooks/exhaustive-deps

  // ───── Prix : couleur / N&B de chaque page (détecté une fois, enregistré) ─────
  const [format, setFormat] = useState<Format>('A4')
  const [rectoVerso, setRectoVerso] = useState(false)
  const [toutNB, setToutNB] = useState(false)
  const [forcage, setForcage] = useState<Record<number, boolean>>({})
  const [caisse, setCaisse] = useState(false)
  const enAnalyse = useRef(new Set<string>())
  useEffect(() => {
    const aFaire = fichiers
      .map((f, i) => ({ f, i }))
      .filter(({ f }) => !f.couleurs && f.type !== 'word' && !f.a_traiter && !f.illisible && !enAnalyse.current.has(f.chemin))
    if (!aFaire.length) return
    ;(async () => {
      for (const { f } of aFaire) {
        enAnalyse.current.add(f.chemin)
        try {
          const { data } = await supabase.storage.from(BUCKET_IMPRESSIONS).download(f.chemin)
          if (!data) continue
          const couleurs = f.type === 'pdf' ? await pdfEnCouleur(await data.arrayBuffer()) : [await imageEnCouleur(data)]
          const avec = (l: FichierDemande[]) => l.map((x) => (x.chemin === f.chemin ? { ...x, couleurs } : x))
          setFichiers((l) => avec(l))
          const { data: enBase } = await supabase.from('impressions_demandes').select('fichiers').eq('id', demande.id).maybeSingle()
          if (enBase?.fichiers) {
            await supabase.from('impressions_demandes').update({ fichiers: avec(enBase.fichiers as FichierDemande[]) }).eq('id', demande.id)
          }
        } catch {
          /* page illisible : comptée N&B */
        } finally {
          enAnalyse.current.delete(f.chemin)
        }
      }
    })()
  }, [fichiers.map((f) => f.chemin + (f.couleurs ? '✓' : '')).join('|')]) // eslint-disable-line react-hooks/exhaustive-deps

  const pagesCouleur: boolean[] = []
  let analyseEnCours = false
  fichiers.forEach((f, i) => {
    if (etat(i).retiree || f.type === 'word' || f.illisible) return
    if (!f.couleurs) analyseEnCours = true
    const pages = f.couleurs ?? [false]
    pages.forEach((c) => pagesCouleur.push(forcage[i] ?? c))
  })
  const prix = calculerPrix(pagesCouleur, { format, rectoVerso, toutNB, copies })

  async function changerMode(i: number, mode: ModeImpression) {
    setTravail('Nouvelle version de la page…')
    setErreur(null)
    try {
      await enregistrerFichiers(await nettoyer(fichiers, i, mode))
      setPdf(null)
    } catch (e) {
      setErreur(e instanceof Error ? e.message : 'Impossible')
    } finally {
      setTravail(null)
    }
  }

  useEffect(() => () => {
    if (pdf) URL.revokeObjectURL(pdf.url)
  }, [pdf])

  function majEtat(i: number, maj: Partial<EtatPage>) {
    setEtats((l) => {
      const c = [...l]
      while (c.length <= i) c.push(ETAT_VIDE)
      c[i] = { ...c[i], ...maj }
      return c
    })
    setPdf(null)
  }

  async function preparerPdf() {
    setErreur(null)
    setTravail('Préparation du PDF…')
    try {
      const pages: PagePourPdf[] = []
      const nonImprimables: string[] = []
      for (let i = 0; i < fichiers.length; i++) {
        const f = fichiers[i]
        const e = etat(i)
        if (e.retiree) continue
        if (f.type === 'word' || (f.type === 'image' && (f.illisible || f.a_traiter || !/\.jpg$/i.test(f.chemin)))) {
          nonImprimables.push(f.nom || `page ${i + 1}`)
          continue
        }
        const { data, error } = await supabase.storage.from(BUCKET_IMPRESSIONS).download(f.chemin)
        if (error || !data) throw new Error(`Fichier ${i + 1} introuvable`)
        const octets = await data.arrayBuffer()
        // Noir et blanc : « Tout en N&B », badge passé à ⚫ à la main, ou image
        // vue en N&B (facturée N&B → imprimée sans encre couleur).
        const gris =
          toutNB ||
          forcage[i] === false ||
          (f.type === 'image' && forcage[i] === undefined && !!f.couleurs && !f.couleurs.some(Boolean))
        pages.push(
          f.type === 'pdf'
            ? { type: 'pdf', octets, rotation: e.rotation, nom: f.nom, gris }
            : { type: 'image', octets, rotation: e.rotation, recadrage: e.recadrage, gris }
        )
      }
      if (!pages.length) throw new Error('Toutes les pages sont retirées.')
      // Jamais d'attente sans fin : au-delà de 90 s, on prévient (réessayer, ou imprimer depuis un autre appareil).
      const r = await Promise.race([
        construirePdf(pages, copies, format),
        new Promise<never>((_, ko) =>
          setTimeout(() => ko(new Error('Le PDF met trop de temps sur ce téléphone. Réessayez, ou passez en « Couleur » / sans « Tout en N&B ».')), 90000)
        ),
      ])
      const blob = new Blob([r.octets as Uint8Array<ArrayBuffer>], { type: 'application/pdf' })
      setPdf({ blob, url: URL.createObjectURL(blob), nbPages: r.nbPages, ignores: [...r.ignores, ...nonImprimables], enCouleur: r.enCouleur })
    } catch (e) {
      setErreur(e instanceof Error ? e.message : 'Préparation impossible')
    } finally {
      setTravail(null)
    }
  }

  const nomFichier = `Impression-${demande.nom.replace(/[^\p{L}\p{N}]+/gu, '-')}.pdf`

  async function partager() {
    if (!pdf) return
    const fichier = new File([pdf.blob], nomFichier, { type: 'application/pdf' })
    if (navigator.canShare?.({ files: [fichier] })) {
      try {
        await navigator.share({ files: [fichier], title: nomFichier })
      } catch {
        /* partage annulé */
      }
    } else {
      window.open(pdf.url, '_blank')
    }
  }

  async function marquerImprimee() {
    setTravail('Enregistrement…')
    const { error } = await supabase
      .from('impressions_demandes')
      .update({ statut: 'imprimee', imprimee_le: new Date().toISOString(), imprimee_par: profile?.id ?? null })
      .eq('id', demande.id)
    setTravail(null)
    if (error) setErreur(error.message)
    else apresChangement()
  }

  async function remettreAImprimer() {
    await supabase
      .from('impressions_demandes')
      .update({ statut: 'nouvelle', imprimee_le: null, imprimee_par: null })
      .eq('id', demande.id)
    apresChangement()
  }

  async function supprimer() {
    if (!confirm(`Supprimer la demande de ${demande.nom} et ses fichiers ?`)) return
    setTravail('Suppression…')
    await supprimerDemande({ id: demande.id, fichiers })
    setTravail(null)
    apresSuppression()
  }

  const nbGardees = fichiers.filter((_, i) => !etat(i).retiree).length

  return (
    <div className="border-t border-gray-100 p-4 space-y-4">
      {demande.telephone && (
        <a href={`tel:${demande.telephone}`} className="text-sm text-havane underline">
          📞 {demande.telephone}
        </a>
      )}

      {erreurWord && (
        <p className="bg-corail/10 text-corail rounded-xl p-3 text-sm">📝 Fichier Word non converti : {erreurWord}</p>
      )}

      {nbDoublons > 0 && (
        <p className="bg-corail/10 text-corail rounded-xl p-3 text-sm">
          ⚠️ <strong>{nbDoublons} doublon{nbDoublons > 1 ? 's' : ''}</strong> : le client a envoyé plusieurs fois le
          même fichier. {nbDoublons > 1 ? 'Ils sont retirés' : 'Il est retiré'} de l'impression (touchez « Remettre »
          pour {nbDoublons > 1 ? 'les' : 'le'} garder).
        </p>
      )}

      <div className="grid grid-cols-2 gap-3">
        {fichiers.map((f, i) => (
          <Vignette
            key={f.chemin}
            numero={i + 1}
            fichier={f}
            url={urls[f.chemin]}
            etat={etat(i)}
            pivoter={() => majEtat(i, { rotation: (etat(i).rotation + 90) % 360 })}
            basculer={() => majEtat(i, { retiree: !etat(i).retiree })}
            recadrer={() => setRecadrer(i)}
            changerMode={travail ? undefined : (m) => changerMode(i, m)}
            doublonDe={doublons[i]}
            couleurs={f.couleurs}
            forcage={forcage[i]}
            basculerCouleur={() => {
              const actuel = forcage[i] ?? (f.couleurs ?? []).some(Boolean)
              setForcage((m) => ({ ...m, [i]: !actuel }))
              setPdf(null)
            }}
          />
        ))}
      </div>

      <div className="flex items-center justify-between bg-creme/50 rounded-xl p-3">
        <span className="text-sm font-medium">Exemplaires</span>
        <div className="flex items-center gap-3">
          <button
            onClick={() => {
              setCopies((c) => Math.max(1, c - 1))
              setPdf(null)
            }}
            className="w-9 h-9 rounded-full bg-white text-xl"
          >
            −
          </button>
          <span className="text-lg font-semibold w-6 text-center">{copies}</span>
          <button
            onClick={() => {
              setCopies((c) => Math.min(20, c + 1))
              setPdf(null)
            }}
            className="w-9 h-9 rounded-full bg-white text-xl"
          >
            +
          </button>
        </div>
      </div>

      <div className="bg-white border border-laiton/40 rounded-xl p-3 space-y-3">
        <div className="flex items-center justify-between">
          <span className="font-semibold text-havane">💶 Prix</span>
          <span className="text-xl font-bold">{analyseEnCours ? '…' : eur(prix.total)}</span>
        </div>
        <div className="flex flex-wrap gap-1.5 text-sm">
          {(['A4', 'A3'] as Format[]).map((f) => (
            <button key={f} onClick={() => { setFormat(f); setPdf(null) }} className={`rounded-full px-3 py-1 border ${format === f ? 'bg-havane text-white border-havane' : 'border-gray-300'}`}>
              {f}
            </button>
          ))}
          <button onClick={() => { setRectoVerso((v) => !v); setPdf(null) }} className={`rounded-full px-3 py-1 border ${rectoVerso ? 'bg-havane text-white border-havane' : 'border-gray-300'}`}>
            Recto-verso
          </button>
          <button onClick={() => { setToutNB((v) => !v); setPdf(null) }} className={`rounded-full px-3 py-1 border ${toutNB ? 'bg-encre text-white border-encre' : 'border-gray-300'}`}>
            ⚫ Tout en N&B
          </button>
        </div>
        {analyseEnCours ? (
          <p className="text-xs text-encre/50">L'appli regarde quelles pages sont en couleur…</p>
        ) : prix.lignes.length ? (
          <ul className="text-sm space-y-0.5">
            {prix.lignes.map((l) => (
              <li key={l.code} className="flex justify-between">
                <span>
                  {l.qte} × {l.libelle} <span className="text-encre/50">({eur(l.prix)})</span>
                </span>
                <span>{eur(l.prix * l.qte)}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-xs text-encre/50">Aucune page à facturer.</p>
        )}
        {format === 'A3' && (
          <p className="text-xs text-encre/60">Le PDF est fait en A3 : les pages A4 sont agrandies pour remplir la feuille.</p>
        )}
        {(rectoVerso || format === 'A3') && (
          <p className="text-xs text-encre/60">
            Dans la fenêtre d'impression, vérifiez {[format === 'A3' && 'le papier « A3 »', rectoVerso && '« recto-verso »'].filter(Boolean).join(' et ')}.
          </p>
        )}
        <button
          onClick={() => setCaisse(true)}
          disabled={analyseEnCours || !prix.lignes.length}
          className="w-full bg-laiton text-white rounded-xl py-3 font-semibold disabled:opacity-50"
        >
          🧾 Passer en caisse (QR code)
        </button>
      </div>

      {caisse && (
        <QrUnique
          panier={{ id: demande.id, nom: `Impressions · ${demande.nom}`, lignes: prix.lignes.map((l) => ({ code: l.code, qte: l.qte })), cree: Date.now() }}
          produits={new Map(prix.lignes.map((l) => [l.code, { code: l.code, num: null, rayon: 'Photocopies', marque: null, modele: l.libelle, prix: l.prix, a_verifier: false }]))}
          total={prix.total}
          enCours={!!travail}
          retour={() => setCaisse(false)}
          fini={async () => {
            setCaisse(false)
            if (demande.statut === 'nouvelle') await marquerImprimee()
          }}
        />
      )}

      {erreur && <p className="text-sm text-corail">{erreur}</p>}

      {!pdf ? (
        <button
          onClick={preparerPdf}
          disabled={!!travail || nbGardees === 0}
          className="w-full bg-havane text-white rounded-xl py-3 font-semibold disabled:opacity-60"
        >
          {travail ?? `🖨️ Préparer l'impression (${nbGardees} doc.${copies > 1 ? ` × ${copies}` : ''})`}
        </button>
      ) : (
        <div className="space-y-2">
          <p className="text-sm text-encre/70">
            PDF prêt : {pdf.nbPages} page{pdf.nbPages > 1 ? 's' : ''} A4.
          </p>
          {pdf.enCouleur.length > 0 && (
            <p className="text-sm text-laiton">
              ⚫ Pas passé en gris sur ce téléphone : {pdf.enCouleur.join(', ')}. Choisissez « Noir et blanc » dans les réglages de l'imprimante.
            </p>
          )}
          {pdf.ignores.length > 0 && (
            <p className="text-sm text-corail">
              Pas dans le PDF (protégé ou format illisible), à imprimer depuis le mail : {pdf.ignores.join(', ')}
            </p>
          )}
          <div className="grid grid-cols-2 gap-2">
            <button onClick={partager} className="bg-havane text-white rounded-xl py-3 font-semibold">
              🖨️ Imprimer / Partager
            </button>
            <a
              href={pdf.url}
              target="_blank"
              rel="noreferrer"
              download={nomFichier}
              className="bg-white border border-havane text-havane rounded-xl py-3 font-semibold text-center"
            >
              ⬇️ Ouvrir le PDF
            </a>
          </div>
        </div>
      )}

      <div className="flex gap-2">
        {demande.statut === 'nouvelle' ? (
          <button
            onClick={marquerImprimee}
            disabled={!!travail}
            className="flex-1 bg-laiton text-white rounded-xl py-2.5 text-sm font-semibold"
          >
            ✅ Marquer imprimée
          </button>
        ) : (
          <button onClick={remettreAImprimer} className="flex-1 bg-white border rounded-xl py-2.5 text-sm">
            ↩️ Remettre à imprimer
          </button>
        )}
        <button onClick={supprimer} disabled={!!travail} className="bg-white border border-corail text-corail rounded-xl px-4 text-sm">
          🗑️ Supprimer
        </button>
      </div>

      {recadrer !== null && urls[fichiers[recadrer].chemin] && (
        <FenetreRecadrage
          url={urls[fichiers[recadrer].chemin]}
          rotation={etat(recadrer).rotation}
          valeur={etat(recadrer).recadrage ?? AUCUN_RECADRAGE}
          fermer={() => setRecadrer(null)}
          valider={(r) => {
            majEtat(recadrer, { recadrage: r })
            setRecadrer(null)
          }}
        />
      )}
    </div>
  )
}

function Vignette({
  numero,
  fichier,
  url,
  etat,
  pivoter,
  basculer,
  recadrer,
  changerMode,
  doublonDe,
  couleurs,
  forcage,
  basculerCouleur,
}: {
  doublonDe?: number | null
  couleurs?: boolean[]
  forcage?: boolean
  basculerCouleur: () => void
  numero: number
  fichier: FichierDemande
  url?: string
  etat: EtatPage
  pivoter: () => void
  basculer: () => void
  recadrer: () => void
  changerMode?: (m: ModeImpression) => void
}) {
  const rc = etat.recadrage
  const encre = fichier.encre ?? 0
  return (
    <div className={`rounded-xl border p-2 space-y-2 ${etat.retiree ? 'opacity-40' : ''}`}>
      <div className="aspect-[3/4] bg-gray-50 rounded-lg overflow-hidden flex items-center justify-center relative">
        {fichier.type === 'word' ? (
          <span className="text-center text-xs text-encre/60 px-2">
            <span className="block text-4xl">📝</span>Word
            <br />
            (conversion en PDF…)
          </span>
        ) : fichier.type === 'pdf' ? (
          <a href={url} target="_blank" rel="noreferrer" className="text-center text-sm text-havane">
            <div className="text-4xl">📄</div>PDF{fichier.converti ? ' (depuis Word)' : ''}
            <br />
            (ouvrir)
          </a>
        ) : fichier.illisible ? (
          <span className="text-xs text-center text-corail px-2">
            Format illisible ici (photo iPhone ?) : imprimez-la depuis le mail
          </span>
        ) : fichier.a_traiter ? (
          <span className="text-xs text-encre/50">Recadrage…</span>
        ) : url ? (
          <div
            className="w-full h-full flex items-center justify-center"
            style={{ transform: `rotate(${etat.rotation}deg)` }}
          >
            <img
              src={url}
              alt=""
              className="max-w-full max-h-full object-contain bg-white"
              style={
                rc
                  ? { clipPath: `inset(${rc.haut}% ${rc.droite}% ${rc.bas}% ${rc.gauche}%)` }
                  : undefined
              }
            />
          </div>
        ) : (
          <span className="text-xs text-encre/40">…</span>
        )}
        <span className="absolute top-1 left-1 bg-white/90 rounded px-1.5 text-xs font-semibold">{numero}</span>
      </div>
      {fichier.original && !fichier.illisible && changerMode && (
        <div className="flex gap-1 text-[11px]">
          {(['document', 'photo', 'original'] as ModeImpression[]).map((m) => (
            <button
              key={m}
              onClick={() => fichier.mode !== m && changerMode(m)}
              className={`flex-1 rounded px-1 py-1 ${fichier.mode === m ? 'bg-havane text-white' : 'bg-gray-100'}`}
            >
              {m === 'document' ? 'N&B' : m === 'photo' ? 'Couleur' : 'Brut'}
            </button>
          ))}
        </div>
      )}
      {doublonDe ? (
        <p className="text-[11px] font-semibold text-corail">⚠️ Doublon de la page {doublonDe}</p>
      ) : null}
      <div className="flex flex-wrap gap-1 text-[11px]">
        {fichier.type !== 'word' && !fichier.illisible && (
          <button onClick={basculerCouleur} title="Toucher pour changer (prix)" className={`rounded px-1.5 border ${
            (forcage ?? (couleurs ?? []).some(Boolean)) ? 'bg-laiton/15 border-laiton/40' : 'bg-gray-100 border-gray-200'
          }`}>
            {!couleurs && forcage === undefined
              ? '… couleur ?'
              : forcage !== undefined
                ? (forcage ? '🎨 Couleur' : '⚫ N&B') + ' ✋'
                : couleurs!.length > 1
                  ? `${couleurs!.length} p. · ${couleurs!.filter(Boolean).length ? `🎨 ${couleurs!.filter(Boolean).length} couleur` : '⚫ N&B'}`
                  : couleurs![0] ? '🎨 Couleur' : '⚫ N&B'}
          </button>
        )}
        {encre > SEUIL_ENCRE && (
          <span className="bg-corail/15 text-corail rounded px-1.5">⚠️ Beaucoup d'encre ({Math.round(encre * 100)} %)</span>
        )}
      </div>
      <div className="flex gap-1">
        <button onClick={pivoter} className="flex-1 bg-gray-100 rounded-lg py-1.5 text-sm" title="Pivoter">
          ↻
        </button>
        {fichier.type === 'image' && (
          <button onClick={recadrer} disabled={!url} className="flex-1 bg-gray-100 rounded-lg py-1.5 text-sm" title="Recadrer">
            ✂️
          </button>
        )}
        <button onClick={basculer} className="flex-1 bg-gray-100 rounded-lg py-1.5 text-sm">
          {etat.retiree ? 'Remettre' : 'Retirer'}
        </button>
      </div>
    </div>
  )
}

type Poignee = 'hg' | 'hd' | 'bg' | 'bd' | 'h' | 'b' | 'g' | 'd' | 'tout'

/** Recadrage au doigt : on tire les coins ou les bords du cadre, ou on le déplace. */
function FenetreRecadrage({
  url,
  valeur,
  fermer,
  valider,
}: {
  url: string
  rotation: number
  valeur: Recadrage
  fermer: () => void
  valider: (r: Recadrage | null) => void
}) {
  const [r, setR] = useState<Recadrage>(valeur)
  const zone = useRef<HTMLDivElement>(null)
  const glisse = useRef<{ poignee: Poignee; x: number; y: number; depart: Recadrage } | null>(null)
  const MIN = 10 // taille minimale gardée, en %

  function commencer(poignee: Poignee, e: React.PointerEvent) {
    e.preventDefault()
    e.stopPropagation()
    ;(e.target as HTMLElement).setPointerCapture?.(e.pointerId)
    glisse.current = { poignee, x: e.clientX, y: e.clientY, depart: r }
  }

  function bouger(e: React.PointerEvent) {
    const g = glisse.current
    const boite = zone.current?.getBoundingClientRect()
    if (!g || !boite) return
    const dx = ((e.clientX - g.x) / boite.width) * 100
    const dy = ((e.clientY - g.y) / boite.height) * 100
    const d = g.depart
    const borne = (v: number, max: number) => Math.min(max, Math.max(0, v))
    const n = { ...d }
    const p = g.poignee
    if (p === 'tout') {
      const mx = borne(d.gauche + dx, d.gauche + d.droite) - d.gauche
      const my = borne(d.haut + dy, d.haut + d.bas) - d.haut
      n.gauche = d.gauche + mx
      n.droite = d.droite - mx
      n.haut = d.haut + my
      n.bas = d.bas - my
    } else {
      if (p === 'h' || p === 'hg' || p === 'hd') n.haut = borne(d.haut + dy, 100 - d.bas - MIN)
      if (p === 'b' || p === 'bg' || p === 'bd') n.bas = borne(d.bas - dy, 100 - d.haut - MIN)
      if (p === 'g' || p === 'hg' || p === 'bg') n.gauche = borne(d.gauche + dx, 100 - d.droite - MIN)
      if (p === 'd' || p === 'hd' || p === 'bd') n.droite = borne(d.droite - dx, 100 - d.gauche - MIN)
    }
    const arrondi = (v: number) => Math.round(v * 10) / 10
    setR({ haut: arrondi(n.haut), bas: arrondi(n.bas), gauche: arrondi(n.gauche), droite: arrondi(n.droite) })
  }

  const finir = () => {
    glisse.current = null
  }

  const coin = 'absolute w-7 h-7 rounded-full bg-white border-2 border-havane shadow touch-none'
  const bord = 'absolute bg-white border-2 border-havane rounded-full shadow touch-none'

  return (
    <div className="fixed inset-0 z-50 bg-black/80 flex items-end sm:items-center justify-center p-3">
      <div className="bg-white rounded-2xl w-full max-w-md p-4 space-y-3 max-h-[95vh] overflow-auto">
        <div className="font-semibold text-havane">Recadrer la page</div>
        <p className="text-xs text-encre/60">Tirez les ronds ou les bords. Touchez l'intérieur du cadre pour le déplacer.</p>
        <div className="flex justify-center bg-gray-100 rounded-lg p-4 select-none">
          <div
            ref={zone}
            className="relative touch-none"
            onPointerMove={bouger}
            onPointerUp={finir}
            onPointerCancel={finir}
          >
            <img src={url} alt="" draggable={false} className="max-h-[55vh] max-w-full object-contain block" />
            {/* zones coupées assombries */}
            <div className="absolute inset-x-0 top-0 bg-black/55" style={{ height: `${r.haut}%` }} />
            <div className="absolute inset-x-0 bottom-0 bg-black/55" style={{ height: `${r.bas}%` }} />
            <div
              className="absolute left-0 bg-black/55"
              style={{ top: `${r.haut}%`, bottom: `${r.bas}%`, width: `${r.gauche}%` }}
            />
            <div
              className="absolute right-0 bg-black/55"
              style={{ top: `${r.haut}%`, bottom: `${r.bas}%`, width: `${r.droite}%` }}
            />
            {/* cadre */}
            <div
              className="absolute border-2 border-white outline outline-1 outline-havane cursor-move touch-none"
              style={{ top: `${r.haut}%`, bottom: `${r.bas}%`, left: `${r.gauche}%`, right: `${r.droite}%` }}
              onPointerDown={(e) => commencer('tout', e)}
            >
              <div className={`${bord} left-1/2 -top-1.5 w-12 h-3 -ml-6`} onPointerDown={(e) => commencer('h', e)} />
              <div className={`${bord} left-1/2 -bottom-1.5 w-12 h-3 -ml-6`} onPointerDown={(e) => commencer('b', e)} />
              <div className={`${bord} top-1/2 -left-1.5 h-12 w-3 -mt-6`} onPointerDown={(e) => commencer('g', e)} />
              <div className={`${bord} top-1/2 -right-1.5 h-12 w-3 -mt-6`} onPointerDown={(e) => commencer('d', e)} />
              <div className={`${coin} left-0 top-0`} style={{ transform: 'translate(-50%,-50%)' }} onPointerDown={(e) => commencer('hg', e)} />
              <div className={`${coin} right-0 top-0`} style={{ transform: 'translate(50%,-50%)' }} onPointerDown={(e) => commencer('hd', e)} />
              <div className={`${coin} left-0 bottom-0`} style={{ transform: 'translate(-50%,50%)' }} onPointerDown={(e) => commencer('bg', e)} />
              <div className={`${coin} right-0 bottom-0`} style={{ transform: 'translate(50%,50%)' }} onPointerDown={(e) => commencer('bd', e)} />
            </div>
          </div>
        </div>
        <div className="flex gap-2 pt-1">
          <button onClick={() => valider(null)} className="flex-1 bg-gray-100 rounded-xl py-2.5 text-sm">
            Tout garder
          </button>
          <button onClick={fermer} className="flex-1 bg-gray-100 rounded-xl py-2.5 text-sm">
            Annuler
          </button>
          <button onClick={() => valider(r)} className="flex-1 bg-havane text-white rounded-xl py-2.5 text-sm font-semibold">
            Valider
          </button>
        </div>
      </div>
    </div>
  )
}
