import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useAuth } from '../contexts/AuthContext'
import GenerateurCarte from '../components/GenerateurCarte'
import { documentEnPages } from '../lib/documentCarton'
import { EditeurTexte, exporterCarte, reglagesParDefaut, type ReglagesTexte } from '../components/EditeurTexteCarte'
import { EditeurPub, estPub, exporterPub, pubParDefaut, type ReglagesPub } from '../components/EditeurPubCarte'
import {
  BUCKET_CARTES,
  FORMATS,
  dessinerFeuille,
  enFeuilles,
  feuilleJpeg,
  feuillesEnPdf,
  ratioFormat,
  resolution,
  type FormatCarte,
  telechargerCarte,
  type CarteVoeux,
  type DossierCartes,
  type ImpressionCarte,
} from '../lib/cartesVoeux'

const SHARP = 'http://192.168.1.13/submit_print.html'
const SANS = 'sans-dossier'

function chargerDimensions(fichier: File): Promise<{ l: number; h: number }> {
  return new Promise((ok, ko) => {
    const url = URL.createObjectURL(fichier)
    const img = new Image()
    img.onload = () => {
      ok({ l: img.naturalWidth, h: img.naturalHeight })
      URL.revokeObjectURL(url)
    }
    img.onerror = () => {
      URL.revokeObjectURL(url)
      ko(new Error(`« ${fichier.name} » n’est pas une image lisible (JPG ou PNG)`))
    }
    img.src = url
  })
}

function nomFichier(t: string) {
  return t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z0-9]+/g, '-').replace(/^-+|-+$/g, '').toLowerCase() || 'cartes'
}

function telechargerBlob(blob: Blob, nom: string) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = nom
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
}

/** Fabrique le PDF A4 (une page par feuille) d'une liste de cartes, dans l'ordre, et le télécharge. */
async function telechargerPdf(liste: CarteVoeux[], nom: string) {
  const images = new Map<string, HTMLImageElement>()
  for (const c of liste) if (!images.has(c.id)) images.set(c.id, await telechargerCarte(c.chemin))
  const feuilles = enFeuilles(liste.map((c) => ({ valeur: c, format: c.format ?? 'grand' })))
  const jpegs: Blob[] = []
  for (const f of feuilles) jpegs.push(await feuilleJpeg(f.places.map((c) => (c ? images.get(c.id)! : null)), f.format))
  telechargerBlob(await feuillesEnPdf(jpegs), `${nomFichier(nom)}.pdf`)
}

