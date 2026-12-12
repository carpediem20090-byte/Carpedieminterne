import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useAuth } from '../contexts/AuthContext'
import {
  BUCKET_CARTES,
  dessinerFeuille,
  feuilleJpeg,
  resolution,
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
          .insert({ titre, chemin, largeur: dim.l, hauteur: dim.h, ajoute_par: profile.id, dossier_id })
        if (e2) throw new Error(e2.message)
      } catch (e) {
        setErreur(e instanceof Error ? e.message : 'Envoi impossible')
      }
    }
    setEnvoi(null)
    charger()
  }

  async function nouveauDossier() {
    const nom = prompt('Nom du nouveau dossier (ex. : Fête des mères)')?.trim()
    if (!nom) return
    const icone = prompt('Un emoji pour ce dossier ? (facultatif)', '📁')?.trim() || '📁'
    const { data, error } = await supabase
      .from('cartes_dossiers')
      .insert({ nom: nom.slice(0, 40), icone: icone.slice(0, 8) })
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
    const n = cartes.filter((c) => c.dossier_id === d.id).length
    if (!confirm(n ? `Supprimer le dossier « ${d.nom} » ? Ses ${n} carte(s) seront gardées, rangées dans « Sans dossier ».` : `Supprimer le dossier « ${d.nom} » ?`)) return
    const { error } = await supabase.from('cartes_dossiers').delete().eq('id', d.id)
    if (error) setErreur(error.message)
    setVue(null)
    charger()
  }

  const titreDe = (id: string) => cartes.find((c) => c.id === id)?.titre ?? 'Carte'
  const sansDossier = cartes.filter((c) => !c.dossier_id || !dossiers.some((d) => d.id === c.dossier_id))
  const dossierOuvert = vue && vue !== SANS ? dossiers.find((d) => d.id === vue) ?? null : null
  const affichees = vue === SANS ? sansDossier : dossierOuvert ? cartes.filter((c) => c.dossier_id === dossierOuvert.id) : []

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
          <p className="text-sm text-encre/60">Choisissez un dossier, puis une carte : 2 cartes 10 × 15 sur un A4 cartonné.</p>
        </div>
      ) : (
        <div className="space-y-2">
          <button onClick={() => setVue(null)} className="text-sm text-havane">
            ← Tous les dossiers
          </button>
          <div className="flex items-center justify-between gap-3">
            <h1 className="text-lg font-semibold text-havane truncate">
              {dossierOuvert ? `${dossierOuvert.icone} ${dossierOuvert.nom}` : '📂 Sans dossier'}
            </h1>
            {boutonAjouter}
          </div>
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
            <LigneFile key={j.id} job={j} titre={titreDe(j.carte_id)} onChange={chargerFile} />
          ))}
        </section>
      )}

      {chargement ? (
        <p className="text-sm text-encre/60">Chargement…</p>
      ) : vue === null ? (
        <div className="grid grid-cols-2 gap-3">
          {dossiers.map((d) => {
            const n = cartes.filter((c) => c.dossier_id === d.id).length
            const premiere = cartes.find((c) => c.dossier_id === d.id)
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
            onClick={nouveauDossier}
            className="rounded-xl border-2 border-dashed border-havane/30 p-3 text-sm font-medium text-havane"
          >
            + Nouveau dossier
          </button>
        </div>
      ) : affichees.length === 0 ? (
        <div className="bg-white rounded-2xl shadow-sm p-6 text-center text-sm text-encre/60">
          Aucune carte dans ce dossier. Touchez « + Ajouter » pour envoyer vos images (une image = une carte 10 × 15).
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-3">
          {affichees.map((c) => (
            <button
              key={c.id}
              onClick={() => setOuverte(c)}
              className="bg-white rounded-xl shadow-sm p-2 text-left active:scale-[0.98] transition"
            >
              <div className="aspect-[2/3] rounded-lg overflow-hidden bg-creme">
                {vignettes[c.id] && (
                  <img src={vignettes[c.id]} alt="" loading="lazy" className="w-full h-full object-cover" />
                )}
              </div>
              <p className="mt-1 text-xs font-medium truncate">{c.titre}</p>
            </button>
          ))}
        </div>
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
          {titre} · {job.feuilles} feuille{job.feuilles > 1 ? 's' : ''}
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
  const [message, setMessage] = useState<string | null>(null)
  const [erreur, setErreur] = useState<string | null>(null)
  const [occupe, setOccupe] = useState(false)

  useEffect(() => {
    telechargerCarte(carte.chemin)
      .then(setImg)
      .catch((e) => setErreur(e.message))
  }, [carte.chemin])

  useEffect(() => {
    if (img && apercu.current) dessinerFeuille(apercu.current, img, 2.5)
  }, [img])

  const dpi = carte.largeur && carte.hauteur ? resolution(carte.largeur, carte.hauteur) : null
  const proportions = carte.largeur && carte.hauteur ? Math.max(carte.largeur, carte.hauteur) / Math.min(carte.largeur, carte.hauteur) : 1.5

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
      setMessage(`✅ Envoyé au PC du tabac : ${feuilles} feuille${feuilles > 1 ? 's' : ''} (${feuilles * 2} cartes). Pensez au papier dans le plateau auxiliaire.`)
      onChange()
    }
  }

  async function planB() {
    if (!img) return
    setOccupe(true)
    try {
      const blob = await feuilleJpeg(img)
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
    await supabase.storage.from(BUCKET_CARTES).remove([carte.chemin])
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
            {dossiers.map((d) => (
              <option key={d.id} value={d.id}>
                {d.icone} {d.nom}
              </option>
            ))}
          </select>
        </label>

        <canvas ref={apercu} className="w-full bg-white rounded shadow" />
        {!img && !erreur && <p className="text-sm text-encre/60">Préparation de l’aperçu…</p>}
        {dpi !== null && dpi < 200 && (
          <p className="text-xs text-corail">⚠️ Image un peu petite ({dpi} dpi à l’impression) : risque de léger flou.</p>
        )}
        {Math.abs(proportions - 1.5) > 0.03 && (
          <p className="text-xs text-encre/60">
            L’image n’est pas exactement en 10 × 15 : les bords sont un peu rognés pour remplir la carte.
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
          = {feuilles * 2} cartes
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
      </div>
    </div>
  )
}
