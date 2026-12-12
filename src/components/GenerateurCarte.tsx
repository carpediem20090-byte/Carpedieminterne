// Création d'une carte avec l'IA (Cloudflare Workers AI via la fonction Supabase « generer-carte »).
// L'IA fait l'illustration SANS texte ; le texte (« Sincères condoléances »…) et la signature
// « By Carpe Diem » sont écrits ensuite par l'appli, en belle écriture, pour un résultat net.

import { useState } from 'react'
import { EditeurTexte, exporterCarte, reglagesParDefaut, type ReglagesTexte } from './EditeurTexteCarte'
import { supabase } from '../lib/supabase'
import { useAuth } from '../contexts/AuthContext'
import { BUCKET_CARTES, chargerImageDepuis, type DossierCartes } from '../lib/cartesVoeux'

type Occasion = { cle: string; nom: string; texte: string; prompt: string; mots: string[] }

const OCCASIONS: Occasion[] = [
  { cle: 'deces', nom: 'Décès', texte: 'Sincères\ncondoléances', mots: ['décès', 'deces', 'condol', 'deuil'],
    prompt: 'sympathy card artwork, white lilies, soft candle light, serene and respectful mood, muted soft colors' },
  { cle: 'anniversaire', nom: 'Anniversaire', texte: 'Joyeux\nanniversaire', mots: ['anniv'],
    prompt: 'birthday card artwork, festive balloons, confetti and a beautiful birthday cake, joyful colors' },
  { cle: 'bapteme', nom: 'Baptême', texte: 'Joyeux\nbaptême', mots: ['bapt'],
    prompt: 'christening card artwork, white dove, delicate white flowers, soft pastel colors, gentle light' },
  { cle: 'naissance', nom: 'Naissance', texte: 'Bienvenue\nbébé', mots: ['naiss', 'bébé', 'bebe'],
    prompt: 'newborn baby card artwork, cute teddy bear, little stars and clouds, soft pastel colors, tender mood' },
  { cle: 'communion', nom: 'Communion', texte: 'Belle\ncommunion', mots: ['commun'],
    prompt: 'first communion card artwork, golden chalice, white flowers, soft heavenly light' },
  { cle: 'mariage', nom: 'Mariage', texte: 'Félicitations\naux mariés', mots: ['mariage', 'mari'],
    prompt: 'wedding card artwork, white roses, two golden wedding rings, romantic soft light' },
  { cle: 'fetes', nom: 'Fêtes', texte: 'Joyeuses\nfêtes', mots: ['fête', 'fete', 'noël', 'noel', 'année', 'annee', 'voeux', 'vœux'],
    prompt: 'Christmas and New Year card artwork, golden ornaments, pine branches, warm bokeh lights, festive' },
  { cle: 'merci', nom: 'Merci', texte: 'Merci', mots: ['merci', 'remerc'],
    prompt: 'thank you card artwork, elegant bouquet of flowers, warm soft light' },
  { cle: 'autre', nom: 'Autre', texte: '', mots: [],
    prompt: 'elegant greeting card artwork' },
]

const STYLES = [
  { cle: 'photo', nom: 'Photo réaliste', prompt: 'photorealistic, high detail, shallow depth of field, soft bokeh' },
  { cle: 'aquarelle', nom: 'Aquarelle', prompt: 'soft watercolor painting on textured paper' },
  { cle: 'dore', nom: 'Élégant doré', prompt: 'luxurious elegant style, cream tones with gold accents' },
  { cle: 'floral', nom: 'Fleuri', prompt: 'lush detailed floral illustration' },
  { cle: 'mini', nom: 'Minimaliste', prompt: 'minimalist, lots of empty space, simple elegant shapes' },
]

function occasionPour(dossier: DossierCartes | null): Occasion {
  const nom = (dossier?.nom ?? '').toLowerCase()
  return OCCASIONS.find((o) => o.mots.some((m) => nom.includes(m))) ?? OCCASIONS[OCCASIONS.length - 1]
}

