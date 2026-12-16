import { useEffect, useMemo, useState } from 'react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../contexts/AuthContext'
import { eur } from './PanierCave'
import { lireTableau, nombre } from '../lib/tableur'
import { lireValo, lireListing, fusionner, analyser, type LigneInv, type Suivi, type Totaux, type LigneEcart } from '../lib/inventaire'

// Inventaire par famille (décembre) : on dépose la valo d'avant et le listing d'inventaire de la caisse,
// l'appli sort les écarts à vérifier (grosses pertes, livraisons pas saisies, inversions 0.9/1.7…),
// les produits pas comptés, et contrôle les totaux avec la valo d'après.
// Les références à zéro vont dans une liste commune « à supprimer de la caisse » (ou bloquées Logista).

type Inv = {
  id: string; famille: string; date_inventaire: string; lignes: LigneInv[]; suivi: Suivi; notes: string | null
  avant_articles: number | null; avant_refs: number | null; avant_pv: number | null; avant_pa: number | null
  apres_articles: number | null; apres_refs: number | null; apres_pv: number | null; apres_pa: number | null
  cree_le: string; profiles?: { full_name: string } | null
}
type Morte = { code: string; designation: string | null; famille: string | null; statut: 'a_trier' | 'a_supprimer' | 'supprimee' | 'bloquee_logista' | 'a_garder' }

const champ = 'w-full rounded-lg border border-gray-300 px-3 py-2 focus:outline-none focus:ring-2 focus:ring-havane'
const signe = (n: number) => (n > 0 ? '+' : '') + n
const eurS = (n: number) => (n > 0 ? '+' : n < 0 ? '−' : '') + eur(Math.abs(n))
const egal = (a: number | null, b: number | null) => a !== null && b !== null && Math.abs(a - b) < 0.015

export default function Inventaire() {
  const [onglet, setOnglet] = useState<'liste' | 'mortes'>('liste')
  const [invs, setInvs] = useState<Inv[]>([])
  const [ouvert, setOuvert] = useState<string | null>(null)
  const [nouveau, setNouveau] = useState(false)
  const [chargement, setChargement] = useState(true)
  const [erreur, setErreur] = useState<string | null>(null)

  async function charger() {
    const { data, error } = await supabase.from('inventaires').select('*, profiles(full_name)').order('date_inventaire', { ascending: false }).order('cree_le', { ascending: false })
    if (error) setErreur(error.message); else setInvs((data as Inv[]) ?? [])
    setChargement(false)
  }
  useEffect(() => { charger() }, [])

  const courant = invs.find(i => i.id === ouvert)
  if (courant) return <Detail inv={courant} retour={() => setOuvert(null)} maj={i => setInvs(l => l.map(x => x.id === i.id ? i : x))} supprime={() => { setOuvert(null); charger() }} />

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-lg font-semibold text-havane">📊 Inventaire</h1>
        <p className="text-sm text-encre/60">Par famille : valo d'avant + listing → écarts à vérifier et contrôle des totaux</p>
      </div>
      {erreur && <p className="rounded-lg bg-corail/10 text-corail text-sm p-3">{erreur}</p>}
      <div className="flex rounded-xl bg-white shadow-sm p-1 text-sm font-medium">
        {([['liste', '📋 Familles'], ['mortes', '🗑️ Réfs à supprimer']] as const).map(([k, t]) => (
          <button key={k} onClick={() => setOnglet(k)} className={`flex-1 rounded-lg py-2 ${onglet === k ? 'bg-havane text-white' : 'text-havane'}`}>{t}</button>
        ))}
      </div>

      {onglet === 'liste' && (
        <>
          <button onClick={() => setNouveau(true)} className="w-full rounded-xl bg-havane text-white py-3.5 font-semibold">➕ Nouvel inventaire de famille</button>
          {chargement && <p className="text-center text-encre/50 py-6 text-sm">Chargement…</p>}
          {!chargement && !invs.length && <p className="text-center text-encre/50 py-6 text-sm">Aucun inventaire pour l'instant.</p>}
          {invs.map(i => <CarteInv key={i.id} inv={i} ouvrir={() => setOuvert(i.id)} />)}
          <Recap invs={invs} />
        </>
      )}
      {onglet === 'mortes' && <Mortes />}
      {nouveau && <Nouveau fermer={() => setNouveau(false)} cree={async id => { setNouveau(false); await charger(); setOuvert(id) }} />}
    </div>
  )
}

function apresSaisi(i: Inv): Totaux { return { articles: i.apres_articles, refs: i.apres_refs, pv: i.apres_pv, pa: i.apres_pa } }
function avantLu(i: Inv): Totaux { return { articles: i.avant_articles, refs: i.avant_refs, pv: i.avant_pv, pa: i.avant_pa } }

