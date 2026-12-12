// Éditeur du texte posé sur une carte (10 × 15) : texte, police, taille, couleur,
// position (au doigt sur l'aperçu), signature « By Carpe Diem », voile de lisibilité.
// Le dessin est refait à partir de l'image de fond sans texte : on peut donc
// modifier le texte d'une carte autant de fois qu'on veut.

import '@fontsource/great-vibes'
import '@fontsource/dancing-script'
import '@fontsource/playfair-display/400-italic.css'
import '@fontsource/montserrat/300.css'
import { useEffect, useRef, useState, type PointerEvent } from 'react'

export type Police = 'greatvibes' | 'dancing' | 'playfair' | 'montserrat'
export type PosSignature = 'dessus' | 'dessous' | 'aucune'

export type ReglagesTexte = {
  texte: string
  police: Police
  taille: number // 0.4 → 1.8 (1 = taille automatique)
  couleur: string // #rrggbb
  x: number // centre du bloc de texte, 0 → 1
  y: number // centre du bloc de texte, 0 → 1
  signature: PosSignature
  voile: number // 0 → 1
  ombre: boolean
}

export const POLICES: { cle: Police; nom: string; css: string; style: string; base: number }[] = [
  { cle: 'greatvibes', nom: 'Calligraphie', css: '"Great Vibes", cursive', style: '', base: 0.16 },
  { cle: 'dancing', nom: 'Manuscrite', css: '"Dancing Script", cursive', style: '', base: 0.13 },
  { cle: 'playfair', nom: 'Classique', css: '"Playfair Display", Georgia, serif', style: 'italic ', base: 0.12 },
  { cle: 'montserrat', nom: 'Moderne', css: 'Montserrat, Arial, sans-serif', style: '300 ', base: 0.1 },
]

export const COULEURS_RAPIDES = ['#3B3026', '#FFFFFF', '#B8892E', '#123A6B', '#8C2F39', '#2F5D50', '#000000']

export function reglagesParDefaut(texte = '', y = 0.2): ReglagesTexte {
  return { texte, police: 'greatvibes', taille: 1, couleur: '#3B3026', x: 0.5, y, signature: 'dessus', voile: 0.35, ombre: true }
}

function clair(hex: string): boolean {
  const n = parseInt(hex.replace('#', ''), 16)
  const r = (n >> 16) & 255
  const g = (n >> 8) & 255
  const b = n & 255
  return 0.299 * r + 0.587 * g + 0.114 * b > 150
}