export default function CartesVoeux() {
  const { profile } = useAuth()
  const [cartes, setCartes] = useState<CarteVoeux[]>([])
  const [dossiers, setDossiers] = useState<DossierCartes[]>([])
  const [vignettes, setVignettes] = useState<Record<string, string>>({})
  const [chargement, setChargement] = useState(true)
  const [envoi, setEnvoi] = useState<string | null>(null)
  const [erreur, setErreur] = useState<string | null>(null)
  const [ouverte, setOuverte] = useState<CarteVoeux | null>(null)
  const [file, setFile] = useState<ImpressionCarte[]>([])
  // null = liste des dossiers ; SANS = cartes sans dossier ; sinon id du dossier ouvert
  const [vue, setVue] = useState<string | null>(null)
  // Sélection de plusieurs cartes différentes : id → nombre de cartes à imprimer (ordre d'ajout gardé)
  const [modeSelection, setModeSelection] = useState(false)
  const [selection, setSelection] = useState<{ id: string; n: number }[]>([])
  const [panier, setPanier] = useState(false)
  const [generateur, setGenerateur] = useState(false)
  const [docCarton, setDocCarton] = useState(false)
  // Taille affichée dans un dossier, et taille des cartes ajoutées / créées
  const [taille, setTaille] = useState<FormatCarte>('grand')

  async function charger() {
    const [{ data, error }, { data: ds }] = await Promise.all([
      supabase.from('cartes_voeux').select('*').order('cree_le', { ascending: false }),
      supabase.from('cartes_dossiers').select('*').order('ordre').order('nom'),
    ])
    if (error) setErreur(error.message)
    const liste = (data as CarteVoeux[]) ?? []
    setCartes(liste)
    setDossiers((ds as DossierCartes[]) ?? [])
    setChargement(false)
    if (liste.length) {
      const { data: urls } = await supabase.storage.from(BUCKET_CARTES).createSignedUrls(
        liste.map((c) => c.chemin),
        3600,
      )
      const m: Record<string, string> = {}
      urls?.forEach((u, i) => {
        if (u.signedUrl) m[liste[i].id] = u.signedUrl
      })
      setVignettes(m)
    }
  }

  async function chargerFile() {
    const { data } = await supabase
      .from('cartes_impressions')
      .select('*')
      .in('statut', ['attente', 'en_cours', 'erreur'])
      .order('cree_le', { ascending: true })
    setFile((data as ImpressionCarte[]) ?? [])
  }

  useEffect(() => {
    charger()
    chargerFile()
    const t = setInterval(chargerFile, 5000)
    return () => clearInterval(t)
  }, [])

  async function ajouter(fichiers: FileList | null) {
    if (!fichiers?.length || !profile) return
    setErreur(null)
    const dossier_id = vue && vue !== SANS ? vue : null
    const liste = Array.from(fichiers)
    for (let i = 0; i < liste.length; i++) {
      const f = liste[i]
      setEnvoi(`Envoi de l’image ${i + 1} sur ${liste.length}…`)
      try {
        const dim = await chargerDimensions(f)
        const ext = f.type === 'image/png' ? 'png' : f.type === 'image/webp' ? 'webp' : 'jpg'
        const chemin = `${crypto.randomUUID()}.${ext}`
        const { error: e1 } = await supabase.storage
          .from(BUCKET_CARTES)
          .upload(chemin, f, { contentType: f.type || 'image/jpeg' })
        if (e1) throw new Error(e1.message)
        const titre = f.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim().slice(0, 80) || 'Carte'
        const { error: e2 } = await supabase
          .from('cartes_voeux')
          .insert({ titre, chemin, largeur: dim.l, hauteur: dim.h, ajoute_par: profile.id, dossier_id, format: taille })
        if (e2) throw new Error(e2.message)
      } catch (e) {
        setErreur(e instanceof Error ? e.message : 'Envoi impossible')
      }
    }
    setEnvoi(null)
    charger()
  }

  async function nouveauDossier(parent?: DossierCartes) {
    const nom = prompt(
      parent ? `Nom du sous-dossier dans « ${parent.nom} » (ex. : Enfant, Adulte)` : 'Nom du nouveau dossier (ex. : Fête des mères)',
    )?.trim()
    if (!nom) return
    const icone = prompt('Un emoji pour ce dossier ? (facultatif)', parent ? parent.icone : '📁')?.trim() || '📁'
    const { data, error } = await supabase
      .from('cartes_dossiers')
      .insert({ nom: nom.slice(0, 40), icone: icone.slice(0, 8), parent_id: parent?.id ?? null })
      .select('id')
      .single()
    if (error) setErreur(error.message.includes('duplicate') ? 'Ce dossier existe déjà.' : error.message)
    else {
      await charger()
      if (data) setVue(data.id)
    }
  }

  async function renommerDossier(d: DossierCartes) {
    const nom = prompt('Nouveau nom du dossier', d.nom)?.trim()
    if (!nom || nom === d.nom) return
    const icone = prompt('Emoji du dossier', d.icone)?.trim() || d.icone
    const { error } = await supabase.from('cartes_dossiers').update({ nom: nom.slice(0, 40), icone: icone.slice(0, 8) }).eq('id', d.id)
    if (error) setErreur(error.message)
    charger()
  }

  async function supprimerDossier(d: DossierCartes) {
    const ids = [d.id, ...dossiers.filter((x) => x.parent_id === d.id).map((x) => x.id)]
    const nSous = ids.length - 1
    const n = cartes.filter((c) => c.dossier_id && ids.includes(c.dossier_id)).length
    const details = [
      nSous ? `ses ${nSous} sous-dossier${nSous > 1 ? 's' : ''} aussi` : '',
      n ? `ses ${n} carte(s) seront gardées, rangées dans « Sans dossier »` : '',
    ].filter(Boolean)
    if (!confirm(`Supprimer le dossier « ${d.nom} » ?${details.length ? ' (' + details.join(' ; ') + ')' : ''}`)) return
    const { error } = await supabase.from('cartes_dossiers').delete().eq('id', d.id)
    if (error) setErreur(error.message)
    setVue(d.parent_id ?? null)
    charger()
  }

  const titreDe = (j: ImpressionCarte) =>
    j.document_chemins?.length
      ? `📄 ${j.document_nom ?? 'Document'}`
      : j.cartes?.length
      ? `Sélection de ${j.cartes.length} cartes`
      : cartes.find((c) => c.id === j.carte_id)?.titre ?? 'Carte'

  function basculer(c: CarteVoeux) {
    setSelection((sel) => (sel.some((x) => x.id === c.id) ? sel.filter((x) => x.id !== c.id) : [...sel, { id: c.id, n: 2 }]))
  }
  const totalCartes = selection.reduce((t, x) => t + x.n, 0)
  const totalFeuilles = enFeuilles(
    selection.flatMap((x) => {
      const format = cartes.find((c) => c.id === x.id)?.format ?? 'grand'
      return Array.from({ length: x.n }, () => ({ valeur: x.id, format }))
    }),
  ).length
  const sansDossier = cartes.filter((c) => !c.dossier_id || !dossiers.some((d) => d.id === c.dossier_id))
  const dossierOuvert = vue && vue !== SANS ? dossiers.find((d) => d.id === vue) ?? null : null
  const parentOuvert = dossierOuvert?.parent_id ? dossiers.find((d) => d.id === dossierOuvert.parent_id) ?? null : null
  const sousDossiers = dossierOuvert && !dossierOuvert.parent_id ? dossiers.filter((d) => d.parent_id === dossierOuvert.id) : []
  const racines = dossiers.filter((d) => !d.parent_id)
  /** Le dossier et ses sous-dossiers (pour compter les cartes d'une famille entière). */
  const famille = (d: DossierCartes) => [d.id, ...dossiers.filter((x) => x.parent_id === d.id).map((x) => x.id)]
  const dansDossier = vue === SANS ? sansDossier : dossierOuvert ? cartes.filter((c) => c.dossier_id === dossierOuvert.id) : []
  const affichees = dansDossier.filter((c) => (c.format ?? 'grand') === taille)
  const nbAutreTaille = dansDossier.length - affichees.length

  const boutonAjouter = (
    <label className="shrink-0 text-sm font-medium text-white bg-havane rounded-lg px-3 py-2 cursor-pointer">
      + Ajouter
      <input
        type="file"
        accept="image/jpeg,image/png,image/webp"
        multiple
        className="hidden"
        onChange={(e) => {
          ajouter(e.target.files)
          e.target.value = ''
        }}
      />
    </label>
  )

  return (
    <div className="space-y-5 pb-6">
      {vue === null ? (
        <div>
          <h1 className="text-lg font-semibold text-havane">💌 Cartes</h1>
          <p className="text-sm text-encre/60">
            Choisissez un dossier, puis une carte : grandes cartes 10 × 15 (2 par feuille) ou petites cartes de pub pour les cadeaux (8 par feuille).
          </p>
          <button
            onClick={() => setDocCarton(true)}
            className="mt-3 w-full text-sm font-medium rounded-lg px-3 py-2 border border-havane text-havane bg-white"
          >
            🖨️ Imprimer un document sur carton (PDF, image…)
          </button>
        </div>
      ) : (
        <div className="space-y-2">
          <button onClick={() => setVue(parentOuvert?.id ?? null)} className="text-sm text-havane">
            ← {parentOuvert ? `${parentOuvert.icone} ${parentOuvert.nom}` : 'Tous les dossiers'}
          </button>
          <div className="flex items-center justify-between gap-3">
            <h1 className="text-lg font-semibold text-havane truncate">
              {dossierOuvert
                ? parentOuvert
                  ? `${parentOuvert.nom} › ${dossierOuvert.icone} ${dossierOuvert.nom}`
                  : `${dossierOuvert.icone} ${dossierOuvert.nom}`
                : '📂 Sans dossier'}
            </h1>
            {boutonAjouter}
          </div>
          {dossierOuvert && !dossierOuvert.parent_id && (
            <div className="flex flex-wrap gap-2">
              {sousDossiers.map((d) => {
                const n = cartes.filter((c) => c.dossier_id === d.id).length
                return (
                  <button
                    key={d.id}
                    onClick={() => setVue(d.id)}
                    className="rounded-full bg-white shadow-sm border border-havane/20 px-3 py-1.5 text-sm text-havane"
                  >
                    {d.icone} {d.nom} <span className="text-encre/40">({n})</span>
                  </button>
                )
              })}
              <button
                onClick={() => nouveauDossier(dossierOuvert)}
                className="rounded-full border-2 border-dashed border-havane/30 px-3 py-1 text-sm text-havane"
              >
                + Sous-dossier
              </button>
            </div>
          )}
          <div className="grid grid-cols-2 gap-2">
            {(['grand', 'petit'] as FormatCarte[]).map((f) => (
              <button
                key={f}
                onClick={() => setTaille(f)}
                className={`rounded-lg border px-2 py-1.5 text-sm ${
                  taille === f ? 'bg-havane text-white border-havane' : 'bg-white text-havane border-havane/30'
                }`}
              >
                {f === 'grand' ? 'Grandes cartes 10 × 15' : 'Petites cartes pub (cadeaux)'}
              </button>
            ))}
          </div>
          <button
            onClick={() => setGenerateur(true)}
            className="w-full text-sm font-semibold rounded-lg px-3 py-2 bg-laiton text-white"
          >
            ✨ Créer une carte avec l’IA
          </button>
          <button
            onClick={() => setModeSelection(!modeSelection)}
            className={`text-sm font-medium rounded-lg px-3 py-1.5 border ${
              modeSelection ? 'bg-laiton text-white border-laiton' : 'text-havane border-havane/30 bg-white'
            }`}
          >
            {modeSelection ? '✓ Sélection en cours — toucher les cartes' : '☑️ Sélectionner plusieurs cartes'}
          </button>
          {dossierOuvert && (
            <div className="flex gap-4 text-xs">
              <button onClick={() => renommerDossier(dossierOuvert)} className="text-havane underline">
                Renommer
              </button>
              <button onClick={() => supprimerDossier(dossierOuvert)} className="text-corail underline">
                Supprimer le dossier
              </button>
            </div>
          )}
        </div>
      )}

      {envoi && <p className="text-sm text-havane">{envoi}</p>}
      {erreur && <p className="text-sm text-corail">{erreur}</p>}

      {file.length > 0 && (
        <section className="bg-white rounded-2xl shadow-sm p-3 space-y-2">
          <h2 className="text-sm font-semibold text-havane">File d’impression</h2>
          {file.map((j) => (
            <LigneFile key={j.id} job={j} titre={titreDe(j)} onChange={chargerFile} />
          ))}
        </section>
      )}

      {chargement ? (
        <p className="text-sm text-encre/60">Chargement…</p>
      ) : vue === null ? (
        <div className="grid grid-cols-2 gap-3">
          {racines.map((d) => {
            const ids = famille(d)
            const n = cartes.filter((c) => c.dossier_id && ids.includes(c.dossier_id)).length
            const nSous = ids.length - 1
            const premiere = cartes.find((c) => c.dossier_id && ids.includes(c.dossier_id))
            return (
              <button
                key={d.id}
                onClick={() => setVue(d.id)}
                className="bg-white rounded-xl shadow-sm p-3 text-left flex items-center gap-3 active:scale-[0.98] transition"
              >
                {premiere && vignettes[premiere.id] ? (
                  <img src={vignettes[premiere.id]} alt="" className="w-10 h-14 object-cover rounded" />
                ) : (
                  <span className="w-10 h-14 rounded bg-creme flex items-center justify-center text-2xl">{d.icone}</span>
                )}
                <span className="min-w-0">
                  <span className="block text-sm font-medium truncate">
                    {premiere ? `${d.icone} ` : ''}
                    {d.nom}
                  </span>
                  <span className="block text-xs text-encre/50">
                    {n} carte{n > 1 ? 's' : ''}
                    {nSous > 0 && ` · ${nSous} sous-dossier${nSous > 1 ? 's' : ''}`}
                  </span>
                </span>
              </button>
            )
          })}
          {sansDossier.length > 0 && (
            <button
              onClick={() => setVue(SANS)}
              className="bg-white rounded-xl shadow-sm p-3 text-left flex items-center gap-3"
            >
              <span className="w-10 h-14 rounded bg-creme flex items-center justify-center text-2xl">📂</span>
              <span>
                <span className="block text-sm font-medium">Sans dossier</span>
                <span className="block text-xs text-encre/50">
                  {sansDossier.length} carte{sansDossier.length > 1 ? 's' : ''} à ranger
                </span>
              </span>
            </button>
          )}
          <button
            onClick={() => nouveauDossier()}
            className="rounded-xl border-2 border-dashed border-havane/30 p-3 text-sm font-medium text-havane"
          >
            + Nouveau dossier
          </button>
        </div>
      ) : affichees.length === 0 ? (
        <div className="bg-white rounded-2xl shadow-sm p-6 text-center text-sm text-encre/60">
          {nbAutreTaille > 0
            ? `Aucune ${taille === 'grand' ? 'grande' : 'petite'} carte ici (${nbAutreTaille} en ${taille === 'grand' ? 'petit' : 'grand'} format : changez de taille au-dessus).`
            : `Aucune carte de cette taille dans ce dossier. Touchez « + Ajouter » ou « ✨ Créer » (une image = une carte ${FORMATS[taille].court}).`}
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-3">
          {affichees.map((c) => {
            const choisie = selection.find((x) => x.id === c.id)
            return (
            <button
              key={c.id}
              onClick={() => (modeSelection ? basculer(c) : setOuverte(c))}
              className={`relative bg-white rounded-xl shadow-sm p-2 text-left active:scale-[0.98] transition ${
                choisie ? 'ring-4 ring-laiton' : ''
              }`}
            >
              {choisie && (
                <span className="absolute top-3 right-3 z-10 bg-laiton text-white text-xs font-bold rounded-full px-2 py-1">
                  ✓ {choisie.n}
                </span>
              )}
              <div className={`${c.format === 'petit' ? 'aspect-[10/7]' : 'aspect-[2/3]'} rounded-lg overflow-hidden bg-creme`}>
                {vignettes[c.id] && (
                  <img src={vignettes[c.id]} alt="" loading="lazy" className="w-full h-full object-cover" />
                )}
              </div>
              <p className="mt-1 text-xs font-medium truncate">{c.titre}</p>
            </button>
            )
          })}
        </div>
      )}

      {selection.length > 0 && (
        <div
          className="fixed inset-x-0 z-40 px-4"
          style={{ bottom: 'calc(4.5rem + env(safe-area-inset-bottom))' }}
        >
          <button
            onClick={() => setPanier(true)}
            className="max-w-2xl mx-auto w-full flex items-center justify-between bg-havane text-white rounded-2xl shadow-lg px-4 py-3"
          >
            <span className="text-sm">
              {selection.length} modèle{selection.length > 1 ? 's' : ''} · {totalCartes} cartes · {totalFeuilles} feuille
              {totalFeuilles > 1 ? 's' : ''}
            </span>
            <span className="font-semibold">Imprimer →</span>
          </button>
        </div>
      )}

      {generateur && (
        <GenerateurCarte
          dossier={dossierOuvert}
          nomFamille={parentOuvert ? `${parentOuvert.nom} ${dossierOuvert?.nom ?? ''}` : undefined}
          formatInitial={taille}
          onFermer={() => setGenerateur(false)}
          onAjoute={charger}
        />
      )}

      {docCarton && (
        <ImprimerDocument
          onFermer={() => setDocCarton(false)}
          onEnvoye={() => {
            setDocCarton(false)
            chargerFile()
          }}
        />
      )}

      {panier && (
        <PanierSelection
          selection={selection}
          cartes={cartes}
          vignettes={vignettes}
          setSelection={setSelection}
          onFermer={() => setPanier(false)}
          onImprime={() => {
            setSelection([])
            setModeSelection(false)
            setPanier(false)
            chargerFile()
          }}
        />
      )}

      <p className="text-xs text-encre/50 text-center">
        L’impression part du PC du tabac.{' '}
        <Link to="/poste-impression" className="underline">
          Régler ce PC comme poste d’impression
        </Link>
      </p>

      {ouverte && (
        <FicheCarte
          carte={ouverte}
          dossiers={dossiers}
          onFermer={() => setOuverte(null)}
          onChange={() => {
            charger()
            chargerFile()
          }}
        />
      )}
    </div>
  )
}