function aVerifier(i: Inv, a: ReturnType<typeof analyser>) {
  return a.ecarts.filter(e => e.alertes.length && !i.suivi[e.code]?.etat).length + a.pasComptes.filter(l => !i.suivi[l.code]?.etat).length
}

function CarteInv({ inv, ouvrir }: { inv: Inv; ouvrir: () => void }) {
  const a = useMemo(() => analyser(inv.lignes, inv.suivi, avantLu(inv)), [inv])
  const net = a.totaux.val_plus + a.totaux.val_moins
  const reste = aVerifier(inv, a)
  const s = apresSaisi(inv)
  const ok = a.paGlobal
    ? egal(s.articles, a.attendu.articles) && egal(s.refs, a.attendu.refs)
    : s.pv !== null && egal(s.pv, a.attendu.pv) && egal(s.pa, a.attendu.pa)
  return (
    <button onClick={ouvrir} className="w-full text-left bg-white rounded-xl shadow-sm p-4 space-y-1">
      <div className="flex justify-between gap-2">
        <span className="font-semibold text-havane">{inv.famille}</span>
        <span className="text-xs text-encre/50">{new Date(inv.date_inventaire).toLocaleDateString('fr-FR')}</span>
      </div>
      <div className="text-sm">
        {a.ecarts.length} écart{a.ecarts.length > 1 ? 's' : ''} · net <b className={net < 0 ? 'text-corail' : 'text-green-700'}>{eurS(net)}</b> (prix de vente)
      </div>
      <div className="flex flex-wrap gap-1.5 text-xs pt-1">
        {reste > 0 ? <span className="rounded-full bg-corail/10 text-corail px-2 py-0.5">{reste} à vérifier</span> : <span className="rounded-full bg-green-50 text-green-700 px-2 py-0.5">✓ tout vérifié</span>}
        {s.pv !== null && (ok ? <span className="rounded-full bg-green-50 text-green-700 px-2 py-0.5">✓ totaux justes</span> : <span className="rounded-full bg-amber-50 text-amber-700 px-2 py-0.5">totaux à revoir</span>)}
        {a.mortes.length > 0 && <span className="rounded-full bg-gray-100 text-encre/60 px-2 py-0.5">{a.mortes.length} réfs à zéro</span>}
      </div>
    </button>
  )
}

function Recap({ invs }: { invs: Inv[] }) {
  if (!invs.length) return null
  let plus = 0, moins = 0
  for (const i of invs) { const a = analyser(i.lignes, i.suivi, avantLu(i)); plus += a.totaux.val_plus; moins += a.totaux.val_moins }
  return (
    <div className="rounded-xl bg-laiton/10 p-3 text-sm space-y-2">
      <div><b>Toutes familles ({invs.length})</b> : surplus {eurS(plus)} · manquants {eurS(moins)} · net <b>{eurS(plus + moins)}</b> (prix de vente)</div>
      <button onClick={() => exporterEcarts(invs)} className="w-full rounded-lg border border-havane text-havane bg-white py-2 font-medium">📥 Exporter tous les écarts (Excel)</button>
    </div>
  )
}

