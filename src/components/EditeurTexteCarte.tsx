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
/** Ancien réglage (avant que la signature soit placée librement), gardé pour les cartes déjà faites. */
export type PosSignature = 'dessus' | 'dessous' | 'aucune'

export type ReglagesTexte = {
  texte: string
  police: Police
  taille: number // 0.4 → 1.8 (1 = taille automatique)
  couleur: string // #rrggbb
  x: number // centre du bloc de texte, 0 → 1
  y: number // centre du bloc de texte, 0 → 1
  signature: PosSignature // ancien réglage, remplacé par sig* ci-dessous
  sigVisible?: boolean
  sigX?: number // centre de la signature « By Carpe Diem », 0 → 1
  sigY?: number
  sigTaille?: number // 0.5 → 2 (1 = taille normale)
  sigCouleur?: string // vide = même couleur que le texte
  voile: number // 0 → 1
  ombre: boolean
}

/** Écart vertical (fraction de la hauteur) entre le centre du texte et une signature collée au-dessus / en dessous. */
export function ecartSignature(r: ReglagesTexte): number {
  const p = POLICES_BASE[r.police] ?? 0.16
  const nb = Math.max(1, r.texte.split('\n').filter((l) => l.trim()).length)
  const taille = (p * r.taille) / 1.5 // hauteur d'une ligne / hauteur de la carte (carte 2:3)
  const interligne = taille * (r.police === 'greatvibes' ? 1.05 : 1.2)
  const hauteur = interligne * (nb - 1) + taille
  return hauteur / 2 + 0.035
}

const POLICES_BASE: Record<string, number> = { greatvibes: 0.16, dancing: 0.13, playfair: 0.12, montserrat: 0.1 }

/** Complète les réglages des anciennes cartes (signature collée au-dessus / en dessous du texte). */
export function normaliser(r: ReglagesTexte): Required<ReglagesTexte> {
  const ecart = ecartSignature(r)
  return {
    ...r,
    sigVisible: r.sigVisible ?? r.signature !== 'aucune',
    sigX: r.sigX ?? r.x,
    sigY: r.sigY ?? Math.min(0.97, Math.max(0.03, r.signature === 'dessous' ? r.y + ecart : r.y - ecart)),
    sigTaille: r.sigTaille ?? 1,
    sigCouleur: r.sigCouleur ?? '',
  }
}

export const POLICES: { cle: Police; nom: string; css: string; style: string; base: number }[] = [
  { cle: 'greatvibes', nom: 'Calligraphie', css: '"Great Vibes", cursive', style: '', base: 0.16 },
  { cle: 'dancing', nom: 'Manuscrite', css: '"Dancing Script", cursive', style: '', base: 0.13 },
  { cle: 'playfair', nom: 'Classique', css: '"Playfair Display", Georgia, serif', style: 'italic ', base: 0.12 },
  { cle: 'montserrat', nom: 'Moderne', css: 'Montserrat, Arial, sans-serif', style: '300 ', base: 0.1 },
]

export const COULEURS_RAPIDES = ['#3B3026', '#FFFFFF', '#B8892E', '#123A6B', '#8C2F39', '#2F5D50', '#000000']

export function reglagesParDefaut(texte = '', y = 0.2): ReglagesTexte {
  return {
    texte, police: 'greatvibes', taille: 1, couleur: '#3B3026', x: 0.5, y, signature: 'dessus',
    sigVisible: true, sigX: 0.5, sigY: Math.max(0.03, y - ecartSignature({ texte, police: 'greatvibes', taille: 1 } as ReglagesTexte)), sigTaille: 1, sigCouleur: '', voile: 0.35, ombre: true,
  }
}

function clair(hex: string): boolean {
  const n = parseInt(hex.replace('#', ''), 16)
  const r = (n >> 16) & 255
  const g = (n >> 8) & 255
  const b = n & 255
  return 0.299 * r + 0.587 * g + 0.114 * b > 150
}

