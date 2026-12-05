import { useEffect, useMemo, useRef, useState } from 'react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../contexts/AuthContext'
import {
  Scanner, norm, upcEversA, sansZeros, sansAccents, eur, ChampQte,
  useEcranAllume, useLargeurEcran, tailleCase, type Produit,
} from './PanierCave'
import { bitsCode, codeAffiche } from '../lib/codebarres'

// Garage : on scanne les produits qu'on range au garage (avec un n° de carton si on veut).
// Le jour de l'inventaire d'une famille dans la caisse Bimedia, l'appli affiche les codes-barres
// des produits de cette famille qui sont au garage, un par un, avec la quantité à taper :
// on les passe à la douchette. Aussi en PDF à imprimer.
// Les noms, familles et prix viennent de la liste produits de la caisse (table catalogue_caisse),
// que les patrons réimportent depuis un export CSV « ListeDesProduits » de Bimedia.

type Cat = { code: string; designation: string; famille: string | null; groupe: string | null; pv_ttc: number | null; stock_caisse: number | null; importe_le?: string }
type Ligne = { id: string; code: string; designation_libre: string | null; carton: string; quantite: number; modifie_le: string; profiles?: { full_name: string } | null }
type Article = { code: string; nom: string; famille: string; prix: number | null; total: number; cartons: { carton: string; q: number }[]; connu: boolean }

const INCONNUE = 'Hors liste caisse'
const CLE_CARTON = 'cd_garage_carton'
const cleFait = (famille: string) => 'cd_garage_fait_' + famille

const champ = 'w-full rounded-lg border border-gray-300 px-3 py-2 focus:outline-none focus:ring-2 focus:ring-havane'

