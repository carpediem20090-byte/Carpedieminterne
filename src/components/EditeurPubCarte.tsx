// Petites cartes de pub à glisser sur les paquets cadeaux (7 × 10 cm, dessinées à l'horizontale),
// sur le modèle des planches Canva du tabac :
//   TABAC • PRESSE • CONCEPT STORE
//   Carpe Diem                       (grand, calligraphie)
//   Vous souhaite de                 (accroche)
//   Belles Fêtes                     (message, grand, couleur d'accent)
//   de fin d'année !                 (complément)
//   📍 27 boulevard Dominique Paoli  (adresse)
// Le bloc de texte se pose sur l'illustration (IA ou image importée) et se place au doigt.

import '@fontsource/great-vibes'
import '@fontsource/dancing-script'
import '@fontsource/playfair-display/400.css'
import '@fontsource/playfair-display/400-italic.css'
import { useEffect, useRef, useState, type PointerEvent } from 'react'

export type ReglagesPub = {
  type: 'pub'
  bandeau: string
  accroche: string
  message: string
  complement: string
  adresse: string
  couleur: string // texte (Carpe Diem, accroche, adresse…)
  accent: string // message principal (« Belles Fêtes »)
  x: number // centre du bloc, 0 → 1 (sur la carte à l'horizontale)
  y: number
  taille: number // 0.6 → 1.4
  voile: number // 0 → 1
  ombre: boolean
}

export const ADRESSE_DEFAUT = '27 boulevard Dominique Paoli'
export const BANDEAU_DEFAUT = 'Tabac • Presse • Concept Store'

/** Textes proposés selon l'occasion (modifiables ensuite). */
export const TEXTES_PUB: Record<string, { accroche: string; message: string; complement: string }> = {
  fetes: { accroche: 'Vous souhaite de', message: 'Belles Fêtes', complement: 'de fin d’année !' },
  anniversaire: { accroche: 'Vous souhaite un', message: 'Joyeux Anniversaire', complement: '' },
  merci: { accroche: 'Vous remercie', message: 'Merci !', complement: 'et à très bientôt' },
  naissance: { accroche: 'Souhaite la', message: 'Bienvenue', complement: 'au petit bout !' },
  bapteme: { accroche: 'Vous souhaite un', message: 'Joyeux Baptême', complement: '' },
  communion: { accroche: 'Vous souhaite une', message: 'Belle Communion', complement: '' },
  mariage: { accroche: 'Félicite les', message: 'Jeunes Mariés', complement: 'tous nos vœux de bonheur' },
  deces: { accroche: 'Vous présente ses', message: 'Condoléances', complement: 'les plus sincères' },
  autre: { accroche: 'Vous souhaite une', message: 'Belle Journée', complement: '' },
}

export function pubParDefaut(occasion = 'fetes'): ReglagesPub {
  const t = TEXTES_PUB[occasion] ?? TEXTES_PUB.autre
  return {
    type: 'pub',
    bandeau: BANDEAU_DEFAUT,
    ...t,
    adresse: ADRESSE_DEFAUT,
    couleur: '#2B2118',
    accent: '#9E1B24',
    x: 0.37,
    y: 0.5,
    taille: 1,
    voile: 0.25,
    ombre: true,
  }
}

export const estPub = (r: unknown): r is ReglagesPub => !!r && (r as { type?: string }).type === 'pub'

const COULEURS = ['#2B2118', '#FFFFFF', '#C9A24A', '#9E1B24', '#123A6B', '#2F5D50', '#000000']

function clair(hex: string): boolean {
  const n = parseInt(hex.replace('#', ''), 16)
  return 0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255) > 150
}

export async function policesPub() {
  await Promise.all(
    ['40px "Great Vibes"', '40px "Dancing Script"', '40px "Playfair Display"', 'italic 40px "Playfair Display"'].map((f) =>
      document.fonts.load(f).catch(() => null),
    ),
  )
}

