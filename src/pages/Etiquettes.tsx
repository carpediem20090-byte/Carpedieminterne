import { useEffect, useMemo, useState } from 'react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../contexts/AuthContext'
import {
  type Article, etiquetteSVG, genererPDF, setArticlesColores, chargerPolices, codeOk, complet, manques, estCigare,
  FORCES, FCOL, RAYON_CIGARES,
} from '../lib/etiquettes/dessin'
import { Scanner, norm, upcEversA, sansZeros, chercherProduits, nomProduit, bip, indexerProduit } from './PanierCave'
import { lireCave, propositions, appliquer, NOMS_CHAMPS, type Proposition } from '../lib/etiquettes/cave'

const RAYONS_DEFAUT = [RAYON_CIGARES, 'Accessoires cigares', 'Briquets', 'Pipes & tabac à pipe', 'Cigarette électronique', 'Cadeaux & divers', 'Enfants']
const ORIGINES = ['', 'Cuba', 'Nicaragua', 'Rép. dominicaine', 'Honduras', 'Costa Rica', 'Pérou', 'Mexique', 'Équateur', 'Brésil', 'Panama', 'États-Unis', 'Colombie', 'Paraguay', 'Philippines', 'Indonésie', 'Cameroun']
const PAYS = ['', 'Cuba', 'Nicaragua', 'Rép. dom.', 'Honduras', 'Costa Rica', 'Pérou', 'Mexique', 'Équateur', 'Brésil', 'Cameroun', 'États-Unis', 'Connecticut', 'Indonésie', 'Colombie', 'Paraguay', 'Panama', 'Philippines']
const SOURCES: Record<string, string> = { guide: 'Cigaroscope', habanos: 'Habanos officiel', web: 'avis vendeurs', gamme: 'même gamme', perso: 'saisie dans l\'appli', cave: 'appli cigares' }
const CLE_SEL = 'cd_etiquettes_selection'

const champ = 'w-full rounded-lg border border-gray-300 px-3 py-2.5 focus:outline-none focus:ring-2 focus:ring-havane bg-white'
const eur = (p: number) => (Number(p) || 0).toFixed(2).replace('.', ',') + ' €'
const sansAccents = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')

function vide(rayon: string): Article {
  return { code: '', num: null, rayon, marque: '', modele: '', prix: 0, origine: null, temps: null, force: null, force_source: null, compo: null, infos: null, a_verifier: false }
}