/** Dessine l'image de fond + le texte sur un canvas w × h (carte 2:3). */
export function dessinerCarte(
  canvas: HTMLCanvasElement,
  img: HTMLImageElement,
  reglages: ReglagesTexte,
  w: number,
  h: number,
) {
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')!
  const e = Math.max(w / img.naturalWidth, h / img.naturalHeight)
  const dw = img.naturalWidth * e
  const dh = img.naturalHeight * e
  ctx.drawImage(img, (w - dw) / 2, (h - dh) / 2, dw, dh)

  const r = normaliser(reglages)
  const lignes = r.texte.split('\n').map((l) => l.trim()).filter(Boolean)
  if (!lignes.length && !r.sigVisible) return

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
  const hauteurTitre = lignes.length ? interligne * (lignes.length - 1) + taille : 0
  const largeurTitre = Math.max(0, ...lignes.map((l) => ctx.measureText(l).width))

  const tailleSig = w * 0.045 * r.sigTaille
  ctx.font = `${tailleSig}px "Great Vibes", cursive`
  const largeurSigTexte = ctx.measureText('By Carpe Diem').width
  const trait = w * 0.13 * Math.min(1.4, r.sigTaille)
  const largeurSig = largeurSigTexte + 2 * (w * 0.025 + trait)
  const couleurSig = r.sigCouleur || r.couleur

  // Voile doux (ellipse floue) derrière un élément.
  const voile = (cx: number, cy: number, larg: number, haut: number, couleur: string) => {
    if (r.voile <= 0) return
    ctx.save()
    const rx = larg * 0.62 + w * 0.05
    const ry = haut * 0.62 + h * 0.035
    ctx.translate(cx, cy)
    ctx.scale(rx / ry, 1)
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, ry)
    const c = clair(couleur) ? '0,0,0' : '255,255,255'
    g.addColorStop(0, `rgba(${c},${0.75 * r.voile})`)
    g.addColorStop(0.6, `rgba(${c},${0.45 * r.voile})`)
    g.addColorStop(1, `rgba(${c},0)`)
    ctx.fillStyle = g
    ctx.beginPath()
    ctx.arc(0, 0, ry, 0, Math.PI * 2)
    ctx.fill()
    ctx.restore()
  }
  const ombre = (couleur: string) => {
    if (!r.ombre) return
    ctx.shadowColor = clair(couleur) ? 'rgba(0,0,0,0.5)' : 'rgba(255,255,255,0.65)'
    ctx.shadowBlur = w * 0.012
  }
  const sansOmbre = () => {
    ctx.shadowBlur = 0
    ctx.shadowColor = 'transparent'
  }

  const tx = r.x * w
  const ty = r.y * h
  const sx = r.sigX * w
  const sy = r.sigY * h
  if (lignes.length) voile(tx, ty, largeurTitre, hauteurTitre, r.couleur)
  if (r.sigVisible) voile(sx, sy, largeurSig * 0.8, tailleSig, couleurSig)

  ctx.textAlign = 'center'
  ctx.textBaseline = 'alphabetic'

  // Texte principal, centré sur (x, y).
  if (lignes.length) {
    ctx.fillStyle = r.couleur
    ombre(r.couleur)
    ctx.font = police(taille)
    const haut = ty - hauteurTitre / 2
    lignes.forEach((l, i) => ctx.fillText(l, tx, haut + taille * 0.85 + i * interligne))
    sansOmbre()
  }

  // Signature « By Carpe Diem », centrée sur (sigX, sigY), avec ses deux petits traits.
  if (r.sigVisible) {
    ctx.fillStyle = couleurSig
    ctx.strokeStyle = couleurSig
    ombre(couleurSig)
    ctx.font = `${tailleSig}px "Great Vibes", cursive`
    const yb = sy + tailleSig * 0.3
    ctx.fillText('By Carpe Diem', sx, yb)
    ctx.lineWidth = Math.max(1, w * 0.0015)
    const yl = yb - tailleSig * 0.3
    ctx.beginPath()
    ctx.moveTo(sx - largeurSigTexte / 2 - w * 0.025 - trait, yl)
    ctx.lineTo(sx - largeurSigTexte / 2 - w * 0.025, yl)
    ctx.moveTo(sx + largeurSigTexte / 2 + w * 0.025, yl)
    ctx.lineTo(sx + largeurSigTexte / 2 + w * 0.025 + trait, yl)
    ctx.stroke()
    sansOmbre()
  }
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
  ratio = 2 / 3,
}: {
  img: HTMLImageElement
  reglages: ReglagesTexte
  onChange: (r: ReglagesTexte) => void
  /** largeur / hauteur de la carte : 2/3 pour la grande (10 × 15), 0,7 pour la petite (7 × 10) */
  ratio?: number
}) {
  const apercu = useRef<HTMLCanvasElement>(null)
  const [polices, setPolices] = useState(false)
  const glisse = useRef(false)
  const [cible, setCible] = useState<'texte' | 'signature'>('texte')
  const n = normaliser(reglages)

  useEffect(() => {
    policesPretes().finally(() => setPolices(true))
  }, [])

  useEffect(() => {
    if (apercu.current) dessinerCarte(apercu.current, img, reglages, 480, Math.round(480 / ratio))
  }, [img, reglages, polices, ratio])

  const maj = <K extends keyof ReglagesTexte>(k: K, v: ReglagesTexte[K]) => onChange({ ...reglages, [k]: v })

  function position(e: PointerEvent<HTMLCanvasElement>) {
    const b = e.currentTarget.getBoundingClientRect()
    const x = Math.min(0.95, Math.max(0.05, (e.clientX - b.left) / b.width))
    const y = Math.min(0.97, Math.max(0.03, (e.clientY - b.top) / b.height))
    // Aimant au centre horizontal (évite un élément légèrement décalé sans le vouloir).
    return { x: Math.abs(x - 0.5) < 0.04 ? 0.5 : x, y }
  }

  function deplacer(qui: 'texte' | 'signature', p: { x: number; y: number }) {
    if (qui === 'texte') onChange({ ...n, x: p.x, y: p.y })
    else onChange({ ...n, sigVisible: true, sigX: p.x, sigY: p.y })
  }

  function debut(e: PointerEvent<HTMLCanvasElement>) {
    const p = position(e)
    // On attrape l'élément le plus proche du doigt (texte ou signature).
    let qui = cible
    const aTexte = n.texte.trim().length > 0
    if (aTexte && n.sigVisible) {
      const dT = Math.hypot(p.x - n.x, (p.y - n.y) * 1.5)
      const dS = Math.hypot(p.x - n.sigX, (p.y - n.sigY) * 1.5)
      qui = dS < dT ? 'signature' : 'texte'
    } else if (!aTexte && n.sigVisible) qui = 'signature'
    else qui = 'texte'
    setCible(qui)
    deplacer(qui, p)
  }

  const puce = (actif: boolean) =>
    `rounded-full px-3 py-1.5 text-sm border ${actif ? 'bg-havane text-white border-havane' : 'bg-white text-havane border-havane/30'}`

  return (
    <div className="space-y-4">
      {/* Aperçu collé en haut de l'écran : il reste visible pendant qu'on descend dans les réglages. */}
      <div className="sticky -top-4 z-20 -mx-4 px-4 pt-3 pb-2 bg-creme/95 backdrop-blur border-b border-havane/10">
        <canvas
          ref={apercu}
          className="mx-auto block rounded-lg shadow cursor-move"
          style={{ touchAction: 'none', height: '38vh', width: 'auto', aspectRatio: String(ratio) }}
          onPointerDown={(e) => {
            glisse.current = true
            e.currentTarget.setPointerCapture(e.pointerId)
            debut(e)
          }}
          onPointerMove={(e) => glisse.current && deplacer(cible, position(e))}
          onPointerUp={() => (glisse.current = false)}
          onPointerCancel={() => (glisse.current = false)}
        />
        <div className="flex justify-center gap-2 mt-2">
          <button onClick={() => setCible('texte')} className={puce(cible === 'texte')}>
            Texte
          </button>
          <button onClick={() => setCible('signature')} className={puce(cible === 'signature')}>
            By Carpe Diem
          </button>
        </div>
      </div>

      <div>
        <p className="text-xs text-encre/50 text-center">
          👆 Glissez le texte ou la signature sur l’aperçu (l’élément le plus proche suit)
        </p>
        <div className="flex justify-center gap-3 mt-1">
          {(
            [
              ['En haut', 0.12],
              ['Au milieu', 0.5],
              ['En bas', 0.9],
            ] as [string, number][]
          ).map(([nom, y]) => (
            <button
              key={nom}
              onClick={() => deplacer(cible, { x: 0.5, y: cible === 'texte' ? Math.min(0.85, Math.max(0.18, y)) : y })}
              className="text-xs text-havane underline"
            >
              {nom}
            </button>
          ))}
        </div>
        <p className="text-[11px] text-encre/40 text-center">Les raccourcis déplacent : {cible === 'texte' ? 'le texte' : 'la signature'}</p>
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

      <div className="space-y-2 bg-white/60 rounded-xl p-3">
        <div className="flex items-center justify-between">
          <p className="text-sm font-medium">Signature « By Carpe Diem »</p>
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={n.sigVisible}
              onChange={(e) => onChange({ ...n, sigVisible: e.target.checked })}
            />
            Afficher
          </label>
        </div>
        {n.sigVisible && (
          <>
            <div className="flex flex-wrap gap-2">
              <button
                onClick={() => {
                  setCible('signature')
                  onChange({ ...n, sigX: n.x, sigY: Math.max(0.03, n.y - ecartSignature(n)) })
                }}
                className={puce(false)}
              >
                Juste au-dessus du texte
              </button>
              <button
                onClick={() => {
                  setCible('signature')
                  onChange({ ...n, sigX: n.x, sigY: Math.min(0.97, n.y + ecartSignature(n)) })
                }}
                className={puce(false)}
              >
                Juste en dessous
              </button>
            </div>
            <label className="block space-y-1">
              <span className="text-xs text-encre/60">Taille de la signature</span>
              <input
                type="range"
                min={0.5}
                max={2}
                step={0.05}
                value={n.sigTaille}
                onChange={(e) => onChange({ ...n, sigTaille: Number(e.target.value) })}
                className="w-full accent-havane"
              />
            </label>
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs text-encre/60">Couleur :</span>
              <button onClick={() => onChange({ ...n, sigCouleur: '' })} className={puce(!n.sigCouleur)}>
                Comme le texte
              </button>
              {COULEURS_RAPIDES.map((c) => (
                <button
                  key={c}
                  onClick={() => onChange({ ...n, sigCouleur: c })}
                  aria-label={c}
                  className={`w-7 h-7 rounded-full border ${n.sigCouleur.toLowerCase() === c.toLowerCase() ? 'ring-2 ring-offset-2 ring-havane' : ''}`}
                  style={{ background: c }}
                />
              ))}
              <input
                type="color"
                value={n.sigCouleur || n.couleur}
                onChange={(e) => onChange({ ...n, sigCouleur: e.target.value })}
                className="w-7 h-7 rounded-full border-0 p-0 bg-transparent"
                aria-label="Autre couleur"
              />
            </div>
          </>
        )}
      </div>

      <label className="block space-y-1">
        <span className="text-sm font-medium">Fond derrière le texte et la signature (lisibilité)</span>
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

/** Image finale (fond + texte) en JPEG, au moins 1120 px de large, aux proportions de la carte. */
export async function exporterCarte(
  img: HTMLImageElement,
  r: ReglagesTexte,
  ratio = 2 / 3,
): Promise<{ blob: Blob; w: number; h: number }> {
  const w = Math.round(Math.min(2000, Math.max(ratio < 0.68 ? 1280 : 1120, Math.min(img.naturalWidth, img.naturalHeight * ratio))))
  const h = Math.round(w / ratio)
  const canvas = document.createElement('canvas')
  await policesPretes()
  dessinerCarte(canvas, img, r, w, h)
  const blob = await new Promise<Blob>((ok, ko) =>
    canvas.toBlob((b) => (b ? ok(b) : ko(new Error('Image impossible à créer'))), 'image/jpeg', 0.93),
  )
  canvas.width = canvas.height = 0
  return { blob, w, h }
}