export default function Garage() {
  const { profile, estPatron } = useAuth()
  const [onglet, setOnglet] = useState<'ranger' | 'contenu' | 'caisse'>('ranger')
  const [catalogue, setCatalogue] = useState<Cat[]>([])
  const [lignes, setLignes] = useState<Ligne[]>([])
  const [chargement, setChargement] = useState(true)
  const [erreur, setErreur] = useState<string | null>(null)

  const [carton, setCarton] = useState(() => { try { return localStorage.getItem(CLE_CARTON) || '' } catch { return '' } })
  const [scan, setScan] = useState(false)
  const [dernier, setDernier] = useState<string | null>(null)
  const [message, setMessage] = useState<{ texte: string; ok: boolean } | null>(null)
  const [douchette, setDouchette] = useState<string | null>(null) // famille passée en caisse
  const [importer, setImporter] = useState(false)

  useEffect(() => { try { localStorage.setItem(CLE_CARTON, carton) } catch { /* rien */ } }, [carton])

  async function chargerCatalogue() {
    const tout: Cat[] = []
    for (let de = 0; ; de += 1000) {
      const { data, error } = await supabase.from('catalogue_caisse').select('code,designation,famille,groupe,pv_ttc,stock_caisse,importe_le').order('code').range(de, de + 999)
      if (error) { setErreur(error.message); break }
      tout.push(...((data as Cat[]) ?? []))
      if (!data || data.length < 1000) break
    }
    setCatalogue(tout)
  }
  async function chargerGarage() {
    const tout: Ligne[] = []
    for (let de = 0; ; de += 1000) {
      const { data, error } = await supabase.from('stock_garage').select('id,code,designation_libre,carton,quantite,modifie_le,profiles(full_name)').order('modifie_le', { ascending: false }).range(de, de + 999)
      if (error) { setErreur(error.message); break }
      tout.push(...((data as unknown as Ligne[]) ?? []))
      if (!data || data.length < 1000) break
    }
    setLignes(tout)
  }
  useEffect(() => { (async () => { await Promise.all([chargerCatalogue(), chargerGarage()]); setChargement(false) })() }, [])

  // recherche tolérante des codes (EAN 12/13 chiffres, UPC-E, zéros devant, codes courts de la caisse)
  const parCode = useMemo(() => {
    const m = new Map<string, Cat>()
    for (const c of catalogue) {
      m.set('=' + c.code.trim(), c)
      const n = norm(c.code); if (!n) continue
      if (!m.has(n)) m.set(n, c)
      if (!m.has('~' + sansZeros(n))) m.set('~' + sansZeros(n), c)
    }
    return m
  }, [catalogue])
  function trouver(brut: string): Cat | undefined {
    const exact = parCode.get('=' + String(brut).trim()); if (exact) return exact
    const chiffres = String(brut || '').replace(/\D/g, ''); if (!chiffres) return undefined
    const essais = [norm(chiffres)]; const u = upcEversA(chiffres); if (u) essais.push(norm(u))
    for (const c of essais) { const a = parCode.get(c); if (a) return a }
    for (const c of essais) { const a = parCode.get('~' + sansZeros(c)); if (a) return a }
    return undefined
  }
  const catDe = (code: string) => parCode.get('=' + code)
  const nomDe = (code: string, libre?: string | null) => catDe(code)?.designation || libre || 'Produit inconnu de la caisse'
  const produitScanner = (code: string): Produit => {
    const c = catDe(code)
    return { code, num: null, rayon: c?.famille || INCONNUE, marque: null, modele: c?.designation || 'Inconnu · ' + code, prix: Number(c?.pv_ttc) || 0, a_verifier: false }
  }

  function flash(texte: string, ok: boolean) { setMessage({ texte, ok }); window.setTimeout(() => setMessage(m => m?.texte === texte ? null : m), 2500) }

  const qteDe = (code: string, ct: string) => lignes.find(l => l.code === code && l.carton === ct)?.quantite || 0

  async function ecrire(code: string, ct: string, q: number) {
    if (!profile) return
    q = Math.max(0, Math.round(q))
    const avant = lignes
    const existe = lignes.find(l => l.code === code && l.carton === ct)
    const maintenant = new Date().toISOString()
    setLignes(ls => q <= 0 ? ls.filter(l => l !== existe)
      : existe ? ls.map(l => l === existe ? { ...l, quantite: q, modifie_le: maintenant } : l)
        : [{ id: 'tmp-' + code + ct, code, designation_libre: null, carton: ct, quantite: q, modifie_le: maintenant, profiles: { full_name: profile.full_name } }, ...ls])
    const { error } = q <= 0
      ? await supabase.from('stock_garage').delete().eq('code', code).eq('carton', ct)
      : await supabase.from('stock_garage').upsert({ code, carton: ct, quantite: q, modifie_par: profile.id, modifie_le: maintenant }, { onConflict: 'code,carton' })
    if (error) { setLignes(avant); flash('⚠️ Pas enregistré : ' + error.message, false) }
    else if (!existe && q > 0) chargerGarage()
  }

  function onScan(brut: string): boolean {
    const c = trouver(brut)
    const code = c ? c.code : String(brut).trim()
    if (!code) return false
    ecrire(code, carton, qteDe(code, carton) + 1)
    setDernier(code)
    flash(c ? '+1 ' + c.designation : '+1 produit inconnu de la caisse (' + code + ')', !!c)
    return true
  }

  // Regroupement par produit (tous cartons confondus) puis par famille
  const articles = useMemo(() => {
    const m = new Map<string, Article>()
    for (const l of lignes) {
      const c = catDe(l.code)
      let a = m.get(l.code)
      if (!a) { a = { code: l.code, nom: c?.designation || l.designation_libre || 'Produit inconnu de la caisse', famille: c?.famille || INCONNUE, prix: c?.pv_ttc ?? null, total: 0, cartons: [], connu: !!c }; m.set(l.code, a) }
      a.total += l.quantite; a.cartons.push({ carton: l.carton, q: l.quantite })
    }
    return [...m.values()].sort((a, b) => a.nom.localeCompare(b.nom, 'fr'))
  }, [lignes, parCode]) // eslint-disable-line react-hooks/exhaustive-deps
  const familles = useMemo(() => {
    const m = new Map<string, Article[]>()
    for (const a of articles) { const l = m.get(a.famille) || []; l.push(a); m.set(a.famille, l) }
    return [...m.entries()].sort((a, b) => a[0].localeCompare(b[0], 'fr'))
  }, [articles])
  const cartons = useMemo(() => [...new Set(lignes.map(l => l.carton))].sort((a, b) => a.localeCompare(b, 'fr', { numeric: true })), [lignes])
  const totalPieces = lignes.reduce((s, l) => s + l.quantite, 0)
  const dateImport = catalogue.reduce((d, c) => (c.importe_le && c.importe_le > d ? c.importe_le : d), '')

  if (chargement) return <p className="text-center text-encre/50 py-10">Chargement du garage…</p>

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-lg font-semibold text-havane">🏠 Garage</h1>
        <p className="text-sm text-encre/60">
          {articles.length} produit{articles.length > 1 ? 's' : ''} · {totalPieces} pièce{totalPieces > 1 ? 's' : ''} au garage
        </p>
      </div>
      {erreur && <p className="rounded-lg bg-corail/10 text-corail text-sm p-3">{erreur}</p>}

      <div className="flex rounded-xl bg-white shadow-sm p-1 text-sm font-medium">
        {([['ranger', '📦 Ranger'], ['contenu', '📋 Contenu'], ['caisse', '🧾 Inventaire']] as const).map(([k, t]) => (
          <button key={k} onClick={() => setOnglet(k)} className={`flex-1 rounded-lg py-2 ${onglet === k ? 'bg-havane text-white' : 'text-havane'}`}>{t}</button>
        ))}
      </div>

      {onglet === 'ranger' && (
        <div className="space-y-3">
          <div className="bg-white rounded-xl shadow-sm p-4 space-y-2">
            <label className="text-sm font-medium">Carton ou étagère <span className="text-encre/50 font-normal">(facultatif)</span></label>
            <input value={carton} onChange={e => setCarton(e.target.value.slice(0, 30))} placeholder="ex. 12, ou Étagère A" className={champ} style={{ fontSize: 16 }} />
            {cartons.filter(Boolean).length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {['', ...cartons.filter(Boolean)].map(c => (
                  <button key={c || '—'} onClick={() => setCarton(c)} className={`rounded-full px-3 py-1 text-xs border ${carton === c ? 'bg-laiton text-white border-laiton' : 'border-gray-300'}`}>{c || 'Sans carton'}</button>
                ))}
              </div>
            )}
            <p className="text-xs text-encre/50">Écrivez le même n° sur le carton : on saura où chercher.</p>
          </div>
          <button onClick={() => { setDernier(null); setScan(true) }} disabled={!catalogue.length}
            className="w-full rounded-xl bg-havane text-white py-4 font-semibold disabled:opacity-40">
            📷 Scanner les produits{carton ? ' du carton ' + carton : ''}
          </button>
          {!catalogue.length && <p className="text-sm text-corail">La liste produits de la caisse n'est pas encore importée{estPatron ? ' : utilisez le bouton en bas de page.' : ' : demandez à un patron.'}</p>}
          <p className="text-xs text-encre/50">Chaque scan ajoute 1. Pour un lot, réglez la quantité directement sur l'écran du scanner.</p>
          <ListeLignes titre={carton ? `Dans le carton ${carton}` : 'Rangés sans carton'} lignes={lignes.filter(l => l.carton === carton)} nomDe={nomDe} ecrire={ecrire} />
        </div>
      )}

      {onglet === 'contenu' && <Contenu lignes={lignes} cartons={cartons} nomDe={nomDe} catDe={catDe} ecrire={ecrire} />}

      {onglet === 'caisse' && (
        <div className="space-y-3">
          <div className="rounded-xl bg-laiton/10 p-3 text-sm text-encre/80">
            Le jour de l'inventaire d'une famille dans la caisse : ouvrez-la ici, passez chaque code-barres à la douchette et tapez la quantité affichée.
          </div>
          {familles.length === 0 && <p className="text-center text-encre/50 py-6 text-sm">Rien au garage pour l'instant.</p>}
          {familles.map(([f, arts]) => <CarteFamille key={f} famille={f} articles={arts} ouvrir={() => setDouchette(f)} />)}
        </div>
      )}

      {estPatron && (
        <div className="pt-4 border-t border-gray-200 space-y-1">
          <button onClick={() => setImporter(true)} className="w-full rounded-lg border border-gray-300 bg-white py-2.5 text-sm text-havane font-medium">📥 Importer la liste produits de la caisse</button>
          <p className="text-xs text-encre/50 text-center">{catalogue.length} produits{dateImport ? ' · liste du ' + new Date(dateImport).toLocaleDateString('fr-FR') : ''}</p>
        </div>
      )}

      {scan && (
        <Scanner
          fermer={() => { setScan(false); setDernier(null) }}
          onCode={onScan}
          message={message}
          courant={dernier ? { produit: produitScanner(dernier), qte: qteDe(dernier, carton) } : null}
          onQte={q => dernier && ecrire(dernier, carton, q)}
          resume={{ articles: lignes.filter(l => l.carton === carton).reduce((s, l) => s + l.quantite, 0), total: 0 }}
          chercher={t => chercherCat(catalogue, t).map(c => produitScanner(c.code))}
          garage
        />
      )}
      {douchette && (
        <ModeDouchette famille={douchette} articles={familles.find(([f]) => f === douchette)?.[1] || []} fermer={() => setDouchette(null)} />
      )}
      {importer && <Import fermer={() => setImporter(false)} fini={async () => { setImporter(false); await chargerCatalogue() }} />}
    </div>
  )
}