/** Dessine l'image de fond + le texte sur un canvas w × h (carte 2:3). */
export function dessinerCarte(canvas: HTMLCanvasElement, img: HTMLImageElement, r: ReglagesTexte, w: number, h: number) {
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')!
  const e = Math.max(w / img.naturalWidth, h / img.naturalHeight)
  const dw = img.naturalWidth * e
  const dh = img.naturalHeight * e
  ctx.drawImage(img, (w - dw) / 2, (h - dh) / 2, dw, dh)

  const lignes = r.texte.split('\n').map((l) => l.trim()).filter(Boolean)
  const avecSig = r.signature !== 'aucune'
  if (!lignes.length && !avecSig) return

  const p = POLICES.find((x) => x.cle === r.police) ?? POLICES[0]
  const police = (t: number) => `${p.style}${t}px ${p.css}`
  let taille = w * p.base * r.taille
  ctx.font = police(taille)
  // Ne dépasse jamais 92 % de la largeur.
  while (taille > w * 0.03 && lignes.some((l) => ctx.measureText(l).width > w * 0.92)) {
    taille *= 0.95
    ctx.font = police(taille)
  }
  const interligne = taille * (r.police === 'greatvibes' ? 1.05 : 1.2)
  const tailleSig = Math.max(w * 0.035, Math.min(w * 0.06, taille * 0.36))
  const ecartSig = tailleSig * 0.7

  const hauteurTitre = lignes.length ? interligne * (lignes.length - 1) + taille : 0
  const hauteurSig = avecSig ? tailleSig + (lignes.length ? ecartSig : 0) : 0
  const hauteurBloc = hauteurTitre + hauteurSig
  const cx = r.x * w
  const haut = r.y * h - hauteurBloc / 2

  ctx.font = police(taille)
  const largeurTitre = Math.max(0, ...lignes.map((l) => ctx.measureText(l).width))
  const largeurBloc = Math.max(largeurTitre, avecSig ? w * 0.55 : 0)

  // Voile doux (ellipse floue) derrière le texte.
  const estClair = clair(r.couleur)
  if (r.voile > 0) {
    ctx.save()
    const rx = largeurBloc * 0.62 + w * 0.06
    const ry = hauteurBloc * 0.62 + h * 0.04
    ctx.translate(cx, haut + hauteurBloc / 2)
    ctx.scale(rx / ry, 1)
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, ry)
    const c = estClair ? '0,0,0' : '255,255,255'
    g.addColorStop(0, `rgba(${c},${0.75 * r.voile})`)
    g.addColorStop(0.6, `rgba(${c},${0.45 * r.voile})`)
    g.addColorStop(1, `rgba(${c},0)`)
    ctx.fillStyle = g
    ctx.beginPath()
    ctx.arc(0, 0, ry, 0, Math.PI * 2)
    ctx.fill()
    ctx.restore()
  }

  ctx.textAlign = 'center'
  ctx.textBaseline = 'alphabetic'
  ctx.fillStyle = r.couleur
  if (r.ombre) {
    ctx.shadowColor = estClair ? 'rgba(0,0,0,0.5)' : 'rgba(255,255,255,0.65)'
    ctx.shadowBlur = w * 0.012
  }

  const dessinerSignature = (yBase: number) => {
    ctx.font = `${tailleSig}px "Great Vibes", cursive`
    ctx.fillText('By Carpe Diem', cx, yBase)
    const lt = ctx.measureText('By Carpe Diem').width
    ctx.strokeStyle = r.couleur
    ctx.lineWidth = Math.max(1, w * 0.0015)
    const yl = yBase - tailleSig * 0.3
    const trait = w * 0.13
    ctx.beginPath()
    ctx.moveTo(cx - lt / 2 - w * 0.025 - trait, yl)
    ctx.lineTo(cx - lt / 2 - w * 0.025, yl)
    ctx.moveTo(cx + lt / 2 + w * 0.025, yl)
    ctx.lineTo(cx + lt / 2 + w * 0.025 + trait, yl)
    ctx.stroke()
  }

  let y = haut
  if (avecSig && r.signature === 'dessus') {
    y += tailleSig * 0.85
    dessinerSignature(y)
    y += tailleSig * 0.15 + (lignes.length ? ecartSig : 0)
  }
  ctx.font = police(taille)
  lignes.forEach((l, i) => {
    ctx.fillText(l, cx, y + taille * 0.85 + i * interligne)
  })
  y += hauteurTitre
  if (avecSig && r.signature === 'dessous') {
    y += (lignes.length ? ecartSig : 0) + tailleSig * 0.85
    dessinerSignature(y)
  }
  ctx.shadowBlur = 0
  ctx.shadowColor = 'transparent'
}

export async function policesPretes() {
  await Promise.all(
    ['40px "Great Vibes"', '40px "Dancing Script"', 'italic 40px "Playfair Display"', '300 40px Montserrat'].map((f) =>
      document.fonts.load(f).catch(() => null),
    ),
  )
}

