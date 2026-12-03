// Carpe Diem — Gestion interne
// Relève de la boîte Outlook des impressions (toutes les 20 s via pg_cron,
// ou à la demande depuis l'appli). Lecture seule : rien n'est envoyé,
// déplacé ni supprimé dans la boîte.
//
// Pour chaque nouveau mail (reçu après la connexion), pièces jointes ET photos
// intégrées au texte (envoi depuis la galerie du téléphone) :
//   PDF et images → déposés dans le bucket « impressions » et une demande est
//   créée (source = 'mail'). Les images sont marquées « a_traiter » : l'appli
//   les nettoie à la première ouverture.
//   Word (.doc, .docx, .odt, .rtf) → converti en PDF par Microsoft (OneDrive).
//   Autres fichiers (Excel…) → signalés dans le message de la demande.
// Lit la boîte de réception ET le courrier indésirable (signalé « ⚠️ spams »).
// Efface aussi les demandes de plus de 48 h (et leurs fichiers).
// Plusieurs mails d'une même adresse (pas encore imprimés, moins de 6 h) sont
// regroupés dans une seule demande.
// Mails de ChatGPT / Microsoft ignorés. Chaque mail n'est traité qu'une fois.
//
// Déployée avec verify_jwt = false : protégée par la clé « x-cle-releve »
// (coffre Supabase, lue par la fonction SQL outlook_cle_releve()).
import { createClient } from 'npm:@supabase/supabase-js@2'

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!
const SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
const MS_CLIENT_ID = Deno.env.get('MS_CLIENT_ID') ?? ''
const MS_CLIENT_SECRET = Deno.env.get('MS_CLIENT_SECRET') ?? ''
const MICROSOFT = 'https://login.microsoftonline.com/consumers/oauth2/v2.0'
const DROITS = 'offline_access User.Read Mail.Read'
const GRAPH = 'https://graph.microsoft.com/v1.0'

// Expéditeurs jamais importés (fin de l'adresse).
const EXCLUS = ['openai.com', 'chatgpt.com', 'microsoft.com', 'microsoftonline.com', 'outlook.fr.microsoft']
const MAX_MAILS_PAR_RELEVE = 10
const MAX_FICHIERS = 60
const FENETRE_REGROUPEMENT = 6 * 3600 * 1000 // 6 h
const CONSERVATION = 48 * 3600 * 1000 // demandes et fichiers effacés au bout de 48 h

function decodeBase64(b64: string): Uint8Array<ArrayBuffer> {
  const binaire = atob(b64)
  const octets = new Uint8Array(binaire.length)
  for (let i = 0; i < binaire.length; i++) octets[i] = binaire.charCodeAt(i)
  return octets
}

async function empreinte(octets: Uint8Array<ArrayBuffer>): Promise<string> {
  const h = await crypto.subtle.digest('SHA-256', octets)
  return Array.from(new Uint8Array(h), (b) => b.toString(16).padStart(2, '0')).join('')
}

const admin = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, { auth: { persistSession: false } })

type PieceJointe = {
  '@odata.type': string
  name: string
  contentType: string | null
  size: number
  isInline: boolean
  contentBytes?: string
}

