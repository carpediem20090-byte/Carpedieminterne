import { useEffect, useMemo, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import {
  chercherClients, clientsRecents, codeDepuisQr, ficheClient, modifierClient, motDePasseClient, nomClient, nomFiche,
  type AchatCigare, type ClientCollection, type FicheClient,
} from '../lib/collectionClients'
import { NouveauClient, imprimerCarte, CARTE_PAPIER } from '../components/NouveauClient'
import { ScanQr } from '../components/ChoixClientCollection'
import { eur } from './PanierCave'

// Fichier clients (1er déc. 2026, demande du patron) : retrouver un client SANS lui demander son nom
// (carte scannée, n° client, 4 derniers chiffres du téléphone, ou « vus récemment »), voir ce qu'il achète,
// ce qu'on peut lui proposer, et lui faire un panier. Les fiches vivent dans l'appli cigares (comptes clients) :
// on y accède par le relais sécurisé `collection-relais`, réservé aux comptes de l'équipe.

export default function Clients() {
  const [params, setParams] = useSearchParams()
  const code = params.get('c')
  const ouvrir = (c: string | null) => setParams(c ? { c } : {}, { replace: false })
  return code ? <Fiche code={code} retour={() => ouvrir(null)} /> : <Recherche ouvrir={ouvrir} />
}

/* ---------------------------------------------------------------- recherche */

function Recherche({ ouvrir }: { ouvrir: (code: string) => void }) {
  const [q, setQ] = useState('')
  const [res, setRes] = useState<ClientCollection[] | null>(null)
  const [recents, setRecents] = useState<ClientCollection[] | null>(null)
  const [charge, setCharge] = useState(false)
  const [erreur, setErreur] = useState<string | null>(null)
  const [scan, setScan] = useState(false)
  const [creation, setCreation] = useState(false)

  useEffect(() => { clientsRecents().then(setRecents).catch(e => setErreur(String(e?.message ?? e))) }, [])

  useEffect(() => {
    const t = q.trim()
    if (t.length < 2) { setRes(null); return }
    let annule = false
    const m = window.setTimeout(async () => {
      setCharge(true)
      try { const r = await chercherClients(t); if (!annule) { setRes(r); setErreur(null) } }
      catch (e) { if (!annule) setErreur(e instanceof Error ? e.message : String(e)) }
      finally { if (!annule) setCharge(false) }
    }, 250)
    return () => { annule = true; clearTimeout(m) }
  }, [q])

  async function qrLu(texte: string) {
    setScan(false)
    const c = codeDepuisQr(texte)
    if (!c) { setErreur("Ce QR n'est pas une carte client Carpe Diem."); return }
    ouvrir(c)
  }

  if (scan) return <ScanQr fermer={() => setScan(false)} lu={qrLu} />

  const liste = res ?? recents ?? []
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-2xl font-bold text-havane">👤 Clients</h1>

      </div>

      <div className="grid grid-cols-2 gap-2">
        <button onClick={() => { setErreur(null); setScan(true) }} className="rounded-2xl bg-laiton text-white font-semibold py-4 px-2 text-lg leading-tight">
          📷 Flasher son QR<span className="block text-xs font-normal opacity-90">il a l'appli</span>
        </button>
        <button onClick={() => setCreation(true)} className="rounded-2xl bg-havane text-white font-semibold py-4 px-2 text-lg leading-tight">
          ＋ Créer son compte<span className="block text-xs font-normal opacity-90">pas d'appli, pas de mot de passe</span>
        </button>
      </div>
      <label className="block text-sm font-medium">Déjà client ? Son nom, son code (4 chiffres) ou les 4 derniers chiffres de son téléphone</label>
      <input value={q} onChange={e => setQ(e.target.value)} type="search" autoComplete="off" autoCorrect="off" autoCapitalize="none" spellCheck={false}
        placeholder="ex. Dupont, 1012 ou 2958"
        className="w-full rounded-2xl border-2 border-havane/30 px-4 py-3.5 text-xl text-center focus:outline-none focus:border-havane" />

      {erreur && <p className="text-sm text-corail">{erreur}</p>}
      <div className="flex items-baseline justify-between">
        <h2 className="text-sm font-semibold text-encre/60">{res ? (charge ? 'Recherche…' : `${res.length} résultat${res.length > 1 ? 's' : ''}`) : `Tous nos clients${recents ? ` (${recents.length})` : ''} · derniers venus en premier`}</h2>
      </div>
      {res && !charge && res.length === 0 && (
        <div className="rounded-xl bg-white border p-4 text-sm space-y-2">
          <p>Aucun client trouvé.</p>
          <button onClick={() => setCreation(true)} className="text-havane font-semibold underline">＋ Créer son compte</button>
        </div>
      )}
      {!res && recents === null && <p className="text-sm text-encre/50">Chargement…</p>}
      {!res && recents?.length === 0 && <p className="text-sm text-encre/50">Pas encore de client.</p>}
      <div className="rounded-2xl bg-white border divide-y overflow-hidden">
        {liste.map(c => (
          <button key={c.member_code} onClick={() => ouvrir(c.member_code)} className="w-full text-left px-4 py-3 flex items-center gap-3 active:bg-creme">
            <span className="shrink-0 w-16 text-center rounded-lg bg-havane/10 text-havane font-bold py-1.5">{c.numero ?? '—'}</span>
            <span className="min-w-0 flex-1">
              <span className="block font-medium truncate">{nomClient(c)}</span>
              <span className="block text-xs text-encre/50 truncate">
                {[c.telephone ? '📞 ' + finTel(c.telephone) : null, c.derniere_visite ? 'vu ' + quand(c.derniere_visite) : (res ? null : 'pas encore venu en caisse'), c.nb_visites && c.nb_visites > 1 ? `${c.nb_visites} visites` : null, c.appli ? '📱 appli' : null].filter(Boolean).join(' · ')}
              </span>
            </span>
            <span className="text-encre/30">›</span>
          </button>
        ))}
      </div>

      {creation && <NouveauClient fermer={() => setCreation(false)} cree={c => { setCreation(false); ouvrir(c.member_code) }}
        existant={c => { setCreation(false); ouvrir(c.member_code) }} />}
    </div>
  )
}