/** Un document quelconque (bon cadeau, invitation…) imprimé tel quel sur le carton, par le poste du PC. */
function ImprimerDocument({ onFermer, onEnvoye }: { onFermer: () => void; onEnvoye: () => void }) {
  const { profile } = useAuth()
  const [fichier, setFichier] = useState<File | null>(null)
  const [pages, setPages] = useState<Blob[]>([])
  const [apercu, setApercu] = useState<string | null>(null)
  const [copies, setCopies] = useState(1)
  const [travail, setTravail] = useState<string | null>(null)
  const [erreur, setErreur] = useState<string | null>(null)

  useEffect(() => () => {
    if (apercu) URL.revokeObjectURL(apercu)
  }, [apercu])

  async function choisir(f: File | undefined) {
    if (!f) return
    setErreur(null)
    setFichier(f)
    setPages([])
    setTravail('Préparation du document…')
    try {
      const p = await documentEnPages(f)
      setPages(p)
      setApercu(URL.createObjectURL(p[0]))
    } catch (e) {
      setErreur(e instanceof Error ? e.message : 'Document illisible')
      setFichier(null)
    } finally {
      setTravail(null)
    }
  }

  async function imprimer() {
    if (!profile || !fichier || !pages.length) return
    setErreur(null)
    setTravail('Envoi au PC du tabac…')
    try {
      const base = `documents/${crypto.randomUUID()}`
      const chemins: string[] = []
      for (let i = 0; i < pages.length; i++) {
        const chemin = `${base}-${i + 1}.jpg`
        const { error } = await supabase.storage.from(BUCKET_CARTES).upload(chemin, pages[i], { contentType: 'image/jpeg' })
        if (error) throw new Error(error.message)
        chemins.push(chemin)
      }
      const { error } = await supabase.from('cartes_impressions').insert({
        document_chemins: chemins,
        document_nom: fichier.name.replace(/\.[^.]+$/, '').slice(0, 80),
        feuilles: copies,
        demande_par: profile.id,
      })
      if (error) throw new Error(error.message)
      onEnvoye()
    } catch (e) {
      setErreur(e instanceof Error ? e.message : 'Envoi impossible')
    } finally {
      setTravail(null)
    }
  }

  return (
    <div className="fixed inset-0 z-50 bg-black/50 flex items-end sm:items-center justify-center" onClick={onFermer}>
      <div
        className="bg-creme w-full sm:max-w-md max-h-[92vh] overflow-y-auto rounded-t-2xl sm:rounded-2xl p-4 space-y-3"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <h2 className="font-semibold text-havane text-lg">🖨️ Document sur carton</h2>
          <button onClick={onFermer} className="text-2xl leading-none text-encre/50 px-2" aria-label="Fermer">
            ×
          </button>
        </div>
        <p className="text-xs text-encre/60">
          Un PDF ou une image (bon cadeau, invitation…) imprimé tel quel, en A4, sur le carton du plateau auxiliaire.
        </p>
        <label className="block border-2 border-dashed border-havane/30 rounded-xl p-3 text-sm text-center cursor-pointer bg-white">
          {fichier ? `📄 ${fichier.name}` : 'Toucher pour choisir le fichier (PDF, JPG, PNG)'}
          <input
            type="file"
            accept="application/pdf,image/*"
            className="hidden"
            onChange={(e) => {
              choisir(e.target.files?.[0])
              e.target.value = ''
            }}
          />
        </label>
        {apercu && <img src={apercu} alt="" className="w-full rounded shadow bg-white" />}
        {pages.length > 1 && <p className="text-xs text-encre/60">{pages.length} pages (aperçu de la 1re).</p>}

        {pages.length > 0 && (
          <div className="flex items-center justify-between bg-white rounded-xl p-3">
            <span className="text-sm font-medium">Exemplaires</span>
            <div className="flex items-center gap-3">
              <button onClick={() => setCopies((c) => Math.max(1, c - 1))} className="w-10 h-10 rounded-full bg-creme text-xl font-semibold text-havane">
                −
              </button>
              <span className="w-8 text-center text-lg font-semibold">{copies}</span>
              <button onClick={() => setCopies((c) => Math.min(20, c + 1))} className="w-10 h-10 rounded-full bg-creme text-xl font-semibold text-havane">
                +
              </button>
            </div>
          </div>
        )}

        {travail && <p className="text-sm text-havane">{travail}</p>}
        {erreur && <p className="text-sm text-corail">{erreur}</p>}

        <button
          onClick={imprimer}
          disabled={!pages.length || !!travail}
          className="w-full bg-havane text-white rounded-xl py-3 font-semibold disabled:opacity-50"
        >
          🖨️ Imprimer sur carton
        </button>
        <p className="text-xs text-encre/50 text-center">Pensez à mettre le carton dans le plateau auxiliaire de la Sharp.</p>
      </div>
    </div>
  )
}

