// Poste d'impression des cartes de vœux : page laissée ouverte dans Chrome sur
// le PC du tabac. Elle prend les demandes « Imprimer » de l'appli et les envoie
// à l'imprimante Windows par défaut de Chrome (« Sharp Cartes », réglée sur le
// plateau auxiliaire + papier épais). Avec le raccourci Chrome --kiosk-printing,
// l'impression part sans fenêtre de dialogue.

import { useEffect, useRef, useState } from 'react'
import { supabase } from '../lib/supabase'
import { BUCKET_CARTES, FORMATS, enFeuilles, feuilleJpeg, telechargerCarte, type FormatCarte, type ImpressionCarte } from '../lib/cartesVoeux'

type Journal = { quand: string; texte: string }
const CLE_ACTIF = 'cd_poste_impression_actif'

function lireActif() {
  try {
    return localStorage.getItem(CLE_ACTIF) === '1'
  } catch {
    return false
  }
}

/** Imprime les feuilles (une image par page) dans un cadre caché (A4 paysage, sans marge). */
function imprimerFeuilles(urls: string[]): Promise<void> {
  const feuilles = urls.length
  return new Promise((ok, ko) => {
    const cadre = document.createElement('iframe')
    cadre.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden'
    document.body.appendChild(cadre)
    const doc = cadre.contentDocument
    if (!doc || !cadre.contentWindow) {
      cadre.remove()
      ko(new Error('Cadre d’impression impossible'))
      return
    }
    const pages = urls.map((url, i) =>
      `<img src="${url}" style="display:block;width:297mm;height:210mm;${i < feuilles - 1 ? 'break-after:page;' : ''}">`,
    ).join('')
    doc.open()
    doc.write(
      `<!doctype html><html><head><style>@page{size:A4 landscape;margin:0}html,body{margin:0;padding:0}</style></head><body>${pages}</body></html>`,
    )
    doc.close()
    const imgs = Array.from(doc.images)
    Promise.all(imgs.map((i) => (i.complete ? Promise.resolve() : new Promise((r) => (i.onload = i.onerror = r)))))
      .then(() => {
        try {
          cadre.contentWindow!.focus()
          cadre.contentWindow!.print() // bloque tant que la fenêtre d'impression est ouverte (sauf mode kiosque)
          setTimeout(() => cadre.remove(), 60_000)
          ok()
        } catch (e) {
          cadre.remove()
          ko(e instanceof Error ? e : new Error('Impression impossible'))
        }
      })
  })
}