/* ---------------------------------------------------------------- fiche */

type CigareCave = { code: string; num: string | null; marque: string | null; modele: string | null; prix: number; origine: string | null; force: number | null }

function Fiche({ code, retour }: { code: string; retour: () => void }) {
  const navigate = useNavigate()
  const [f, setF] = useState<FicheClient | null>(null)
  const [erreur, setErreur] = useState<string | null>(null)
  const [cave, setCave] = useState<CigareCave[]>([])
  const [toutesVisites, setToutesVisites] = useState(false)
  const [edition, setEdition] = useState(false)
  const [mdp, setMdp] = useState<{ saisie: string; fait?: string } | null>(null)

  useEffect(() => {
    setF(null); setErreur(null)
    ficheClient(code).then(setF).catch(e => setErreur(e instanceof Error ? e.message : String(e)))
  }, [code])

  // Les cigares du magasin (fiches étiquettes) : pour les idées à proposer.
  useEffect(() => {
    supabase.from('etiquettes_articles').select('code,num,marque,modele,prix,origine,force').eq('rayon', 'Cigares')
      .then(({ data }) => setCave((data as CigareCave[]) ?? []))
  }, [])

  const gouts = useMemo(() => (f ? analyserGouts(f.achats) : null), [f])
  const idees = useMemo(() => (f && gouts ? proposer(f.achats, gouts, cave) : []), [f, gouts, cave])

  if (erreur) return <div className="space-y-3"><Retour retour={retour} /><p className="text-corail">{erreur}</p></div>
  if (!f) return <div className="space-y-3"><Retour retour={retour} /><p className="text-encre/50">Chargement de la fiche…</p></div>

  const nom = nomFiche(f)
  const total = f.visites.reduce((s, v) => s + v.total, 0)
  const visites = toutesVisites ? f.visites : f.visites.slice(0, 4)

  async function changerMdp() {
    if (!mdp || mdp.saisie.length < 6) return
    try { const ident = await motDePasseClient(f!.member_code, mdp.saisie); setMdp({ saisie: '', fait: `Identifiant : « ${nom} » (ou ${ident}) · mot de passe : ${mdp.saisie}` }) }
    catch (e) { alert(e instanceof Error ? e.message : String(e)) }
  }

  return (
    <div className="space-y-4 pb-6">
      <Retour retour={retour} />

      {/* En-tête : le n° client en très gros, pour le reconnaître sans redemander son nom */}
      <section className="rounded-2xl bg-white border p-4">
        <div className="flex items-start gap-4">
          <div className="shrink-0 rounded-xl bg-havane text-white text-center px-3 py-2">
            <div className="text-[10px] uppercase tracking-widest opacity-70">N°</div>
            <div className="text-3xl font-bold leading-none">{f.numero ?? '—'}</div>
          </div>
          <div className="min-w-0 flex-1">
            <h1 className="text-2xl font-bold text-havane truncate">{nom}</h1>
            <p className="text-sm text-encre/60">
              {f.telephone ? <a href={`tel:${f.telephone}`} className="underline">{f.telephone}</a> : <span className="text-corail">pas de téléphone</span>}
              {' · '}{f.appli ? '📱 a l’appli' : 'sans appli'}
            </p>
            <p className="text-sm mt-1">
              {f.visites.length ? <><b>{f.visites.length}</b> visite{f.visites.length > 1 ? 's' : ''} · <b>{eur(total)}</b> au total</> : 'Aucune visite enregistrée'}
            </p>
          </div>
        </div>
        <div className={`mt-3 grid gap-2 ${CARTE_PAPIER ? 'grid-cols-2' : 'grid-cols-1'}`}>
          <button onClick={() => navigate('/panier', { state: { client: { code: f.member_code, nom, numero: f.numero } } })}
            className="rounded-xl bg-havane text-white font-semibold py-3">🛒 Faire son panier</button>
          {CARTE_PAPIER && <button onClick={() => imprimerCarte({ nom, numero: f.numero, member_code: f.member_code })}
            className="rounded-xl bg-laiton text-white font-semibold py-3">🪪 Sa carte</button>}
        </div>
      </section>

      {gouts && gouts.phrase && (
        <section className="rounded-2xl bg-creme border border-laiton/40 p-4">
          <h2 className="font-semibold text-havane">Ce qu'il aime</h2>
          <p className="mt-1">{gouts.phrase}</p>
        </section>
      )}

      {idees.length > 0 && (
        <section className="rounded-2xl bg-white border p-4">
          <h2 className="font-semibold text-havane">💡 À lui proposer</h2>
          <p className="text-xs text-encre/50">Même pays ou même marque que ce qu'il achète, force proche, jamais acheté.</p>
          <ul className="mt-2 divide-y">
            {idees.map(c => (
              <li key={c.code} className="py-2 flex items-baseline justify-between gap-3">
                <span className="min-w-0 truncate">{c.num ? <b>N° {c.num} </b> : null}{[c.marque, c.modele].filter(Boolean).join(' ')}</span>
                <span className="shrink-0 text-xs text-encre/60">{[c.origine, forceTxt(c.force)].filter(Boolean).join(' · ')} · {eur(c.prix)}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="rounded-2xl bg-white border p-4">
        <h2 className="font-semibold text-havane">Ses visites</h2>
        {f.visites.length === 0 && <p className="text-sm text-encre/50 mt-1">Les ventes faites au nom de ce client (Panier cave) s'afficheront ici.</p>}
        <ul className="mt-1 divide-y">
          {visites.map(v => (
            <li key={v.id} className="py-2.5">
              <div className="flex items-baseline justify-between gap-3">
                <span className="text-sm font-medium capitalize">
                  {new Date(v.at).toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })}
                  <span className="font-normal text-encre/50"> · {new Date(v.at).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}</span>
                </span>
                <span className="shrink-0 font-semibold text-havane">{eur(v.total)}</span>
              </div>
              <p className="text-xs text-encre/60 mt-0.5">{v.lignes.map(l => `${l.qte} × ${l.num ? `N° ${l.num} ` : ''}${l.nom}`).join(' · ')}</p>
            </li>
          ))}
        </ul>
        {f.visites.length > 4 && (
          <button onClick={() => setToutesVisites(!toutesVisites)} className="mt-1 text-sm text-havane underline">
            {toutesVisites ? 'Voir moins' : `Voir les ${f.visites.length} visites`}
          </button>
        )}
      </section>

      {f.achats.length > 0 && (
        <section className="rounded-2xl bg-white border p-4">
          <h2 className="font-semibold text-havane">Ses cigares</h2>
          <ul className="mt-1 divide-y">
            {f.achats.map(a => (
              <li key={a.cigar_id} className="py-2 flex items-baseline justify-between gap-3">
                <span className="min-w-0 truncate">{a.marque} — {a.nom}</span>
                <span className="shrink-0 text-xs text-encre/60">{[a.origine, forceTxt(a.force)].filter(Boolean).join(' · ')} · {a.fois} fois</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {((f.journal?.length ?? 0) > 0 || (f.photos?.length ?? 0) > 0) && (
        <section className="rounded-2xl bg-white border p-4">
          <h2 className="font-semibold text-havane">📝 Son journal de dégustation</h2>
          <p className="text-xs text-encre/50">Ce qu'il note dans l'appli cigares (lui seul le voit, et l'équipe ici).</p>
          {(f.photos?.length ?? 0) > 0 && (
            <div className="mt-2 flex gap-2 overflow-x-auto pb-1">
              {f.photos!.filter(ph => ph.url).map(ph => (
                <a key={ph.path} href={ph.url} target="_blank" rel="noreferrer" className="shrink-0 w-24">
                  <img src={ph.url} alt="" className="h-24 w-24 rounded-lg object-cover" />
                  <span className="block truncate text-[11px] text-encre/60 mt-0.5">{ph.nom}</span>
                </a>
              ))}
            </div>
          )}
          <ul className="mt-1 divide-y">
            {(f.journal ?? []).map(n => (
              <li key={n.id} className="py-2.5">
                <div className="flex items-baseline justify-between gap-3">
                  <span className="min-w-0 truncate text-sm font-medium">{n.num ? `N° ${n.num} · ` : ''}{n.marque} — {n.nom}</span>
                  <span className="shrink-0 font-semibold text-laiton">{n.note}/10</span>
                </div>
                <p className="text-xs text-encre/50">
                  {[new Date(n.le + 'T12:00:00').toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' }), n.moment, n.accords?.length ? 'avec ' + n.accords.join(', ').toLowerCase() : null].filter(Boolean).join(' · ')}
                </p>
                {n.commentaire && <p className="text-sm mt-0.5 whitespace-pre-line">{n.commentaire}</p>}
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* Gestion : modifier, mot de passe */}
      <section className="rounded-2xl bg-white border p-4 space-y-3">
        <div className="flex flex-wrap gap-2">
          <button onClick={() => setEdition(true)} className="rounded-lg border px-3 py-2 text-sm">✏️ Modifier nom / téléphone</button>
          <button onClick={() => setMdp({ saisie: '' })} className="rounded-lg border px-3 py-2 text-sm">🔑 Nouveau mot de passe (appli)</button>
        </div>
        {mdp && !mdp.fait && (
          <div className="flex gap-2">
            <input value={mdp.saisie} onChange={e => setMdp({ saisie: e.target.value })} placeholder="au moins 6 caractères" autoFocus
              className="min-w-0 flex-1 rounded-lg border border-gray-300 px-3 py-2" />
            <button onClick={changerMdp} disabled={mdp.saisie.length < 6} className="rounded-lg bg-havane text-white px-4 font-semibold disabled:opacity-40">OK</button>
          </div>
        )}
        {mdp?.fait && <p className="rounded-lg bg-green-50 text-green-800 p-3 text-sm">✅ C'est fait. {mdp.fait}</p>}
        {f.identifiant && <p className="text-xs text-encre/40">Identifiant de connexion : {f.identifiant} · carte {f.member_code}</p>}
      </section>

      {edition && <ModifierClient fiche={f} fermer={() => setEdition(false)} fait={() => { setEdition(false); ficheClient(code).then(setF) }} />}
    </div>
  )
}

function ModifierClient({ fiche, fermer, fait }: { fiche: FicheClient; fermer: () => void; fait: () => void }) {
  const [prenom, setPrenom] = useState(fiche.prenom ?? '')
  const [nom, setNom] = useState(fiche.nom ?? '')
  const [tel, setTel] = useState(fiche.telephone ?? '')
  const [enCours, setEnCours] = useState(false)
  async function valider() {
    setEnCours(true)
    try { await modifierClient(fiche.member_code, { prenom, nom, telephone: tel }); fait() }
    catch (e) { alert(e instanceof Error ? e.message : String(e)); setEnCours(false) }
  }
  return (
    <div className="fixed inset-0 z-50 bg-black/40 flex items-end sm:items-center justify-center" onClick={fermer}>
      <div className="bg-white w-full sm:max-w-md rounded-t-2xl sm:rounded-2xl p-4 space-y-3" style={{ paddingBottom: 'max(1rem, env(safe-area-inset-bottom))' }} onClick={e => e.stopPropagation()}>
        <h2 className="text-lg font-semibold text-havane">✏️ Modifier</h2>
        <div className="grid grid-cols-2 gap-2">
          <input value={prenom} onChange={e => setPrenom(e.target.value)} placeholder="Prénom" className="rounded-lg border border-gray-300 px-3 py-3" />
          <input value={nom} onChange={e => setNom(e.target.value)} placeholder="Nom" className="rounded-lg border border-gray-300 px-3 py-3" />
        </div>
        <input value={tel} onChange={e => setTel(e.target.value)} placeholder="Téléphone" type="tel" inputMode="tel" className="w-full rounded-lg border border-gray-300 px-3 py-3" />
        <p className="text-xs text-encre/50">Le nom de connexion à l'appli ne change pas.</p>
        <button onClick={valider} disabled={enCours} className="w-full rounded-xl bg-havane text-white font-semibold py-3 disabled:opacity-50">Enregistrer</button>
      </div>
    </div>
  )
}

/* ---------------------------------------------------------------- outils */

function Retour({ retour }: { retour: () => void }) {
  return <button onClick={retour} className="text-sm text-havane underline">‹ Clients</button>
}

const finTel = (t: string) => { const d = t.replace(/\D/g, ''); return d.length > 4 ? '…' + d.slice(-4) : t }

function quand(iso: string) {
  const j = Math.floor((Date.now() - new Date(iso).getTime()) / 86400000)
  if (j <= 0) return "aujourd'hui"
  if (j === 1) return 'hier'
  if (j < 7) return `il y a ${j} jours`
  return 'le ' + new Date(iso).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })
}

const FORCES = ['', 'léger', 'léger à moyen', 'moyen', 'moyen à corsé', 'corsé']
const forceTxt = (f: number | null) => (f ? FORCES[Math.round(f)] : null)

/** « République dominicaine (Tamboril) », « Rép. dom. » → « rd » ; « Nicaragua » → « nicaragua ». */
function pays(o: string | null): string | null {
  if (!o) return null
  const s = o.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
  if (/dom/.test(s)) return 'rd'
  return s.split(/[\s(,/]/)[0] || null
}

type Gouts = { phrase: string; pays: Set<string>; marques: Set<string>; force: number | null }

function analyserGouts(achats: AchatCigare[]): Gouts {
  const compte = <T,>(xs: (T | null)[]) => {
    const m = new Map<T, number>()
    for (const x of xs) if (x != null) m.set(x, (m.get(x) ?? 0) + 1)
    return [...m.entries()].sort((a, b) => b[1] - a[1]).map(e => e[0])
  }
  const pondere = achats.flatMap(a => Array.from({ length: Math.max(1, a.fois) }, () => a))
  const forces = pondere.map(a => a.force).filter((x): x is number => x != null)
  const force = forces.length ? forces.reduce((s, x) => s + x, 0) / forces.length : null
  const origines = compte(pondere.map(a => a.origine))
  const marques = compte(pondere.map(a => a.marque))
  const morceaux = [
    force != null ? `des cigares ${FORCES[Math.round(force)]}s` : null,
    origines[0] ? `de ${origines[0].replace(/\s*\(.*\)/, '')}` : null,
    marques[0] ? `surtout ${marques[0]}` : null,
  ].filter(Boolean)
  return {
    phrase: morceaux.length ? morceaux.join(', ').replace(/^./, c => c.toUpperCase()) + '.' : '',
    pays: new Set(origines.slice(0, 2).map(pays).filter((x): x is string => !!x)),
    marques: new Set(marques.slice(0, 3).map(m => m.toLowerCase())),
    force,
  }
}

function proposer(achats: AchatCigare[], g: Gouts, cave: CigareCave[]): CigareCave[] {
  if (!achats.length) return []
  const dejaCodes = new Set(achats.flatMap(a => a.codes ?? []))
  const marqueDe = (c: CigareCave) => (c.marque ?? '').toLowerCase()
  return cave
    .filter(c => !dejaCodes.has(c.code))
    .filter(c => (pays(c.origine) && g.pays.has(pays(c.origine)!)) || [...g.marques].some(m => marqueDe(c) && (marqueDe(c).includes(m) || m.includes(marqueDe(c)))))
    .filter(c => g.force == null || c.force == null || Math.abs(c.force - g.force) <= 1)
    .sort((a, b) => Number([...g.marques].some(m => marqueDe(b).includes(m))) - Number([...g.marques].some(m => marqueDe(a).includes(m))) || (a.force == null ? 1 : 0) - (b.force == null ? 1 : 0))
    .slice(0, 8)
}