function PanierSelection({
  selection,
  cartes,
  vignettes,
  setSelection,
  onFermer,
  onImprime,
}: {
  selection: { id: string; n: number }[]
  cartes: CarteVoeux[]
  vignettes: Record<string, string>
  setSelection: (f: (s: { id: string; n: number }[]) => { id: string; n: number }[]) => void
  onFermer: () => void
  onImprime: () => void
}) {
  const { profile } = useAuth()
  const [erreur, setErreur] = useState<string | null>(null)
  const [occupe, setOccupe] = useState(false)
  const total = selection.reduce((t, x) => t + x.n, 0)
  const liste = selection.flatMap((x) => {
    const c = cartes.find((k) => k.id === x.id)
    return c ? Array.from({ length: x.n }, () => c) : []
  })
  const plan = enFeuilles(liste.map((c) => ({ valeur: c, format: c.format ?? 'grand' })))
  const feuilles = plan.length
  const vides = plan.reduce((t, f) => t + f.places.filter((p) => !p).length, 0)

  async function pdf() {
    setOccupe(true)
    setErreur(null)
    try {
      await telechargerPdf(liste, 'selection-cartes')
    } catch (e) {
      setErreur(e instanceof Error ? e.message : 'PDF impossible')
    } finally {
      setOccupe(false)
    }
  }

  const changer = (id: string, delta: number) =>
    setSelection((sel) => sel.map((x) => (x.id === id ? { ...x, n: Math.max(1, Math.min(50, x.n + delta)) } : x)))
  const retirer = (id: string) => setSelection((sel) => sel.filter((x) => x.id !== id))

  async function imprimer() {
    if (!profile || !total) return
    if (total > 100) {
      setErreur('100 cartes maximum par envoi.')
      return
    }
    setOccupe(true)
    setErreur(null)
    // Cartes du même modèle à la suite : A A A B → feuilles [A A] [A B]
    const liste = selection.flatMap((x) => Array.from({ length: x.n }, () => x.id))
    const { error } = await supabase
      .from('cartes_impressions')
      .insert({ cartes: liste, feuilles, demande_par: profile.id })
    setOccupe(false)
    if (error) setErreur(error.message)
    else onImprime()
  }

  return (
    <div className="fixed inset-0 z-50 bg-black/50 flex items-end sm:items-center justify-center" onClick={onFermer}>
      <div
        className="bg-creme w-full sm:max-w-md max-h-[92vh] overflow-y-auto rounded-t-2xl sm:rounded-2xl p-4 space-y-3"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <h2 className="font-semibold text-havane text-lg">Ma sélection</h2>
          <button onClick={onFermer} className="text-2xl leading-none text-encre/50 px-2" aria-label="Fermer">
            ×
          </button>
        </div>
        <p className="text-xs text-encre/60">Nombre de cartes par modèle. Deux modèles différents peuvent partager une feuille.</p>

        {selection.map((x) => {
          const c = cartes.find((k) => k.id === x.id)
          return (
            <div key={x.id} className="flex items-center gap-3 bg-white rounded-xl p-2">
              {c?.format === 'petit' && <span className="text-[10px] font-semibold text-laiton">7×10</span>}
              {vignettes[x.id] ? (
                <img src={vignettes[x.id]} alt="" className="w-10 h-14 object-cover rounded" />
              ) : (
                <span className="w-10 h-14 rounded bg-creme" />
              )}
              <span className="flex-1 min-w-0 text-sm truncate">{c?.titre ?? 'Carte'}</span>
              <button onClick={() => changer(x.id, -1)} className="w-9 h-9 rounded-full bg-creme text-lg font-semibold text-havane">
                −
              </button>
              <span className="w-6 text-center font-semibold">{x.n}</span>
              <button onClick={() => changer(x.id, 1)} className="w-9 h-9 rounded-full bg-creme text-lg font-semibold text-havane">
                +
              </button>
              <button onClick={() => retirer(x.id)} className="text-corail text-lg px-1" aria-label="Retirer">
                ×
              </button>
            </div>
          )
        })}

        <div className="bg-white rounded-xl p-3 text-sm">
          <b>{total} cartes</b> → <b>{feuilles} feuille{feuilles > 1 ? 's' : ''}</b> A4 cartonnée{feuilles > 1 ? 's' : ''}
          {vides > 0 && (
            <p className="text-xs text-corail mt-1">
              {vides} place{vides > 1 ? 's' : ''} vide{vides > 1 ? 's' : ''} sur la dernière feuille (2 grandes ou 8 petites par feuille).
            </p>
          )}
          {plan.some((f) => f.format === 'grand') && plan.some((f) => f.format === 'petit') && (
            <p className="text-xs text-encre/60 mt-1">Grandes et petites cartes sont imprimées sur des feuilles séparées.</p>
          )}
        </div>

        {erreur && <p className="text-sm text-corail">{erreur}</p>}

        <button
          onClick={imprimer}
          disabled={occupe || !total}
          className="w-full bg-havane text-white rounded-xl py-3 font-semibold disabled:opacity-50"
        >
          🖨️ Imprimer {feuilles} feuille{feuilles > 1 ? 's' : ''}
        </button>
        <button
          onClick={pdf}
          disabled={occupe || !total}
          className="w-full border border-havane text-havane rounded-xl py-2 font-medium disabled:opacity-50"
        >
          📄 Télécharger en PDF
        </button>
        <button onClick={() => setSelection(() => [])} className="w-full text-xs text-corail underline">
          Vider la sélection
        </button>
      </div>
    </div>
  )
}