export default function Etiquettes() {
  const { profile, estPatron } = useAuth()
  const [articles, setArticles] = useState<Article[]>([])
  const [loading, setLoading] = useState(true)
  const [erreur, setErreur] = useState<string | null>(null)
  const [recherche, setRecherche] = useState('')
  const [rayon, setRayon] = useState('')
  const [filtre, setFiltre] = useState<'tous' | 'complets' | 'incomplets' | 'selection'>('tous')
  const [affiches, setAffiches] = useState(60)
  const [sel, setSel] = useState<Record<string, number>>(() => { try { return JSON.parse(localStorage.getItem(CLE_SEL) || '{}') } catch { return {} } })
  const [format, setFormat] = useState<'a4' | 'rouleau'>('a4')
  const [colore, setColore] = useState<boolean>(() => { try { return localStorage.getItem('cd_etiquettes_colore') === '1' } catch { return false } })
  setArticlesColores(colore)
  useEffect(() => { try { localStorage.setItem('cd_etiquettes_colore', colore ? '1' : '0') } catch { /* rien */ } }, [colore])
  const [edition, setEdition] = useState<Article | null>(null)
  const [apercu, setApercu] = useState(false)
  const [pdfEnCours, setPdfEnCours] = useState(false)
  const [, setPolicesPretes] = useState(false)
  const [completer, setCompleter] = useState(false)
  // scan des codes-barres : chaque article scanné est coché (+1 étiquette s'il l'était déjà)
  const [scan, setScan] = useState(false)
  const [dernierScan, setDernierScan] = useState<string | null>(null)
  const [message, setMessage] = useState<{ texte: string; ok: boolean } | null>(null)
  const [inconnus, setInconnus] = useState<string[]>([])

  async function charger() {
    setLoading(true); setErreur(null)
    const tous: Article[] = []
    for (let de = 0; ; de += 1000) {
      const { data, error } = await supabase.from('etiquettes_articles').select('*').order('num', { ascending: true, nullsFirst: false }).range(de, de + 999)
      if (error) { setErreur('Impossible de charger les articles : ' + error.message); break }
      tous.push(...((data as Article[]) ?? []))
      if (!data || data.length < 1000) break
    }
    setArticles(tous); setLoading(false)
  }
  useEffect(() => { charger(); chargerPolices().then(() => setPolicesPretes(true)) }, [])
  useEffect(() => { try { localStorage.setItem(CLE_SEL, JSON.stringify(sel)) } catch { /* rien */ } }, [sel])

  const rayons = useMemo(() => { const s = new Set(RAYONS_DEFAUT); articles.forEach(a => s.add(a.rayon || RAYON_CIGARES)); return [...s] }, [articles])
  const duRayon = useMemo(() => articles.filter(a => !rayon || (a.rayon || RAYON_CIGARES) === rayon), [articles, rayon])
  const liste = useMemo(() => {
    const q = sansAccents(recherche.trim())
    return duRayon.filter(a => {
      if (filtre === 'complets' && !complet(a)) return false
      if (filtre === 'incomplets' && complet(a)) return false
      if (filtre === 'selection' && !sel[a.code]) return false
      if (!q) return true
      const hay = sansAccents([a.num, a.marque, a.modele, a.code, a.origine, a.rayon].join(' '))
      return q.split(/\s+/).every(m => hay.includes(m))
    })
  }, [duRayon, recherche, filtre, sel])

  const nbOk = duRayon.filter(complet).length
  const nbSel = Object.keys(sel).length
  const nbEtq = Object.values(sel).reduce((s, q) => s + (q || 1), 0)

  const parCode = useMemo(() => {
    const m = new Map<string, Article>()
    for (const a of articles) { const c = norm(a.code); if (!c) continue; m.set(c, a); m.set('~' + sansZeros(c), a) }
    for (const a of articles) indexerProduit(m, a as Article & { autres_codes?: string[] })
    return m
  }, [articles])
  // même recherche tolérante que le Panier cave (EAN, UPC-E, anciennes étiquettes Code 128…)
  function trouver(codeBrut: string): Article | undefined {
    const chiffres = String(codeBrut || '').replace(/\D/g, ''); if (!chiffres) return undefined
    const essais = [norm(chiffres)]; const u = upcEversA(chiffres); if (u) essais.push(norm(u))
    for (const c of essais) { const a = parCode.get(c); if (a) return a }
    for (const c of essais) { const a = parCode.get('~' + sansZeros(c)); if (a) return a }
    return undefined
  }
  function flash(texte: string, ok: boolean) { setMessage({ texte, ok }); window.setTimeout(() => setMessage(m => m?.texte === texte ? null : m), 2500) }
  function ajouterScan(codeBrut: string): boolean {
    const a = trouver(codeBrut)
    if (!a) {
      const c = String(codeBrut || '').replace(/\D/g, '') || String(codeBrut).trim()
      setInconnus(l => l.includes(c) ? l : [...l, c])
      flash('Code inconnu : ' + codeBrut + ' — vous pourrez créer la fiche après', false); return false
    }
    setSel(s => ({ ...s, [a.code]: Math.min(99, (s[a.code] || 0) + 1) }))
    setDernierScan(a.code); flash('+1 étiquette ' + (a.num ? 'N° ' + a.num + ' · ' : '') + nomProduit(a), true)
    return true
  }
  function definirNb(code: string, q: number) {
    setSel(s => { const n = { ...s }; if (q > 0) n[code] = Math.min(99, q); else delete n[code]; return n })
  }

  function cocher(code: string, oui: boolean) { setSel(s => { const n = { ...s }; if (oui) n[code] = n[code] || 1; else delete n[code]; return n }) }
  function aImprimer(): Article[] { const out: Article[] = []; for (const a of articles) { const q = sel[a.code]; if (q) for (let i = 0; i < q; i++) out.push(a) } return out }

  async function telecharger() {
    setPdfEnCours(true)
    try {
      const blob = await genererPDF(aImprimer(), format)
      const d = new Date(), nom = `Etiquettes_CarpeDiem_${format === 'a4' ? 'A4' : 'rouleau'}_${d.toISOString().slice(0, 10)}.pdf`
      const url = URL.createObjectURL(blob); const lien = document.createElement('a'); lien.href = url; lien.download = nom
      document.body.appendChild(lien); lien.click(); lien.remove(); setTimeout(() => URL.revokeObjectURL(url), 5000)
    } catch (e) { console.error(e); alert('Erreur pendant la création du PDF :\n' + ((e && (e as Error).message) || String(e))) }
    setPdfEnCours(false)
  }

  async function enregistrer(a: Article, ancienCode: string | null) {
    const corps = { ...a, modifie_par: profile?.id ?? null, modifie_le: new Date().toISOString() }
    delete (corps as Partial<Article>).id
    const req = a.id ? supabase.from('etiquettes_articles').update(corps).eq('id', a.id) : supabase.from('etiquettes_articles').insert(corps)
    const { error } = await req
    if (error) return error.message.includes('duplicate') ? 'Ce code-barres existe déjà.' : error.message
    if (ancienCode && ancienCode !== a.code && sel[ancienCode]) setSel(s => { const n = { ...s, [a.code]: s[ancienCode] }; delete n[ancienCode]; return n })
    if (!a.id) cocher(a.code, true)
    await charger(); return null
  }
  async function supprimer(a: Article) {
    const { error } = await supabase.from('etiquettes_articles').delete().eq('id', a.id!)
    if (error) return error.message
    cocher(a.code, false); await charger(); return null
  }

  return (
    <div className="space-y-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold text-havane">Étiquettes</h1>
          <p className="text-sm text-encre/60">Coche les articles, puis télécharge le PDF à imprimer.</p>
        </div>
        <button onClick={() => setEdition(vide(rayon || RAYON_CIGARES))} className="shrink-0 bg-havane text-white rounded-lg px-3 py-2 text-sm font-medium">+ Nouvel article</button>
      </div>

      <button onClick={() => setCompleter(true)} className="w-full rounded-lg border border-laiton/40 bg-white px-3 py-2 text-sm text-havane text-left">
        🔗 <b>Compléter depuis l'appli cigares</b> <span className="text-encre/60">— origine, force, temps, composition</span>
      </button>

      <button onClick={() => { setDernierScan(null); setScan(true) }} className="w-full rounded-xl bg-havane text-white py-3 font-semibold">
        📷 Scanner les articles à étiqueter
      </button>

      <input value={recherche} onChange={e => { setRecherche(e.target.value); setAffiches(60) }} placeholder="Chercher (nom, n°, marque) ou biper à la douchette…" className={champ}
        onKeyDown={e => {
          // douchette branchée sur l'ordinateur : elle tape le code puis « Entrée » → l'article est coché directement
          if (e.key !== 'Enter') return
          const t = recherche.trim()
          if (/^\d{6,}$/.test(t)) { e.preventDefault(); if (ajouterScan(t)) bip(); setRecherche('') }
        }} />
      {message && !scan && <p className={`text-sm rounded-lg px-3 py-2 text-white ${message.ok ? 'bg-green-700' : 'bg-corail'}`}>{message.texte}</p>}
      {inconnus.length > 0 && (
        <div className="rounded-xl border border-corail/40 bg-corail/5 p-3 space-y-2">
          <div className="flex justify-between items-baseline gap-2">
            <p className="text-sm font-medium text-corail">{inconnus.length} code{inconnus.length > 1 ? 's' : ''} scanné{inconnus.length > 1 ? 's' : ''} sans fiche</p>
            <button onClick={() => setInconnus([])} className="text-xs underline text-encre/60">Effacer</button>
          </div>
          {inconnus.map(c => (
            <div key={c} className="flex items-center justify-between gap-2 text-sm">
              <span className="font-mono">{c}</span>
              <button onClick={() => { setInconnus(l => l.filter(x => x !== c)); setEdition({ ...vide(rayon || RAYON_CIGARES), code: c }) }} className="rounded-lg bg-havane text-white px-3 py-1 text-xs font-medium">Créer la fiche</button>
            </div>
          ))}
        </div>
      )}

      <div className="flex gap-2 overflow-x-auto pb-1 -mx-1 px-1">
        <select value={rayon} onChange={e => { setRayon(e.target.value); setAffiches(60) }} className="rounded-full border border-gray-300 bg-white px-3 py-1.5 text-sm">
          <option value="">Tous les rayons</option>
          {rayons.map(r => <option key={r}>{r}</option>)}
        </select>
        {([['tous', 'Tous', duRayon.length], ['complets', 'Complets', nbOk], ['incomplets', 'Incomplets', duRayon.length - nbOk], ['selection', 'Cochés', nbSel]] as const).map(([k, l, n]) => (
          <button key={k} onClick={() => { setFiltre(k); setAffiches(60) }} className={`shrink-0 rounded-full px-3 py-1.5 text-sm border ${filtre === k ? 'bg-encre text-white border-encre' : 'bg-white border-gray-300'}`}>{l} ({n})</button>
        ))}
      </div>

      {liste.length > 0 && liste.length <= 300 && (
        <button onClick={() => liste.forEach(a => cocher(a.code, true))} className="text-xs underline text-havane">Cocher les {liste.length} articles affichés par ce filtre</button>
      )}
      {erreur && <p className="text-sm text-corail">{erreur}</p>}
      {loading && <p className="text-sm text-encre/50">Chargement…</p>}
      {!loading && liste.length === 0 && <p className="text-sm text-encre/50 text-center py-8">Aucun article trouvé.</p>}

      <div className="space-y-2">
        {liste.slice(0, affiches).map(a => {
          const m = manques(a)
          return (
            <div key={a.code} className="bg-white rounded-xl shadow-sm p-3 flex items-center gap-3">
              <input type="checkbox" checked={!!sel[a.code]} onChange={e => cocher(a.code, e.target.checked)} className="w-5 h-5 accent-havane shrink-0" aria-label="Cocher pour imprimer" />
              <button onClick={() => setEdition({ ...a })} className="flex-1 min-w-0 text-left">
                <div className="flex items-baseline gap-2">
                  {a.num && <span className="text-xs font-semibold text-laiton">N° {a.num}</span>}
                  <span className="font-medium text-sm truncate">{a.modele ? `${a.marque ? a.marque + ' · ' : ''}${a.modele}` : a.marque}</span>
                </div>
                <div className="flex flex-wrap gap-1 mt-1">
                  {!estCigare(a) && <span className="text-[10.5px] px-2 rounded-full bg-violet-100 text-violet-800">{a.rayon}</span>}
                  {a.force ? <span className="text-[10.5px] px-2 rounded-full text-white" style={{ background: (FCOL as Record<number, string>)[a.force] }}>{FORCES[a.force]}</span> : null}
                  {a.origine && <span className="text-[10.5px] px-2 rounded-full bg-creme text-encre/80">{a.origine}</span>}
                  {m.length ? m.map(x => <span key={x} className="text-[10.5px] px-2 rounded-full bg-corail/10 text-corail">{x}</span>) : <span className="text-[10.5px] px-2 rounded-full bg-green-100 text-green-800">complet</span>}
                </div>
              </button>
              <div className="text-right shrink-0">
                <div className="font-semibold text-sm">{eur(a.prix)}</div>
                {sel[a.code] ? (
                  <input type="number" min={1} max={99} value={sel[a.code]} onChange={e => setSel(s => ({ ...s, [a.code]: Math.max(1, Math.min(99, parseInt(e.target.value) || 1)) }))} className="mt-1 w-14 rounded border border-gray-300 text-center text-sm py-0.5" title="Nombre d'étiquettes" />
                ) : null}
              </div>
            </div>
          )
        })}
      </div>
      {liste.length > affiches && (
        <button onClick={() => setAffiches(n => n + 100)} className="w-full rounded-lg border border-gray-300 bg-white py-2.5 text-sm font-medium">Afficher plus ({liste.length - affiches} restants)</button>
      )}

      {/* barre d'impression (visible dès qu'un article est coché) */}
      {nbSel > 0 && (
        <div className="sticky bg-white rounded-2xl shadow-lg p-3 space-y-2 border border-laiton/30" style={{ bottom: 'calc(4.5rem + env(safe-area-inset-bottom))' }}>
          <div className="flex items-center justify-between gap-2 text-sm">
            <span><b>{nbEtq}</b> étiquette(s) · {format === 'a4' ? `${Math.ceil(nbEtq / 28)} planche(s)` : `${nbEtq} page(s)`}</span>
            <span className="flex gap-3 text-xs">
              <button onClick={() => setApercu(true)} className="underline text-havane">Aperçu</button>
              <button onClick={() => setSel({})} className="underline text-encre/60">Tout décocher</button>
            </span>
          </div>
          {aImprimer().some(a => !estCigare(a) && a.rayon !== 'Enfants') && (
            <div className="flex items-center gap-2 text-xs">
              <span className="text-encre/60">Articles (hors cigares) :</span>
              <div className="flex rounded-lg border border-gray-300 overflow-hidden">
                <button onClick={() => setColore(false)} className={`px-3 py-1.5 ${!colore ? 'bg-havane text-white' : 'bg-white'}`}>Classique</button>
                <button onClick={() => setColore(true)} className={`px-3 py-1.5 ${colore ? 'bg-havane text-white' : 'bg-white'}`}>🎨 Coloré</button>
              </div>
            </div>
          )}
          <div className="flex gap-2">
            <select value={format} onChange={e => setFormat(e.target.value as 'a4' | 'rouleau')} className="rounded-lg border border-gray-300 px-2 py-2 text-sm bg-white">
              <option value="a4">A4 (28/page)</option>
              <option value="rouleau">Rouleau 50×40</option>
            </select>
            <button onClick={telecharger} disabled={pdfEnCours} className="flex-1 bg-laiton text-white rounded-lg px-3 py-2 text-sm font-medium disabled:opacity-50">{pdfEnCours ? 'Création…' : 'Télécharger le PDF'}</button>
          </div>
        </div>
      )}

      {edition && (
        <Fiche
          article={edition} rayons={rayons} estPatron={estPatron} codesExistants={articles}
          onFermer={() => setEdition(null)}
          onEnregistrer={async (a, ancien) => { const e = await enregistrer(a, ancien); if (!e) setEdition(null); return e }}
          onSupprimer={async a => { const e = await supprimer(a); if (!e) setEdition(null); return e }}
        />
      )}
      {scan && (
        <Scanner
          etiquettes
          fermer={() => { setScan(false); setFiltre('selection'); setRecherche(''); setAffiches(60) }}
          onCode={ajouterScan}
          message={message}
          courant={dernierScan ? { produit: articles.find(a => a.code === dernierScan), qte: sel[dernierScan] || 0 } : null}
          onQte={q => dernierScan && definirNb(dernierScan, q)}
          resume={{ articles: nbEtq, total: 0 }}
          chercher={t => chercherProduits(articles, t, 4)}
        />
      )}
      {completer && (
        <CompleterCave
          articles={articles.filter(estCigare)}
          onFermer={() => setCompleter(false)}
          onFini={async () => { setCompleter(false); await charger() }}
          modifiePar={profile?.id ?? null}
        />
      )}
      {apercu && (
        <Modale onFermer={() => setApercu(false)} titre={`Aperçu (${nbEtq} étiquette${nbEtq > 1 ? 's' : ''})`}>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            {aImprimer().slice(0, 90).map((a, i) => <div key={i} className="shadow" dangerouslySetInnerHTML={{ __html: etiquetteSVG(a) }} />)}
          </div>
          {nbEtq > 90 && <p className="text-xs text-encre/50 mt-2">… et {nbEtq - 90} autres dans le PDF.</p>}
        </Modale>
      )}
    </div>
  )
}