function chercherCat(catalogue: Cat[], texte: string, max = 4): Cat[] {
  const mots = sansAccents(texte.trim()).split(/\s+/).filter(Boolean); if (!mots.length) return []
  const out: Cat[] = []
  for (const c of catalogue) {
    const hay = sansAccents(c.designation + ' ' + c.code + ' ' + (c.famille || ''))
    if (mots.every(m => hay.includes(m))) { out.push(c); if (out.length >= max) break }
  }
  return out
}

/* ---------- Liste de lignes avec réglage des quantités ---------- */
function LigneGarage({ l, nom, ecrire, montrerCarton }: { l: Ligne; nom: string; ecrire: (code: string, ct: string, q: number) => void; montrerCarton?: boolean }) {
  return (
    <div className="flex items-center gap-2 px-3 py-2.5">
      <div className="flex-1 min-w-0">
        <div className="text-sm font-medium truncate">{nom}</div>
        <div className="text-xs text-encre/50 truncate">
          {codeAffiche(l.code)}{montrerCarton && <> · {l.carton ? 'carton ' + l.carton : 'sans carton'}</>}
          {l.profiles?.full_name && <> · {l.profiles.full_name.split(' ')[0]}</>}
        </div>
      </div>
      <button onClick={() => ecrire(l.code, l.carton, l.quantite - 1)} className="w-8 h-8 rounded-full border border-gray-300 text-lg leading-none">−</button>
      <ChampQte valeur={l.quantite} onChange={q => ecrire(l.code, l.carton, q)} />
      <button onClick={() => ecrire(l.code, l.carton, l.quantite + 1)} className="w-8 h-8 rounded-full border border-gray-300 text-lg leading-none">+</button>
    </div>
  )
}

