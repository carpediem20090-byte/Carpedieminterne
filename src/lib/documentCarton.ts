// Impression d'un document quelconque (PDF ou image, ex. un bon cadeau) sur le carton
// du plateau auxiliaire, via le poste d'impression du PC (comme les cartes).
// Chaque page est préparée en JPEG A4 PAYSAGE 300 dpi (3508 × 2480) : une page debout est
// tournée d'un quart de tour, ce qui donne exactement la même feuille une fois imprimée,
// et le poste n'a qu'un seul format de page à gérer.

const L = 3508
const H = 2480

async function versJpeg(c: HTMLCanvasElement): Promise<Blob> {
  return new Promise((ok, ko) => c.toBlob((b) => (b ? ok(b) : ko(new Error('Image impossible à créer'))), 'image/jpeg', 0.92))
}

/** Pose une image (ou une page rendue) sur une feuille A4 paysage, à la taille de la feuille, centrée. */
function surFeuille(source: CanvasImageSource, sw: number, sh: number): HTMLCanvasElement {
  const c = document.createElement('canvas')
  c.width = L
  c.height = H
  const ctx = c.getContext('2d')!
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, L, H)
  const debout = sh > sw
  ctx.save()
  ctx.translate(L / 2, H / 2)
  if (debout) ctx.rotate(-Math.PI / 2)
  const cw = debout ? H : L
  const ch = debout ? L : H
  const e = Math.min(cw / sw, ch / sh) // la page entière, sans rien couper
  ctx.drawImage(source, (-sw * e) / 2, (-sh * e) / 2, sw * e, sh * e)
  ctx.restore()
  return c
}

export async function documentEnPages(fichier: File): Promise<Blob[]> {
  const estPdf = fichier.type === 'application/pdf' || /\.pdf$/i.test(fichier.name)
  if (!estPdf) {
    const url = URL.createObjectURL(fichier)
    try {
      const img = new Image()
      await new Promise((ok, ko) => {
        img.onload = ok
        img.onerror = () => ko(new Error('Image illisible'))
        img.src = url
      })
      const c = surFeuille(img, img.naturalWidth, img.naturalHeight)
      const b = await versJpeg(c)
      c.width = c.height = 0
      return [b]
    } finally {
      URL.revokeObjectURL(url)
    }
  }

  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs')
  const worker = (await import('pdfjs-dist/legacy/build/pdf.worker.min.mjs?url')).default
  pdfjs.GlobalWorkerOptions.workerSrc = worker
  const doc = await pdfjs.getDocument({ data: new Uint8Array(await fichier.arrayBuffer()) }).promise
  const pages: Blob[] = []
  try {
    if (doc.numPages > 30) throw new Error('30 pages maximum')
    for (let i = 1; i <= doc.numPages; i++) {
      const page = await doc.getPage(i)
      const v0 = page.getViewport({ scale: 1 })
      const viewport = page.getViewport({ scale: L / Math.max(v0.width, v0.height) })
      const c = document.createElement('canvas')
      c.width = Math.ceil(viewport.width)
      c.height = Math.ceil(viewport.height)
      const ctx = c.getContext('2d')!
      ctx.fillStyle = '#fff'
      ctx.fillRect(0, 0, c.width, c.height)
      await page.render({ canvasContext: ctx, viewport }).promise
      const f = surFeuille(c, c.width, c.height)
      pages.push(await versJpeg(f))
      c.width = c.height = f.width = f.height = 0
      page.cleanup()
    }
  } finally {
    await doc.destroy()
  }
  return pages
}