function Modale({ titre, onFermer, children }: { titre: string; onFermer: () => void; children: React.ReactNode }) {
  return (
    <div className="fixed inset-0 z-50 bg-black/45 flex items-end sm:items-center justify-center" onClick={onFermer}>
      <div className="bg-creme w-full max-w-2xl max-h-[94vh] overflow-auto rounded-t-2xl sm:rounded-2xl p-4" onClick={e => e.stopPropagation()} style={{ paddingBottom: 'max(1rem, env(safe-area-inset-bottom))' }}>
        <div className="flex items-center justify-between mb-3">
          <h2 className="font-semibold text-havane">{titre}</h2>
          <button onClick={onFermer} className="text-sm underline text-encre/70">Fermer</button>
        </div>
        {children}
      </div>
    </div>
  )
}

function Fiche({ article, rayons, estPatron, codesExistants, onFermer, onEnregistrer, onSupprimer }: {
  article: Article; rayons: string[]; estPatron: boolean; codesExistants: Article[]
  onFermer: () => void; onEnregistrer: (a: Article, ancienCode: string | null) => Promise<string | null>; onSupprimer: (a: Article) => Promise<string | null>
}) {
  const [a, setA] = useState<Article>({ ...article, infos: [...(article.infos || []), '', '', ''].slice(0, 3) })
  const [compo, setCompo] = useState<string[]>(article.compo ? [...article.compo] : ['', '', ''])
  const [prixTxt, setPrixTxt] = useState(article.prix ? String(article.prix).replace('.', ',') : '')
  const [msg, setMsg] = useState<string | null>(null)
  const [envoi, setEnvoi] = useState(false)
  const [confirmeSuppr, setConfirmeSuppr] = useState(false)
  const nouveau = !article.id
  const cig = estCigare(a)
  const set = (k: keyof Article, v: unknown) => setA(x => ({ ...x, [k]: v }))

  const final: Article = {
    ...a,
    code: a.code.replace(/\D/g, ''),
    prix: parseFloat(prixTxt.replace(',', '.')) || 0,
    compo: cig && (compo[0] || compo[1] || compo[2].trim()) ? [compo[0] || '', compo[1] || '', compo[2].trim()] : null,
    infos: cig ? null : (a.infos || []).map(x => x.trim()).filter(Boolean),
    force_source: a.force !== article.force ? (a.force ? (a.force_source && a.force_source !== article.force_source ? a.force_source : 'perso') : null) : article.force_source,
    num: a.num?.trim() || null, marque: a.marque?.trim() || null, modele: a.modele?.trim() || null,
    origine: cig ? a.origine || null : null, temps: cig ? a.temps || null : null, force: cig ? a.force || null : null,
  }
  const codeErr = !final.code ? 'Obligatoire' : codeOk(final.code) ? '' : (final.code.length === 12 || final.code.length === 13 ? 'Chiffre de contrôle faux : vérifie le code' : 'Il faut 12 ou 13 chiffres')

  const [caveMsg, setCaveMsg] = useState<string | null>(null)
  async function remplirDepuisCave() {
    if (codeErr) return setCaveMsg('Tape d\'abord un code-barres valide.')
    setCaveMsg('Recherche…')
    try {
      const cave = await lireCave([final.code])
      if (!cave.size) return setCaveMsg('Ce code-barres n\'est pas relié à une fiche de l\'appli cigares.')
      const vides = propositions([final], cave).filter(p => p.actuel === null)
      if (!vides.length) return setCaveMsg('Rien à ajouter : les cases remplissables sont déjà remplies.')
      const n = appliquer(final, vides)
      setA(x => ({ ...x, origine: n.origine, force: n.force, force_source: n.force_source, temps: n.temps }))
      if (n.compo) setCompo([n.compo[0] || '', n.compo[1] || '', n.compo[2] || ''])
      setCaveMsg('Rempli : ' + vides.map(p => NOMS_CHAMPS[p.champ].toLowerCase()).join(', ') + '. Vérifie puis enregistre.')
    } catch (e) { setCaveMsg((e as Error).message) }
  }

  async function valider() {
    if (codeErr) return setMsg('Le code-barres n\'est pas valide.')
    if (!final.modele && !final.marque) return setMsg('Indique au moins un nom.')
    if (codesExistants.some(x => x.code === final.code && x.id !== final.id)) return setMsg('Ce code-barres existe déjà.')
    setEnvoi(true); setMsg(await onEnregistrer(final, nouveau ? null : article.code)); setEnvoi(false)
  }

  return (
    <Modale titre={nouveau ? 'Nouvel article' : 'Modifier l\'étiquette'} onFermer={onFermer}>
      <div className="bg-white rounded-xl p-3 mb-4 flex justify-center">
        <div className="w-full max-w-sm shadow" dangerouslySetInnerHTML={{ __html: etiquetteSVG(final) }} />
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <L t="Rayon" pleine aide={cig ? 'Modèle cigare : origine, force, temps, composition.' : 'Modèle article : marque, nom, prix et 3 lignes d\'info libres.'}>
          <input list="liste-rayons" value={a.rayon} onChange={e => set('rayon', e.target.value)} className={champ} placeholder="ex. Briquets" />
          <datalist id="liste-rayons">{rayons.map(r => <option key={r} value={r} />)}</datalist>
        </L>
        <L t="Code-barres (scanne ou tape)" err={codeErr}><input value={a.code} onChange={e => set('code', e.target.value)} inputMode="numeric" className={champ} /></L>
        <L t="N° / référence (facultatif)"><input value={a.num || ''} onChange={e => set('num', e.target.value)} className={champ} /></L>
        <L t="Marque"><input value={a.marque || ''} onChange={e => set('marque', e.target.value)} className={champ} placeholder={cig ? 'ex. Cohiba' : 'ex. S.T. Dupont'} /></L>
        <L t={cig ? 'Modèle' : 'Nom de l\'article'}><input value={a.modele || ''} onChange={e => set('modele', e.target.value)} className={champ} placeholder={cig ? 'ex. Siglo II' : 'ex. Ligne 2'} /></L>
        <L t="Prix de vente (€)"><input value={prixTxt} onChange={e => setPrixTxt(e.target.value)} inputMode="decimal" className={champ} /></L>
        {cig ? (<>
          <div className="sm:col-span-2">
            <button type="button" onClick={remplirDepuisCave} className="rounded-lg border border-laiton/40 bg-white px-3 py-2 text-sm text-havane">🔗 Remplir les cases vides depuis l'appli cigares</button>
            {caveMsg && <p className="text-xs text-encre/60 mt-1">{caveMsg}</p>}
          </div>
          <L t="Origine (pays de fabrication)"><select value={a.origine || ''} onChange={e => set('origine', e.target.value)} className={champ}>{ORIGINES.map(o => <option key={o} value={o}>{o || '—'}</option>)}</select></L>
          <L t="Force" aide={article.force && article.force_source ? 'Source : ' + (SOURCES[article.force_source] || article.force_source) : undefined}>
            <select value={a.force || 0} onChange={e => setA(x => ({ ...x, force: +e.target.value || null, force_source: 'perso' }))} className={champ}>{FORCES.map((l, i) => <option key={i} value={i}>{l || '— non indiquée'}</option>)}</select>
          </L>
          <L t="Temps de fumage (min, estimation)"><input value={a.temps || ''} onChange={e => set('temps', parseInt(e.target.value) || null)} inputMode="numeric" className={champ} placeholder="ex. 45" /></L>
          <L t="Cape"><select value={compo[0]} onChange={e => setCompo(c => [e.target.value, c[1], c[2]])} className={champ}>{PAYS.map(o => <option key={o} value={o}>{o || '—'}</option>)}</select></L>
          <L t="Sous-cape"><select value={compo[1]} onChange={e => setCompo(c => [c[0], e.target.value, c[2]])} className={champ}>{PAYS.map(o => <option key={o} value={o}>{o || '—'}</option>)}</select></L>
          <L t="Tripe (un ou plusieurs pays)"><input value={compo[2]} onChange={e => setCompo(c => [c[0], c[1], e.target.value])} className={champ} placeholder="ex. Nicaragua, Rép. dom." /></L>
        </>) : (<>
          {[0, 1, 2].map(i => (
            <L key={i} t={`Ligne d'info ${i + 1} (facultatif)`} pleine>
              <input value={(a.infos || [])[i] || ''} onChange={e => setA(x => { const inf = [...(x.infos || ['', '', ''])]; inf[i] = e.target.value; return { ...x, infos: inf } })} className={champ} placeholder={['ex. Couleur : noir mat', 'ex. Recharge gaz', 'ex. Garantie 2 ans'][i]} />
            </L>
          ))}
        </>)}
        {a.a_verifier && (
          <label className="sm:col-span-2 flex items-center gap-2 text-sm"><input type="checkbox" checked onChange={() => set('a_verifier', false)} className="w-5 h-5" /> Code-barres à vérifier en caisse (décoche une fois scanné)</label>
        )}
      </div>
      {msg && <p className="text-sm text-corail mt-3">{msg}</p>}
      <div className="flex flex-wrap gap-2 justify-between mt-4">
        <div>{!nouveau && estPatron && (
          <button onClick={async () => { if (!confirmeSuppr) return setConfirmeSuppr(true); setEnvoi(true); setMsg(await onSupprimer(article)); setEnvoi(false) }} className="rounded-lg border border-corail/40 text-corail px-3 py-2 text-sm">{confirmeSuppr ? 'Confirmer la suppression' : 'Supprimer'}</button>
        )}</div>
        <div className="flex gap-2">
          <button onClick={onFermer} className="rounded-lg border border-gray-300 px-4 py-2 text-sm">Annuler</button>
          <button onClick={valider} disabled={envoi} className="bg-havane text-white rounded-lg px-4 py-2 text-sm font-medium disabled:opacity-50">{envoi ? 'Enregistrement…' : 'Enregistrer'}</button>
        </div>
      </div>
    </Modale>
  )
}