// Fichier Excel : un onglet récap par famille + un onglet avec chaque ligne d'écart (pour la comptable)
async function exporterEcarts(invs: Inv[]) {
  const XLSX = await import('xlsx')
  const recap: Record<string, unknown>[] = [], detail: Record<string, unknown>[] = []
  for (const i of [...invs].sort((a, b) => a.famille.localeCompare(b.famille, 'fr'))) {
    const a = analyser(i.lignes, i.suivi, avantLu(i))
    const qPlus = a.totaux.qte_plus, qMoins = a.totaux.qte_moins
    recap.push({
      Famille: i.famille, Date: i.date_inventaire,
      'Articles en plus': qPlus, 'Articles en moins': qMoins, 'Écart net (articles)': qPlus + qMoins,
      'Surplus PV TTC': a.totaux.val_plus, 'Manquants PV TTC': a.totaux.val_moins, 'Net PV TTC': Math.round((a.totaux.val_plus + a.totaux.val_moins) * 100) / 100,
      'Net PA HT (produits avec prix d’achat)': Math.round(a.totaux.pa_ecarts * 100) / 100,
      'Écarts sans prix d’achat (lignes)': a.totaux.ecarts_sans_pa,
      'Hors perte (articles)': a.totaux.hors_qte, 'Hors perte PV TTC': Math.round(a.totaux.hors_val * 100) / 100, 'Hors perte PA HT': Math.round(a.totaux.hors_pa * 100) / 100,
      'Rangés depuis une autre famille (articles)': a.arrivees.reduce((s, l) => s + (l.theorique ?? 0), 0),
      'Sortis vers une autre famille (articles)': a.sortie.articles,
      'Valo avant PV TTC': i.avant_pv, 'Valo avant PA HT': i.avant_pa, 'Valo après PV TTC': i.apres_pv, 'Valo après PA HT': i.apres_pa,
    })
    for (const e of a.ecarts) {
      const s = i.suivi[e.code]
      detail.push({
        Famille: i.famille, Date: i.date_inventaire, Code: e.code, Produit: e.designation,
        Théorique: e.theorique ?? 0, Compté: e.reel, Écart: e.ecart,
        'Prix vente TTC': e.prix_v, 'Valeur PV TTC': e.valeur, 'Prix achat HT': e.pa_ht, 'Valeur PA HT': e.valeur_pa,
        'Vérifié': s?.etat === 'ok' || s?.etat === 'hors' ? 'oui' : '', 'Hors perte': s?.etat === 'hors' ? 'oui' : '', Explication: s?.note || '',
      })
    }
  }
  const wb = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(recap), 'Récap par famille')
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(detail), 'Détail des écarts')
  XLSX.writeFile(wb, `Ecarts_inventaire_${new Date().toISOString().slice(0, 10)}.xlsx`)
}

