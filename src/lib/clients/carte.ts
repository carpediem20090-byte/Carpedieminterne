// Carte de fidélité imprimable (format carte bancaire 85,6 × 54 mm, sur une page A4 à découper) :
// pour les clients qui n'ont pas l'appli. Le QR est le même que celui de « Ma carte » dans l'appli cigares,
// donc il se scanne pareil au comptoir (Panier cave → Client, ou page Clients).
import { PDFDocument, rgb, StandardFonts } from 'pdf-lib'
import QRCode from 'qrcode'
import { PREFIXE_QR_CLIENT } from '../collectionClients'

const MM = 72 / 25.4
const HAVANE = rgb(0x12 / 255, 0x3a / 255, 0x6b / 255)
const LAITON = rgb(0xb8 / 255, 0x89 / 255, 0x2e / 255)
const ENCRE = rgb(0x23 / 255, 0x18 / 255, 0x0d / 255)

export async function carteFidelitePdf(c: { nom: string; numero: number | null; member_code: string }): Promise<Blob> {
  const pdf = await PDFDocument.create()
  pdf.setTitle(`Carte Carpe Diem — ${c.nom}`)
  const page = pdf.addPage([210 * MM, 297 * MM])
  const gras = await pdf.embedFont(StandardFonts.HelveticaBold)
  const normal = await pdf.embedFont(StandardFonts.Helvetica)

  const qrPng = await QRCode.toDataURL(PREFIXE_QR_CLIENT + c.member_code, { margin: 1, width: 600, errorCorrectionLevel: 'M' })
  const qr = await pdf.embedPng(qrPng)
  let logo: Awaited<ReturnType<typeof pdf.embedJpg>> | null = null
  try { logo = await pdf.embedJpg(await (await fetch('/etiquettes/logo.jpg')).arrayBuffer()) } catch { /* sans logo */ }

  // Deux cartes identiques (une de secours), recto seul.
  const W = 85.6 * MM, H = 54 * MM
  for (const [x, y] of [[20 * MM, 297 * MM - 20 * MM - H], [20 * MM + W + 10 * MM, 297 * MM - 20 * MM - H]]) {
    page.drawRectangle({ x, y, width: W, height: H, color: rgb(1, 1, 1), borderColor: rgb(0.75, 0.75, 0.75), borderWidth: 0.5 })
    // bandeau gauche bleu avec le logo
    page.drawRectangle({ x, y, width: 30 * MM, height: H, color: logo ? rgb(0, 0, 0) : HAVANE })
    if (logo) {
      const l = 26 * MM, hl = l * logo.height / logo.width
      page.drawImage(logo, { x: x + 2 * MM, y: y + H - 6 * MM - hl, width: l, height: hl })
    }
    if (!logo) page.drawText('CARPE DIEM', { x: x + 4 * MM, y: y + 6 * MM, size: 8, font: gras, color: LAITON })
    // texte
    const tx = x + 33 * MM
    page.drawText('CARTE CLIENT', { x: tx, y: y + H - 8 * MM, size: 7, font: gras, color: LAITON })
    const nom = c.nom.length > 22 ? c.nom.slice(0, 21) + '…' : c.nom
    page.drawText(nom, { x: tx, y: y + H - 14 * MM, size: 10, font: gras, color: ENCRE })
    page.drawText('N° client', { x: tx, y: y + 17 * MM, size: 7, font: normal, color: ENCRE })
    page.drawText(String(c.numero ?? ''), { x: tx, y: y + 8.5 * MM, size: 22, font: gras, color: HAVANE })
    // QR à droite
    const q = 24 * MM
    page.drawImage(qr, { x: x + W - q - 3 * MM, y: y + 3 * MM, width: q, height: q })
  }
  page.drawText('Découpez une carte et donnez-la au client. À présenter au comptoir (ou donner simplement son n° client).', {
    x: 20 * MM, y: 297 * MM - 20 * MM - H - 8 * MM, size: 9, font: normal, color: ENCRE,
  })
  const octets = await pdf.save()
  return new Blob([octets as BlobPart], { type: 'application/pdf' })
}