function ListeLignes({ titre, lignes, nomDe, ecrire }: { titre: string; lignes: Ligne[]; nomDe: (c: string, l?: string | null) => string; ecrire: (code: string, ct: string, q: number) => void }) {
  if (!lignes.length) return null
  return (
    <div className="bg-white rounded-xl shadow-sm overflow-hidden">
      <div className="px-3 py-2 text-xs font-semibold uppercase tracking-wide text-encre/50 bg-gray-50">{titre} · {lignes.reduce((s, l) => s + l.quantite, 0)} pièces</div>
      <div className="divide-y">{lignes.slice(0, 100).map(l => <LigneGarage key={l.id} l={l} nom={nomDe(l.code, l.designation_libre)} ecrire={ecrire} />)}</div>
    </div>
  )
}

/* ---------- Contenu du garage ---------- */
function Contenu({ lignes, cartons, nomDe, catDe, ecrire }: {
  lignes: Ligne[]; cartons: string[]; nomDe: (c: string, l?: string | null) => string; catDe: (c: string) => Cat | undefined
  ecrire: (code: string, ct: string, q: number) => void
}) {
  const [recherche, setRecherche] = useState('')
  const [filtreCarton, setFiltreCarton] = useState<string | null>(null)
  const [ouverte, setOuverte] = useState<string | null>(null)
  const mots = sansAccents(recherche.trim()).split(/\s+/).filter(Boolean)
  const visibles = lignes.filter(l => (filtreCarton === null || l.carton === filtreCarton) &&
    (!mots.length || mots.every(m => sansAccents(nomDe(l.code, l.designation_libre) + ' ' + l.code + ' ' + (catDe(l.code)?.famille || '') + ' ' + l.carton).includes(m))))
  const parFamille = new Map<string, Ligne[]>()
  for (const l of visibles) { const f = catDe(l.code)?.famille || INCONNUE; parFamille.set(f, [...(parFamille.get(f) || []), l]) }
  const groupes = [...parFamille.entries()].sort((a, b) => a[0].localeCompare(b[0], 'fr'))
  const tout = mots.length > 0 || filtreCarton !== null
  return (
    <div className="space-y-3">
      <input value={recherche} onChange={e => setRecherche(e.target.value)} placeholder="Où est… ? (nom, code, famille, carton)" className={champ} style={{ fontSize: 16 }} />
      {cartons.length > 1 && (
        <select value={filtreCarton ?? '*'} onChange={e => setFiltreCarton(e.target.value === '*' ? null : e.target.value)} className={champ}>
          <option value="*">Tous les cartons</option>
          {cartons.map(c => <option key={c || '—'} value={c}>{c ? 'Carton ' + c : 'Sans carton'}</option>)}
        </select>
      )}
      {groupes.length === 0 && <p className="text-center text-encre/50 py-6 text-sm">Aucun produit.</p>}
      {groupes.map(([f, ls]) => {
        const ouvert = tout || ouverte === f
        return (
          <div key={f} className="bg-white rounded-xl shadow-sm overflow-hidden">
            <button onClick={() => setOuverte(ouverte === f ? null : f)} className="w-full flex justify-between items-center px-3 py-3 text-left">
              <span className="font-medium text-sm">{f}</span>
              <span className="text-xs text-encre/50">{new Set(ls.map(l => l.code)).size} réf. · {ls.reduce((s, l) => s + l.quantite, 0)} pièces {ouvert ? '▴' : '▾'}</span>
            </button>
            {ouvert && <div className="divide-y border-t">{ls.sort((a, b) => nomDe(a.code).localeCompare(nomDe(b.code), 'fr')).map(l => <LigneGarage key={l.id} l={l} nom={nomDe(l.code, l.designation_libre)} ecrire={ecrire} montrerCarton />)}</div>}
          </div>
        )
      })}
    </div>
  )
}