/* ---------- Création ---------- */
function Nouveau({ fermer, cree }: { fermer: () => void; cree: (id: string) => void }) {
  const { profile } = useAuth()
  const [famille, setFamille] = useState('')
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10))
  const [valo, setValo] = useState<ReturnType<typeof lireValo> | null>(null)
  const [listing, setListing] = useState<ReturnType<typeof lireListing> | null>(null)
  const [msg, setMsg] = useState<{ valo?: string; listing?: string; err?: string }>({})
  const [familles, setFamilles] = useState<string[]>([])
  const [enCours, setEnCours] = useState(false)

  useEffect(() => { (async () => {
    const vus = new Set<string>()
    for (let de = 0; ; de += 1000) {
      const { data } = await supabase.from('catalogue_caisse').select('famille').range(de, de + 999)
      for (const r of data ?? []) if (r.famille) vus.add(r.famille)
      if (!data || data.length < 1000) break
    }
    setFamilles([...vus].sort((a, b) => a.localeCompare(b, 'fr')))
  })() }, [])

  async function lire(f: File, quoi: 'valo' | 'listing') {
    try {
      const tab = await lireTableau(f)
      if (quoi === 'valo') { const v = lireValo(tab); setValo(v); setMsg(m => ({ ...m, valo: `✓ ${v.lignes.size} références, ${[...v.lignes.values()].reduce((s, l) => s + Math.max(0, l.stock), 0)} articles` })) }
      else { const l = lireListing(tab); setListing(l); setMsg(m => ({ ...m, listing: `✓ ${l.size} produits comptés` })) }
    } catch (e) { setMsg(m => ({ ...m, [quoi]: '⚠️ ' + (e instanceof Error ? e.message : String(e)) })); if (quoi === 'valo') setValo(null); else setListing(null) }
  }

  async function enregistrer() {
    if (!profile || !listing || !famille.trim()) return
    setEnCours(true); setMsg(m => ({ ...m, err: undefined }))
    // prix de vente / d'achat manquants : on complète avec la liste produits de la caisse
    const codes = [...new Set([...(valo?.lignes.keys() ?? []), ...listing.keys()])]
    const cat = new Map<string, { designation: string; pv_ttc: number | null; pa_ht: number | null }>()
    for (let i = 0; i < codes.length; i += 300) {
      const { data } = await supabase.from('catalogue_caisse').select('code,designation,pv_ttc,pa_ht').in('code', codes.slice(i, i + 300))
      for (const r of data ?? []) cat.set(r.code, r)
    }
    const lignes = fusionner(valo?.lignes ?? null, listing, c => cat.get(c))
    const t = valo?.totaux
    const { data, error } = await supabase.from('inventaires').insert({
      famille: famille.trim(), date_inventaire: date, lignes, cree_par: profile.id,
      avant_articles: t?.articles ?? null, avant_refs: t?.refs ?? null, avant_pv: t?.pv ?? null, avant_pa: t?.pa ?? null,
    }).select('id').single()
    if (error || !data) { setMsg(m => ({ ...m, err: error?.message || 'Erreur' })); setEnCours(false); return }
    // références à zéro → liste commune (sans écraser un statut déjà choisi)
    const mortes = analyser(lignes, {}, { articles: null, refs: null, pv: null, pa: null }).mortes
    if (mortes.length) await supabase.from('references_mortes').upsert(mortes.map(l => ({ code: l.code, designation: l.designation, famille: famille.trim(), statut: cat.has(l.code) ? 'a_trier' : 'a_supprimer', maj_par: profile.id })), { onConflict: 'code', ignoreDuplicates: true })
    cree(data.id)
  }

  return (
    <div className="fixed inset-0 z-50 bg-black/40 flex items-end sm:items-center justify-center p-3" onClick={() => !enCours && fermer()}>
      <div className="bg-white rounded-2xl p-5 w-full max-w-md space-y-3 max-h-[92vh] overflow-y-auto" onClick={e => e.stopPropagation()}>
        <h2 className="font-semibold text-havane">Nouvel inventaire de famille</h2>
        <div>
          <label className="text-sm font-medium">Famille</label>
          <input list="familles-caisse" value={famille} onChange={e => setFamille(e.target.value)} placeholder="ex. PUFF" className={champ} style={{ fontSize: 16 }} />
          <datalist id="familles-caisse">{familles.map(f => <option key={f} value={f} />)}</datalist>
        </div>
        <div>
          <label className="text-sm font-medium">Date</label>
          <input type="date" value={date} onChange={e => setDate(e.target.value)} className={champ} />
        </div>
        <div className="space-y-1">
          <label className="text-sm font-medium">1. Valo d'avant <span className="font-normal text-encre/50">(sortie juste avant de compter)</span></label>
          <input type="file" accept=".csv,.xlsx,.xls,text/csv" onChange={e => { const f = e.target.files?.[0]; if (f) lire(f, 'valo') }} className="block w-full text-sm" />
          {msg.valo && <p className={`text-xs ${msg.valo.startsWith('⚠️') ? 'text-corail' : 'text-green-700'}`}>{msg.valo}</p>}
        </div>
        <div className="space-y-1">
          <label className="text-sm font-medium">2. Listing d'inventaire <span className="font-normal text-encre/50">(obligatoire)</span></label>
          <input type="file" accept=".csv,.xlsx,.xls,text/csv" onChange={e => { const f = e.target.files?.[0]; if (f) lire(f, 'listing') }} className="block w-full text-sm" />
          {msg.listing && <p className={`text-xs ${msg.listing.startsWith('⚠️') ? 'text-corail' : 'text-green-700'}`}>{msg.listing}</p>}
        </div>
        <p className="text-xs text-encre/50">Fichiers CSV ou Excel exportés depuis le site de la caisse. Sans la valo, l'appli analyse quand même les écarts, mais ne voit pas les produits oubliés ni les références à zéro.</p>
        {msg.err && <p className="text-sm text-corail">⚠️ {msg.err}</p>}
        <div className="flex gap-2">
          <button onClick={fermer} disabled={enCours} className="flex-1 rounded-lg border border-gray-300 py-2.5 text-sm font-medium">Annuler</button>
          <button onClick={enregistrer} disabled={enCours || !listing || !famille.trim()} className="flex-[2] rounded-lg bg-havane text-white py-2.5 text-sm font-semibold disabled:opacity-40">{enCours ? 'Analyse…' : 'Analyser'}</button>
        </div>
      </div>
    </div>
  )
}