/** Dessine l'illustration + le bloc de pub sur un canvas w × h (carte à l'horizontale, 10 × 7). */
export function dessinerPub(canvas: HTMLCanvasElement, img: HTMLImageElement, r: ReglagesPub, w: number, h: number) {
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')!
  // Image en « remplir » ; une image debout est tournée pour suivre la carte couchée.
  const tourner = img.naturalHeight > img.naturalWidth * 1.02
  ctx.save()
  ctx.translate(w / 2, h / 2)
  if (tourner) ctx.rotate(-Math.PI / 2)
  const cw = tourner ? h : w
  const ch = tourner ? w : h
  const e = Math.max(cw / img.naturalWidth, ch / img.naturalHeight)
  ctx.drawImage(img, (-img.naturalWidth * e) / 2, (-img.naturalHeight * e) / 2, img.naturalWidth * e, img.naturalHeight * e)
  ctx.restore()

  const k = r.taille
  const largeurMax = w * 0.62 * Math.max(1, k)
  type Ligne = { texte: string; police: string; taille: number; couleur: string; espace?: number; avant: number; adresse?: boolean }
  const lignes: Ligne[] = []
  const bandeau = r.bandeau.trim().toUpperCase()
  if (bandeau) lignes.push({ texte: bandeau, police: '"Playfair Display", Georgia, serif', taille: h * 0.036 * k, couleur: r.couleur, espace: 0.18, avant: 0 })
  lignes.push({ texte: 'Carpe Diem', police: '"Great Vibes", cursive', taille: h * 0.2 * k, couleur: r.couleur, avant: h * 0.005 * k })
  if (r.accroche.trim()) lignes.push({ texte: r.accroche.trim(), police: '"Dancing Script", cursive', taille: h * 0.075 * k, couleur: r.couleur, avant: -h * 0.01 * k })
  for (const m of r.message.split('\n').map((l) => l.trim()).filter(Boolean))
    lignes.push({ texte: m, police: '"Great Vibes", cursive', taille: h * 0.165 * k, couleur: r.accent, avant: -h * 0.005 * k })
  if (r.complement.trim()) lignes.push({ texte: r.complement.trim(), police: '"Dancing Script", cursive', taille: h * 0.07 * k, couleur: r.couleur, avant: -h * 0.01 * k })
  if (r.adresse.trim()) lignes.push({ texte: r.adresse.trim(), police: '"Playfair Display", Georgia, serif', taille: h * 0.045 * k, couleur: r.couleur, avant: h * 0.03 * k, adresse: true })

  // Chaque ligne est réduite si elle dépasse la largeur disponible.
  const mesure = (l: Ligne) => {
    ctx.font = `${l.taille}px ${l.police}`
    const base = ctx.measureText(l.texte).width
    return base + (l.espace ? l.espace * l.taille * (l.texte.length - 1) : 0) + (l.adresse ? l.taille * 1.2 : 0)
  }
  for (const l of lignes) {
    let largeur = mesure(l)
    while (largeur > largeurMax && l.taille > 6) {
      l.taille *= 0.94
      largeur = mesure(l)
    }
  }
  const hauteurs = lignes.map((l) => l.taille * 1.08 + l.avant)
  const hauteurBloc = hauteurs.reduce((a, b) => a + b, 0)
  const largeurBloc = Math.max(...lignes.map(mesure))
  const cx = r.x * w
  let y = r.y * h - hauteurBloc / 2

  // Halo doux derrière le bloc, pour la lisibilité sur une image chargée.
  if (r.voile > 0) {
    ctx.save()
    const rx = largeurBloc * 0.6 + w * 0.04
    const ry = hauteurBloc * 0.6 + h * 0.04
    ctx.translate(cx, r.y * h)
    ctx.scale(rx / ry, 1)
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, ry)
    const c = clair(r.couleur) ? '0,0,0' : '255,250,240'
    g.addColorStop(0, `rgba(${c},${0.8 * r.voile})`)
    g.addColorStop(0.65, `rgba(${c},${0.55 * r.voile})`)
    g.addColorStop(1, `rgba(${c},0)`)
    ctx.fillStyle = g
    ctx.beginPath()
    ctx.arc(0, 0, ry, 0, Math.PI * 2)
    ctx.fill()
    ctx.restore()
  }

  ctx.textBaseline = 'alphabetic'
  for (const l of lignes) {
    y += l.avant + l.taille * 1.08
    const base = y - l.taille * 0.22
    ctx.fillStyle = l.couleur
    if (r.ombre) {
      ctx.shadowColor = clair(l.couleur) ? 'rgba(0,0,0,0.55)' : 'rgba(255,255,255,0.6)'
      ctx.shadowBlur = h * 0.012
    }
    ctx.font = `${l.taille}px ${l.police}`
    if (l.espace) {
      // Lettres espacées (bandeau en capitales), centrées à la main.
      const total = mesure(l)
      let x = cx - total / 2
      ctx.textAlign = 'left'
      for (const ch of l.texte) {
        ctx.fillText(ch, x, base)
        x += ctx.measureText(ch).width + l.espace * l.taille
      }
      // Deux petits traits de part et d'autre du bandeau
      ctx.strokeStyle = l.couleur
      ctx.lineWidth = Math.max(1, h * 0.002)
      const yl = base - l.taille * 0.35
      ctx.beginPath()
      ctx.moveTo(cx - total / 2 - h * 0.03, yl)
      ctx.lineTo(cx - total / 2 - h * 0.1, yl)
      ctx.moveTo(cx + total / 2 + h * 0.03, yl)
      ctx.lineTo(cx + total / 2 + h * 0.1, yl)
      ctx.stroke()
    } else if (l.adresse) {
      const total = mesure(l)
      const xp = cx - total / 2 + l.taille * 0.45
      // Petit repère de localisation (goutte) en couleur d'accent
      ctx.save()
      ctx.fillStyle = r.accent
      ctx.beginPath()
      const rp = l.taille * 0.32
      const yp = base - l.taille * 0.45
      ctx.arc(xp, yp, rp, Math.PI * 0.85, Math.PI * 0.15)
      ctx.lineTo(xp, yp + rp * 2.1)
      ctx.closePath()
      ctx.fill()
      ctx.fillStyle = clair(r.accent) ? '#000' : '#fff'
      ctx.beginPath()
      ctx.arc(xp, yp, rp * 0.4, 0, Math.PI * 2)
      ctx.fill()
      ctx.restore()
      ctx.textAlign = 'left'
      ctx.fillText(l.texte, xp + l.taille * 0.75, base)
    } else {
      ctx.textAlign = 'center'
      ctx.fillText(l.texte, cx, base)
    }
    ctx.shadowBlur = 0
    ctx.shadowColor = 'transparent'
  }
}