/* ---------- Inventaire caisse ---------- */
function lireFaits(famille: string): string[] { try { const v = JSON.parse(localStorage.getItem(cleFait(famille)) || '[]'); return Array.isArray(v) ? v : [] } catch { return [] } }

function CarteFamille({ famille, articles, ouvrir }: { famille: string; articles: Article[]; ouvrir: () => void }) {
  const [pdf, setPdf] = useState(false)
  const faits = lireFaits(famille).filter(c => articles.some(a => a.code === c)).length
  const pieces = articles.reduce((s, a) => s + a.total, 0)
  return (
    <div className="bg-white rounded-xl shadow-sm p-4 space-y-3">
      <div className="flex justify-between items-baseline gap-2">
        <span className="font-semibold text-havane">{famille}</span>
        <span className="text-xs text-encre/50 shrink-0">{articles.length} réf. · {pieces} pièces</span>
      </div>
      {faits > 0 && <p className="text-xs text-green-700">✓ {faits} / {articles.length} déjà passés en caisse</p>}
      <div className="flex gap-2">
        <button onClick={ouvrir} className="flex-[2] rounded-lg bg-havane text-white py-2.5 text-sm font-semibold">📟 Passer à la douchette</button>
        <button onClick={async () => { setPdf(true); try { await pdfFamille(famille, articles) } catch (e) { alert('Erreur PDF : ' + (e instanceof Error ? e.message : String(e))) } setPdf(false) }}
          disabled={pdf} className="flex-1 rounded-lg border border-gray-300 py-2.5 text-sm font-medium disabled:opacity-50">{pdf ? '…' : '📄 PDF'}</button>
      </div>
    </div>
  )
}