/* ---------- Détail d'un inventaire ---------- */
function Detail({ inv, retour, maj, supprime }: { inv: Inv; retour: () => void; maj: (i: Inv) => void; supprime: () => void }) {
  const { profile, estPatron } = useAuth()
  const a = useMemo(() => analyser(inv.lignes, inv.suivi, avantLu(inv)), [inv])
  const [voirTout, setVoirTout] = useState(false)
  const [err, setErr] = useState<string | null>(null)

  async function enregistrer(patch: Partial<Inv>) {
    const nouveau = { ...inv, ...patch }
    maj(nouveau)
    const { error } = await supabase.from('inventaires').update({ ...patch, modifie_le: new Date().toISOString() }).eq('id', inv.id)
    if (error) { setErr(error.message); maj(inv) }
  }
  function marquer(code: string, etat: 'ok' | 'oubli' | 'famille' | 'hors' | null, note?: string) {
    const suivi = { ...inv.suivi }
    if (etat === null && note === undefined) delete suivi[code]
    else suivi[code] = { ...suivi[code], ...(etat !== null ? { etat } : {}), ...(note !== undefined ? { note } : {}), par: profile?.full_name?.split(' ')[0] }
    enregistrer({ suivi })
  }

  const net = a.totaux.val_plus + a.totaux.val_moins
  const estHors = (e: LigneEcart) => inv.suivi[e.code]?.etat === 'hors'
  const alertes = a.ecarts.filter(e => e.alertes.length && !estHors(e))
  const autres = a.ecarts.filter(e => !e.alertes.length && !estHors(e))

  return (
    <div className="space-y-4">
      <button onClick={retour} className="text-sm text-havane underline">← Tous les inventaires</button>
      <div>
        <h1 className="text-lg font-semibold text-havane">{inv.famille}</h1>
        <p className="text-sm text-encre/60">{new Date(inv.date_inventaire).toLocaleDateString('fr-FR')}{inv.profiles?.full_name ? ' · ' + inv.profiles.full_name : ''} · {inv.lignes.filter(l => l.compte).length} produits comptés</p>
      </div>
      {err && <p className="rounded-lg bg-corail/10 text-corail text-sm p-3">⚠️ {err}</p>}

      <div className="grid grid-cols-3 gap-2 text-center">
        <div className="bg-white rounded-xl shadow-sm p-2"><div className="text-xs text-encre/50">Surplus</div><div className="font-semibold text-green-700">{signe(a.totaux.qte_plus)}</div><div className="text-xs">{eurS(a.totaux.val_plus)}</div></div>
        <div className="bg-white rounded-xl shadow-sm p-2"><div className="text-xs text-encre/50">Manquants</div><div className="font-semibold text-corail">{signe(a.totaux.qte_moins)}</div><div className="text-xs">{eurS(a.totaux.val_moins)}</div></div>
        <div className="bg-white rounded-xl shadow-sm p-2"><div className="text-xs text-encre/50">Net</div><div className="font-semibold">{signe(a.totaux.qte_plus + a.totaux.qte_moins)}</div><div className="text-xs font-semibold">{eurS(net)}</div></div>
      </div>
      <p className="text-xs text-encre/50 -mt-2">Écarts au prix de vente TTC.{a.totaux.pa_ecarts ? ` Au prix d'achat (produits qui en ont un) : ${eurS(a.totaux.pa_ecarts)}.` : ''}</p>

      <Controle inv={inv} a={a} enregistrer={enregistrer} />

      <Section titre="⚠️ À vérifier en priorité" n={alertes.length}>
        {alertes.map(e => <LigneEcartCarte key={e.code} e={e} suivi={inv.suivi[e.code]} marquer={marquer} />)}
      </Section>

      {a.pasComptes.length > 0 && (
        <Section titre="❓ En stock mais pas comptés" n={a.pasComptes.length}>
          {a.pasComptes.map(l => {
            const s = inv.suivi[l.code]
            return (
              <div key={l.code} className="p-3 space-y-2">
                <div className="flex justify-between gap-2"><div className="min-w-0"><div className="text-sm font-medium">{l.designation}</div><div className="text-xs text-encre/50">{l.code} · {l.stock_valo} en stock{l.prix_v != null ? ' · ' + eur(l.prix_v) : ''}</div></div></div>
                <div className="flex gap-1.5 text-xs">
                  {([['oubli', 'Oubli : à recompter'], ['famille', 'Changé de famille'], ['ok', 'Normal']] as const).map(([k, t]) => (
                    <button key={k} onClick={() => marquer(l.code, s?.etat === k ? null : k)} className={`flex-1 rounded-lg border py-1.5 ${s?.etat === k ? 'bg-havane text-white border-havane' : 'border-gray-300'}`}>{t}</button>
                  ))}
                </div>
                {s?.par && <div className="text-xs text-encre/40">par {s.par}</div>}
              </div>
            )
          })}
        </Section>
      )}

      {autres.length > 0 && (
        <Section titre="Autres petits écarts" n={autres.length} ferme={!voirTout} basculer={() => setVoirTout(v => !v)}>
          {autres.map(e => <LigneEcartCarte key={e.code} e={e} suivi={inv.suivi[e.code]} marquer={marquer} />)}
        </Section>
      )}

      {a.hors.length > 0 && (
        <Section titre={`🚫 Hors perte · ${signe(a.totaux.hors_qte)} art. · ${eurS(a.totaux.hors_val)}${a.totaux.hors_pa ? ' · PA ' + eurS(a.totaux.hors_pa) : ''}`} n={a.hors.length}>
          {a.hors.map(e => <LigneEcartCarte key={e.code} e={e} suivi={inv.suivi[e.code]} marquer={marquer} />)}
        </Section>
      )}

      {a.mortes.length > 0 && <p className="text-sm text-encre/60 bg-white rounded-xl p-3 shadow-sm">🗑️ {a.mortes.length} références à zéro dans cette famille : elles sont dans l'onglet « Réfs à supprimer ».</p>}

      <Notes inv={inv} enregistrer={enregistrer} />

      {estPatron && (
        <button onClick={async () => { if (!confirm(`Supprimer l'inventaire ${inv.famille} ? (pour le refaire avec d'autres fichiers)`)) return; const { error } = await supabase.from('inventaires').delete().eq('id', inv.id); if (error) setErr(error.message); else supprime() }}
          className="w-full text-xs text-corail underline py-2">Supprimer cet inventaire</button>
      )}
    </div>
  )
}

function Section({ titre, n, children, ferme, basculer }: { titre: string; n: number; children: React.ReactNode; ferme?: boolean; basculer?: () => void }) {
  return (
    <div className="bg-white rounded-xl shadow-sm overflow-hidden">
      <button onClick={basculer} className="w-full flex justify-between px-3 py-2.5 bg-gray-50 text-sm font-semibold text-left">
        <span>{titre}</span><span className="text-encre/50">{n}{basculer ? (ferme ? ' ▾' : ' ▴') : ''}</span>
      </button>
      {!ferme && <div className="divide-y">{n ? children : <p className="p-3 text-sm text-encre/50">Rien.</p>}</div>}
    </div>
  )
}

function LigneEcartCarte({ e, suivi, marquer }: { e: LigneEcart; suivi?: Suivi[string]; marquer: (code: string, etat: 'ok' | 'hors' | null, note?: string) => void }) {
  const [note, setNote] = useState(suivi?.note || '')
  const vu = suivi?.etat === 'ok' || suivi?.etat === 'hors'
  return (
    <div className={`p-3 space-y-1.5 ${vu ? 'opacity-60' : ''}`}>
      <div className="flex justify-between gap-2">
        <div className="min-w-0">
          <div className="text-sm font-medium">{e.designation}</div>
          <div className="text-xs text-encre/50">{e.code} · théorique {e.theorique ?? 0} → compté {e.reel}{e.prix_v != null ? ' · ' + eur(e.prix_v) : ''}</div>
        </div>
        <div className="text-right shrink-0">
          <div className={`font-semibold ${e.ecart < 0 ? 'text-corail' : 'text-green-700'}`}>{signe(e.ecart)}</div>
          {e.valeur !== null && <div className="text-xs">{eurS(e.valeur)}</div>}
        </div>
      </div>
      {e.alertes.map((al, k) => (
        <div key={k} className={`text-xs rounded-md px-2 py-1 ${al.type === 'perte' ? 'bg-corail/10 text-corail' : al.type === 'inversion' ? 'bg-blue-50 text-blue-800' : 'bg-amber-50 text-amber-800'}`}>{al.texte}</div>
      ))}
      <div className="flex gap-2 items-center">
        <input value={note} onChange={ev => setNote(ev.target.value)} onBlur={() => note !== (suivi?.note || '') && marquer(e.code, null, note)} placeholder="Explication (facture, inversion…)" className="flex-1 rounded-md border border-gray-200 px-2 py-1 text-xs" style={{ fontSize: 14 }} />
        <button onClick={() => marquer(e.code, vu ? null : 'ok', note)} className={`rounded-md px-2.5 py-1 text-xs font-medium border ${vu ? 'bg-green-700 text-white border-green-700' : 'border-gray-300'}`}>{vu ? '✓ Vu' : 'Vu'}</button>
        <button onClick={() => marquer(e.code, suivi?.etat === 'hors' ? null : 'hors', note)} className={`rounded-md px-2 py-1 text-xs border ${suivi?.etat === 'hors' ? 'bg-encre text-white border-encre' : 'border-gray-300 text-encre/60'}`} title="Écart réel mais pas une perte d'inventaire">Hors perte</button>
      </div>
      {suivi?.par && <div className="text-xs text-encre/40">vu par {suivi.par}</div>}
    </div>
  )
}

function Controle({ inv, a, enregistrer }: { inv: Inv; a: ReturnType<typeof analyser>; enregistrer: (p: Partial<Inv>) => void }) {
  const [v, setV] = useState({ articles: inv.apres_articles?.toString() ?? '', refs: inv.apres_refs?.toString() ?? '', pv: inv.apres_pv?.toString().replace('.', ',') ?? '', pa: inv.apres_pa?.toString().replace('.', ',') ?? '' })
  const saisi = apresSaisi(inv)
  const lignes: { lib: string; k: keyof Totaux; f: (x: number) => string }[] = [
    { lib: "Nombre d'articles", k: 'articles', f: x => String(x) },
    { lib: 'Nombre de réf.', k: 'refs', f: x => String(x) },
    { lib: 'Total PV TTC (sans prix d’achat)', k: 'pv', f: eur },
    { lib: 'Total PA HT (avec prix d’achat)', k: 'pa', f: eur },
  ]
  const avantOk = a.avantLu.pv === null || (egal(a.avantLu.pv, a.avant.pv) && egal(a.avantLu.pa, a.avant.pa))
  return (
    <div className="bg-white rounded-xl shadow-sm p-3 space-y-2">
      <div className="text-sm font-semibold">🧮 Contrôle avec la valo d'après</div>
      <p className="text-xs text-encre/60">Recopiez les 4 chiffres en haut de la valo sortie après l'inventaire.</p>
      <table className="w-full text-xs">
        <thead><tr className="text-encre/50"><th className="text-left font-normal"></th><th className="font-normal">Attendu</th><th className="font-normal">Valo d'après</th><th></th></tr></thead>
        <tbody>
          {lignes.map(({ lib, k, f }) => {
            const att = a.attendu[k], s = saisi[k]
            return (
              <tr key={k} className="border-t">
                <td className="py-1.5 pr-1">{lib}</td>
                <td className="text-center">{att === null ? '—' : f(att)}</td>
                <td className="text-center"><input inputMode="decimal" value={v[k]} onChange={e => setV({ ...v, [k]: e.target.value })}
                  onBlur={() => { const n = nombre(v[k]); const col = ('apres_' + k) as keyof Inv; if (n !== inv[col]) enregistrer({ [col]: n } as Partial<Inv>) }}
                  className="w-20 rounded border border-gray-200 px-1 py-0.5 text-center" style={{ fontSize: 14 }} /></td>
                <td className="w-5 text-center">{s === null || att === null ? '' : egal(s, att) ? '✅' : '❌'}</td>
              </tr>
            )
          })}
        </tbody>
      </table>
      {lignes.some(({ k }) => saisi[k] !== null && a.attendu[k] !== null && !egal(saisi[k], a.attendu[k])) && (
        <p className="text-xs text-amber-800 bg-amber-50 rounded-md p-2">
          Différence : {lignes.filter(({ k }) => saisi[k] !== null && a.attendu[k] !== null && !egal(saisi[k], a.attendu[k])).map(({ lib, k, f }) => `${lib} ${(saisi[k]! - a.attendu[k]!) > 0 ? '+' : '−'}${f(Math.abs(saisi[k]! - a.attendu[k]!))}`).join(' · ')}.
          {' '}Pistes : un produit changé de famille (à marquer dans « pas comptés »), un prix modifié pendant l'inventaire, une vente entre la valo et le comptage.
        </p>
      )}
      {a.paGlobal && <p className="text-xs text-encre/60 bg-gray-50 rounded-md p-2">Dans cette famille, tous les produits ont un prix d'achat dans la caisse, mais l'appli ne les connaît pas ligne par ligne : le total au prix d'achat est celui de la caisse ({a.avantLu.pa != null ? eur(a.avantLu.pa) : '—'} avant{inv.apres_pa != null ? ', ' + eur(inv.apres_pa) + ' après' : ''}). Le contrôle porte sur le nombre d'articles et de références.</p>}
      {a.arrivees.length > 0 && <p className="text-xs text-encre/60">Rangés dans cette famille pendant l'inventaire (pas des écarts) : {a.arrivees.length} réf., {a.arrivees.reduce((s, l) => s + (l.theorique ?? 0), 0)} articles — {a.arrivees.map(l => l.designation).join(', ')}.</p>}
      {!a.paGlobal && !avantOk && <p className="text-xs text-encre/50">La valo d'avant annonce {eur(a.avantLu.pv!)} / {eur(a.avantLu.pa ?? 0)} mais ses lignes donnent {eur(a.avant.pv!)} / {eur(a.avant.pa!)} : certains prix d'achat ne sont pas connus de l'appli (réimportez la liste produits).</p>}
      {a.sortie.refs > 0 && <p className="text-xs text-encre/60">Sortis vers une autre famille : {a.sorties.map(l => l.designation).join(', ')} ({a.sortie.articles} articles).</p>}
      <p className="text-xs text-encre/60">Valeur totale après inventaire, tout au prix de vente : <b>{eur(a.pvTotalApres)}</b></p>
    </div>
  )
}

function Notes({ inv, enregistrer }: { inv: Inv; enregistrer: (p: Partial<Inv>) => void }) {
  const [t, setT] = useState(inv.notes || '')
  return (
    <div className="bg-white rounded-xl shadow-sm p-3 space-y-1">
      <div className="text-sm font-semibold">📝 Notes</div>
      <textarea value={t} onChange={e => setT(e.target.value)} onBlur={() => t !== (inv.notes || '') && enregistrer({ notes: t || null })} rows={3} placeholder="ex. Pulp Caramel déplacé dans la famille PULP" className={champ + ' text-sm'} />
    </div>
  )
}

/* ---------- Références à supprimer de la caisse ---------- */
const STATUTS: { k: Morte['statut']; t: string; court: string }[] = [
  { k: 'a_trier', t: 'À trier', court: 'À trier (en rupture ?)' },
  { k: 'a_supprimer', t: 'À supprimer', court: 'À faire' },
  { k: 'supprimee', t: 'Supprimée ✓', court: 'Supprimée' },
  { k: 'bloquee_logista', t: 'Bloquée Logista', court: 'Logista' },
  { k: 'a_garder', t: 'À garder', court: 'Garder' },
]
function Mortes() {
  const { profile } = useAuth()
  const [liste, setListe] = useState<Morte[]>([])
  const [filtre, setFiltre] = useState<Morte['statut']>('a_supprimer')
  useEffect(() => { if (liste.length && !liste.some(m => m.statut === 'a_supprimer')) setFiltre('a_trier') }, [liste.length]) // eslint-disable-line react-hooks/exhaustive-deps
  const [ouverte, setOuverte] = useState<string | null>(null)
  useEffect(() => { (async () => {
    const tout: Morte[] = []
    for (let de = 0; ; de += 1000) {
      const { data } = await supabase.from('references_mortes').select('code,designation,famille,statut').order('designation').range(de, de + 999)
      tout.push(...((data as Morte[]) ?? [])); if (!data || data.length < 1000) break
    }
    setListe(tout)
  })() }, [])
  async function changer(codes: string[], statut: Morte['statut']) {
    if (!profile) return
    setListe(l => l.map(m => codes.includes(m.code) ? { ...m, statut } : m))
    await supabase.from('references_mortes').update({ statut, maj_par: profile.id, maj_le: new Date().toISOString() }).in('code', codes)
  }
  const vis = liste.filter(m => m.statut === filtre)
  const parFam = new Map<string, Morte[]>()
  for (const m of vis) parFam.set(m.famille || '—', [...(parFam.get(m.famille || '—') || []), m])
  return (
    <div className="space-y-3">
      <p className="text-sm text-encre/70">Références à zéro trouvées dans les valos. « À supprimer » : absentes de la liste produits de la caisse, donc vieilles références. « À trier » : encore actives, peut-être juste en rupture. Celles que Logista bloque restent marquées « Bloquée Logista » et ne reviennent plus.</p>
      <div className="flex gap-1.5 overflow-x-auto">
        {STATUTS.map(s => (
          <button key={s.k} onClick={() => setFiltre(s.k)} className={`shrink-0 rounded-full px-3 py-1 text-xs border ${filtre === s.k ? 'bg-havane text-white border-havane' : 'border-gray-300 bg-white'}`}>{s.court} ({liste.filter(m => m.statut === s.k).length})</button>
        ))}
      </div>
      {!vis.length && <p className="text-center text-encre/50 py-6 text-sm">Rien ici.</p>}
      {[...parFam.entries()].map(([f, ms]) => (
        <div key={f} className="bg-white rounded-xl shadow-sm overflow-hidden">
          <button onClick={() => setOuverte(ouverte === f ? null : f)} className="w-full flex justify-between px-3 py-3 text-sm text-left">
            <span className="font-medium">{f}</span><span className="text-encre/50">{ms.length} {ouverte === f ? '▴' : '▾'}</span>
          </button>
          {ouverte === f && (
            <div className="border-t">
              <div className="flex gap-1.5 p-2 bg-gray-50 text-xs">
                <span className="self-center text-encre/50 shrink-0">Tout :</span>
                {STATUTS.filter(s => s.k !== filtre).map(s => <button key={s.k} onClick={() => changer(ms.map(m => m.code), s.k)} className="flex-1 rounded-md border border-gray-300 bg-white py-1">{s.t}</button>)}
              </div>
              <div className="divide-y">
                {ms.map(m => (
                  <div key={m.code} className="px-3 py-2 flex items-center gap-2">
                    <div className="flex-1 min-w-0"><div className="text-sm truncate">{m.designation}</div><div className="text-xs text-encre/50">{m.code}</div></div>
                    <select value={m.statut} onChange={e => changer([m.code], e.target.value as Morte['statut'])} className="text-xs rounded-md border border-gray-300 px-1 py-1">
                      {STATUTS.map(s => <option key={s.k} value={s.k}>{s.t}</option>)}
                    </select>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      ))}
    </div>
  )
}