/** Image finale (fond + pub) en JPEG, 1600 × 1120 (carte couchée 10 × 7). */
export async function exporterPub(img: HTMLImageElement, r: ReglagesPub): Promise<{ blob: Blob; w: number; h: number }> {
  const w = 1600
  const h = 1120
  await policesPub()
  const canvas = document.createElement('canvas')
  dessinerPub(canvas, img, r, w, h)
  const blob = await new Promise<Blob>((ok, ko) =>
    canvas.toBlob((b) => (b ? ok(b) : ko(new Error('Image impossible à créer'))), 'image/jpeg', 0.93),
  )
  canvas.width = canvas.height = 0
  return { blob, w, h }
}

export function EditeurPub({
  img,
  reglages,
  onChange,
}: {
  img: HTMLImageElement
  reglages: ReglagesPub
  onChange: (r: ReglagesPub) => void
}) {
  const apercu = useRef<HTMLCanvasElement>(null)
  const [polices, setPolices] = useState(false)
  const glisse = useRef(false)

  useEffect(() => {
    policesPub().finally(() => setPolices(true))
  }, [])
  useEffect(() => {
    if (apercu.current) dessinerPub(apercu.current, img, reglages, 640, 448)
  }, [img, reglages, polices])

  const maj = <K extends keyof ReglagesPub>(k: K, v: ReglagesPub[K]) => onChange({ ...reglages, [k]: v })

  function placer(e: PointerEvent<HTMLCanvasElement>) {
    const b = e.currentTarget.getBoundingClientRect()
    const x = Math.min(0.95, Math.max(0.05, (e.clientX - b.left) / b.width))
    const y = Math.min(0.95, Math.max(0.05, (e.clientY - b.top) / b.height))
    onChange({ ...reglages, x: Math.abs(x - 0.5) < 0.03 ? 0.5 : x, y: Math.abs(y - 0.5) < 0.03 ? 0.5 : y })
  }

  const champ = (k: 'bandeau' | 'accroche' | 'complement' | 'adresse', nom: string) => (
    <label className="block">
      <span className="text-xs text-encre/60">{nom}</span>
      <input value={reglages[k]} onChange={(e) => maj(k, e.target.value)} className="w-full border rounded-lg px-3 py-2" />
    </label>
  )

  const pastilles = (k: 'couleur' | 'accent') => (
    <div className="flex flex-wrap items-center gap-2">
      {COULEURS.map((c) => (
        <button
          key={c}
          onClick={() => maj(k, c)}
          aria-label={c}
          className={`w-7 h-7 rounded-full border ${reglages[k].toLowerCase() === c.toLowerCase() ? 'ring-2 ring-offset-2 ring-havane' : ''}`}
          style={{ background: c }}
        />
      ))}
      <input
        type="color"
        value={reglages[k]}
        onChange={(e) => maj(k, e.target.value)}
        className="w-7 h-7 rounded-full border-0 p-0 bg-transparent"
        aria-label="Autre couleur"
      />
    </div>
  )

  return (
    <div className="space-y-4">
      {/* Aperçu collé en haut pendant qu'on descend dans les réglages */}
      <div className="sticky -top-4 z-20 -mx-4 px-4 pt-3 pb-2 bg-creme/95 backdrop-blur border-b border-havane/10">
        <canvas
          ref={apercu}
          className="mx-auto block rounded-lg shadow cursor-move"
          style={{ touchAction: 'none', aspectRatio: '10 / 7', maxHeight: '34vh', maxWidth: '100%', width: 'auto' }}
          onPointerDown={(e) => {
            glisse.current = true
            e.currentTarget.setPointerCapture(e.pointerId)
            placer(e)
          }}
          onPointerMove={(e) => glisse.current && placer(e)}
          onPointerUp={() => (glisse.current = false)}
          onPointerCancel={() => (glisse.current = false)}
        />
        <div className="flex justify-center gap-3 mt-1 text-xs">
          <button onClick={() => onChange({ ...reglages, x: 0.33, y: 0.5 })} className="text-havane underline">
            À gauche
          </button>
          <button onClick={() => onChange({ ...reglages, x: 0.5, y: 0.5 })} className="text-havane underline">
            Au centre
          </button>
          <button onClick={() => onChange({ ...reglages, x: 0.67, y: 0.5 })} className="text-havane underline">
            À droite
          </button>
        </div>
      </div>
      <p className="text-xs text-encre/50 text-center -mt-2">👆 Glissez sur l’aperçu pour placer le texte</p>

      <div className="space-y-2">
        {champ('accroche', 'Accroche (ex. : Vous souhaite de, Vous remercie…)')}
        <label className="block">
          <span className="text-xs text-encre/60">Message en grand (retour à la ligne possible)</span>
          <textarea
            value={reglages.message}
            onChange={(e) => maj('message', e.target.value)}
            rows={2}
            className="w-full border rounded-lg px-3 py-2"
          />
        </label>
        {champ('complement', 'Complément (facultatif, ex. : de fin d’année !)')}
        {champ('bandeau', 'Bandeau du haut (vide = aucun)')}
        {champ('adresse', 'Adresse (vide = aucune)')}
      </div>

      <label className="block space-y-1">
        <span className="text-sm font-medium">Taille du texte</span>
        <input
          type="range"
          min={0.6}
          max={1.4}
          step={0.05}
          value={reglages.taille}
          onChange={(e) => maj('taille', Number(e.target.value))}
          className="w-full accent-havane"
        />
      </label>

      <div className="space-y-1">
        <p className="text-sm font-medium">Couleur du texte</p>
        {pastilles('couleur')}
      </div>
      <div className="space-y-1">
        <p className="text-sm font-medium">Couleur du message en grand</p>
        {pastilles('accent')}
      </div>

      <label className="block space-y-1">
        <span className="text-sm font-medium">Fond derrière le texte (lisibilité)</span>
        <input
          type="range"
          min={0}
          max={1}
          step={0.05}
          value={reglages.voile}
          onChange={(e) => maj('voile', Number(e.target.value))}
          className="w-full accent-havane"
        />
      </label>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={reglages.ombre} onChange={(e) => maj('ombre', e.target.checked)} />
        Ombre légère autour des lettres
      </label>
    </div>
  )
}