function CodeEcran({ code }: { code: string }) {
  const ref = useRef<HTMLCanvasElement>(null), largeur = useLargeurEcran()
  const b = bitsCode(code)
  useEffect(() => {
    const cv = ref.current; if (!cv || !b) return
    const q = 12, n = b.bits.length + 2 * q, dpr = window.devicePixelRatio || 1
    const m = tailleCase(largeur * dpr / n, dpr, 2)
    const h = Math.round(Math.max(m * 40, 90 * dpr))
    cv.width = n * m; cv.height = h
    cv.style.width = (n * m / dpr) + 'px'; cv.style.height = (h / dpr) + 'px'
    const g = cv.getContext('2d')!; g.fillStyle = '#fff'; g.fillRect(0, 0, cv.width, h); g.fillStyle = '#000'
    for (let i = 0; i < b.bits.length; i++) if (b.bits[i] === '1') g.fillRect((q + i) * m, 0, m, h)
  }, [b?.bits, largeur]) // eslint-disable-line react-hooks/exhaustive-deps
  if (!b) return (
    <div className="rounded-xl bg-corail/10 text-corail p-4 text-sm">⚠️ Code impossible à dessiner : à taper à la main en caisse<div className="font-mono text-lg mt-1">{code}</div></div>
  )
  return (
    <div className="bg-white">
      <canvas ref={ref} className="block mx-auto" style={{ imageRendering: 'pixelated' }} />
      <div className="text-center font-mono tracking-widest text-sm mt-1">{codeAffiche(code)}</div>
    </div>
  )
}

function ModeDouchette({ famille, articles, fermer }: { famille: string; articles: Article[]; fermer: () => void }) {
  const [faits, setFaits] = useState<string[]>(() => lireFaits(famille))
  const [i, setI] = useState(() => { const k = articles.findIndex(a => !lireFaits(famille).includes(a.code)); return k < 0 ? 0 : k })
  useEcranAllume()
  useEffect(() => { try { localStorage.setItem(cleFait(famille), JSON.stringify(faits)) } catch { /* rien */ } }, [faits, famille])
  if (!articles.length) return null
  const a = articles[Math.min(i, articles.length - 1)]
  const fait = faits.includes(a.code)
  const nbFaits = articles.filter(x => faits.includes(x.code)).length
  function suivant() { if (!fait) setFaits(f => [...f, a.code]); setI(Math.min(articles.length - 1, i + 1)) }
  const fini = nbFaits === articles.length

  return (
    <div className="fixed inset-0 z-50 bg-white flex flex-col" style={{ paddingTop: 'env(safe-area-inset-top)' }}>
      <div className="flex items-center justify-between px-4 py-3 border-b">
        <button onClick={fermer} className="text-sm text-havane underline">← Retour</button>
        <span className="text-sm font-medium truncate ml-2">{famille} · {i + 1} / {articles.length}</span>
      </div>
      <div className="h-1.5 bg-gray-100"><div className="h-full bg-green-600 transition-all" style={{ width: (100 * nbFaits / articles.length) + '%' }} /></div>

      <div className="flex-1 flex flex-col items-center justify-center px-3 gap-4 text-center overflow-y-auto">
        {fini && <p className="rounded-lg bg-green-50 text-green-800 text-sm px-3 py-2">✅ Tous les produits du garage de cette famille sont passés.</p>}
        <div>
          <div className="text-lg font-semibold">{a.nom}</div>
          <div className="text-xs text-encre/50">
            {a.prix != null && eur(a.prix) + ' · '}
            {a.cartons.map(c => (c.carton ? 'carton ' + c.carton : 'sans carton') + (a.cartons.length > 1 ? ' : ' + c.q : '')).join(' · ')}
          </div>
          {!a.connu && <div className="text-xs text-corail mt-1">Pas dans la liste caisse : vérifiez le code</div>}
        </div>
        <CodeEcran code={a.code} />
        <div className="rounded-2xl px-8 py-2 bg-laiton text-white">
          <div className="text-xs uppercase tracking-wide">Quantité au garage</div>
          <div className="text-4xl font-bold">{a.total}</div>
        </div>
        {fait && <p className="text-sm text-green-700">✓ Déjà passé en caisse</p>}
        <p className="text-xs text-encre/50">Luminosité au maximum · téléphone à plat, 10 à 15 cm sous la douchette</p>
      </div>

      <div className="px-4 pb-1">
        {nbFaits > 0 && <button onClick={() => { if (confirm('Tout remettre à « pas encore passé » pour cette famille ?')) { setFaits([]); setI(0) } }} className="w-full text-xs text-encre/50 underline py-1">Recommencer depuis le début</button>}
      </div>
      <div className="flex gap-3 p-4 pt-1" style={{ paddingBottom: 'max(1rem, env(safe-area-inset-bottom))' }}>
        <button onClick={() => setI(Math.max(0, i - 1))} disabled={i === 0} className="flex-1 rounded-xl border border-gray-300 font-semibold py-4 disabled:opacity-30">← Préc.</button>
        {i < articles.length - 1
          ? <button onClick={suivant} className="flex-[2] rounded-xl bg-havane text-white font-semibold py-4">Passé · Suivant →</button>
          : <button onClick={() => { if (!fait) setFaits(f => [...f, a.code]); fermer() }} className="flex-[2] rounded-xl bg-green-700 text-white font-semibold py-4">Terminé ✓</button>}
      </div>
    </div>
  )
}

