// Cartes de vœux « by Carpe Diem » : mise en page de 2 cartes 10 × 15 cm
// sur une feuille A4, dessinée sur un canvas puis exportée en JPEG
// (la Sharp BP-55C26 imprime les JPG depuis sa page web sans kit PostScript).

export type Disposition = 'debout' | 'couchees'
export type Couleur = 'blanc' | 'dore' | 'encre'
export type PositionTexte = 'aucun' | 'haut' | 'bas'

export type Visuel = { img: HTMLImageElement; nom: string; url: string }

export type Reglages = {
  disposition: Disposition
  message: string
  position: PositionTexte
  couleur: Couleur
  signature: boolean
  traits: boolean
}

export const A4 = { l: 210, h: 297 } // mm
export const CARTE = { petit: 100, grand: 150 } // mm
const FOND_PERDU = 2 // mm : l'image déborde de 2 mm à l'extérieur pour la coupe

export const COULEURS: Record<Couleur, string> = {
  blanc: '#FFFFFF',
  dore: '#D9B45A',
  encre: '#23180D',
}

type Rect = { x: number; y: number; l: number; h: number }

/** Emplacement des 2 cartes (en mm), collées l'une à l'autre et centrées sur la feuille. */
export function emplacements(d: Disposition): Rect[] {
  if (d === 'debout') {
    const l = CARTE.petit
    const h = CARTE.grand
    const x0 = (A4.l - 2 * l) / 2
    const y0 = (A4.h - h) / 2
    return [
      { x: x0, y: y0, l, h },
      { x: x0 + l, y: y0, l, h },
    ]
  }
  const l = CARTE.grand
  const h = CARTE.petit
  const x0 = (A4.l - l) / 2
  const y0 = (A4.h - 2 * h) / 2
  return [
    { x: x0, y: y0, l, h },
    { x: x0, y: y0 + h, l, h },
  ]
}

/** Résolution obtenue à l'impression (points par pouce) pour une image donnée. */
export function resolution(img: HTMLImageElement): number {
  const pxCourt = Math.min(img.naturalWidth, img.naturalHeight)
  const pxLong = Math.max(img.naturalWidth, img.naturalHeight)
  // L'image est tournée si besoin pour suivre la carte : côté court ↔ côté court.
  return Math.round(Math.min(pxCourt / (CARTE.petit / 25.4), pxLong / (CARTE.grand / 25.4)))
}

export async function chargerPolices() {
  try {
    await Promise.all([document.fonts.load('40px EtqPopM'), document.fonts.load('italic 40px Georgia')])
  } catch {
    /* police standard en secours */
  }
}

/**
 * Dessine la feuille. `pxParMm` = 11.811 pour 300 dpi (export), plus petit pour l'aperçu.
 */
export function dessinerFeuille(
  canvas: HTMLCanvasElement,
  visuels: (Visuel | null)[],
  r: Reglages,
  pxParMm: number,
) {
  canvas.width = Math.round(A4.l * pxParMm)
  canvas.height = Math.round(A4.h * pxParMm)
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = '#FFFFFF'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.imageSmoothingQuality = 'high'

  const cartes = emplacements(r.disposition)
  const mm = (v: number) => v * pxParMm

  cartes.forEach((c, i) => {
    const v = visuels[i]
    // Zone dessinée = carte + fond perdu sur les côtés extérieurs (pas sur le bord commun).
    const z = { ...c }
    const fp = FOND_PERDU
    if (r.disposition === 'debout') {
      z.y -= fp
      z.h += 2 * fp
      if (i === 0) {
        z.x -= fp
        z.l += fp
      } else z.l += fp
    } else {
      z.x -= fp
      z.l += 2 * fp
      if (i === 0) {
        z.y -= fp
        z.h += fp
      } else z.h += fp
    }

    ctx.save()
    ctx.beginPath()
    ctx.rect(mm(z.x), mm(z.y), mm(z.l), mm(z.h))
    ctx.clip()

    if (v) {
      dessinerImage(ctx, v.img, { x: mm(z.x), y: mm(z.y), l: mm(z.l), h: mm(z.h) })
    } else {
      ctx.fillStyle = '#F1E6CD'
      ctx.fillRect(mm(z.x), mm(z.y), mm(z.l), mm(z.h))
      ctx.fillStyle = '#23180D66'
      ctx.font = `${mm(6)}px sans-serif`
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText(`Carte ${i + 1}`, mm(c.x + c.l / 2), mm(c.y + c.h / 2))
    }

    dessinerTextes(ctx, r, { x: mm(c.x), y: mm(c.y), l: mm(c.l), h: mm(c.h) })
    ctx.restore()
  })

  if (r.traits) dessinerTraits(ctx, cartes, pxParMm)
}

/** Image en mode « remplir » (rognée au centre), tournée de 90° si son sens ne suit pas la carte. */
function dessinerImage(ctx: CanvasRenderingContext2D, img: HTMLImageElement, z: Rect) {
  const iw = img.naturalWidth
  const ih = img.naturalHeight
  const tourner = (iw > ih) !== (z.l > z.h) && Math.abs(iw - ih) > 2
  ctx.save()
  ctx.translate(z.x + z.l / 2, z.y + z.h / 2)
  if (tourner) ctx.rotate(Math.PI / 2)
  const cl = tourner ? z.h : z.l // largeur à couvrir dans le repère de l'image
  const ch = tourner ? z.l : z.h
  const echelle = Math.max(cl / iw, ch / ih)
  const dw = iw * echelle
  const dh = ih * echelle
  ctx.drawImage(img, -dw / 2, -dh / 2, dw, dh)
  ctx.restore()
}

