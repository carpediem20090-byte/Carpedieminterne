// Création d'une carte avec l'IA (Cloudflare Workers AI via la fonction Supabase « generer-carte »).
// L'IA fait l'illustration SANS texte ; le texte (« Sincères condoléances »…) et la signature
// « By Carpe Diem » sont écrits ensuite par l'appli, en belle écriture, pour un résultat net.

import '@fontsource/great-vibes'
import { useEffect, useRef, useState } from 'react'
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

type Couleur = 'encre' | 'blanc' | 'dore'
const COULEURS: Record<Couleur, string> = { encre: '#3B3026', blanc: '#FFFFFF', dore: '#B8892E' }
type Position = 'haut' | 'bas'

type Reglages = { texte: string; signature: boolean; couleur: Couleur; position: Position }

const W = 1280
const H = 1920

/** Dessine l'illustration + le texte sur un canvas de taille (w, h). */
export function dessinerCarte(canvas: HTMLCanvasElement, img: HTMLImageElement, r: Reglages, w: number, h: number) {
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')!
  // Illustration en « remplir »
  const e = Math.max(w / img.naturalWidth, h / img.naturalHeight)
  const dw = img.naturalWidth * e
  const dh = img.naturalHeight * e
  ctx.drawImage(img, (w - dw) / 2, (h - dh) / 2, dw, dh)

  const lignes = r.texte.split('\n').map((l) => l.trim()).filter(Boolean)
  if (!lignes.length && !r.signature) return

  const couleur = COULEURS[r.couleur]
  const clair = r.couleur === 'blanc'
  // Voile léger derrière le texte pour qu'il reste lisible.
  const haut = r.position === 'haut'
  const g = ctx.createLinearGradient(0, haut ? 0 : h, 0, haut ? h * 0.42 : h * 0.58)
  const voile = clair ? '0,0,0' : '255,255,255'
  g.addColorStop(0, `rgba(${voile},0.38)`)
  g.addColorStop(1, `rgba(${voile},0)`)
  ctx.fillStyle = g
  ctx.fillRect(0, 0, w, h)

  ctx.textAlign = 'center'
  ctx.textBaseline = 'alphabetic'
  ctx.fillStyle = couleur
  ctx.shadowColor = clair ? 'rgba(0,0,0,0.45)' : 'rgba(255,255,255,0.6)'
  ctx.shadowBlur = w * 0.012

  const marge = h * 0.06
  let y = haut ? marge : h - marge

  // Taille du titre : la plus grande qui tient dans 84 % de la largeur.
  let taille = w * 0.16
  ctx.font = `${taille}px "Great Vibes", cursive`
  while (taille > w * 0.06 && lignes.some((l) => ctx.measureText(l).width > w * 0.84)) {
    taille *= 0.94
    ctx.font = `${taille}px "Great Vibes", cursive`
  }
  const interligne = taille * 1.05
  const tailleSig = w * 0.055

  const dessinerSignature = (ys: number) => {
    ctx.font = `${tailleSig}px "Great Vibes", cursive`
    ctx.fillText('By Carpe Diem', w / 2, ys)
    const lt = ctx.measureText('By Carpe Diem').width
    ctx.strokeStyle = couleur
    ctx.lineWidth = Math.max(1, w * 0.0015)
    ctx.beginPath()
    ctx.moveTo(w / 2 - lt / 2 - w * 0.17, ys - tailleSig * 0.3)
    ctx.lineTo(w / 2 - lt / 2 - w * 0.03, ys - tailleSig * 0.3)
    ctx.moveTo(w / 2 + lt / 2 + w * 0.03, ys - tailleSig * 0.3)
    ctx.lineTo(w / 2 + lt / 2 + w * 0.17, ys - tailleSig * 0.3)
    ctx.stroke()
  }

  if (haut) {
    if (r.signature) {
      y += tailleSig
      dessinerSignature(y)
      y += tailleSig * 0.5
    }
    ctx.font = `${taille}px "Great Vibes", cursive`
    for (const l of lignes) {
      y += interligne
      ctx.fillText(l, w / 2, y)
    }
  } else {
    // Depuis le bas : signature tout en bas, titre au-dessus.
    if (r.signature) {
      dessinerSignature(y)
      y -= tailleSig * 1.4
    }
    ctx.font = `${taille}px "Great Vibes", cursive`
    for (const l of [...lignes].reverse()) {
      ctx.fillText(l, w / 2, y)
      y -= interligne
    }
  }
  ctx.shadowBlur = 0
}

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
  const [reglages, setReglages] = useState<Reglages>(() => ({
    texte: occasionPour(dossier).texte,
    signature: true,
    couleur: 'encre',
    position: 'haut',
  }))
  const [img, setImg] = useState<HTMLImageElement | null>(null)
  const [travail, setTravail] = useState<string | null>(null)
  const [erreur, setErreur] = useState<string | null>(null)
  const [policeOk, setPoliceOk] = useState(false)
  const apercu = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    document.fonts
      .load('40px "Great Vibes"')
      .catch(() => null)
      .finally(() => setPoliceOk(true))
  }, [])

  useEffect(() => {
    if (img && apercu.current) dessinerCarte(apercu.current, img, reglages, 400, 600)
  }, [img, reglages, policeOk])

  const maj = <K extends keyof Reglages>(k: K, v: Reglages[K]) => setReglages((r) => ({ ...r, [k]: v }))

  function choisirOccasion(o: Occasion) {
    setOccasion(o)
    maj('texte', o.texte)
  }

  async function generer() {
    setErreur(null)
    setTravail('L’IA dessine la carte… (10 à 30 secondes)')
    const prompt = [
      `${occasion.prompt}, ${style.prompt}.`,
      idee.trim() ? `Details: ${idee.trim()}.` : '',
      `Vertical portrait greeting card, beautiful balanced composition, keep a calm, softly blurred empty area in the ${
        reglages.position === 'haut' ? 'top' : 'bottom'
      } third of the image for a title.`,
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
      const image = await chargerImageDepuis(`data:${data.type ?? 'image/jpeg'};base64,${data.image}`)
      setImg(image)
    } catch (e) {
      setErreur(e instanceof Error ? e.message : 'Génération impossible')
    } finally {
      setTravail(null)
    }
  }

  async function garder() {
    if (!img || !profile) return
    setTravail('Enregistrement de la carte…')
    setErreur(null)
    try {
      const canvas = document.createElement('canvas')
      dessinerCarte(canvas, img, reglages, W, H)
      const blob = await new Promise<Blob>((ok, ko) =>
        canvas.toBlob((b) => (b ? ok(b) : ko(new Error('Image impossible à créer'))), 'image/jpeg', 0.93),
      )
      const chemin = `${crypto.randomUUID()}.jpg`
      const { error: e1 } = await supabase.storage.from(BUCKET_CARTES).upload(chemin, blob, { contentType: 'image/jpeg' })
      if (e1) throw new Error(e1.message)
      const titre = (reglages.texte.replace(/\s*\n\s*/g, ' ').trim() || occasion.nom).slice(0, 60) + ` · ${style.nom}`
      const { error: e2 } = await supabase.from('cartes_voeux').insert({
        titre: titre.slice(0, 80),
        chemin,
        largeur: W,
        hauteur: H,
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
            <canvas ref={apercu} className="w-2/3 mx-auto block rounded-lg shadow" />

            <div className="space-y-1">
              <p className="text-sm font-medium">Texte sur la carte</p>
              <textarea
                value={reglages.texte}
                onChange={(e) => maj('texte', e.target.value)}
                rows={2}
                className="w-full border rounded-lg px-3 py-2"
                placeholder="Laisser vide pour aucun texte"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2 text-sm">
              <button onClick={() => maj('position', 'haut')} className={puce(reglages.position === 'haut')}>
                En haut
              </button>
              <button onClick={() => maj('position', 'bas')} className={puce(reglages.position === 'bas')}>
                En bas
              </button>
              <span className="ml-2">Couleur :</span>
              {(
                [
                  ['encre', 'bg-[#3B3026]'],
                  ['blanc', 'bg-white border'],
                  ['dore', 'bg-[#B8892E]'],
                ] as [Couleur, string][]
              ).map(([c, classe]) => (
                <button
                  key={c}
                  onClick={() => maj('couleur', c)}
                  aria-label={c}
                  className={`w-8 h-8 rounded-full ${classe} ${reglages.couleur === c ? 'ring-2 ring-offset-2 ring-havane' : ''}`}
                />
              ))}
            </div>

            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={reglages.signature}
                onChange={(e) => maj('signature', e.target.checked)}
              />
              Signature « By Carpe Diem »
            </label>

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