/* ---------- PDF à imprimer (une famille) ---------- */
async function pdfFamille(famille: string, articles: Article[]) {
  const { jsPDF } = await import('jspdf')
  const doc = new jsPDF({ unit: 'mm', format: 'a4' })
  const H = 23, haut = 22, bas = 285
  let y = haut, page = 1
  const entete = () => {
    doc.setFont('helvetica', 'bold'); doc.setFontSize(13)
    doc.text(`Garage · ${famille}`, 10, 12)
    doc.setFont('helvetica', 'normal'); doc.setFontSize(9)
    doc.text(`${articles.length} réf. · ${articles.reduce((s, a) => s + a.total, 0)} pièces · ${new Date().toLocaleDateString('fr-FR')} · page ${page}`, 200, 12, { align: 'right' })
    doc.setDrawColor(180); doc.line(10, 15, 200, 15)
  }
  entete()
  for (const a of articles) {
    if (y + H > bas) { doc.addPage(); page++; entete(); y = haut }
    const b = bitsCode(a.code)
    if (b) {
      const larg = Math.min(70, b.bits.length * 0.6), m = larg / b.bits.length
      doc.setFillColor(0, 0, 0)
      let i = 0
      while (i < b.bits.length) {
        if (b.bits[i] === '1') { let j = i; while (j < b.bits.length && b.bits[j] === '1') j++; doc.rect(12 + i * m, y, (j - i) * m, 14, 'F'); i = j } else i++
      }
    }
    doc.setFont('courier', 'normal'); doc.setFontSize(8); doc.text(codeAffiche(a.code), 12, y + 17.5)
    doc.setFont('helvetica', 'bold'); doc.setFontSize(10)
    doc.text(doc.splitTextToSize(a.nom, 85).slice(0, 2), 88, y + 4)
    doc.setFont('helvetica', 'normal'); doc.setFontSize(8)
    doc.text(a.cartons.map(c => (c.carton ? 'carton ' + c.carton : 'sans carton') + (a.cartons.length > 1 ? ' : ' + c.q : '')).join(' · '), 88, y + 13)
    doc.setFont('helvetica', 'bold'); doc.setFontSize(18); doc.text(String(a.total), 196, y + 9, { align: 'right' })
    doc.rect(176, y + 12, 5, 5) // case à cocher
    doc.setDrawColor(220); doc.line(10, y + H - 3, 200, y + H - 3)
    y += H
  }
  const nom = `Garage_${famille.replace(/[^\p{L}\p{N}]+/gu, '_')}_${new Date().toISOString().slice(0, 10)}.pdf`
  doc.save(nom)
}

/* ---------- Import de la liste produits Bimedia (patrons) ---------- */
function lireCsv(texte: string): string[][] {
  const lignes: string[][] = []
  for (const brute of texte.replace(/^﻿/, '').split(/\r?\n/)) {
    if (!brute.trim()) continue
    const champs: string[] = []; let cur = '', guill = false
    for (let i = 0; i < brute.length; i++) {
      const ch = brute[i]
      if (guill) { if (ch === '"') { if (brute[i + 1] === '"') { cur += '"'; i++ } else guill = false } else cur += ch }
      else if (ch === '"') guill = true
      else if (ch === ';') { champs.push(cur); cur = '' }
      else cur += ch
    }
    champs.push(cur); lignes.push(champs)
  }
  return lignes
}