export default function PosteImpression() {
  const [actif, setActif] = useState(lireActif)
  const [journal, setJournal] = useState<Journal[]>([])
  const [enCours, setEnCours] = useState<string | null>(null)
  const occupe = useRef(false)

  const noter = (texte: string) =>
    setJournal((j) => [{ quand: new Date().toLocaleTimeString('fr-FR'), texte }, ...j].slice(0, 30))

  async function traiterUne(): Promise<boolean> {
    const { data } = await supabase
      .from('cartes_impressions')
      .select('*')
      .eq('statut', 'attente')
      .order('cree_le', { ascending: true })
      .limit(1)
    const job = (data as ImpressionCarte[] | null)?.[0]
    if (!job) return false

    // On « réserve » la demande (au cas où deux PC seraient ouverts).
    const { data: pris } = await supabase
      .from('cartes_impressions')
      .update({ statut: 'en_cours', pris_le: new Date().toISOString() })
      .eq('id', job.id)
      .eq('statut', 'attente')
      .select('id')
    if (!pris?.length) return true

    // Document quelconque (PDF / image) : pages déjà prêtes en A4 paysage, imprimées telles quelles.
    if (job.document_chemins?.length) {
      const nomDoc = job.document_nom ?? 'Document'
      const libelleDoc = `${nomDoc} — ${job.feuilles} exemplaire${job.feuilles > 1 ? 's' : ''}`
      setEnCours(libelleDoc)
      const urlsDoc: string[] = []
      try {
        const pagesDoc: string[] = []
        for (const chemin of job.document_chemins) {
          const { data, error } = await supabase.storage.from(BUCKET_CARTES).download(chemin)
          if (error || !data) throw new Error('Document introuvable')
          pagesDoc.push(URL.createObjectURL(data))
        }
        urlsDoc.push(...pagesDoc)
        const toutes: string[] = []
        for (let n = 0; n < job.feuilles; n++) toutes.push(...pagesDoc)
        await imprimerFeuilles(toutes)
        await supabase
          .from('cartes_impressions')
          .update({ statut: 'imprimee', imprimee_le: new Date().toISOString() })
          .eq('id', job.id)
        await supabase.storage.from(BUCKET_CARTES).remove(job.document_chemins)
        noter(`✅ ${libelleDoc}`)
      } catch (e) {
        const msg = e instanceof Error ? e.message : 'Erreur'
        await supabase.from('cartes_impressions').update({ statut: 'erreur', erreur: msg }).eq('id', job.id)
        noter(`⚠️ ${nomDoc} — ${msg}`)
      } finally {
        setEnCours(null)
        setTimeout(() => urlsDoc.forEach((u) => URL.revokeObjectURL(u)), 90_000)
      }
      return true
    }

    const ids = job.cartes?.length ? job.cartes : job.carte_id ? [job.carte_id] : []
    const { data: infos } = await supabase
      .from('cartes_voeux')
      .select('id, titre, chemin, format')
      .in('id', [...new Set(ids)])
    const parId = new Map(
      (infos ?? []).map((c) => [c.id as string, c as { id: string; titre: string; chemin: string; format: FormatCarte }]),
    )
    const multiple = !!job.cartes?.length
    // Feuilles à imprimer : sélection → les cartes à la suite (2 grandes ou 8 petites par feuille) ;
    // une seule carte → `feuilles` feuilles remplies de cette carte.
    const formatDe = (id: string): FormatCarte => parId.get(id)?.format ?? 'grand'
    const feuilles = multiple
      ? enFeuilles(ids.map((id) => ({ valeur: id, format: formatDe(id) })))
      : Array.from({ length: job.feuilles }, () => ({
          format: formatDe(ids[0]),
          places: Array.from({ length: FORMATS[formatDe(ids[0])].parFeuille }, () => ids[0] as string | null),
        }))
    const nbFeuilles = feuilles.length
    const nom = multiple ? `Sélection de ${ids.length} cartes` : parId.get(ids[0])?.titre ?? 'Carte'
    const libelle = `${nom} — ${nbFeuilles} feuille${nbFeuilles > 1 ? 's' : ''}`
    setEnCours(libelle)
    const urls: string[] = []
    try {
      // Images téléchargées une seule fois chacune.
      const images = new Map<string, HTMLImageElement>()
      for (const id of new Set(ids)) {
        const c = parId.get(id)
        if (!c) throw new Error('Une des cartes a été supprimée')
        images.set(id, await telechargerCarte(c.chemin))
      }
      // Feuilles identiques (une seule carte) : une seule image JPEG réutilisée.
      const deja = new Map<string, string>()
      for (const f of feuilles) {
        const cle = f.format + '|' + f.places.join(',')
        let url = deja.get(cle)
        if (!url) {
          url = URL.createObjectURL(
            await feuilleJpeg(
              f.places.map((id) => (id ? images.get(id)! : null)),
              f.format,
            ),
          )
          deja.set(cle, url)
        }
        urls.push(url)
      }
      await imprimerFeuilles(urls)
      await supabase
        .from('cartes_impressions')
        .update({ statut: 'imprimee', imprimee_le: new Date().toISOString() })
        .eq('id', job.id)
      noter(`✅ ${libelle}`)
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'Erreur'
      await supabase.from('cartes_impressions').update({ statut: 'erreur', erreur: msg }).eq('id', job.id)
      noter(`⚠️ ${nom} — ${msg}`)
    } finally {
      setEnCours(null)
      const uniques = [...new Set(urls)]
      setTimeout(() => uniques.forEach((u) => URL.revokeObjectURL(u)), 90_000)
    }
    return true
  }

  async function verifier() {
    if (occupe.current) return
    occupe.current = true
    try {
      // Vide toute la file, une demande après l'autre.
      for (let n = 0; n < 20 && (await traiterUne()); n++) {
        /* suivante */
      }
    } finally {
      occupe.current = false
    }
  }

  useEffect(() => {
    try {
      localStorage.setItem(CLE_ACTIF, actif ? '1' : '0')
    } catch {
      /* rien */
    }
    if (!actif) return
    noter('Poste d’impression démarré')
    // Demandes restées « en cours » (PC éteint pendant une impression) : on les remet en attente.
    supabase
      .from('cartes_impressions')
      .update({ statut: 'attente' })
      .eq('statut', 'en_cours')
      .lt('pris_le', new Date(Date.now() - 10 * 60_000).toISOString())
      .then(() => verifier())

    const canal = supabase
      .channel('poste-impression')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'cartes_impressions' }, () => verifier())
      .subscribe()
    const t = setInterval(verifier, 10_000)
    // Recharge la page toutes les 6 h (quand rien n'imprime) pour prendre les nouvelles versions de l'appli.
    const ouvertLe = Date.now()
    const maj = setInterval(() => {
      if (!occupe.current && Date.now() - ouvertLe > 6 * 3600_000) location.reload()
    }, 60_000)
    return () => {
      clearInterval(t)
      clearInterval(maj)
      supabase.removeChannel(canal)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [actif])

  return (
    <div className="space-y-5 pb-6">
      <div>
        <h1 className="text-lg font-semibold text-havane">🖨️ Poste d’impression (PC du tabac)</h1>
        <p className="text-sm text-encre/60">
          Laissez cette page ouverte sur le PC : les cartes de vœux demandées depuis l’appli s’impriment ici.
        </p>
      </div>

      <div className={`rounded-2xl p-4 shadow-sm ${actif ? 'bg-green-50' : 'bg-white'}`}>
        <div className="flex items-center justify-between gap-3">
          <div>
            <p className="font-semibold">{actif ? '🟢 Actif — en attente des demandes' : '⚪ Arrêté'}</p>
            {enCours && <p className="text-sm text-havane">Impression : {enCours}</p>}
          </div>
          <button
            onClick={() => setActif(!actif)}
            className={`rounded-lg px-4 py-2 text-sm font-semibold text-white ${actif ? 'bg-corail' : 'bg-havane'}`}
          >
            {actif ? 'Arrêter' : 'Démarrer'}
          </button>
        </div>
      </div>

      {journal.length > 0 && (
        <section className="bg-white rounded-2xl shadow-sm p-4">
          <h2 className="text-sm font-semibold text-havane mb-2">Journal</h2>
          <ul className="text-sm space-y-1">
            {journal.map((j, i) => (
              <li key={i}>
                <span className="text-encre/50">{j.quand}</span> {j.texte}
              </li>
            ))}
          </ul>
        </section>
      )}

      <details className="bg-white rounded-2xl shadow-sm p-4 text-sm">
        <summary className="font-semibold text-havane cursor-pointer">Réglage du PC (une seule fois)</summary>
        <ol className="list-decimal ml-5 mt-3 space-y-2">
          <li>
            <b>Une 2e imprimante « Sharp Cartes »</b> : Paramètres Windows → Bluetooth et appareils → Imprimantes →
            Ajouter un appareil → « Ajouter manuellement » → adresse IP <b>192.168.1.13</b> → même pilote Sharp → nom{' '}
            <b>Sharp Cartes</b>.
          </li>
          <li>
            Dans les <b>Préférences d’impression</b> de « Sharp Cartes » : Alimentation papier ={' '}
            <b>Plateau d’alimentation auxiliaire</b>, type de papier = <b>Épais</b> (257-300 g), format A4. Valider.
          </li>
          <li>
            Ouvrez cette page dans Chrome, appuyez sur <b>Démarrer</b>, puis faites un premier essai depuis le
            téléphone : dans la fenêtre d’impression, choisissez <b>Sharp Cartes</b>, marges <b>Aucune</b>, échelle{' '}
            <b>100 %</b>. Chrome s’en souviendra.
          </li>
          <li>
            Pour que ça imprime <b>sans fenêtre</b> : clic droit sur le bureau → Nouveau → Raccourci, cible :
            <code className="block bg-creme rounded p-2 mt-1 text-xs break-all">
              "C:\Program Files\Google\Chrome\Application\chrome.exe" --kiosk-printing
              https://carpedieminterne.vercel.app/poste-impression
            </code>
            Fermez complètement Chrome, puis ouvrez-le par ce raccourci (à mettre aussi dans le démarrage de Windows
            si vous voulez).
          </li>
        </ol>
      </details>
    </div>
  )
}
