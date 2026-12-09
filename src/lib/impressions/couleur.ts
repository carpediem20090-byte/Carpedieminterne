// Carpe Diem — L'appli regarde si une page est en couleur ou en noir et blanc
// (pour le prix). Une page est « couleur » dès qu'une petite partie de la page
// (> 0,3 %) a de vraies couleurs : un logo coloré suffit, car il consomme de
// l'encre couleur. Le patron peut toujours tout passer en N&B.

const SEUIL_PART = 0.003

function partColoree(ctx: CanvasRenderingContext2D, w: number, h: number): number {
  const d = ctx.getImageData(0, 0, w, h).data
  let n = 0
  for (let i = 0; i < d.length; i += 4) {
    const r = d[i], g = d[i + 1], b = d[i + 2]
    const max = Math.max(r, g, b), min = Math.min(r, g, b)
    // Vraie couleur : écart net entre les canaux, pas un gris ni un noir.
    if (max - min > 45 && max > 60) n++
  }
  return n / (w * h)
}

/** Une image (JPEG/PNG) est-elle en couleur ? */
export async function imageEnCouleur(donnees: Blob): Promise<boolean> {
  const bmp = await createImageBitmap(donnees)
  const ech = Math.min(1, 200 / Math.max(bmp.width, bmp.height))
  const w = Math.max(1, Math.round(bmp.width * ech)), h = Math.max(1, Math.round(bmp.height * ech))
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  const ctx = c.getContext('2d', { willReadFrequently: true })!
  ctx.drawImage(bmp, 0, 0, w, h)
  bmp.close?.()
  return partColoree(ctx, w, h) > SEUIL_PART
}

/** Pour chaque page d'un PDF : en couleur ? (rendu en petit avec pdf.js) */
export async function pdfEnCouleur(octets: ArrayBuffer): Promise<boolean[]> {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs')
  const worker = (await import('pdfjs-dist/legacy/build/pdf.worker.min.mjs?url')).default
  pdfjs.GlobalWorkerOptions.workerSrc = worker
  const doc = await pdfjs.getDocument({ data: new Uint8Array(octets.slice(0)) }).promise
  const res: boolean[] = []
  try {
    for (let i = 1; i <= doc.numPages; i++) {
      const page = await doc.getPage(i)
      const v0 = page.getViewport({ scale: 1 })
      const viewport = page.getViewport({ scale: 220 / Math.max(v0.width, v0.height) })
      const c = document.createElement('canvas')
      c.width = Math.ceil(viewport.width)
      c.height = Math.ceil(viewport.height)
      const ctx = c.getContext('2d', { willReadFrequently: true })!
      ctx.fillStyle = '#fff'
      ctx.fillRect(0, 0, c.width, c.height)
      await page.render({ canvasContext: ctx, viewport }).promise
      res.push(partColoree(ctx, c.width, c.height) > SEUIL_PART)
      page.cleanup()
    }
  } finally {
    await doc.destroy()
  }
  return res
}
