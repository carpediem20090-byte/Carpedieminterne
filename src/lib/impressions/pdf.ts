// Carpe Diem — Service d'impression : un seul PDF (A4 ou A3) par demande, et l'affiche QR.
import { PDFDocument, degrees, type PDFPage } from 'pdf-lib'
import { jsPDF } from 'jspdf'
import QRCode from 'qrcode'

export type Recadrage = { haut: number; bas: number; gauche: number; droite: number } // en %

// gris : la page part en niveaux de gris (l'imprimante n'utilise que le noir).
export type PagePourPdf =
  | { type: 'image'; octets: ArrayBuffer; rotation: number; recadrage: Recadrage | null; gris: boolean }
  | { type: 'pdf'; octets: ArrayBuffer; rotation: number; nom: string; gris: boolean }

export type FormatPapier = 'A4' | 'A3'
const FORMATS = { A4: { l: 595.28, h: 841.89 }, A3: { l: 841.89, h: 1190.55 } } // points
const MARGE = 18 // ≈ 6 mm, dans la zone imprimable des imprimantes

/** Abandonne une étape trop longue (certains iPhone bloquent pdf.js sans erreur). */
function avecDelai<T>(promesse: Promise<T>, ms: number, message: string): Promise<T> {
  return new Promise((ok, ko) => {
    const t = setTimeout(() => ko(new Error(message)), ms)
    promesse.then((v) => { clearTimeout(t); ok(v) }, (e) => { clearTimeout(t); ko(e) })
  })
}

export const AUCUN_RECADRAGE: Recadrage = { haut: 0, bas: 0, gauche: 0, droite: 0 }

/** Applique rotation (multiple de 90°) et recadrage à une image JPEG. */
export async function retoucherImage(
  octets: ArrayBuffer,
  rotation: number,
  recadrage: Recadrage | null,
  gris = false
): Promise<ArrayBuffer> {
  const r = ((rotation % 360) + 360) % 360
  const rc = recadrage ?? AUCUN_RECADRAGE
  if (r === 0 && !gris && !rc.haut && !rc.bas && !rc.gauche && !rc.droite) return octets
  const bitmap = await createImageBitmap(new Blob([octets], { type: 'image/jpeg' }))
  const sx = (bitmap.width * rc.gauche) / 100
  const sy = (bitmap.height * rc.haut) / 100
  const sw = Math.max(1, bitmap.width * (1 - (rc.gauche + rc.droite) / 100))
  const sh = Math.max(1, bitmap.height * (1 - (rc.haut + rc.bas) / 100))
  const canvas = document.createElement('canvas')
  const tourne = r === 90 || r === 270
  canvas.width = Math.round(tourne ? sh : sw)
  canvas.height = Math.round(tourne ? sw : sh)
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.translate(canvas.width / 2, canvas.height / 2)
  ctx.rotate((r * Math.PI) / 180)
  ctx.drawImage(bitmap, sx, sy, sw, sh, -sw / 2, -sh / 2, sw, sh)
  bitmap.close?.()
  if (gris) {
    // Noir et blanc : l'image part en niveaux de gris.
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    versGris(ctx, canvas.width, canvas.height)
  }
  const blob: Blob = await new Promise((ok, ko) =>
    canvas.toBlob((b) => (b ? ok(b) : ko(new Error('Retouche impossible'))), 'image/jpeg', 0.88)
  )
  return blob.arrayBuffer()
}

/** Image en niveaux de gris (canvas). */
function versGris(ctx: CanvasRenderingContext2D, w: number, h: number) {
  const img = ctx.getImageData(0, 0, w, h)
  const d = img.data
  for (let i = 0; i < d.length; i += 4) d[i] = d[i + 1] = d[i + 2] = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]
  ctx.putImageData(img, 0, 0)
}

/**
 * Pages d'un PDF passées en noir et blanc : chaque page est redessinée en image
 * grise (pdf.js), assez fine pour du texte (≈ 250 ppp en A4, 200 en A3).
 */
