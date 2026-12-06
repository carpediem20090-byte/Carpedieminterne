// Lecture des fichiers exportés par la caisse Bimedia : CSV (séparateur ; ou ,) ou Excel.

export function lireCsv(texte: string): string[][] {
  const lignesBrutes = texte.replace(/^﻿/, '').split(/\r?\n/)
  const premiere = lignesBrutes.find(l => l.trim()) || ''
  const sep = (premiere.match(/;/g)?.length || 0) >= (premiere.match(/,/g)?.length || 0) ? ';' : (premiere.includes('\t') ? '\t' : ',')
  const lignes: string[][] = []
  for (const brute of lignesBrutes) {
    if (!brute.trim()) continue
    const champs: string[] = []; let cur = '', guill = false
    for (let i = 0; i < brute.length; i++) {
      const ch = brute[i]
      if (guill) { if (ch === '"') { if (brute[i + 1] === '"') { cur += '"'; i++ } else guill = false } else cur += ch }
      else if (ch === '"') guill = true
      else if (ch === sep) { champs.push(cur); cur = '' }
      else cur += ch
    }
    champs.push(cur); lignes.push(champs)
  }
  return lignes
}

export async function lireTableau(f: File): Promise<string[][]> {
  if (/\.xlsx?$/i.test(f.name)) {
    const XLSX = await import('xlsx')
    const wb = XLSX.read(await f.arrayBuffer())
    return XLSX.utils.sheet_to_json<string[]>(wb.Sheets[wb.SheetNames[0]], { header: 1, raw: false, defval: '' })
      .map(r => r.map(c => String(c ?? '')))
  }
  if (/\.pdf$/i.test(f.name)) throw new Error('Les PDF ne sont pas lus par l’appli : exportez en CSV ou Excel depuis le site de la caisse.')
  const buf = await f.arrayBuffer()
  let t = new TextDecoder('utf-8').decode(buf)
  if (t.includes('�')) t = new TextDecoder('windows-1252').decode(buf)
  return lireCsv(t)
}

/** « 4 125,70 € » → 4125.7 ; vide → null */
export function nombre(v: unknown): number | null {
  const s = String(v ?? '').replace(/[\s €]/g, '').replace(',', '.')
  if (!s) return null
  const x = Number(s)
  return Number.isFinite(x) ? x : null
}