function dessinerTextes(ctx: CanvasRenderingContext2D, r: Reglages, c: Rect) {
  const couleur = COULEURS[r.couleur]
  const ombre = r.couleur === 'encre' ? 'rgba(255,255,255,0.55)' : 'rgba(0,0,0,0.55)'
  const court = Math.min(c.l, c.h)

  ctx.textAlign = 'center'
  ctx.shadowColor = ombre
  ctx.shadowBlur = court * 0.02

  const message = r.message.trim()
  if (message && r.position !== 'aucun') {
    let taille = court * 0.1
    ctx.font = `italic ${taille}px Georgia, 'Times New Roman', serif`
    const lignes = message.split('\n').map((l) => l.trim()).filter(Boolean)
    // Réduit la taille tant qu'une ligne dépasse 86 % de la largeur.
    const largeurMax = c.l * 0.86
    while (taille > court * 0.04 && lignes.some((l) => ctx.measureText(l).width > largeurMax)) {
      taille *= 0.94
      ctx.font = `italic ${taille}px Georgia, 'Times New Roman', serif`
    }
    const interligne = taille * 1.2
    const hauteurBloc = interligne * lignes.length
    let y =
      r.position === 'haut'
        ? c.y + c.h * 0.08 + taille
        : c.y + c.h - c.h * (r.signature ? 0.12 : 0.08) - hauteurBloc + taille
    ctx.fillStyle = couleur
    ctx.textBaseline = 'alphabetic'
    for (const l of lignes) {
      ctx.fillText(l, c.x + c.l / 2, y)
      y += interligne
    }
  }

  if (r.signature) {
    const taille = court * 0.042
    ctx.font = `${taille}px EtqPopM, Poppins, sans-serif`
    ctx.fillStyle = couleur
    ctx.globalAlpha = 0.92
    ctx.textBaseline = 'alphabetic'
    ctx.fillText('by Carpe Diem', c.x + c.l / 2, c.y + c.h - c.h * 0.045)
    ctx.globalAlpha = 1
  }
  ctx.shadowBlur = 0
  ctx.shadowColor = 'transparent'
}

/** Petits traits de coupe dans les marges, dans le prolongement des bords des cartes. */
function dessinerTraits(ctx: CanvasRenderingContext2D, cartes: Rect[], pxParMm: number) {
  const mm = (v: number) => v * pxParMm
  const xs = new Set<number>()
  const ys = new Set<number>()
  for (const c of cartes) {
    xs.add(c.x)
    xs.add(c.x + c.l)
    ys.add(c.y)
    ys.add(c.y + c.h)
  }
  const minX = Math.min(...xs)
  const maxX = Math.max(...xs)
  const minY = Math.min(...ys)
  const maxY = Math.max(...ys)
  const ecart = 3 // mm entre la carte et le trait
  const long = 8 // mm

  ctx.strokeStyle = '#000000'
  ctx.lineWidth = Math.max(1, mm(0.2))
  ctx.beginPath()
  for (const x of xs) {
    // au-dessus et en dessous
    ctx.moveTo(mm(x), mm(minY - ecart))
    ctx.lineTo(mm(x), mm(Math.max(0, minY - ecart - long)))
    ctx.moveTo(mm(x), mm(maxY + ecart))
    ctx.lineTo(mm(x), mm(Math.min(A4.h, maxY + ecart + long)))
  }
  for (const y of ys) {
    // à gauche et à droite (la marge peut être étroite : le trait s'arrête au bord)
    const gauche = Math.max(0, minX - ecart - long)
    const droite = Math.min(A4.l, maxX + ecart + long)
    if (minX - ecart > gauche) {
      ctx.moveTo(mm(minX - ecart), mm(y))
      ctx.lineTo(mm(gauche), mm(y))
    }
    if (droite > maxX + ecart) {
      ctx.moveTo(mm(maxX + ecart), mm(y))
      ctx.lineTo(mm(droite), mm(y))
    }
  }
  ctx.stroke()
}

export async function exporterJpeg(canvas: HTMLCanvasElement): Promise<Blob> {
  const blob = await new Promise<Blob>((ok, ko) =>
    canvas.toBlob((b) => (b ? ok(b) : ko(new Error('Image impossible à créer'))), 'image/jpeg', 0.92),
  )
  return avec300Dpi(blob)
}

/**
 * Écrit « 300 points par pouce » dans l'en-tête JFIF : l'imprimante sait ainsi que
 * l'image fait exactement 21 × 29,7 cm (sans ça elle peut la croire en 72 dpi).
 */
async function avec300Dpi(blob: Blob): Promise<Blob> {
  const octets = new Uint8Array(await blob.arrayBuffer())
  const estJfif =
    octets[0] === 0xff && octets[1] === 0xd8 && octets[2] === 0xff && octets[3] === 0xe0 &&
    octets[6] === 0x4a && octets[7] === 0x46 && octets[8] === 0x49 && octets[9] === 0x46 && octets[10] === 0
  if (!estJfif) return blob
  octets[13] = 1 // unité : points par pouce
  octets[14] = 300 >> 8
  octets[15] = 300 & 0xff
  octets[16] = 300 >> 8
  octets[17] = 300 & 0xff
  return new Blob([octets], { type: 'image/jpeg' })
}

export function chargerImage(fichier: File): Promise<Visuel> {
  return new Promise((ok, ko) => {
    const url = URL.createObjectURL(fichier)
    const img = new Image()
    img.onload = () => ok({ img, nom: fichier.name, url })
    img.onerror = () => {
      URL.revokeObjectURL(url)
      ko(new Error(`« ${fichier.name} » n'est pas une image lisible`))
    }
    img.src = url
  })
}