async function pdfEnImagesGrises(octets: ArrayBuffer, format: FormatPapier): Promise<ArrayBuffer[]> {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs')
  const worker = (await import('pdfjs-dist/legacy/build/pdf.worker.min.mjs?url')).default
  pdfjs.GlobalWorkerOptions.workerSrc = worker
  const doc = await pdfjs.getDocument({ data: new Uint8Array(octets.slice(0)) }).promise
  const coteLong = format === 'A3' ? 3300 : 2900 // pixels sur le grand côté
  const res: ArrayBuffer[] = []
  try {
    for (let i = 1; i <= doc.numPages; i++) {
      const page = await doc.getPage(i)
      const v0 = page.getViewport({ scale: 1 }) // tient compte de la rotation propre du PDF
      const viewport = page.getViewport({ scale: coteLong / Math.max(v0.width, v0.height) })
      const c = document.createElement('canvas')
      c.width = Math.ceil(viewport.width)
      c.height = Math.ceil(viewport.height)
      const ctx = c.getContext('2d', { willReadFrequently: true })!
      ctx.fillStyle = '#fff'
      ctx.fillRect(0, 0, c.width, c.height)
      await page.render({ canvasContext: ctx, viewport }).promise
      versGris(ctx, c.width, c.height)
      const blob: Blob = await new Promise((ok, ko) =>
        c.toBlob((b) => (b ? ok(b) : ko(new Error('Conversion N&B impossible'))), 'image/jpeg', 0.85)
      )
      res.push(await blob.arrayBuffer())
      c.width = c.height = 0
      page.cleanup()
    }
  } finally {
    await doc.destroy()
  }
  return res
}

/**
 * Assemble les pages (images et PDF) en un seul PDF au format choisi (A4 ou
 * A3), répété `copies` fois. Chaque page est agrandie / réduite pour remplir
 * la feuille (un A4 demandé en A3 est agrandi en A3). Les pages « gris »
 * partent en noir et blanc. Renvoie aussi les PDF illisibles (protégés, abîmés).
 */