/** Aperçu + réglages. L'aperçu se touche / se glisse pour placer le texte. */
export function EditeurTexte({
  img,
  reglages,
  onChange,
}: {
  img: HTMLImageElement
  reglages: ReglagesTexte
  onChange: (r: ReglagesTexte) => void
}) {
  const apercu = useRef<HTMLCanvasElement>(null)
  const [polices, setPolices] = useState(false)
  const glisse = useRef(false)

  useEffect(() => {
    policesPretes().finally(() => setPolices(true))
  }, [])

  useEffect(() => {
    if (apercu.current) dessinerCarte(apercu.current, img, reglages, 480, 720)
  }, [img, reglages, polices])

  const maj = <K extends keyof ReglagesTexte>(k: K, v: ReglagesTexte[K]) => onChange({ ...reglages, [k]: v })

  function placer(e: PointerEvent<HTMLCanvasElement>) {
    const b = e.currentTarget.getBoundingClientRect()
    const x = Math.min(0.95, Math.max(0.05, (e.clientX - b.left) / b.width))
    const y = Math.min(0.97, Math.max(0.03, (e.clientY - b.top) / b.height))
    // Aimant au centre horizontal (évite un texte légèrement décalé sans le vouloir).
    onChange({ ...reglages, x: Math.abs(x - 0.5) < 0.04 ? 0.5 : x, y })
  }

  const puce = (actif: boolean) =>
    `rounded-full px-3 py-1.5 text-sm border ${actif ? 'bg-havane text-white border-havane' : 'bg-white text-havane border-havane/30'}`

  return (
    <div className="space-y-4">
      <div>
        <canvas
          ref={apercu}
          className="w-3/4 mx-auto block rounded-lg shadow cursor-move"
          style={{ touchAction: 'none' }}
          onPointerDown={(e) => {
            glisse.current = true
            e.currentTarget.setPointerCapture(e.pointerId)
            placer(e)
          }}
          onPointerMove={(e) => glisse.current && placer(e)}
          onPointerUp={() => (glisse.current = false)}
          onPointerCancel={() => (glisse.current = false)}
        />
        <p className="text-xs text-encre/50 text-center mt-1">👆 Touchez ou glissez sur l’image pour placer le texte</p>
        <div className="flex justify-center gap-2 mt-1">
          {(
            [
              ['En haut', 0.2],
              ['Au milieu', 0.5],
              ['En bas', 0.8],
            ] as [string, number][]
          ).map(([nom, y]) => (
            <button key={nom} onClick={() => onChange({ ...reglages, x: 0.5, y })} className="text-xs text-havane underline">
              {nom}
            </button>
          ))}
        </div>
      </div>

      <div className="space-y-1">
        <p className="text-sm font-medium">Texte (retour à la ligne possible)</p>
        <textarea
          value={reglages.texte}
          onChange={(e) => maj('texte', e.target.value)}
          rows={2}
          className="w-full border rounded-lg px-3 py-2"
          placeholder="Laisser vide pour aucun texte"
        />
      </div>

      <div className="space-y-2">
        <p className="text-sm font-medium">Écriture</p>
        <div className="grid grid-cols-2 gap-2">
          {POLICES.map((p) => (
            <button
              key={p.cle}
              onClick={() => maj('police', p.cle)}
              className={`rounded-lg border px-2 py-2 text-lg ${
                reglages.police === p.cle ? 'bg-havane text-white border-havane' : 'bg-white text-encre border-havane/20'
              }`}
              style={{ fontFamily: p.css, fontStyle: p.style.includes('italic') ? 'italic' : undefined, fontWeight: p.style.includes('300') ? 300 : undefined }}
            >
              {p.nom}
            </button>
          ))}
        </div>
      </div>

      <label className="block space-y-1">
        <span className="text-sm font-medium">Taille du texte</span>
        <input
          type="range"
          min={0.4}
          max={1.8}
          step={0.05}
          value={reglages.taille}
          onChange={(e) => maj('taille', Number(e.target.value))}
          className="w-full accent-havane"
        />
      </label>

      <div className="space-y-2">
        <p className="text-sm font-medium">Couleur</p>
        <div className="flex flex-wrap items-center gap-2">
          {COULEURS_RAPIDES.map((c) => (
            <button
              key={c}
              onClick={() => maj('couleur', c)}
              aria-label={c}
              className={`w-8 h-8 rounded-full border ${reglages.couleur.toLowerCase() === c.toLowerCase() ? 'ring-2 ring-offset-2 ring-havane' : ''}`}
              style={{ background: c }}
            />
          ))}
          <label className="flex items-center gap-1 text-xs text-havane">
            <input
              type="color"
              value={reglages.couleur}
              onChange={(e) => maj('couleur', e.target.value)}
              className="w-8 h-8 rounded-full border-0 p-0 bg-transparent"
            />
            Autre
          </label>
        </div>
      </div>

      <div className="space-y-2">
        <p className="text-sm font-medium">Signature « By Carpe Diem »</p>
        <div className="flex flex-wrap gap-2">
          <button onClick={() => maj('signature', 'dessus')} className={puce(reglages.signature === 'dessus')}>
            Au-dessus
          </button>
          <button onClick={() => maj('signature', 'dessous')} className={puce(reglages.signature === 'dessous')}>
            En dessous
          </button>
          <button onClick={() => maj('signature', 'aucune')} className={puce(reglages.signature === 'aucune')}>
            Sans
          </button>
        </div>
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

/** Image finale (fond + texte) en JPEG, au moins 1280 × 1920. */
export async function exporterCarte(img: HTMLImageElement, r: ReglagesTexte): Promise<{ blob: Blob; w: number; h: number }> {
  const w = Math.round(Math.min(2000, Math.max(1280, Math.min(img.naturalWidth, img.naturalHeight * (2 / 3)))))
  const h = Math.round(w * 1.5)
  const canvas = document.createElement('canvas')
  await policesPretes()
  dessinerCarte(canvas, img, r, w, h)
  const blob = await new Promise<Blob>((ok, ko) =>
    canvas.toBlob((b) => (b ? ok(b) : ko(new Error('Image impossible à créer'))), 'image/jpeg', 0.93),
  )
  canvas.width = canvas.height = 0
  return { blob, w, h }
}
