// Inventaire par famille : lecture de la valo et du listing Bimedia, fusion, analyse des écarts.
import { nombre } from './tableur'

export type LigneInv = {
  code: string
  designation: string
  prix_v: number | null   // prix de vente TTC
  pa_ht: number | null    // prix d'achat HT (null = inconnu)
  stock_valo: number | null // stock dans la valo d'avant (null = pas dans la valo)
  theorique: number | null  // stock théorique du listing
  reel: number | null       // compté
  compte: boolean           // présent dans le listing d'inventaire
}
export type Totaux = { articles: number | null; refs: number | null; pv: number | null; pa: number | null }
// etat 'hors' = écart réel mais pas une perte d'inventaire (ex. gros cigares passés à l'unité, IQOS vus avec le commercial)
export type Suivi = Record<string, { etat?: 'ok' | 'oubli' | 'famille' | 'hors'; note?: string; par?: string }>

const sa = (s: string) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim()

function colonne(entete: string[], ...motifs: RegExp[]) {
  for (const m of motifs) { const i = entete.findIndex(h => m.test(h)); if (i >= 0) return i }
  return -1
}
function ligneEntete(tab: string[][], test: (h: string[]) => boolean) {
  for (let i = 0; i < Math.min(tab.length, 40); i++) if (test(tab[i].map(sa))) return i
  return -1
}
const codeValide = (c: string) => !!c && c.length <= 40 && !/^(total|sous-total|stock|famille)/i.test(c) && !/\s{2,}/.test(c)

/* ---------- Valo (« Valorisation » Bimedia) ---------- */
export function lireValo(tab: string[][]) {
  const iEnt = ligneEntete(tab, h => h.some(c => /^code/.test(c)) && h.some(c => /stock|qte|quantite/.test(c)))
  if (iEnt < 0) throw new Error('Valo : colonnes « Code barres » et « Stock » introuvables.')
  const h = tab[iEnt].map(sa)
  const cCode = colonne(h, /^code/), cDes = colonne(h, /designation|libelle/), cStock = colonne(h, /^stock/, /qte|quantite/)
  const cPv = colonne(h, /prix ?v/, /pv ?ttc/, /prix de vente/), cPa = colonne(h, /pa ?ht/, /prix d.?achat/, /^pa$/)
  // totaux en tête (« Nombre d'articles : 429 », « Total PVTTC : 4125,70 € »…)
  const totaux: Totaux = { articles: null, refs: null, pv: null, pa: null }
  for (const r of tab.slice(0, iEnt)) {
    for (let j = 0; j < r.length; j++) {
      const lib = sa(r[j]); if (!lib) continue
      const val = r.slice(j + 1).map(nombre).find(x => x !== null) ?? nombre(lib.split(':')[1])
      if (val === null || val === undefined) continue
      if (/nombre d.?articles/.test(lib)) totaux.articles = val
      else if (/nombre de ref/.test(lib)) totaux.refs = val
      else if (/total ?pv ?ttc|total pvttc/.test(lib)) totaux.pv = val
      else if (/total ?pa ?ht|total paht/.test(lib)) totaux.pa = val
    }
  }
  const lignes = new Map<string, { code: string; designation: string; prix_v: number | null; pa_ht: number | null; stock: number }>()
  for (const r of tab.slice(iEnt + 1)) {
    const code = String(r[cCode] ?? '').trim()
    const stock = nombre(r[cStock])
    if (!codeValide(code) || stock === null) continue
    const pa = cPa >= 0 ? nombre(r[cPa]) : null
    lignes.set(code, {
      code, designation: String(r[cDes] ?? '').replace(/\s+/g, ' ').trim() || code,
      prix_v: cPv >= 0 ? nombre(r[cPv]) : null, pa_ht: pa && pa > 0 ? pa : null, stock: Math.round(stock),
    })
  }
  if (!lignes.size) throw new Error('Valo : aucune ligne produit trouvée.')
  return { lignes, totaux }
}

