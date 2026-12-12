import { useEffect, useRef, useState } from 'react'
import {
  chargerImage,
  chargerPolices,
  dessinerFeuille,
  exporterJpeg,
  resolution,
  type Couleur,
  type Disposition,
  type PositionTexte,
  type Reglages,
  type Visuel,
} from '../lib/cartesVoeux'

const CLE_REGLAGES = 'cd_cartes_voeux_reglages'
const CLE_SHARP = 'cd_adresse_sharp'
const SHARP_DEFAUT = '192.168.1.13'
const PX_300DPI = 300 / 25.4

const REGLAGES_DEFAUT: Reglages = {
  disposition: 'debout',
  message: '',
  position: 'aucun',
  couleur: 'blanc',
  signature: false,
  traits: true,
}

function lireReglages(): Reglages {
  try {
    const brut = localStorage.getItem(CLE_REGLAGES)
    if (brut) return { ...REGLAGES_DEFAUT, ...JSON.parse(brut) }
  } catch {
    /* rien */
  }
  return REGLAGES_DEFAUT
}

function lireSharp(): string {
  try {
    return localStorage.getItem(CLE_SHARP) || SHARP_DEFAUT
  } catch {
    return SHARP_DEFAUT
  }
}

export default function CartesVoeux() {
  const [visuels, setVisuels] = useState<(Visuel | null)[]>([null, null])
  const [memeVisuel, setMemeVisuel] = useState(true)
  const [reglages, setReglages] = useState<Reglages>(lireReglages)
  const [nomFichier, setNomFichier] = useState('')
  const [sharp, setSharp] = useState(lireSharp)
  const [modifSharp, setModifSharp] = useState(false)
  const [erreur, setErreur] = useState<string | null>(null)
  const [travail, setTravail] = useState<string | null>(null)
  const [pret, setPret] = useState<{ blob: Blob; url: string; nom: string } | null>(null)
  const apercu = useRef<HTMLCanvasElement>(null)
  const [policesOk, setPolicesOk] = useState(false)

  useEffect(() => {
    chargerPolices().then(() => setPolicesOk(true))
  }, [])

  useEffect(() => {
    try {
      localStorage.setItem(CLE_REGLAGES, JSON.stringify(reglages))
    } catch {
      /* rien */
    }
  }, [reglages])

  const effectifs = memeVisuel ? [visuels[0], visuels[0]] : visuels

  // Aperçu (≈ 3 px par mm) redessiné à chaque changement.
  useEffect(() => {
    if (!apercu.current) return
    dessinerFeuille(apercu.current, effectifs, reglages, 3)
    // Le fichier prêt ne correspond plus à ce qui est affiché.
    setPret((p) => {
      if (p) URL.revokeObjectURL(p.url)
      return null
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visuels, memeVisuel, reglages, policesOk])

  const maj = <K extends keyof Reglages>(k: K, v: Reglages[K]) => setReglages((r) => ({ ...r, [k]: v }))

  async function choisir(i: number, fichier: File | undefined) {
    if (!fichier) return
    setErreur(null)
    try {
      const v = await chargerImage(fichier)
      setVisuels((anc) => {
        const n = [...anc]
        const ancien = n[i]
        if (ancien) URL.revokeObjectURL(ancien.url)
        n[i] = v
        return n
      })
      if (i === 0 && !nomFichier) setNomFichier(v.nom.replace(/\.[^.]+$/, ''))
    } catch (e) {
      setErreur(e instanceof Error ? e.message : 'Image illisible')
    }
  }

  function nomPropre(): string {
    const base = (nomFichier.trim() || 'cartes-voeux')
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .replace(/[^A-Za-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .toLowerCase()
    return `${base || 'cartes-voeux'}.jpg`
  }

  async function preparer() {
    if (!effectifs[0] && !effectifs[1]) {
      setErreur('Choisissez d’abord au moins un visuel.')
      return null
    }
    setErreur(null)
    setTravail('Préparation de la feuille en haute définition…')
    try {
      // Laisse le temps à l'écran d'afficher le message avant le gros calcul.
      await new Promise((r) => setTimeout(r, 30))
      const canvas = document.createElement('canvas')
      dessinerFeuille(canvas, effectifs, reglages, PX_300DPI)
      const blob = await exporterJpeg(canvas)
      canvas.width = canvas.height = 0
      const p = { blob, url: URL.createObjectURL(blob), nom: nomPropre() }
      setPret((anc) => {
        if (anc) URL.revokeObjectURL(anc.url)
        return p
      })
      return p
    } catch (e) {
      setErreur(e instanceof Error ? e.message : 'Préparation impossible')
      return null
    } finally {
      setTravail(null)
    }
  }

  async function telecharger() {
    const p = pret ?? (await preparer())
    if (!p) return
    const a = document.createElement('a')
    a.href = p.url
    a.download = p.nom
    document.body.appendChild(a)
    a.click()
    a.remove()
  }

  async function partager() {
    const p = pret ?? (await preparer())
    if (!p) return
    const fichier = new File([p.blob], p.nom, { type: 'image/jpeg' })
    if (navigator.canShare?.({ files: [fichier] })) {
      try {
        await navigator.share({ files: [fichier], title: p.nom })
      } catch {
        /* partage annulé */
      }
    } else {
      window.open(p.url, '_blank')
    }
  }

  function ouvrirSharp() {
    const adresse = sharp.trim().replace(/^https?:\/\//, '').replace(/\/.*$/, '')
    window.open(`http://${adresse}/submit_print.html`, '_blank', 'noopener')
  }

  function enregistrerSharp(v: string) {
    setSharp(v)
    try {
      localStorage.setItem(CLE_SHARP, v.trim())
    } catch {
      /* rien */
    }
  }

  const avertissements = effectifs
    .filter((v): v is Visuel => !!v)
    .filter((v, i, t) => t.indexOf(v) === i)
    .map((v) => ({ v, dpi: resolution(v.img) }))
    .filter((x) => x.dpi < 200)

  return (
    <div className="space-y-5 pb-6">
      <div>
        <h1 className="text-lg font-semibold text-havane">💌 Cartes de vœux</h1>
        <p className="text-sm text-encre/60">
          2 cartes 10 × 15 cm sur une feuille A4, prêtes à envoyer à la Sharp.
        </p>
      </div>

      {/* 1. Visuels */}
      <section className="bg-white rounded-2xl shadow-sm p-4 space-y-3">
        <h2 className="font-semibold text-havane">1. Les visuels</h2>
        <p className="text-xs text-encre/60">
          Une image faite avec ChatGPT (ou une photo). Elle remplit toute la carte et se tourne toute seule si besoin.
        </p>
        <ChoixVisuel
          titre={memeVisuel ? 'Visuel des 2 cartes' : 'Carte 1'}
          visuel={visuels[0]}
          onChoix={(f) => choisir(0, f)}
        />
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={memeVisuel} onChange={(e) => setMemeVisuel(e.target.checked)} />
          Même visuel sur les 2 cartes
        </label>
        {!memeVisuel && <ChoixVisuel titre="Carte 2" visuel={visuels[1]} onChoix={(f) => choisir(1, f)} />}
        {avertissements.map(({ v, dpi }) => (
          <p key={v.url} className="text-xs text-corail">
            ⚠️ « {v.nom} » est un peu petite ({dpi} points par pouce à l’impression) : elle risque d’être légèrement
            floue.
          </p>
        ))}
      </section>

      {/* 2. Mise en page */}
      <section className="bg-white rounded-2xl shadow-sm p-4 space-y-3">
        <h2 className="font-semibold text-havane">2. La mise en page</h2>
        <div className="grid grid-cols-2 gap-2">
          <Bouton actif={reglages.disposition === 'debout'} onClick={() => maj('disposition', 'debout' as Disposition)}>
            ▯▯ Cartes debout
          </Bouton>
          <Bouton
            actif={reglages.disposition === 'couchees'}
            onClick={() => maj('disposition', 'couchees' as Disposition)}
          >
            ▭ Cartes couchées
          </Bouton>
        </div>

        <div className="space-y-1">
          <span className="text-sm font-medium">Texte sur la carte (facultatif)</span>
          <textarea
            value={reglages.message}
            onChange={(e) => {
              maj('message', e.target.value)
              if (e.target.value.trim() && reglages.position === 'aucun') maj('position', 'bas')
            }}
            rows={2}
            placeholder="Ex. : Meilleurs vœux 2027"
            className="w-full border rounded-lg px-3 py-2"
          />
          <p className="text-xs text-encre/50">Laissez vide si le texte est déjà dans l’image. Retour à la ligne possible.</p>
        </div>

        {reglages.message.trim() && (
          <div className="grid grid-cols-3 gap-2">
            {(['haut', 'bas', 'aucun'] as PositionTexte[]).map((p) => (
              <Bouton key={p} actif={reglages.position === p} onClick={() => maj('position', p)}>
                {p === 'haut' ? 'En haut' : p === 'bas' ? 'En bas' : 'Masquer'}
              </Bouton>
            ))}
          </div>
        )}

        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={reglages.signature} onChange={(e) => maj('signature', e.target.checked)} />
          Signer « by Carpe Diem » en bas de la carte
        </label>

        {(reglages.signature || (reglages.message.trim() && reglages.position !== 'aucun')) && (
          <div className="flex items-center gap-2 text-sm">
            <span>Couleur du texte :</span>
            {(
              [
                ['blanc', 'Blanc', 'bg-white border'],
                ['dore', 'Doré', 'bg-[#D9B45A]'],
                ['encre', 'Noir', 'bg-encre'],
              ] as [Couleur, string, string][]
            ).map(([c, nom, classe]) => (
              <button
                key={c}
                onClick={() => maj('couleur', c)}
                title={nom}
                aria-label={nom}
                className={`w-9 h-9 rounded-full ${classe} ${reglages.couleur === c ? 'ring-2 ring-offset-2 ring-havane' : ''}`}
              />
            ))}
          </div>
        )}

        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={reglages.traits} onChange={(e) => maj('traits', e.target.checked)} />
          Traits de coupe dans les marges
        </label>
      </section>

      {/* Aperçu */}
      <section className="space-y-2">
        <h2 className="font-semibold text-havane">Aperçu de la feuille A4</h2>
        <canvas ref={apercu} className="w-full max-w-sm mx-auto block bg-white shadow rounded" />
      </section>

      {/* 3. Envoi */}
      <section className="bg-white rounded-2xl shadow-sm p-4 space-y-3">
        <h2 className="font-semibold text-havane">3. Envoyer à la Sharp</h2>
        <div className="space-y-1">
          <span className="text-sm font-medium">Nom du fichier (pour le retrouver dans la Sharp)</span>
          <input
            value={nomFichier}
            onChange={(e) => setNomFichier(e.target.value)}
            placeholder="ex. sapin-dore"
            className="w-full border rounded-lg px-3 py-2"
          />
        </div>

        {erreur && <p className="text-sm text-corail">{erreur}</p>}
        {travail && <p className="text-sm text-havane">{travail}</p>}

        <button
          onClick={telecharger}
          disabled={!!travail}
          className="w-full bg-havane text-white rounded-xl py-3 font-semibold disabled:opacity-50"
        >
          ① 💾 Enregistrer l’image sur le téléphone
        </button>
        <button onClick={partager} disabled={!!travail} className="w-full text-havane text-sm underline">
          ou la partager (WhatsApp, mail…)
        </button>
        {pret && (
          <p className="text-xs text-encre/60">
            ✅ « {pret.nom} » prête ({Math.round(pret.blob.size / 1024)} Ko) — dans « Téléchargements ».
          </p>
        )}

        <button
          onClick={ouvrirSharp}
          className="w-full bg-laiton text-white rounded-xl py-3 font-semibold"
        >
          ② 🖨️ Ouvrir la page de la Sharp
        </button>
        <p className="text-xs text-encre/60">
          Le téléphone doit être sur le <b>Wi-Fi du tabac</b> (pas en 4G/5G).
        </p>

        <details className="text-sm bg-creme/60 rounded-xl p-3">
          <summary className="font-medium cursor-pointer">Pas à pas pour imprimer sur le 300 g</summary>
          <p className="mt-2 font-medium">Sur la page de la Sharp :</p>
          <ol className="list-decimal ml-5 space-y-1">
            <li>
              Décochez <b>« Ajust. à page »</b> (sinon les cartes sont un peu réduites).
            </li>
            <li>
              Cochez <b>« Fichier temp. »</b>.
            </li>
            <li>
              <b>Parcourir</b> → Téléchargements → votre image.
            </li>
            <li>
              <b>Imprimer</b>. Une première feuille sort sur du papier normal : elle sert d’épreuve.
            </li>
          </ol>
          <p className="mt-2 font-medium">Puis sur l’écran de la Sharp :</p>
          <ol className="list-decimal ml-5 space-y-1">
            <li>Mettez les feuilles 300 g dans le plateau auxiliaire.</li>
            <li>
              <b>Archivage de documents → Dossier de fichiers temporaires</b> → votre fichier.
            </li>
            <li>
              <b>Papier → Plateau d’alim. aux.</b>, type papier épais → <b>Imprimer</b>.
            </li>
          </ol>
          <p className="mt-2 text-xs text-encre/60">
            Ensuite, le fichier reste dans la Sharp : relancez-le directement depuis son écran.
          </p>
        </details>

        <div className="text-xs text-encre/50">
          Adresse de la Sharp : {sharp}{' '}
          <button className="underline" onClick={() => setModifSharp(!modifSharp)}>
            {modifSharp ? 'fermer' : 'modifier'}
          </button>
          {modifSharp && (
            <input
              value={sharp}
              onChange={(e) => enregistrerSharp(e.target.value)}
              className="mt-1 w-full border rounded-lg px-3 py-2 text-encre"
              inputMode="decimal"
            />
          )}
        </div>
      </section>
    </div>
  )
}

function ChoixVisuel({
  titre,
  visuel,
  onChoix,
}: {
  titre: string
  visuel: Visuel | null
  onChoix: (f: File | undefined) => void
}) {
  return (
    <label className="flex items-center gap-3 border-2 border-dashed border-havane/30 rounded-xl p-3 cursor-pointer">
      {visuel ? (
        <img src={visuel.url} alt="" className="w-14 h-14 object-cover rounded-lg" />
      ) : (
        <span className="w-14 h-14 rounded-lg bg-creme flex items-center justify-center text-2xl">🖼️</span>
      )}
      <span className="flex-1 min-w-0">
        <span className="block text-sm font-medium">{titre}</span>
        <span className="block text-xs text-encre/60 truncate">
          {visuel ? `${visuel.nom} · ${visuel.img.naturalWidth} × ${visuel.img.naturalHeight}` : 'Toucher pour choisir une image'}
        </span>
      </span>
      <input
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          onChoix(e.target.files?.[0])
          e.target.value = ''
        }}
      />
    </label>
  )
}

function Bouton({ actif, onClick, children }: { actif: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      onClick={onClick}
      className={`rounded-lg px-3 py-2 text-sm font-medium border ${
        actif ? 'bg-havane text-white border-havane' : 'bg-white text-havane border-havane/30'
      }`}
    >
      {children}
    </button>
  )
}