function typeFichier(
  nom: string,
  contentType: string | null,
): { mime: string; ext: string; type: 'image' | 'pdf' | 'word' } | null {
  const n = nom.toLowerCase()
  const c = (contentType ?? '').toLowerCase()
  if (n.endsWith('.pdf') || c === 'application/pdf') return { mime: 'application/pdf', ext: 'pdf', type: 'pdf' }
  if (/\.jpe?g$/.test(n) || c === 'image/jpeg' || c === 'image/jpg')
    return { mime: 'image/jpeg', ext: 'jpg', type: 'image' }
  if (n.endsWith('.png') || c === 'image/png') return { mime: 'image/png', ext: 'png', type: 'image' }
  if (n.endsWith('.webp') || c === 'image/webp') return { mime: 'image/webp', ext: 'webp', type: 'image' }
  if (/\.hei[cf]$/.test(n) || c === 'image/heic' || c === 'image/heif')
    return { mime: 'image/heic', ext: 'heic', type: 'image' }
  // Word & co : convertis en PDF par Microsoft (voir wordEnPdf).
  if (n.endsWith('.docx') || c === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document')
    return { mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', ext: 'docx', type: 'word' }
  if (n.endsWith('.doc') || c === 'application/msword') return { mime: 'application/msword', ext: 'doc', type: 'word' }
  if (n.endsWith('.odt') || c === 'application/vnd.oasis.opendocument.text')
    return { mime: 'application/vnd.oasis.opendocument.text', ext: 'odt', type: 'word' }
  if (n.endsWith('.rtf') || c === 'application/rtf' || c === 'text/rtf') return { mime: 'application/rtf', ext: 'rtf', type: 'word' }
  return null
}

/**
 * Conversion Word → PDF par Microsoft : le fichier est déposé dans le dossier
 * privé de l'appli sur le OneDrive de la boîte, converti, puis effacé.
 * Demande l'autorisation Files.ReadWrite.AppFolder (accordée en reconnectant
 * la boîte depuis l'appli).
 */
async function wordEnPdf(acces: string, octets: Uint8Array<ArrayBuffer>, nom: string): Promise<Uint8Array<ArrayBuffer>> {
  const nomFichier = `${crypto.randomUUID()}-${nom.replace(/[^\w.\-]+/g, '_')}`
  const depot = await fetch(`${GRAPH}/me/drive/special/approot:/${encodeURIComponent(nomFichier)}:/content`, {
    method: 'PUT',
    headers: { Authorization: `Bearer ${acces}`, 'Content-Type': 'application/octet-stream' },
    body: octets,
  })
  if (!depot.ok) throw new Error(`OneDrive ${depot.status} : ${(await depot.text()).slice(0, 150)}`)
  const element = await depot.json()
  try {
    const r = await fetch(`${GRAPH}/me/drive/items/${element.id}/content?format=pdf`, {
      headers: { Authorization: `Bearer ${acces}` },
    })
    if (!r.ok) throw new Error(`Conversion PDF ${r.status} : ${(await r.text()).slice(0, 150)}`)
    return new Uint8Array(await r.arrayBuffer())
  } finally {
    await fetch(`${GRAPH}/me/drive/items/${element.id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${acces}` },
    }).catch(() => null)
  }
}

async function graph(chemin: string, jeton: string) {
  const r = await fetch(`${GRAPH}${chemin}`, { headers: { Authorization: `Bearer ${jeton}` } })
  if (!r.ok) throw new Error(`Outlook ${r.status} : ${(await r.text()).slice(0, 200)}`)
  return r.json()
}

/** Efface les demandes d'impression de plus de 48 h et leurs fichiers (toutes sources). */
async function nettoyerAnciennes() {
  const limite = new Date(Date.now() - CONSERVATION).toISOString()
  const { data } = await admin.from('impressions_demandes').select('id, fichiers').lt('cree_le', limite).limit(50)
  for (const d of (data ?? []) as { id: string; fichiers: { chemin: string; original?: string }[] }[]) {
    const chemins = d.fichiers.flatMap((f) => (f.original && f.original !== f.chemin ? [f.chemin, f.original] : [f.chemin]))
    // Tout ce qui est rangé dans le dossier de la demande (versions nettoyées comprises).
    const { data: liste } = await admin.storage.from('impressions').list(d.id, { limit: 1000 })
    for (const o of liste ?? []) chemins.push(`${d.id}/${o.name}`)
    if (chemins.length) await admin.storage.from('impressions').remove([...new Set(chemins)])
    await admin.from('impressions_demandes').delete().eq('id', d.id)
  }
  // Journal des mails traités : gardé une semaine (suffit pour ne jamais réimporter).
  await admin.from('impressions_mails').delete().lt('traite_le', new Date(Date.now() - 7 * 86400000).toISOString())
}