export default function GenerateurCarte({
  dossier,
  onFermer,
  onAjoute,
}: {
  dossier: DossierCartes | null
  onFermer: () => void
  onAjoute: () => void
}) {
  const { profile } = useAuth()
  const [occasion, setOccasion] = useState<Occasion>(() => occasionPour(dossier))
  const [style, setStyle] = useState(STYLES[0])
  const [idee, setIdee] = useState('')
  const [reglages, setReglages] = useState<ReglagesTexte>(() => reglagesParDefaut(occasionPour(dossier).texte))
  const [img, setImg] = useState<HTMLImageElement | null>(null)
  const [fond, setFond] = useState<Blob | null>(null)
  const [travail, setTravail] = useState<string | null>(null)
  const [erreur, setErreur] = useState<string | null>(null)

  function choisirOccasion(o: Occasion) {
    setOccasion(o)
    setReglages((r) => ({ ...r, texte: o.texte }))
  }

  async function generer() {
    setErreur(null)
    setTravail('L’IA dessine la carte… (10 à 30 secondes)')
    const zone = reglages.y < 0.4 ? 'top' : reglages.y > 0.6 ? 'bottom' : 'center'
    const prompt = [
      `${occasion.prompt}, ${style.prompt}.`,
      idee.trim() ? `Details: ${idee.trim()}.` : '',
      `Vertical portrait greeting card, beautiful balanced composition, keep a calm, softly blurred empty area in the ${zone} third of the image for a title.`,
      'Absolutely no text, no letters, no words, no numbers, no watermark, no signature.',
    ]
      .filter(Boolean)
      .join(' ')
    try {
      const { data, error } = await supabase.functions.invoke('generer-carte', { body: { prompt } })
      if (error) {
        let msg = error.message
        try {
          const corps = await (error as { context?: Response }).context?.json()
          if (corps?.erreur) msg = corps.erreur
        } catch {
          /* rien */
        }
        throw new Error(msg)
      }
      if (!data?.image) throw new Error(data?.erreur ?? 'Pas d’image reçue')
      const url = `data:${data.type ?? 'image/jpeg'};base64,${data.image}`
      const image = await chargerImageDepuis(url)
      setFond(await (await fetch(url)).blob())
      setImg(image)
    } catch (e) {
      setErreur(e instanceof Error ? e.message : 'Génération impossible')
    } finally {
      setTravail(null)
    }
  }

  async function garder() {
    if (!img || !fond || !profile) return
    setTravail('Enregistrement de la carte…')
    setErreur(null)
    try {
      const { blob, w, h } = await exporterCarte(img, reglages)
      const id = crypto.randomUUID()
      const chemin = `${id}.jpg`
      const fond_chemin = `${id}-fond.${fond.type === 'image/png' ? 'png' : 'jpg'}`
      const { error: e0 } = await supabase.storage
        .from(BUCKET_CARTES)
        .upload(fond_chemin, fond, { contentType: fond.type || 'image/jpeg' })
      if (e0) throw new Error(e0.message)
      const { error: e1 } = await supabase.storage.from(BUCKET_CARTES).upload(chemin, blob, { contentType: 'image/jpeg' })
      if (e1) throw new Error(e1.message)
      const titre = (reglages.texte.replace(/\s*\n\s*/g, ' ').trim() || occasion.nom).slice(0, 60) + ` · ${style.nom}`
      const { error: e2 } = await supabase.from('cartes_voeux').insert({
        titre: titre.slice(0, 80),
        chemin,
        fond_chemin,
        reglages,
        largeur: w,
        hauteur: h,
        ajoute_par: profile.id,
        dossier_id: dossier?.id ?? null,
      })
      if (e2) throw new Error(e2.message)
      onAjoute()
      onFermer()
    } catch (e) {
      setErreur(e instanceof Error ? e.message : 'Enregistrement impossible')
    } finally {
      setTravail(null)
    }
  }

  const puce = (actif: boolean) =>
    `rounded-full px-3 py-1.5 text-sm border ${actif ? 'bg-havane text-white border-havane' : 'bg-white text-havane border-havane/30'}`

  return (
    <div className="fixed inset-0 z-50 bg-black/50 flex items-end sm:items-center justify-center" onClick={onFermer}>
      <div
        className="bg-creme w-full sm:max-w-md max-h-[94vh] overflow-y-auto rounded-t-2xl sm:rounded-2xl p-4 space-y-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <h2 className="font-semibold text-havane text-lg">✨ Créer une carte avec l’IA</h2>
          <button onClick={onFermer} className="text-2xl leading-none text-encre/50 px-2" aria-label="Fermer">
            ×
          </button>
        </div>

        <div className="space-y-2">
          <p className="text-sm font-medium">Occasion</p>
          <div className="flex flex-wrap gap-2">
            {OCCASIONS.map((o) => (
              <button key={o.cle} onClick={() => choisirOccasion(o)} className={puce(occasion.cle === o.cle)}>
                {o.nom}
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-2">
          <p className="text-sm font-medium">Style</p>
          <div className="flex flex-wrap gap-2">
            {STYLES.map((s) => (
              <button key={s.cle} onClick={() => setStyle(s)} className={puce(style.cle === s.cle)}>
                {s.nom}
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-1">
          <p className="text-sm font-medium">Idée en plus (facultatif)</p>
          <input
            value={idee}
            onChange={(e) => setIdee(e.target.value)}
            placeholder="ex. : roses blanches et coucher de soleil sur la mer"
            className="w-full border rounded-lg px-3 py-2"
          />
        </div>

        <button
          onClick={generer}
          disabled={!!travail}
          className="w-full bg-havane text-white rounded-xl py-3 font-semibold disabled:opacity-50"
        >
          {img ? '🔄 Une autre image' : '✨ Générer'}
        </button>

        {travail && <p className="text-sm text-havane text-center">{travail}</p>}
        {erreur && <p className="text-sm text-corail">{erreur}</p>}

        {img && (
          <>
            <EditeurTexte img={img} reglages={reglages} onChange={setReglages} />

            <button
              onClick={garder}
              disabled={!!travail}
              className="w-full bg-laiton text-white rounded-xl py-3 font-semibold disabled:opacity-50"
            >
              💾 Garder cette carte{dossier ? ` dans « ${dossier.nom} »` : ''}
            </button>
          </>
        )}
      </div>
    </div>
  )
}