export async function construirePdf(pages: PagePourPdf[], copies: number, format: FormatPapier = 'A4') {
  const sortie = await PDFDocument.create()
  const ignores: string[] = []
  /** PDF qui n'ont pas pu être passés en gris sur ce téléphone (gardés tels quels). */
  const enCouleur: string[] = []
  const unExemplaire: number[] = [] // index des pages dans « sortie » pour 1 exemplaire
  const F = FORMATS[format]

  /** Nouvelle feuille, dans le sens du contenu (portrait / paysage). */
  const feuille = (paysage: boolean): PDFPage => sortie.addPage(paysage ? [F.h, F.l] : [F.l, F.h])

  async function ajouterImage(octets: ArrayBuffer, marge: number) {
    const image = await sortie.embedJpg(octets)
    const page = feuille(image.width > image.height)
    const { width: L, height: H } = page.getSize()
    const echelle = Math.min((L - 2 * marge) / image.width, (H - 2 * marge) / image.height)
    const w = image.width * echelle
    const h = image.height * echelle
    page.drawImage(image, { x: (L - w) / 2, y: (H - h) / 2, width: w, height: h })
    unExemplaire.push(sortie.getPageCount() - 1)
  }

  for (const p of pages) {
    if (p.type === 'image') {
      await ajouterImage(await retoucherImage(p.octets, p.rotation, p.recadrage, p.gris), MARGE)
      continue
    }
    try {
      if (p.gris) {
        // Noir et blanc : pages redessinées en gris, puis rotation éventuelle.
        // Si le téléphone n'y arrive pas (vieux iPhone, PDF trop lourd), on garde le PDF tel quel.
        let images: ArrayBuffer[] | null = null
        try {
          images = await avecDelai(pdfEnImagesGrises(p.octets, format), 30000, 'N&B trop long')
        } catch {
          enCouleur.push(p.nom)
        }
        if (images) {
          for (const img of images) await ajouterImage(await retoucherImage(img, p.rotation, null), 0)
          continue
        }
      }
      const source = await PDFDocument.load(p.octets, { ignoreEncryption: true })
      const sources = source.getPages()
      const incorporees = await sortie.embedPages(sources)
      incorporees.forEach((emb, k) => {
        const r = (((sources[k].getRotation().angle + p.rotation) % 360) + 360) % 360
        const tourne = r === 90 || r === 270
        const W = tourne ? emb.height : emb.width // taille une fois tournée
        const Hc = tourne ? emb.width : emb.height
        const page = feuille(W > Hc)
        const { width: L, height: H } = page.getSize()
        const s = Math.min(L / W, H / Hc) // remplit la feuille (A4 → A3 agrandi)
        const sw = emb.width * s
        const sh = emb.height * s
        const ox = (L - W * s) / 2
        const oy = (H - Hc * s) / 2
        // Rotation dans le sens des aiguilles d'une montre (comme /Rotate des PDF).
        const pos =
          r === 90 ? { x: ox, y: oy + sw, rotate: degrees(-90) }
          : r === 180 ? { x: ox + sw, y: oy + sh, rotate: degrees(180) }
          : r === 270 ? { x: ox + sh, y: oy, rotate: degrees(90) }
          : { x: ox, y: oy, rotate: degrees(0) }
        page.drawPage(emb, { ...pos, xScale: s, yScale: s })
        unExemplaire.push(sortie.getPageCount() - 1)
      })
    } catch {
      ignores.push(p.nom)
    }
  }

  // Exemplaires supplémentaires (assemblés : 1-2-3, 1-2-3…).
  for (let c = 1; c < copies; c++) {
    const doublons = await sortie.copyPages(sortie, unExemplaire)
    doublons.forEach((d) => sortie.addPage(d))
  }

  const octets = await sortie.save()
  return { octets, nbPages: sortie.getPageCount(), ignores, enCouleur }
}

/** Affiche A4 à poser au comptoir : QR code vers la page d'envoi. */
export async function afficheQrCode(url: string): Promise<Blob> {
  const doc = new jsPDF({ unit: 'mm', format: 'a4' })
  const centre = 105
  try {
    const logo = await fetch('/etiquettes/logo.jpg').then((r) => r.blob())
    const dataLogo: string = await new Promise((ok) => {
      const lecteur = new FileReader()
      lecteur.onload = () => ok(String(lecteur.result))
      lecteur.readAsDataURL(logo)
    })
    doc.addImage(dataLogo, 'JPEG', centre - 15, 14, 30, 30)
  } catch {
    /* pas de logo : tant pis */
  }
  doc.setTextColor('#123A6B')
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(34)
  doc.text('Vos impressions', centre, 60, { align: 'center' })
  doc.setFontSize(20)
  doc.setFont('helvetica', 'normal')
  doc.setTextColor('#23180D')
  doc.text("Plus besoin d'e-mail : scannez ce code", centre, 72, { align: 'center' })
  doc.text("avec l'appareil photo de votre téléphone.", centre, 81, { align: 'center' })

  const qr = await QRCode.toDataURL(url, { errorCorrectionLevel: 'M', margin: 1, width: 1200 })
  doc.addImage(qr, 'PNG', centre - 55, 92, 110, 110)

  const etapes = [
    '1.  Choisissez vos photos, captures ou PDF',
    '2.  Indiquez votre nom',
    '3.  Touchez « Envoyer au tabac »',
  ]
  doc.setFontSize(19)
  etapes.forEach((t, i) => doc.text(t, 32, 220 + i * 11))
  doc.setFontSize(14)
  doc.setTextColor('#B8892E')
  doc.text("Vous pouvez aussi l'envoyer de chez vous et passer le chercher.", centre, 262, { align: 'center' })
  doc.setTextColor('#23180D')
  doc.setFontSize(12)
  doc.text(url, centre, 280, { align: 'center' })
  return doc.output('blob')
}