Deno.serve(async (req) => {
  const { data: cle } = await admin.rpc('outlook_cle_releve')
  if (!cle || req.headers.get('x-cle-releve') !== cle) {
    return new Response(JSON.stringify({ erreur: 'Accès refusé' }), { status: 401 })
  }

  // Effacement automatique au bout de 48 h (même si personne n'ouvre l'appli).
  await nettoyerAnciennes().catch((e) => console.error('Nettoyage', e))

  const { data: connexion } = await admin.from('outlook_connexion').select('*').maybeSingle()
  if (!connexion) return Response.json({ importes: 0, message: 'Aucune boîte connectée' })

  const bilan = { importes: 0, ignores: 0 }
  try {
    // 1. Nouveau jeton d'accès (Microsoft renvoie aussi un nouveau jeton durable).
    const r = await fetch(`${MICROSOFT}/token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: MS_CLIENT_ID,
        client_secret: MS_CLIENT_SECRET,
        refresh_token: connexion.refresh_token,
        grant_type: 'refresh_token',
        scope: DROITS,
      }),
    })
    const jetons = await r.json()
    if (!r.ok || !jetons.access_token) {
      throw new Error(
        `Connexion Outlook expirée ou refusée (${jetons.error ?? r.status}) : reconnectez la boîte dans Impressions clients`,
      )
    }
    if (jetons.refresh_token) {
      await admin.from('outlook_connexion').update({ refresh_token: jetons.refresh_token }).eq('id', 1)
    }
    const acces = jetons.access_token as string

    // Jeton pour la conversion Word (OneDrive), demandé seulement si besoin.
    // Échoue tant que la boîte n'a pas été reconnectée avec ce droit.
    let jetonFichiers: string | null | undefined
    const accesFichiers = async () => {
      if (jetonFichiers !== undefined) return jetonFichiers
      const rf = await fetch(`${MICROSOFT}/token`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          client_id: MS_CLIENT_ID,
          client_secret: MS_CLIENT_SECRET,
          refresh_token: jetons.refresh_token ?? connexion.refresh_token,
          grant_type: 'refresh_token',
          scope: 'offline_access Files.ReadWrite.AppFolder',
        }),
      })
      const jf = await rf.json().catch(() => ({}))
      jetonFichiers = rf.ok && jf.access_token ? (jf.access_token as string) : null
      return jetonFichiers
    }

    // 2. Mails avec pièces jointes reçus depuis la connexion (3 jours max en arrière).
    const depuis = new Date(
      Math.max(new Date(connexion.connecte_le).getTime(), Date.now() - 3 * 86400000),
    ).toISOString()
    // Pas de filtre « hasAttachments » : une photo envoyée depuis la galerie du
    // téléphone arrive souvent INTÉGRÉE au texte du mail, et Outlook considère
    // alors que le mail n'a « pas de pièce jointe ». On regarde donc chaque mail.
    const filtre = encodeURIComponent(`receivedDateTime ge ${depuis}`)
    // Boîte de réception ET courrier indésirable : beaucoup de mails de clients
    // arrivent dans les spams. Ceux-là sont signalés dans la demande.
    type Mail = {
      id: string
      subject: string | null
      from?: { emailAddress?: { name?: string; address?: string } }
      receivedDateTime: string
      bodyPreview: string | null
      spam?: boolean
    }
    // Les 100 PLUS RÉCENTS de chaque dossier (avant : les 50 plus anciens →
    // au-delà de 50 mails dans la boîte, les nouveaux n'étaient plus jamais lus).
    const mails: Mail[] = []
    for (const dossier of ['inbox', 'junkemail']) {
      const liste = await graph(
        `/me/mailFolders/${dossier}/messages?$filter=${filtre}&$orderby=receivedDateTime desc&$top=100&$select=id,subject,from,receivedDateTime,bodyPreview`,
        acces,
      )
      for (const m of (liste.value ?? []) as Mail[]) mails.push({ ...m, spam: dossier === 'junkemail' })
    }
    mails.sort((a, b) => Date.parse(a.receivedDateTime) - Date.parse(b.receivedDateTime))
    if (!mails.length) {
      await admin
        .from('outlook_connexion')
        .update({ derniere_releve: new Date().toISOString(), derniere_erreur: null })
        .eq('id', 1)
      return Response.json(bilan)
    }

    const { data: dejaVus } = await admin
      .from('impressions_mails')
      .select('message_id')
      .in(
        'message_id',
        mails.map((m) => m.id),
      )
    const vus = new Set((dejaVus ?? []).map((d) => d.message_id))

    let traites = 0
    for (const mail of mails) {
      if (vus.has(mail.id)) continue
      if (traites >= MAX_MAILS_PAR_RELEVE) break
      traites++
      const adresse = (mail.from?.emailAddress?.address ?? '').toLowerCase()
      // On « réserve » le mail d'abord : deux relèves en même temps ne
      // l'importent jamais deux fois.
      const { error: dejaPris } = await admin
        .from('impressions_mails')
        .insert({ message_id: mail.id, resultat: 'en cours', recu_le: mail.receivedDateTime })
      if (dejaPris) continue
      const noter = (resultat: string, demande_id: string | null = null) =>
        admin
          .from('impressions_mails')
          .update({ demande_id, resultat, traite_le: new Date().toISOString() })
          .eq('message_id', mail.id)
      try {
        if (EXCLUS.some((d) => adresse.endsWith('@' + d) || adresse.endsWith('.' + d))) {
          await noter('ignore : expéditeur exclu')
          bilan.ignores++
          continue
        }

        // 3. Pièces jointes.
        const pj = await graph(`/me/messages/${encodeURIComponent(mail.id)}/attachments`, acces)
        const pieces = (pj.value ?? []) as PieceJointe[]

        // Regroupement : même expéditeur, demande pas encore imprimée, premier
        // mail il y a moins de 6 h → on ajoute à cette demande (un client qui
        // envoie un fichier par mail = une seule demande, un seul PDF).
        let groupe: { id: string; fichiers: Record<string, unknown>[]; message: string | null; nb_mails: number } | null =
          null
        if (adresse) {
          const { data } = await admin
            .from('impressions_demandes')
            .select('id, fichiers, message, nb_mails')
            .eq('source', 'mail')
            .eq('statut', 'nouvelle')
            .eq('expediteur', adresse)
            .gte('cree_le', new Date(Date.parse(mail.receivedDateTime) - FENETRE_REGROUPEMENT).toISOString())
            .order('cree_le', { ascending: false })
            .limit(1)
            .maybeSingle()
          if (data && (data.fichiers as unknown[]).length < MAX_FICHIERS) groupe = data
        }
        const id = groupe?.id ?? crypto.randomUUID()
        const deja = groupe?.fichiers.length ?? 0
        const fichiers: Record<string, unknown>[] = []
        const nonPris: string[] = []
        for (const p of pieces) {
          if (p['@odata.type'] !== '#microsoft.graph.fileAttachment' || !p.contentBytes) continue
          const t = typeFichier(p.name ?? '', p.contentType)
          if (!t) {
            nonPris.push(p.name)
            continue
          }
          // Petites images intégrées au mail (logos, signatures, icônes) : ignorées.
          // Une vraie photo intégrée pèse bien plus que 40 Ko.
          if (t.type === 'image' && p.isInline && p.size < 40_000) continue
          if (deja + fichiers.length >= MAX_FICHIERS) break
          const chemin = `${id}/${String(deja + fichiers.length + 1).padStart(2, '0')}-origine.${t.ext}`
          const octets = decodeBase64(p.contentBytes)
          const { error } = await admin.storage
            .from('impressions')
            .upload(chemin, octets, { contentType: t.mime, upsert: true })
          if (error) {
            nonPris.push(`${p.name} (${error.message})`)
            continue
          }
          const base = {
            nom: (p.name ?? '').slice(0, 80),
            // Empreinte du fichier : l'appli signale les doublons (même fichier envoyé 2 fois).
            empreinte: await empreinte(octets),
          }
          if (t.type === 'word') {
            // Conversion en PDF tout de suite si possible ; sinon l'appli
            // réessaiera à l'ouverture de la demande.
            let converti: string | null = null
            const jf = await accesFichiers()
            if (jf) {
              try {
                const pdf = await wordEnPdf(jf, octets, p.name ?? 'document')
                const cheminPdf = `${id}/${String(deja + fichiers.length + 1).padStart(2, '0')}.pdf`
                const { error: e2 } = await admin.storage
                  .from('impressions')
                  .upload(cheminPdf, pdf, { contentType: 'application/pdf', upsert: true })
                if (!e2) converti = cheminPdf
              } catch (e) {
                console.error('Conversion Word', e)
              }
            }
            fichiers.push(
              converti
                ? { ...base, chemin: converti, type: 'pdf', mode: null, encre: null, original: chemin, converti: true }
                : { ...base, chemin, type: 'word', mode: null, encre: null, a_convertir: true },
            )
            continue
          }
          fichiers.push({
            ...base,
            chemin,
            type: t.type,
            mode: null,
            encre: null,
            a_traiter: t.type === 'image',
          })
        }

        if (!fichiers.length) {
          await noter(
            nonPris.length
              ? `ignore : formats non pris (${nonPris.join(', ')})`.slice(0, 300)
              : 'ignore : aucune pièce jointe ni photo',
          )
          bilan.ignores++
          continue
        }

        const nom = (mail.from?.emailAddress?.name || adresse || 'Mail').slice(0, 60)
        const alerte = nonPris.length ? ` · ⚠️ Non importé (à ouvrir dans le mail) : ${nonPris.join(', ')}` : ''
        if (groupe) {
          const nb = (groupe.nb_mails ?? 1) + 1
          const { error: erreurAjout } = await admin
            .from('impressions_demandes')
            .update({
              fichiers: [...groupe.fichiers, ...fichiers],
              nb_mails: nb,
              message: `${mail.spam || (groupe.message ?? '').includes('spams') ? '⚠️ arrivé dans les spams · ' : ''}📧 ${nb} mails regroupés · ${adresse}${alerte}`.slice(0, 300),
            })
            .eq('id', groupe.id)
          if (erreurAjout) throw new Error(erreurAjout.message)
        } else {
          const morceaux = [`📧 ${mail.subject?.trim() || '(sans objet)'}`]
          if (mail.spam) morceaux.unshift('⚠️ arrivé dans les spams')
          if (adresse) morceaux.push(adresse)
          const { error: erreurDemande } = await admin.from('impressions_demandes').insert({
            id,
            nom,
            message: (morceaux.join(' · ') + alerte).slice(0, 300),
            copies: 1,
            fichiers,
            source: 'mail',
            expediteur: adresse || null,
            nb_mails: 1,
            cree_le: mail.receivedDateTime,
          })
          if (erreurDemande) throw new Error(erreurDemande.message)
        }
        await noter('importe', id)
        bilan.importes++
      } catch (e) {
        // Échec sur ce mail : on libère la réservation pour réessayer à la prochaine relève.
        await admin.from('impressions_mails').delete().eq('message_id', mail.id)
        throw e
      }
    }

    await admin
      .from('outlook_connexion')
      .update({ derniere_releve: new Date().toISOString(), derniere_erreur: null })
      .eq('id', 1)
    return Response.json(bilan)
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e)
    console.error(message)
    await admin
      .from('outlook_connexion')
      .update({ derniere_releve: new Date().toISOString(), derniere_erreur: message.slice(0, 300) })
      .eq('id', 1)
    return Response.json({ ...bilan, erreur: message }, { status: 500 })
  }
})