/* ---------- Listing d'inventaire ---------- */
export function lireListing(tab: string[][]) {
  const iEnt = ligneEntete(tab, h => h.some(c => /^code/.test(c)) && h.some(c => /reel|theorique|ecart/.test(c)))
  if (iEnt < 0) throw new Error('Listing : colonnes « Code barre », « Théorique », « Réel » introuvables.')
  const h = tab[iEnt].map(sa)
  const cCode = colonne(h, /^code/), cDes = colonne(h, /libelle|designation/)
  const cTh = colonne(h, /theorique/), cRe = colonne(h, /^reel/, /reel/, /compte/), cEc = colonne(h, /ecart/)
  const lignes = new Map<string, { code: string; designation: string; theorique: number | null; reel: number | null }>()
  for (const r of tab.slice(iEnt + 1)) {
    const code = String(r[cCode] ?? '').trim(); if (!codeValide(code)) continue
    const th = cTh >= 0 ? nombre(r[cTh]) : null
    let re = cRe >= 0 ? nombre(r[cRe]) : null
    const ec = cEc >= 0 ? nombre(r[cEc]) : null
    if (re === null && th !== null && ec !== null) re = th + ec
    if (re === null) continue
    lignes.set(code, { code, designation: String(r[cDes] ?? '').replace(/\s+/g, ' ').trim() || code, theorique: th, reel: re })
  }
  if (!lignes.size) throw new Error('Listing : aucune ligne produit trouvée.')
  return lignes
}

/* ---------- Fusion ---------- */
export type InfoCatalogue = (code: string) => { designation?: string; pv_ttc?: number | null; pa_ht?: number | null } | undefined

export function fusionner(valo: ReturnType<typeof lireValo>['lignes'] | null, listingBrut: ReturnType<typeof lireListing>, cat: InfoCatalogue): LigneInv[] {
  // Le listing d'inventaire affiche parfois un code interne Bimedia (« _N4a65c… ») là où la valo
  // affiche le code-barres : on rattache alors la ligne par son nom (s'il est unique dans la valo).
  const listing = new Map(listingBrut)
  if (valo) {
    const parNom = new Map<string, string | null>()
    for (const v of valo.values()) { const k = sa(v.designation); parNom.set(k, parNom.has(k) ? null : v.code) }
    for (const [code, l] of listingBrut) {
      if (valo.has(code)) continue
      const cible = parNom.get(sa(l.designation))
      if (cible && !listing.has(cible)) { listing.delete(code); listing.set(cible, { ...l, code: cible }) }
    }
  }
  const codes = new Set<string>([...(valo?.keys() ?? []), ...listing.keys()])
  const out: LigneInv[] = []
  for (const code of codes) {
    const v = valo?.get(code), l = listing.get(code), c = cat(code)
    const paCat = c?.pa_ht && c.pa_ht > 0 ? Number(c.pa_ht) : null
    out.push({
      code,
      designation: v?.designation || l?.designation || c?.designation || code,
      prix_v: v?.prix_v ?? (c?.pv_ttc != null ? Number(c.pv_ttc) : null),
      pa_ht: v?.pa_ht ?? paCat,
      stock_valo: v ? v.stock : null,
      theorique: l?.theorique ?? (v ? v.stock : null),
      reel: l?.reel ?? null,
      compte: !!l,
    })
  }
  return out.sort((a, b) => a.designation.localeCompare(b.designation, 'fr'))
}

/* ---------- Analyse ---------- */
export type Alerte = { type: 'reception' | 'perte' | 'gain' | 'inversion' | 'hors_theorie'; texte: string }
export type LigneEcart = LigneInv & { ecart: number; valeur: number | null; valeur_pa: number | null; alertes: Alerte[] }

const mots = (s: string) => sa(s).split(/[^a-z0-9]+/).filter(m => m.length >= 3 && !/\d/.test(m))

