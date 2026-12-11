// Fil d'actus des clients (6 déc. 2026) : l'équipe publie les nouveautés (texte + photos) dans l'appli cigares.
// « Publier » envoie une notification à tous les clients abonnés. Les brouillons (dont ceux préparés par l'assistant)
// ne sont jamais visibles des clients tant qu'un membre de l'équipe n'a pas touché « Publier ».
import { useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import {
  commenterActu, deposerPhotoActu, deposerVideoActu, estVideo, VIDEO_MAX_MO, detailActu, enregistrerActu, listeActus, marquerCommentairesLus, photoActu,
  supprimerActu, supprimerCommentaireActu, type CommentaireActu, type PostActu, type Reaction,
} from '../lib/actusClients'

const quand = (s: string | null) => s ? new Date(s).toLocaleString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : ''
const joursDepuis = (s: string | null) => s ? Math.floor((Date.now() - new Date(s).getTime()) / 86400000) : null

export default function ActusClients() {
  const [params, setParams] = useSearchParams()
  const vue = params.get('p') // id d'une publication, ou 'nouvelle'
  const [posts, setPosts] = useState<PostActu[] | null>(null)
  const [erreur, setErreur] = useState<string | null>(null)

  async function charger() {
    try { setPosts(await listeActus()); setErreur(null) } catch (e) { setErreur(e instanceof Error ? e.message : String(e)) }
  }
  useEffect(() => { charger() }, [])

  const retour = () => { setParams({}); charger() }
  if (vue === 'nouvelle') return <Editeur retour={retour} />
  if (vue) {
    const p = posts?.find(x => x.id === vue)
    if (p?.statut === 'brouillon') return <Editeur post={p} retour={retour} />
    return <Detail id={vue} retour={retour} />
  }

  const brouillons = (posts ?? []).filter(p => p.statut === 'brouillon')
  const publies = (posts ?? []).filter(p => p.statut === 'publie')
  const derniere = joursDepuis(publies[0]?.publie_le ?? null)

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2">
        <h1 className="text-lg font-semibold text-havane flex-1">📰 Actus clients</h1>
        <button onClick={() => setParams({ p: 'nouvelle' })} className="rounded-xl bg-havane text-white px-4 py-2 text-sm font-semibold">＋ Publier</button>
      </div>
      <p className="text-xs text-encre/60">Le fil de nouveautés de l'appli cigares. Les clients reçoivent une notification à chaque publication, peuvent réagir et commenter.</p>
      {derniere !== null && derniere >= 7 && (
        <p className="text-sm bg-laiton/15 text-encre rounded-xl p-3">⏰ Dernière publication il y a {derniere} jours. Une par semaine, c'est l'idéal.</p>
      )}
      {erreur && <p className="text-sm text-corail">{erreur}</p>}
      {posts === null && !erreur && <p className="text-sm text-encre/50 text-center py-6">Chargement…</p>}

      {brouillons.length > 0 && (
        <section className="space-y-2">
          <h2 className="text-sm font-semibold text-encre/70">À relire avant de publier</h2>
          {brouillons.map(p => (
            <button key={p.id} onClick={() => setParams({ p: p.id })} className="w-full text-left bg-white rounded-xl shadow-sm p-3 border-l-4 border-laiton">
              <div className="text-xs text-laiton font-semibold">{p.source === 'assistant' ? '✨ Proposé par l\'assistant' : '📝 Brouillon'} · {quand(p.cree_le)}</div>
              <div className="font-medium truncate">{p.titre || p.texte.slice(0, 60)}</div>
              <div className="text-sm text-encre/60 line-clamp-2">{p.texte}</div>
            </button>
          ))}
        </section>
      )}

      {publies.length > 0 && <h2 className="text-sm font-semibold text-encre/70 pt-1">Publiées</h2>}
      {publies.map(p => (
        <button key={p.id} onClick={() => setParams({ p: p.id })} className="w-full text-left bg-white rounded-xl shadow-sm overflow-hidden flex">
          {p.photos[0] && (estVideo(p.photos[0])
            ? <div className="w-20 h-20 shrink-0 bg-black text-white flex items-center justify-center text-2xl">🎬</div>
            : <img src={photoActu(p.photos[0])} alt="" className="w-20 h-20 object-cover shrink-0" />)}
          <div className="p-3 min-w-0 flex-1">
            <div className="font-medium truncate">{p.titre || p.texte.slice(0, 60)}</div>
            <div className="text-xs text-encre/50">{p.auteur ? `${p.auteur} · ` : ''}{quand(p.publie_le)}</div>
            <div className="text-sm mt-1">
              {Object.entries(p.reactions).map(([e, n]) => <span key={e} className="mr-2">{e} {n}</span>)}
              <span className="text-encre/60">💬 {p.nb_commentaires}</span>
            </div>
          </div>
        </button>
      ))}
      {posts?.length === 0 && <p className="text-sm text-encre/50 text-center py-6">Rien de publié pour l'instant. Lancez-vous : un arrivage, un conseil, une photo de la cave…</p>}
    </div>
  )
}

function Editeur({ post, retour }: { post?: PostActu; retour: () => void }) {
  const [titre, setTitre] = useState(post?.titre ?? '')
  const [texte, setTexte] = useState(post?.texte ?? '')
  const [photos, setPhotos] = useState<string[]>(post?.photos ?? [])
  const [envoiPhoto, setEnvoiPhoto] = useState(0)
  const [enCours, setEnCours] = useState(false)
  const [erreur, setErreur] = useState<string | null>(null)
  const choix = useRef<HTMLInputElement>(null)
  const choixVideo = useRef<HTMLInputElement>(null)
  const [pctVideo, setPctVideo] = useState<number | null>(null)

  async function ajouterVideo(f: File | undefined) {
    if (!f) return
    setErreur(null); setPctVideo(0)
    try { const p = await deposerVideoActu(f, setPctVideo); setPhotos(ps => [...ps, p]) }
    catch (e) { setErreur(e instanceof Error ? e.message : String(e)) }
    setPctVideo(null)
  }

  async function ajouterPhotos(fichiers: FileList | null) {
    if (!fichiers) return
    const liste = [...fichiers].slice(0, 6 - photos.length)
    setEnvoiPhoto(n => n + liste.length)
    for (const f of liste) {
      try { const p = await deposerPhotoActu(f); setPhotos(ps => [...ps, p]) }
      catch (e) { setErreur(e instanceof Error ? e.message : String(e)) }
      setEnvoiPhoto(n => n - 1)
    }
  }

  async function enregistrer(publier: boolean) {
    if (publier && !confirm('Publier maintenant ? Tous les clients abonnés recevront une notification.')) return
    setEnCours(true); setErreur(null)
    try {
      const r = await enregistrerActu({ id: post?.id, titre, texte, photos, publier })
      if (publier) alert(r.notifies ? `✅ Publié. ${r.notifies} téléphone${r.notifies > 1 ? 's' : ''} prévenu${r.notifies > 1 ? 's' : ''}.` : '✅ Publié. (Aucun client n\'a encore activé les notifications.)')
      retour()
    } catch (e) { setErreur(e instanceof Error ? e.message : String(e)); setEnCours(false) }
  }

  async function jeter() {
    if (!post || !confirm('Supprimer ce brouillon ?')) return
    await supprimerActu(post.id).catch(() => undefined); retour()
  }

  return (
    <div className="space-y-3">
      <button onClick={retour} className="text-havane text-sm">‹ Actus clients</button>
      <h1 className="text-lg font-semibold text-havane">{post ? (post.source === 'assistant' ? '✨ Brouillon de l\'assistant' : '📝 Brouillon') : 'Nouvelle publication'}</h1>
      {post?.source === 'assistant' && <p className="text-xs bg-laiton/15 rounded-xl p-2">Relisez, corrigez si besoin, ajoutez une photo si vous pouvez, puis publiez. Rien n'est visible des clients avant.</p>}
      <input value={titre} onChange={e => setTitre(e.target.value)} placeholder="Titre (ex. Arrivage Cuba de la semaine)" maxLength={120}
        className="w-full rounded-xl border border-gray-300 px-3 py-2 bg-white font-medium" />
      <textarea value={texte} onChange={e => setTexte(e.target.value)} rows={8} placeholder="Votre texte…" maxLength={5000}
        className="w-full rounded-xl border border-gray-300 px-3 py-2 bg-white text-sm" />

      <div className="flex flex-wrap gap-2">
        {photos.map(p => (
          <div key={p} className="relative">
            {estVideo(p)
              ? <video src={`${photoActu(p)}#t=0.1`} muted playsInline preload="metadata" className="w-24 h-24 object-cover rounded-lg bg-black" />
              : <img src={photoActu(p)} alt="" className="w-24 h-24 object-cover rounded-lg" />}
            <button onClick={() => setPhotos(ps => ps.filter(x => x !== p))} className="absolute -top-2 -right-2 bg-corail text-white rounded-full w-6 h-6 text-xs">✕</button>
          </div>
        ))}
        {envoiPhoto > 0 && <div className="w-24 h-24 rounded-lg bg-gray-100 flex items-center justify-center text-xs text-encre/50">Envoi…</div>}
        {photos.length < 6 && (
          <button onClick={() => choix.current?.click()} className="w-24 h-24 rounded-lg border-2 border-dashed border-gray-300 text-sm text-encre/60">📷<br />Photo</button>
        )}
        {pctVideo !== null && (
          <div className="w-24 h-24 rounded-lg bg-gray-100 flex flex-col items-center justify-center gap-1 text-xs text-encre/60 px-2">
            🎬 {pctVideo} %
            <div className="w-full h-1.5 bg-gray-300 rounded"><div className="h-1.5 bg-havane rounded" style={{ width: `${pctVideo}%` }} /></div>
          </div>
        )}
        {photos.length < 6 && pctVideo === null && !photos.some(estVideo) && (
          <button onClick={() => choixVideo.current?.click()} className="w-24 h-24 rounded-lg border-2 border-dashed border-gray-300 text-sm text-encre/60">🎬<br />Vidéo</button>
        )}
        <input ref={choix} type="file" accept="image/*" multiple hidden onChange={e => { ajouterPhotos(e.target.files); e.target.value = '' }} />
        <input ref={choixVideo} type="file" accept="video/mp4,video/quicktime,video/webm,video/*" hidden onChange={e => { ajouterVideo(e.target.files?.[0]); e.target.value = '' }} />
      </div>

      <p className="text-[11px] text-encre/50">Une vidéo par publication, {VIDEO_MAX_MO} Mo maximum (environ 30 s à 1 min). Envoi plus rapide en Wi-Fi.</p>
      {erreur && <p className="text-sm text-corail">{erreur}</p>}
      <div className="flex gap-2 pt-1">
        <button onClick={() => enregistrer(false)} disabled={enCours || envoiPhoto > 0 || pctVideo !== null} className="flex-1 rounded-xl border border-havane text-havane py-3 text-sm font-semibold disabled:opacity-40">Garder en brouillon</button>
        <button onClick={() => enregistrer(true)} disabled={enCours || envoiPhoto > 0 || pctVideo !== null || (!texte.trim() && !photos.length)} className="flex-1 rounded-xl bg-havane text-white py-3 text-sm font-semibold disabled:opacity-40">{enCours ? '…' : '📣 Publier'}</button>
      </div>
      {post && <button onClick={jeter} className="text-xs text-corail underline">Supprimer ce brouillon</button>}
    </div>
  )
}

function Detail({ id, retour }: { id: string; retour: () => void }) {
  const [d, setD] = useState<{ post: PostActu; commentaires: CommentaireActu[]; reactions: Record<string, number>; qui?: Reaction[] } | null>(null)
  const [erreur, setErreur] = useState<string | null>(null)
  const [texte, setTexte] = useState('')
  const [envoi, setEnvoi] = useState(false)

  async function charger() {
    try { setD(await detailActu(id)) } catch (e) { setErreur(e instanceof Error ? e.message : String(e)) }
  }
  useEffect(() => { charger(); marquerCommentairesLus(id) }, [id]) // eslint-disable-line react-hooks/exhaustive-deps

  async function repondre() {
    if (!texte.trim() || envoi) return
    setEnvoi(true)
    try { await commenterActu(id, texte); setTexte(''); await charger() } catch (e) { setErreur(e instanceof Error ? e.message : String(e)) }
    setEnvoi(false)
  }
  async function retirer(c: CommentaireActu) {
    if (!confirm('Supprimer ce commentaire ? Il disparaîtra pour tous les clients.')) return
    await supprimerCommentaireActu(c.id).catch(e => setErreur(String(e))); charger()
  }
  async function supprimerPublication() {
    if (!confirm('Supprimer cette publication pour tous les clients (avec ses commentaires) ?')) return
    await supprimerActu(id).catch(e => setErreur(String(e))); retour()
  }

  if (!d) return <div className="space-y-3"><button onClick={retour} className="text-havane text-sm">‹ Actus clients</button>{erreur ? <p className="text-sm text-corail">{erreur}</p> : <p className="text-sm text-encre/50">Chargement…</p>}</div>
  const p = d.post
  return (
    <div className="space-y-3">
      <button onClick={retour} className="text-havane text-sm">‹ Actus clients</button>
      <article className="bg-white rounded-xl shadow-sm overflow-hidden">
        {p.photos.length > 0 && (
          <div className={`grid gap-0.5 ${p.photos.length > 1 ? 'grid-cols-2' : ''}`}>
            {p.photos.map(x => estVideo(x)
              ? <video key={x} src={`${photoActu(x)}#t=0.1`} controls playsInline preload="metadata" className="w-full max-h-80 bg-black col-span-2" />
              : <img key={x} src={photoActu(x)} alt="" className="w-full object-cover max-h-80" />)}
          </div>
        )}
        <div className="p-3 space-y-1">
          {p.titre && <h2 className="font-semibold text-lg">{p.titre}</h2>}
          <p className="text-sm whitespace-pre-wrap">{p.texte}</p>
          <p className="text-xs text-encre/50">{p.auteur ? `${p.auteur} · ` : ''}{quand(p.publie_le)}</p>
          <p className="text-sm pt-1">{Object.keys(d.reactions).length ? Object.entries(d.reactions).map(([e, n]) => <span key={e} className="mr-3">{e} {n}</span>) : <span className="text-encre/50">Pas encore de réaction</span>}</p>
        </div>
      </article>

      {(d.qui?.length ?? 0) > 0 && (
        <section className="bg-white rounded-xl shadow-sm p-3 space-y-1.5">
          <h2 className="text-sm font-semibold text-encre/70">Qui a réagi ({d.qui!.length})</h2>
          {d.qui!.map((r, i) => (
            <div key={i} className="flex items-center gap-2 text-sm">
              <span className="text-lg leading-none">{r.emoji}</span>
              <span className="font-medium">{r.nom}</span>
              {r.numero != null && <span className="px-1.5 rounded bg-havane text-white text-[11px] font-bold tabular-nums">n° {r.numero}</span>}
              <span className="ml-auto text-[11px] text-encre/50">{quand(r.le)}</span>
            </div>
          ))}
        </section>
      )}

      <h2 className="text-sm font-semibold text-encre/70">Commentaires ({d.commentaires.length})</h2>
      {d.commentaires.map(c => (
        <div key={c.id} className={`rounded-xl p-3 text-sm ${c.equipe ? 'bg-havane/10' : 'bg-white shadow-sm'}`}>
          <div className="flex gap-2 items-baseline">
            <b>{c.nom_affiche || 'Client'}</b><span className="text-[11px] text-encre/50">{quand(c.cree_le)}</span>
            <button onClick={() => retirer(c)} className="ml-auto text-[11px] text-corail underline">supprimer</button>
          </div>
          <p className="whitespace-pre-wrap">{c.contenu}</p>
        </div>
      ))}
      <div className="flex gap-2 items-end">
        <textarea value={texte} onChange={e => setTexte(e.target.value)} rows={2} placeholder="Répondre en tant que Carpe Diem…" className="flex-1 rounded-xl border border-gray-300 px-3 py-2 text-sm bg-white" />
        <button onClick={repondre} disabled={!texte.trim() || envoi} className="rounded-xl bg-havane text-white px-4 py-3 text-sm font-semibold disabled:opacity-40">{envoi ? '…' : 'Envoyer'}</button>
      </div>
      {erreur && <p className="text-sm text-corail">{erreur}</p>}
      <button onClick={supprimerPublication} className="text-xs text-corail underline">Supprimer cette publication</button>
    </div>
  )
}