function LigneFile({ job, titre, onChange }: { job: ImpressionCarte; titre: string; onChange: () => void }) {
  const ancienne = Date.now() - new Date(job.cree_le).getTime() > 90_000
  async function annuler() {
    await supabase.from('cartes_impressions').update({ statut: 'annulee' }).eq('id', job.id)
    onChange()
  }
  async function relancer() {
    await supabase.from('cartes_impressions').update({ statut: 'attente', erreur: null }).eq('id', job.id)
    onChange()
  }
  return (
    <div className="flex items-center gap-2 text-sm">
      <span className="flex-1 min-w-0">
        <span className="block truncate">
          {titre}
          {job.cartes?.length
            ? ''
            : job.document_chemins?.length
              ? ` · ${job.feuilles} exemplaire${job.feuilles > 1 ? 's' : ''}`
              : ` · ${job.feuilles} feuille${job.feuilles > 1 ? 's' : ''}`}
        </span>
        <span className="block text-xs text-encre/60">
          {job.statut === 'attente' && (ancienne ? '⏳ En attente… le PC du tabac est-il allumé ?' : '⏳ En attente du PC')}
          {job.statut === 'en_cours' && '🖨️ Impression en cours'}
          {job.statut === 'erreur' && `⚠️ ${job.erreur ?? 'Erreur'}`}
        </span>
      </span>
      {job.statut === 'erreur' && (
        <button onClick={relancer} className="text-xs text-havane underline">
          Relancer
        </button>
      )}
      {job.statut !== 'en_cours' && (
        <button onClick={annuler} className="text-xs text-corail underline">
          Annuler
        </button>
      )}
    </div>
  )
}

