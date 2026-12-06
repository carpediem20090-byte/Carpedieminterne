// Messages des clients (6 déc. 2026, demande du patron) : les clients écrivent depuis l'appli cigares
// (« Nous écrire ») ; l'équipe lit et répond ici. Notification push à chaque message (table messages_clients).
// Les réponses partent du compte du tabac, signées du prénom de l'équipier.
import { useEffect, useRef, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { useAuth } from '../contexts/AuthContext'
import { filConversation, listeConversations, marquerLu, repondre, type Conversation, type MessageFil } from '../lib/messagesClients'

const quand = (s: string | null) => {
  if (!s) return ''
  const d = new Date(s), auj = new Date()
  const memeJour = d.toDateString() === auj.toDateString()
  return memeJour
    ? d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })
    : d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' }) + ' ' + d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })
}

export default function Messages() {
  const [params, setParams] = useSearchParams()
  const ouverte = params.get('c')
  const [convs, setConvs] = useState<Conversation[] | null>(null)
  const [erreur, setErreur] = useState<string | null>(null)

  async function charger() {
    try { setConvs(await listeConversations()); setErreur(null) }
    catch (e) { setErreur(e instanceof Error ? e.message : String(e)) }
  }
  useEffect(() => {
    charger()
    const t = setInterval(charger, 30000)
    return () => clearInterval(t)
  }, [])

  const conv = convs?.find(c => c.id === ouverte)
  if (ouverte) return <Fil id={ouverte} conv={conv} retour={() => { setParams({}); charger() }} />

  return (
    <div className="space-y-3">
      <h1 className="text-lg font-semibold text-havane">✉️ Messages clients</h1>
      <p className="text-xs text-encre/60">Écrits par les clients depuis l'appli cigares (« Nous écrire »). Vous recevez une notification à chaque message.</p>
      {erreur && <p className="text-sm text-corail">{erreur}</p>}
      {convs === null ? <p className="text-sm text-encre/50 text-center py-6">Chargement…</p>
        : convs.length === 0 ? <p className="text-sm text-encre/50 text-center py-6">Aucun message pour l'instant.</p>
        : (
          <div className="space-y-2">
            {convs.map(c => (
              <button key={c.id} onClick={() => setParams({ c: c.id })}
                className={`w-full text-left bg-white rounded-xl shadow-sm p-3 flex gap-3 items-center ${c.non_lu ? 'ring-2 ring-corail' : ''}`}>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    {c.numero != null && <span className="px-1.5 rounded bg-havane text-white text-xs font-bold tabular-nums">n° {c.numero}</span>}
                    <span className={`truncate ${c.non_lu ? 'font-bold' : 'font-medium'}`}>{c.nom || 'Client'}</span>
                  </div>
                  <div className={`text-sm truncate ${c.non_lu ? 'text-encre' : 'text-encre/60'}`}>{c.dernier}</div>
                </div>
                <div className="shrink-0 text-right">
                  <div className="text-xs text-encre/50">{quand(c.dernier_le)}</div>
                  {c.non_lu && <div className="mt-1 text-[11px] font-semibold text-corail">● nouveau</div>}
                  {c.brouillon && <div className="mt-1 text-[11px] font-semibold text-laiton">✨ réponse prête</div>}
                </div>
              </button>
            ))}
          </div>
        )}
    </div>
  )
}

function Fil({ id, conv, retour }: { id: string; conv?: Conversation; retour: () => void }) {
  const { profile } = useAuth()
  const navigate = useNavigate()
  const [msgs, setMsgs] = useState<MessageFil[] | null>(null)
  const [texte, setTexte] = useState('')
  const [envoi, setEnvoi] = useState(false)
  const [erreur, setErreur] = useState<string | null>(null)
  const bas = useRef<HTMLDivElement>(null)

  async function charger() {
    try { setMsgs(await filConversation(id)); setErreur(null) }
    catch (e) { setErreur(e instanceof Error ? e.message : String(e)) }
  }
  useEffect(() => {
    charger(); marquerLu(id, profile?.id)
    const t = setInterval(charger, 15000)
    return () => clearInterval(t)
  }, [id]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { bas.current?.scrollIntoView({ block: 'end' }) }, [msgs?.length])

  async function envoyer() {
    const t = texte.trim(); if (!t || envoi) return
    setEnvoi(true); setErreur(null)
    try { await repondre(id, t); setTexte(''); await charger() }
    catch (e) { setErreur("Pas envoyé : " + (e instanceof Error ? e.message : String(e))) }
    setEnvoi(false)
  }

  const prenom = profile?.full_name?.split(' ')[0] || 'vous'
  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center gap-2">
        <button onClick={retour} className="text-havane text-sm">‹ Messages</button>
      </div>
      <div className="bg-white rounded-xl shadow-sm p-3 flex items-center gap-2">
        {conv?.numero != null && <span className="px-1.5 rounded bg-havane text-white text-sm font-bold tabular-nums">n° {conv.numero}</span>}
        <span className="font-semibold flex-1 truncate">{conv?.nom || 'Client'}</span>
        {conv?.member_code && (
          <button onClick={() => navigate(`/clients?c=${conv.member_code}`)} className="text-xs text-havane underline shrink-0">Sa fiche</button>
        )}
      </div>

      {erreur && <p className="text-sm text-corail">{erreur}</p>}
      <div className="space-y-2">
        {msgs === null ? <p className="text-sm text-encre/50 text-center py-6">Chargement…</p>
          : msgs.map(m => (
            <div key={m.id} className={`flex ${m.du_client ? 'justify-start' : 'justify-end'}`}>
              <div className={`max-w-[80%] rounded-2xl px-3 py-2 text-sm ${m.du_client ? 'bg-white shadow-sm rounded-bl-sm' : 'bg-havane text-white rounded-br-sm'}`}>
                <p className="whitespace-pre-wrap break-words">{m.contenu}</p>
                <p className={`mt-1 text-[10px] ${m.du_client ? 'text-encre/50' : 'text-white/70'}`}>
                  {!m.du_client && (m.auteur ? `${m.auteur} · ` : 'Équipe · ')}{quand(m.le)}
                </p>
              </div>
            </div>
          ))}
        <div ref={bas} />
      </div>

      {conv?.brouillon && texte !== conv.brouillon && (
        <div className="rounded-xl border border-laiton/50 bg-laiton/10 p-3 text-sm space-y-2">
          <div className="text-xs font-semibold text-laiton">✨ Réponse proposée par l'assistant (pas encore envoyée)</div>
          <p className="whitespace-pre-wrap">{conv.brouillon}</p>
          <button onClick={() => setTexte(conv.brouillon ?? '')} className="rounded-lg bg-laiton text-white px-3 py-1.5 text-xs font-semibold">Reprendre ce texte</button>
          <span className="text-[11px] text-encre/50 ml-2">Vous pourrez le corriger avant « Envoyer ».</span>
        </div>
      )}

      <div className="sticky bottom-16 bg-creme pt-2 pb-1">
        <div className="flex gap-2 items-end">
          <textarea value={texte} onChange={e => setTexte(e.target.value)} rows={2} placeholder="Votre réponse…"
            className="flex-1 rounded-xl border border-gray-300 px-3 py-2 text-sm bg-white" />
          <button onClick={envoyer} disabled={!texte.trim() || envoi}
            className="rounded-xl bg-havane text-white px-4 py-3 text-sm font-semibold disabled:opacity-40">{envoi ? '…' : 'Envoyer'}</button>
        </div>
        <p className="text-[11px] text-encre/50 mt-1">Le client verra « {prenom} · Carpe Diem ».</p>
      </div>
    </div>
  )
}
