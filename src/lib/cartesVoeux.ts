// Cartes « by Carpe Diem », deux tailles, toujours sur un A4 paysage :
//   * grand : 2 cartes 10 × 15 cm debout, côte à côte, 1 cm d'écart, traits de coupe ;
//   * petit : 8 petites cartes cadeau 7 × 10 cm (4 × 2), 3 mm d'écart (comme les planches Canva).
// La feuille est dessinée sur un canvas puis exportée en JPEG 300 dpi.

import { supabase } from './supabase'

export const BUCKET_CARTES = 'cartes-voeux'

export type CarteVoeux = {
  id: string
  titre: string
  chemin: string
  largeur: number | null
  hauteur: number | null
  ajoute_par: string | null
  cree_le: string
  dossier_id: string | null
  fond_chemin: string | null
  reglages: import('../components/EditeurTexteCarte').ReglagesTexte | import('../components/EditeurPubCarte').ReglagesPub | null
  format: FormatCarte
}

export type FormatCarte = 'grand' | 'petit'

export const FORMATS: Record<
  FormatCarte,
  { nom: string; court: string; l: number; h: number; colonnes: number; lignes: number; ecartX: number; ecartY: number; traits: boolean; parFeuille: number; px: [number, number] }
> = {
  grand: { nom: 'Grande carte 10 × 15', court: '10 × 15', l: 100, h: 150, colonnes: 2, lignes: 1, ecartX: 10, ecartY: 0, traits: true, parFeuille: 2, px: [1280, 1920] },
  petit: { nom: 'Petite carte de pub (cadeaux) 7 × 10', court: '7 × 10', l: 70, h: 100, colonnes: 4, lignes: 2, ecartX: 3, ecartY: 3, traits: false, parFeuille: 8, px: [1600, 1120] },
}

/** Rapport largeur / hauteur de l'emplacement sur la feuille (2/3 pour la grande, 0,7 pour la petite).
 * La petite carte de pub est dessinée couchée (10 × 7) puis tournée pour entrer dans son emplacement. */
export const ratioFormat = (f: FormatCarte) => FORMATS[f].l / FORMATS[f].h

export type DossierCartes = {
  id: string
  nom: string
  icone: string
  ordre: number
  parent_id: string | null // sous-dossier (ex. Anniversaire › Enfant), un seul niveau
}

export type ImpressionCarte = {
  id: string
  carte_id: string | null
  cartes: string[] | null
  document_chemins: string[] | null
  document_nom: string | null
  feuilles: number
  statut: 'attente' | 'en_cours' | 'imprimee' | 'erreur' | 'annulee'
  erreur: string | null
  demande_par: string | null
  cree_le: string
  pris_le: string | null
  imprimee_le: string | null
}

export const FEUILLE = { l: 297, h: 210 } // mm, A4 paysage
export const PX_300DPI = 300 / 25.4

type Rect = { x: number; y: number; l: number; h: number }

export function emplacements(format: FormatCarte = 'grand'): Rect[] {
  const f = FORMATS[format]
  const x0 = (FEUILLE.l - f.colonnes * f.l - (f.colonnes - 1) * f.ecartX) / 2
  const y0 = (FEUILLE.h - f.lignes * f.h - (f.lignes - 1) * f.ecartY) / 2
  const r: Rect[] = []
  for (let li = 0; li < f.lignes; li++)
    for (let co = 0; co < f.colonnes; co++)
      r.push({ x: x0 + co * (f.l + f.ecartX), y: y0 + li * (f.h + f.ecartY), l: f.l, h: f.h })
  return r
}

/** Résolution à l'impression (points par pouce) d'une image mise au format de la carte. */
export function resolution(largeur: number, hauteur: number, format: FormatCarte = 'grand'): number {
  const f = FORMATS[format]
  const court = Math.min(largeur, hauteur)
  const long = Math.max(largeur, hauteur)
  return Math.round(Math.min(court / (f.l / 25.4), long / (f.h / 25.4)))
}