export function analyser(lignes: LigneInv[], suivi: Suivi, avant: Totaux) {
  const ecarts: LigneEcart[] = []
  for (const l of lignes) {
    if (!l.compte || l.reel === null) continue
    const ecart = l.reel - (l.theorique ?? 0)
    if (!ecart) continue
    ecarts.push({ ...l, ecart, valeur: l.prix_v != null ? ecart * l.prix_v : null, valeur_pa: l.pa_ht != null ? ecart * l.pa_ht : null, alertes: [] })
  }
  // mots présents dans beaucoup de noms (marque, gamme) : ignorés pour repérer les inversions
  const freq = new Map<string, number>()
  for (const l of lignes) for (const m of new Set(mots(l.designation))) freq.set(m, (freq.get(m) || 0) + 1)
  const communs = new Set([...freq].filter(([, n]) => n > Math.max(3, lignes.length * 0.3)).map(([m]) => m))
  const signif = (s: string) => new Set(mots(s).filter(m => !communs.has(m)))

  for (const e of ecarts) {
    if ((e.theorique ?? 0) < 0 && e.ecart > 0) e.alertes.push({ type: 'hors_theorie', texte: `Stock négatif en théorie (${e.theorique}) : vendu sans être entré en stock, une livraison pas saisie ?` })
    else if ((e.theorique ?? 0) === 0 && e.ecart > 0) e.alertes.push({ type: 'hors_theorie', texte: 'Rien en stock en théorie : réception pas saisie, ou inversion à la vente ?' })
    else if (e.ecart >= 5 && e.ecart % 5 === 0) e.alertes.push({ type: 'reception', texte: `Écart rond (+${e.ecart}) : une livraison pas saisie ?` })
    if (e.valeur !== null && e.valeur <= -50) e.alertes.push({ type: 'perte', texte: 'Grosse perte en valeur' })
    else if (e.ecart <= -5) e.alertes.push({ type: 'perte', texte: `Gros manquant (${e.ecart}) : un carton rangé ailleurs (garage, réserve) pas compté ?` })
    if ((e.reel ?? 0) === 0 && (e.theorique ?? 0) >= 2) e.alertes.push({ type: 'perte', texte: 'Compté à 0 alors qu’il y en avait : oubli de scan ?' })
    if (e.valeur !== null && e.valeur >= 50 && !e.alertes.some(a => a.type === 'reception')) e.alertes.push({ type: 'gain', texte: 'Gros surplus en valeur' })
  }
  // inversions : un + et un − au même prix, avec au moins 2 mots en commun (hors marque)
  for (const a of ecarts) for (const b of ecarts) {
    if (a.ecart <= 0 || b.ecart >= 0 || a.prix_v === null || b.prix_v === null || Math.abs(a.prix_v - b.prix_v) > 0.01) continue
    const sa2 = signif(a.designation); let communsAB = 0
    for (const m of signif(b.designation)) if (sa2.has(m)) communsAB++
    if (communsAB >= 2 || (communsAB >= 1 && a.ecart === -b.ecart)) {
      a.alertes.push({ type: 'inversion', texte: `Inversion possible avec « ${b.designation} » (${b.ecart})` })
      b.alertes.push({ type: 'inversion', texte: `Inversion possible avec « ${a.designation} » (+${a.ecart})` })
    }
  }
  ecarts.sort((x, y) => Math.abs(y.valeur ?? y.ecart) - Math.abs(x.valeur ?? x.ecart))

  const pasComptes = lignes.filter(l => !l.compte && (l.stock_valo ?? 0) > 0)
  const mortes = lignes.filter(l => (l.stock_valo ?? 0) === 0 && (!l.compte || (l.reel ?? 0) === 0) && (l.theorique ?? 0) === 0)

  const somme = (ls: LigneEcart[], f: (l: LigneEcart) => number | null) => ls.reduce((s, l) => s + (f(l) ?? 0), 0)
  const hors = ecarts.filter(e => suivi[e.code]?.etat === 'hors')
  const comptes = ecarts.filter(e => suivi[e.code]?.etat !== 'hors')
  const plus = comptes.filter(e => e.ecart > 0), moins = comptes.filter(e => e.ecart < 0)
  const sorties = lignes.filter(l => suivi[l.code]?.etat === 'famille')
  const totaux = {
    qte_plus: somme(plus, e => e.ecart), qte_moins: somme(moins, e => e.ecart),
    val_plus: somme(plus, e => e.valeur), val_moins: somme(moins, e => e.valeur),
    pa_ecarts: somme(comptes, e => e.valeur_pa), ecarts_sans_pa: comptes.filter(e => e.pa_ht === null).length,
    sans_prix: comptes.filter(e => e.prix_v === null).length,
    hors_qte: somme(hors, e => e.ecart), hors_val: somme(hors, e => e.valeur), hors_pa: somme(hors, e => e.valeur_pa),
  }
  // Comme Bimedia : un produit AVEC prix d'achat est valorisé au PA HT (« Total PAHT »),
  // un produit SANS prix d'achat au prix de vente TTC (« Total PVTTC »).
  const r2 = (x: number) => Math.round(x * 100) / 100
  // Famille dont tous les produits ont un prix d'achat dans la caisse (valo : Total PVTTC = 0) mais que l'appli
  // ne connaît pas ligne par ligne (produits absents de la liste produits, ex. BLU) : tout est « avec prix d'achat »,
  // le total au prix d'achat ne peut pas être recalculé → on garde les totaux de la caisse.
  const paGlobal = avant.pv === 0 && (avant.pa ?? 0) > 0 && !lignes.some(l => l.pa_ht != null)
  const valoriser = (stock: (l: LigneInv) => number): Totaux => {
    let articles = 0, refs = 0, pv = 0, pa = 0
    for (const l of lignes) {
      // Bimedia additionne aussi les stocks négatifs (ex. −6 vendus sans stock) : on fait pareil
      const q = stock(l); refs++
      if (!q) continue
      articles += q
      if (l.pa_ht != null) pa += q * l.pa_ht; else if (!paGlobal) pv += q * (l.prix_v ?? 0)
    }
    return { articles, refs, pv: r2(pv), pa: paGlobal ? null : r2(pa) }
  }
  const aValo = lignes.some(l => l.stock_valo !== null)
  const avantCalc: Totaux = aValo ? valoriser(l => l.stock_valo ?? 0) : { articles: null, refs: null, pv: null, pa: null }
  const apresCalc = valoriser(l => suivi[l.code]?.etat === 'famille' ? 0 : l.compte ? (l.reel ?? 0) : (l.stock_valo ?? 0))
  apresCalc.refs = aValo ? lignes.filter(l => l.stock_valo !== null || l.compte).length - sorties.length : null
  if (aValo) avantCalc.refs = lignes.filter(l => l.stock_valo !== null).length
  const sortie = {
    articles: sorties.reduce((s, l) => s + Math.max(0, l.stock_valo ?? 0), 0), refs: sorties.length,
    pv: r2(sorties.reduce((s, l) => s + (l.pa_ht == null ? Math.max(0, l.stock_valo ?? 0) * (l.prix_v ?? 0) : 0), 0)),
    pa: r2(sorties.reduce((s, l) => s + (l.pa_ht != null ? Math.max(0, l.stock_valo ?? 0) * l.pa_ht : 0), 0)),
  }
  // valeur totale « tout au prix de vente » (utile pour la comptable avec les coefs)
  const pvTotalApres = r2(lignes.reduce((s, l) => s + (suivi[l.code]?.etat === 'famille' ? 0 : (l.compte ? (l.reel ?? 0) : (l.stock_valo ?? 0))) * (l.prix_v ?? 0), 0))
  // produits rangés dans cette famille pendant l'inventaire (absents de la valo d'avant, présents au listing)
  const arrivees = aValo ? lignes.filter(l => l.stock_valo === null && l.compte) : []
  if (paGlobal) avantCalc.pa = avant.pa
  return { ecarts, hors, pasComptes, mortes, totaux, sorties, sortie, arrivees, paGlobal, avantLu: avant, avant: avantCalc, attendu: apresCalc, pvTotalApres }
}