function L({ t, children, err, aide, pleine }: { t: string; children: React.ReactNode; err?: string; aide?: string; pleine?: boolean }) {
  return (
    <div className={pleine ? 'sm:col-span-2' : ''}>
      <label className="block text-xs font-medium mb-1 text-encre/60">{t}</label>
      {children}
      {err ? <p className="text-xs text-corail mt-1">{err}</p> : aide ? <p className="text-xs text-encre/50 mt-1">{aide}</p> : null}
    </div>
  )
}

const affiche = (p: Proposition, v: string | number | null) => v === null || v === '' ? 'vide' : p.champ === 'force' ? FORCES[Number(v)] : p.champ === 'temps' ? `≈ ${v} min` : String(v)

function CompleterCave({ articles, onFermer, onFini, modifiePar }: {
  articles: Article[]; onFermer: () => void; onFini: () => Promise<void>; modifiePar: string | null
}) {
  const [props, setProps] = useState<Proposition[] | null>(null)
  const [coches, setCoches] = useState<Set<string>>(new Set())
  const [erreur, setErreur] = useState<string | null>(null)
  const [envoi, setEnvoi] = useState<string | null>(null)
  const parCode = useMemo(() => new Map(articles.map(a => [a.code, a])), [articles])
  const cle = (p: Proposition) => p.code + '|' + p.champ

  useEffect(() => {
    lireCave(articles.map(a => a.code))
      .then(cave => { const p = propositions(articles, cave); setProps(p); setCoches(new Set(p.filter(x => x.defaut).map(cle))) })
      .catch(e => setErreur((e as Error).message))
  }, [articles])

  const vides = (props || []).filter(p => p.actuel === null)
  const diffs = (props || []).filter(p => p.actuel !== null)
  const basculer = (k: string) => setCoches(s => { const n = new Set(s); if (n.has(k)) n.delete(k); else n.add(k); return n })
  const tout = (liste: Proposition[], oui: boolean) => setCoches(s => { const n = new Set(s); liste.forEach(p => oui ? n.add(cle(p)) : n.delete(cle(p))); return n })

  async function valider() {
    const retenues = (props || []).filter(p => coches.has(cle(p)))
    const parArticle = new Map<string, Proposition[]>()
    retenues.forEach(p => parArticle.set(p.code, [...(parArticle.get(p.code) || []), p]))
    let fait = 0
    for (const [code, choix] of parArticle) {
      const a = parCode.get(code); if (!a?.id) continue
      const n = appliquer(a, choix)
      setEnvoi(`Enregistrement… ${++fait}/${parArticle.size}`)
      const { error } = await supabase.from('etiquettes_articles').update({
        origine: n.origine, force: n.force, force_source: n.force_source, temps: n.temps, compo: n.compo,
        modifie_par: modifiePar, modifie_le: new Date().toISOString(),
      }).eq('id', a.id)
      if (error) { setErreur('Arrêté sur ' + (a.modele || a.code) + ' : ' + error.message); setEnvoi(null); return }
    }
    setEnvoi(null); await onFini()
  }

  const Ligne = ({ p }: { p: Proposition }) => {
    const a = parCode.get(p.code)
    return (
      <label className="flex items-start gap-2 py-2 border-b border-gray-100 text-sm">
        <input type="checkbox" checked={coches.has(cle(p))} onChange={() => basculer(cle(p))} className="w-5 h-5 mt-0.5 accent-havane shrink-0" />
        <span className="min-w-0 flex-1">
          <span className="block truncate">{a?.num ? <b className="text-laiton">N° {a.num} </b> : null}{a?.marque} · {a?.modele}</span>
          <span className="text-encre/70">{NOMS_CHAMPS[p.champ]} : {p.actuel !== null ? <><s className="text-encre/40">{affiche(p, p.actuel)}</s> → </> : null}<b>{affiche(p, p.cave)}</b>{p.habanos ? <span className="text-xs text-encre/50"> (Habanos officiel)</span> : null}</span>
        </span>
      </label>
    )
  }

  return (
    <Modale titre="Compléter depuis l'appli cigares" onFermer={onFermer}>
      {erreur && <p className="text-sm text-corail mb-3">{erreur}</p>}
      {!props && !erreur && <p className="text-sm text-encre/60">Lecture de l'appli cigares…</p>}
      {props && props.length === 0 && <p className="text-sm text-encre/60">Rien à compléter : les étiquettes sont déjà à jour par rapport à l'appli cigares.</p>}
      {props && props.length > 0 && (<>
        <p className="text-sm text-encre/70 mb-3">Le lien se fait par le code-barres. Le n° et le prix ne sont jamais touchés. Rien n'est enregistré avant « Appliquer ».</p>
        {vides.length > 0 && (
          <section className="mb-4">
            <div className="flex items-baseline justify-between">
              <h3 className="font-semibold text-havane">Cases vides à remplir ({vides.length})</h3>
              <button onClick={() => tout(vides, !vides.every(p => coches.has(cle(p))))} className="text-xs underline text-havane">tout cocher / décocher</button>
            </div>
            <div className="bg-white rounded-xl px-3 mt-2">{vides.map(p => <Ligne key={cle(p)} p={p} />)}</div>
          </section>
        )}
        {diffs.length > 0 && (
          <section className="mb-4">
            <div className="flex items-baseline justify-between">
              <h3 className="font-semibold text-havane">Différences ({diffs.length})</h3>
              <button onClick={() => tout(diffs, !diffs.every(p => coches.has(cle(p))))} className="text-xs underline text-havane">tout cocher / décocher</button>
            </div>
            <p className="text-xs text-encre/60 mt-1">L'étiquette garde sa valeur sauf si tu coches. La force des cubains est cochée d'office : l'appli cigares suit le classement officiel Habanos.</p>
            <div className="bg-white rounded-xl px-3 mt-2">{diffs.map(p => <Ligne key={cle(p)} p={p} />)}</div>
          </section>
        )}
        <div className="sticky bottom-0 bg-creme pt-2 flex gap-2 justify-end">
          <button onClick={onFermer} className="rounded-lg border border-gray-300 px-4 py-2 text-sm">Annuler</button>
          <button onClick={valider} disabled={!!envoi || coches.size === 0} className="bg-havane text-white rounded-lg px-4 py-2 text-sm font-medium disabled:opacity-50">{envoi || `Appliquer (${coches.size})`}</button>
        </div>
      </>)}
    </Modale>
  )
}