/**
 * Dessine la feuille. `pxParMm` = PX_300DPI pour l'impression, plus petit pour un aperçu.
 * `img` : une image (toutes les places identiques) ou une liste, place par place (null = place vide).
 */
export function dessinerFeuille(
  canvas: HTMLCanvasElement,
  img: HTMLImageElement | (HTMLImageElement | null)[],
  pxParMm: number,
  format: FormatCarte = 'grand',
) {
  const n = FORMATS[format].parFeuille
  const imgs = Array.isArray(img) ? img : Array.from({ length: n }, () => img)
  canvas.width = Math.round(FEUILLE.l * pxParMm)
  canvas.height = Math.round(FEUILLE.h * pxParMm)
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = '#FFFFFF'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.imageSmoothingQuality = 'high'
  const mm = (v: number) => v * pxParMm

  const cartes = emplacements(format)
  cartes.forEach((c, i) => {
    const im = imgs[i]
    if (!im) return
    ctx.save()
    ctx.beginPath()
    ctx.rect(mm(c.x), mm(c.y), mm(c.l), mm(c.h))
    ctx.clip()
    dessinerImage(ctx, im, { x: mm(c.x), y: mm(c.y), l: mm(c.l), h: mm(c.h) })
    ctx.restore()
  })
  if (FORMATS[format].traits) dessinerTraits(ctx, cartes.filter((_, i) => imgs[i]), pxParMm)
}

/** Remplit la carte (rogne au centre si les proportions ne sont pas exactement 10 × 15), tourne si l'image est couchée. */
function dessinerImage(ctx: CanvasRenderingContext2D, img: HTMLImageElement, z: Rect) {
  const iw = img.naturalWidth
  const ih = img.naturalHeight
  const tourner = iw > ih * 1.02
  ctx.save()
  ctx.translate(z.x + z.l / 2, z.y + z.h / 2)
  if (tourner) ctx.rotate(Math.PI / 2)
  const cl = tourner ? z.h : z.l
  const ch = tourner ? z.l : z.h
  const echelle = Math.max(cl / iw, ch / ih)
  ctx.drawImage(img, (-iw * echelle) / 2, (-ih * echelle) / 2, iw * echelle, ih * echelle)
  ctx.restore()
}

/** Petits traits de coupe dans les marges, dans le prolongement des bords de chaque carte. */
function dessinerTraits(ctx: CanvasRenderingContext2D, cartes: Rect[], pxParMm: number) {
  const mm = (v: number) => v * pxParMm
  const ecart = 2
  const long = 6
  ctx.strokeStyle = '#000000'
  ctx.lineWidth = Math.max(1, mm(0.2))
  ctx.beginPath()
  for (const c of cartes) {
    for (const x of [c.x, c.x + c.l]) {
      ctx.moveTo(mm(x), mm(c.y - ecart))
      ctx.lineTo(mm(x), mm(c.y - ecart - long))
      ctx.moveTo(mm(x), mm(c.y + c.h + ecart))
      ctx.lineTo(mm(x), mm(c.y + c.h + ecart + long))
    }
  }
  if (!cartes.length) return
  const gauche = cartes[0].x
  const droite = cartes[cartes.length - 1].x + cartes[cartes.length - 1].l
  for (const y of [cartes[0].y, cartes[0].y + cartes[0].h]) {
    ctx.moveTo(mm(gauche - ecart), mm(y))
    ctx.lineTo(mm(gauche - ecart - long), mm(y))
    ctx.moveTo(mm(droite + ecart), mm(y))
    ctx.lineTo(mm(droite + ecart + long), mm(y))
  }
  ctx.stroke()
}