function FicheCarte({
  carte,
  dossiers,
  onFermer,
  onChange,
}: {
  carte: CarteVoeux
  dossiers: DossierCartes[]
  onFermer: () => void
  onChange: () => void
}) {
  const { profile, estPatron } = useAuth()
  const apercu = useRef<HTMLCanvasElement>(null)
  const [img, setImg] = useState<HTMLImageElement | null>(null)
  const [feuilles, setFeuilles] = useState(1)
  const [titre, setTitre] = useState(carte.titre)
  const [dossierId, setDossierId] = useState(carte.dossier_id ?? '')
  const [edition, setEdition] = useState<{ fond: HTMLImageElement; r: ReglagesTexte | ReglagesPub } | null>(null)
  const [fmt, setFmt] = useState<FormatCarte>(carte.format ?? 'grand')
  const [message, setMessage] = useState<string | null>(null)
  const [erreur, setErreur] = useState<string | null>(null)
  const [occupe, setOccupe] = useState(false)

  useEffect(() => {
    telechargerCarte(carte.chemin)
      .then(setImg)
      .catch((e) => setErreur(e.message))
  }, [carte.chemin])

  useEffect(() => {
    if (img && apercu.current) dessinerFeuille(apercu.current, img, 2.5, fmt)
  }, [img, fmt])

  const dpi = carte.largeur && carte.hauteur ? resolution(carte.largeur, carte.hauteur, fmt) : null
  const proportions = carte.largeur && carte.hauteur ? Math.max(carte.largeur, carte.hauteur) / Math.min(carte.largeur, carte.hauteur) : 1 / ratioFormat(fmt)
  const parFeuille = FORMATS[fmt].parFeuille

  async function changerFormat(f: FormatCarte) {
    setFmt(f)
    const { error } = await supabase.from('cartes_voeux').update({ format: f }).eq('id', carte.id)
    if (error) setErreur(error.message)
    onChange()
  }

  async function pdf() {
    setOccupe(true)
    setErreur(null)
    try {
      await telechargerPdf(
        Array.from({ length: feuilles * parFeuille }, () => ({ ...carte, format: fmt })),
        `${titre}-${feuilles}-feuille${feuilles > 1 ? 's' : ''}`,
      )
    } catch (e) {
      setErreur(e instanceof Error ? e.message : 'PDF impossible')
    } finally {
      setOccupe(false)
    }
  }

  async function imprimer() {
    if (!profile) return
    setOccupe(true)
    setErreur(null)
    const { error } = await supabase
      .from('cartes_impressions')
      .insert({ carte_id: carte.id, feuilles, demande_par: profile.id })
    setOccupe(false)
    if (error) setErreur(error.message)
    else {
      setMessage(`✅ Envoyé au PC du tabac : ${feuilles} feuille${feuilles > 1 ? 's' : ''} (${feuilles * parFeuille} cartes). Pensez au papier dans le plateau auxiliaire.`)
      onChange()
    }
  }

  async function planB() {
    if (!img) return
    setOccupe(true)
    try {
      const blob = await feuilleJpeg(img, fmt)
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `${titre.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^A-Za-z0-9]+/g, '-').toLowerCase() || 'carte'}-A4.jpg`
      document.body.appendChild(a)
      a.click()
      a.remove()
      setTimeout(() => URL.revokeObjectURL(url), 60_000)
      window.open(SHARP, '_blank', 'noopener')
    } catch (e) {
      setErreur(e instanceof Error ? e.message : 'Préparation impossible')
    } finally {
      setOccupe(false)
    }
  }

  async function renommer() {
    const t = titre.trim()
    if (!t || t === carte.titre) return
    await supabase.from('cartes_voeux').update({ titre: t }).eq('id', carte.id)
    onChange()
  }

  async function ouvrirEdition() {
    setOccupe(true)
    setErreur(null)
    try {
      const fond = carte.fond_chemin ? await telechargerCarte(carte.fond_chemin) : img ?? (await telechargerCarte(carte.chemin))
      const r =
        fmt === 'petit'
          ? estPub(carte.reglages)
            ? carte.reglages
            : pubParDefaut('fetes')
          : carte.reglages && !estPub(carte.reglages)
            ? carte.reglages
            : { ...reglagesParDefaut(''), signature: 'aucune' as const, sigVisible: false }
      setEdition({ fond, r })
    } catch (e) {
      setErreur(e instanceof Error ? e.message : 'Image introuvable')
    } finally {
      setOccupe(false)
    }
  }

  async function enregistrerTexte() {
    if (!edition) return
    setOccupe(true)
    setErreur(null)
    try {
      const { blob, w, h } = estPub(edition.r)
        ? await exporterPub(edition.fond, edition.r)
        : await exporterCarte(edition.fond, edition.r, ratioFormat(fmt))
      const chemin = `${crypto.randomUUID()}.jpg`
      const { error: e1 } = await supabase.storage.from(BUCKET_CARTES).upload(chemin, blob, { contentType: 'image/jpeg' })
      if (e1) throw new Error(e1.message)
      const fond_chemin = carte.fond_chemin ?? carte.chemin // l'image importée devient le fond sans texte
      const { error: e2 } = await supabase
        .from('cartes_voeux')
        .update({ chemin, fond_chemin, reglages: edition.r, largeur: w, hauteur: h })
        .eq('id', carte.id)
      if (e2) throw new Error(e2.message)
      if (carte.fond_chemin && carte.chemin !== carte.fond_chemin) {
        await supabase.storage.from(BUCKET_CARTES).remove([carte.chemin])
      }
      onChange()
      onFermer()
    } catch (e) {
      setErreur(e instanceof Error ? e.message : 'Enregistrement impossible')
    } finally {
      setOccupe(false)
    }
  }

  async function changerDossier(id: string) {
    setDossierId(id)
    const { error } = await supabase.from('cartes_voeux').update({ dossier_id: id || null }).eq('id', carte.id)
    if (error) setErreur(error.message)
    onChange()
  }

  async function supprimer() {
    if (!confirm(`Supprimer la carte « ${carte.titre} » ?`)) return
    const { error } = await supabase.from('cartes_voeux').delete().eq('id', carte.id)
    if (error) {
      setErreur(error.message)
      return
    }
    await supabase.storage
      .from(BUCKET_CARTES)
      .remove([carte.chemin, ...(carte.fond_chemin && carte.fond_chemin !== carte.chemin ? [carte.fond_chemin] : [])])
    onChange()
    onFermer()
  }

  const peutSupprimer = estPatron || carte.ajoute_par === profile?.id

  return (
    <div className="fixed inset-0 z-50 bg-black/50 flex items-end sm:items-center justify-center" onClick={onFermer}>
      <div
        className="bg-creme w-full sm:max-w-md max-h-[92vh] overflow-y-auto rounded-t-2xl sm:rounded-2xl p-4 space-y-4"
        onClick={(e) => e.stopPropagation()}
      >
        {edition ? (
          <>
            <div className="flex items-center justify-between">
              <h2 className="font-semibold text-havane text-lg">✏️ Texte de la carte</h2>
              <button onClick={() => setEdition(null)} className="text-sm text-havane underline">
                Retour
              </button>
            </div>
            {estPub(edition.r) ? (
              <EditeurPub img={edition.fond} reglages={edition.r} onChange={(r) => setEdition({ ...edition, r })} />
            ) : (
              <EditeurTexte
                img={edition.fond}
                reglages={edition.r}
                onChange={(r) => setEdition({ ...edition, r })}
                ratio={ratioFormat(fmt)}
              />
            )}
            {erreur && <p className="text-sm text-corail">{erreur}</p>}
            <button
              onClick={enregistrerTexte}
              disabled={occupe}
              className="w-full bg-laiton text-white rounded-xl py-3 font-semibold disabled:opacity-50"
            >
              {occupe ? 'Enregistrement…' : '💾 Enregistrer le texte'}
            </button>
          </>
        ) : (
        <>
        <div className="flex items-center gap-2">
          <input
            value={titre}
            onChange={(e) => setTitre(e.target.value)}
            onBlur={renommer}
            className="flex-1 bg-transparent font-semibold text-havane text-lg border-b border-transparent focus:border-havane/40 outline-none"
          />
          <button onClick={onFermer} className="text-2xl leading-none text-encre/50 px-2" aria-label="Fermer">
            ×
          </button>
        </div>

        <label className="flex items-center gap-2 text-sm">
          <span className="text-encre/60">Dossier :</span>
          <select
            value={dossierId}
            onChange={(e) => changerDossier(e.target.value)}
            className="flex-1 border rounded-lg px-2 py-1 bg-white"
          >
            <option value="">— Sans dossier —</option>
            {dossiers
              .filter((d) => !d.parent_id)
              .flatMap((d) => [d, ...dossiers.filter((x) => x.parent_id === d.id)])
              .map((d) => (
                <option key={d.id} value={d.id}>
                  {d.parent_id ? `\u00A0\u00A0\u00A0↳ ${d.icone} ${d.nom}` : `${d.icone} ${d.nom}`}
                </option>
              ))}
          </select>
        </label>

        <div className="grid grid-cols-2 gap-2">
          {(['grand', 'petit'] as FormatCarte[]).map((f) => (
            <button
              key={f}
              onClick={() => f !== fmt && changerFormat(f)}
              className={`rounded-lg border px-2 py-1.5 text-xs ${
                fmt === f ? 'bg-havane text-white border-havane' : 'bg-white text-havane border-havane/30'
              }`}
            >
              {f === 'grand' ? 'Grande 10 × 15 (2 / feuille)' : 'Petite pub 7 × 10 (8 / feuille)'}
            </button>
          ))}
        </div>

        <canvas ref={apercu} className="w-full bg-white rounded shadow" />
        {!img && !erreur && <p className="text-sm text-encre/60">Préparation de l’aperçu…</p>}
        {dpi !== null && dpi < 200 && (
          <p className="text-xs text-corail">⚠️ Image un peu petite ({dpi} dpi à l’impression) : risque de léger flou.</p>
        )}
        {Math.abs(proportions - 1 / ratioFormat(fmt)) > 0.04 && (
          <p className="text-xs text-encre/60">
            L’image n’est pas exactement aux proportions {FORMATS[fmt].court} : les bords sont un peu rognés pour remplir la carte.
          </p>
        )}

        <div className="flex items-center justify-between bg-white rounded-xl p-3">
          <span className="text-sm font-medium">Nombre de feuilles</span>
          <div className="flex items-center gap-3">
            <button
              onClick={() => setFeuilles((f) => Math.max(1, f - 1))}
              className="w-10 h-10 rounded-full bg-creme text-xl font-semibold text-havane"
            >
              −
            </button>
            <span className="w-8 text-center text-lg font-semibold">{feuilles}</span>
            <button
              onClick={() => setFeuilles((f) => Math.min(50, f + 1))}
              className="w-10 h-10 rounded-full bg-creme text-xl font-semibold text-havane"
            >
              +
            </button>
          </div>
        </div>
        <p className="text-xs text-encre/60 -mt-2 text-right">
          = {feuilles * parFeuille} cartes
        </p>

        {message && <p className="text-sm text-havane">{message}</p>}
        {erreur && <p className="text-sm text-corail">{erreur}</p>}

        <button
          onClick={imprimer}
          disabled={occupe}
          className="w-full bg-havane text-white rounded-xl py-3 font-semibold disabled:opacity-50"
        >
          🖨️ Imprimer
        </button>

        <button
          onClick={pdf}
          disabled={occupe}
          className="w-full border border-havane text-havane rounded-xl py-2 font-medium disabled:opacity-50"
        >
          📄 Télécharger en PDF ({feuilles} feuille{feuilles > 1 ? 's' : ''})
        </button>

        <button
          onClick={ouvrirEdition}
          disabled={occupe}
          className="w-full border border-havane text-havane rounded-xl py-2 font-medium disabled:opacity-50"
        >
          ✏️ {carte.reglages ? 'Modifier le texte' : 'Ajouter / modifier un texte'}
        </button>

        <details className="text-sm">
          <summary className="text-havane cursor-pointer">PC éteint ? Imprimer depuis ce téléphone</summary>
          <p className="mt-2 text-xs text-encre/70">
            Enregistre la feuille A4 sur le téléphone et ouvre la page de la Sharp (Wi-Fi du tabac). Là : décocher
            « Ajust. à page », cocher « Fichier temp. », Parcourir → l’image, Imprimer. Puis sur l’écran de la Sharp :
            Archivage de documents → Dossier de fichiers temporaires → Papier → Plateau aux. → Imprimer.
          </p>
          <button
            onClick={planB}
            disabled={!img || occupe}
            className="mt-2 w-full border border-havane text-havane rounded-xl py-2 font-medium disabled:opacity-50"
          >
            Enregistrer la feuille + ouvrir la Sharp
          </button>
        </details>

        {peutSupprimer && (
          <button onClick={supprimer} className="w-full text-xs text-corail underline">
            Supprimer cette carte
          </button>
        )}
        </>
        )}
      </div>
    </div>
  )
}