function Import({ fermer, fini }: { fermer: () => void; fini: () => void }) {
  const [etat, setEtat] = useState<string | null>(null)
  const [enCours, setEnCours] = useState(false)
  async function lire(f: File) {
    setEnCours(true); setEtat('Lecture du fichier…')
    try {
      let tableau: string[][]
      if (/\.xlsx?$/i.test(f.name)) {
        const XLSX = await import('xlsx')
        const wb = XLSX.read(await f.arrayBuffer())
        tableau = XLSX.utils.sheet_to_json<string[]>(wb.Sheets[wb.SheetNames[0]], { header: 1, raw: false, defval: '' })
      } else {
        const buf = await f.arrayBuffer()
        let t = new TextDecoder('utf-8').decode(buf)
        if (t.includes('�')) t = new TextDecoder('windows-1252').decode(buf)
        tableau = lireCsv(t)
      }
      const tete = (tableau[0] || []).map(h => sansAccents(String(h)).trim())
      const col = (...noms: string[]) => tete.findIndex(h => noms.some(n => h === n))
      const iCode = col('code-barres', 'code barres', 'code'), iDes = col('designation', 'libelle')
      if (iCode < 0 || iDes < 0) throw new Error('Colonnes « Code-barres » et « Désignation » introuvables. Utilisez l’export « Liste des produits » de la caisse.')
      const iStock = col('stock'), iPa = col('pa ht'), iPv = col('pv ttc'), iFam = col('famille'), iFour = col('fournisseur'), iGrp = col('groupe')
      const num = (v: unknown) => { const s = String(v ?? '').trim().replace(',', '.'); if (!s) return null; const x = Number(s); return Number.isFinite(x) ? x : null }
      const txt = (i: number, r: string[]) => (i >= 0 ? String(r[i] ?? '').trim() : '') || null
      const vus = new Map<string, Record<string, unknown>>()
      const maintenant = new Date().toISOString()
      for (const r of tableau.slice(1)) {
        const code = String(r[iCode] ?? '').trim(); if (!code) continue
        vus.set(code, {
          code, designation: txt(iDes, r) || code, famille: txt(iFam, r), groupe: txt(iGrp, r), fournisseur: txt(iFour, r),
          pv_ttc: iPv >= 0 ? num(r[iPv]) : null, pa_ht: iPa >= 0 ? num(r[iPa]) : null,
          stock_caisse: iStock >= 0 ? (num(r[iStock]) === null ? null : Math.round(num(r[iStock])!)) : null, importe_le: maintenant,
        })
      }
      const rows = [...vus.values()]
      if (!rows.length) throw new Error('Aucun produit trouvé dans le fichier.')
      for (let i = 0; i < rows.length; i += 500) {
        setEtat(`Envoi… ${Math.min(i + 500, rows.length)} / ${rows.length}`)
        const { error } = await supabase.from('catalogue_caisse').upsert(rows.slice(i, i + 500), { onConflict: 'code' })
        if (error) throw new Error(error.message)
      }
      setEtat(`✅ ${rows.length} produits importés (nouveaux ajoutés, existants mis à jour).`)
      setEnCours(false)
      window.setTimeout(fini, 1500)
    } catch (e) {
      setEtat('⚠️ ' + (e instanceof Error ? e.message : String(e))); setEnCours(false)
    }
  }
  return (
    <div className="fixed inset-0 z-50 bg-black/40 flex items-end sm:items-center justify-center p-3" onClick={() => !enCours && fermer()}>
      <div className="bg-white rounded-2xl p-5 w-full max-w-md space-y-3" onClick={e => e.stopPropagation()}>
        <h2 className="font-semibold text-havane">Importer la liste produits</h2>
        <p className="text-sm text-encre/70">Fichier CSV ou Excel « ListeDesProduits » exporté depuis la caisse. Les produits déjà connus sont mis à jour (nom, famille, prix, stock), les nouveaux sont ajoutés. Le contenu du garage n'est pas touché.</p>
        <input type="file" accept=".csv,.xlsx,.xls,text/csv" disabled={enCours} onChange={e => { const f = e.target.files?.[0]; if (f) lire(f) }} className="block w-full text-sm" />
        {etat && <p className={`text-sm ${etat.startsWith('⚠️') ? 'text-corail' : 'text-havane'}`}>{etat}</p>}
        <button onClick={fermer} disabled={enCours} className="w-full rounded-lg border border-gray-300 py-2.5 text-sm font-medium disabled:opacity-40">Fermer</button>
      </div>
    </div>
  )
}