export async function feuilleJpeg(
  img: HTMLImageElement | (HTMLImageElement | null)[],
  format: FormatCarte = 'grand',
): Promise<Blob> {
  const canvas = document.createElement('canvas')
  dessinerFeuille(canvas, img, PX_300DPI, format)
  const blob = await new Promise<Blob>((ok, ko) =>
    canvas.toBlob((b) => (b ? ok(b) : ko(new Error('Image impossible à créer'))), 'image/jpeg', 0.92),
  )
  canvas.width = canvas.height = 0
  return avec300Dpi(blob)
}

/** Écrit « 300 points par pouce » dans l'en-tête JFIF (taille réelle 29,7 × 21 cm). */
async function avec300Dpi(blob: Blob): Promise<Blob> {
  const o = new Uint8Array(await blob.arrayBuffer())
  const jfif =
    o[0] === 0xff && o[1] === 0xd8 && o[2] === 0xff && o[3] === 0xe0 &&
    o[6] === 0x4a && o[7] === 0x46 && o[8] === 0x49 && o[9] === 0x46 && o[10] === 0
  if (!jfif) return blob
  o[13] = 1
  o[14] = 300 >> 8
  o[15] = 300 & 0xff
  o[16] = 300 >> 8
  o[17] = 300 & 0xff
  return new Blob([o], { type: 'image/jpeg' })
}

export function chargerImageDepuis(src: string): Promise<HTMLImageElement> {
  return new Promise((ok, ko) => {
    const img = new Image()
    img.crossOrigin = 'anonymous'
    img.onload = () => ok(img)
    img.onerror = () => ko(new Error('Image illisible'))
    img.src = src
  })
}

export async function urlCarte(chemin: string, secondes = 3600): Promise<string> {
  const { data, error } = await supabase.storage.from(BUCKET_CARTES).createSignedUrl(chemin, secondes)
  if (error || !data) throw new Error(error?.message ?? 'Lien de l’image impossible')
  return data.signedUrl
}

/** Image de la carte chargée en mémoire (via blob, pour pouvoir la dessiner sur un canvas). */
export async function telechargerCarte(chemin: string): Promise<HTMLImageElement> {
  const { data, error } = await supabase.storage.from(BUCKET_CARTES).download(chemin)
  if (error || !data) throw new Error(error?.message ?? 'Image introuvable')
  const url = URL.createObjectURL(data)
  try {
    const img = await chargerImageDepuis(url)
    return img
  } finally {
    // L'image reste décodée en mémoire ; l'URL peut être libérée un peu plus tard.
    setTimeout(() => URL.revokeObjectURL(url), 60_000)
  }
}

/**
 * Découpe une liste de cartes (dans l'ordre) en feuilles, par taille :
 * les grandes 2 par feuille, les petites 8 par feuille ; les places restantes sont vides.
 */
export function enFeuilles<T>(cartes: { valeur: T; format: FormatCarte }[]): { format: FormatCarte; places: (T | null)[] }[] {
  const feuilles: { format: FormatCarte; places: (T | null)[] }[] = []
  for (const format of ['grand', 'petit'] as FormatCarte[]) {
    const liste = cartes.filter((c) => c.format === format).map((c) => c.valeur)
    const n = FORMATS[format].parFeuille
    for (let i = 0; i < liste.length; i += n) {
      const places: (T | null)[] = liste.slice(i, i + n)
      while (places.length < n) places.push(null)
      feuilles.push({ format, places })
    }
  }
  return feuilles
}

/** PDF A4 paysage, une feuille JPEG par page, à la taille exacte (pour l'envoyer ou l'imprimer ailleurs). */
export async function feuillesEnPdf(jpegs: Blob[]): Promise<Blob> {
  const { jsPDF } = await import('jspdf')
  const pdf = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4', compress: true })
  for (let i = 0; i < jpegs.length; i++) {
    if (i > 0) pdf.addPage('a4', 'landscape')
    const octets = new Uint8Array(await jpegs[i].arrayBuffer())
    pdf.addImage(octets, 'JPEG', 0, 0, FEUILLE.l, FEUILLE.h, undefined, 'NONE')
  }
  return pdf.output('blob')
}
