// Carpe Diem — Gestion interne
// Génération d'images de cartes (décès, anniversaire…) avec Cloudflare Workers AI
// (modèle FLUX.2 [klein], offre gratuite quotidienne). Réservé aux comptes de l'équipe.
// Secrets à définir dans Supabase : CLOUDFLARE_ACCOUNT_ID, CLOUDFLARE_API_TOKEN.
import 'jsr:@supabase/functions-js/edge-runtime.d.ts'
import { createClient } from 'jsr:@supabase/supabase-js@2'

// klein-4b par défaut (≈ 310 neurones l'image en 1280 × 1920 → une trentaine d'images par jour
// dans l'offre gratuite de 10 000 neurones) ; klein-9b en « qualité supérieure » (≈ 1 600 neurones,
// soit 5 à 6 images par jour).
const MODELES = {
  standard: '@cf/black-forest-labs/flux-2-klein-4b',
  haute: '@cf/black-forest-labs/flux-2-klein-9b',
} as const

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

function json(corps: unknown, status = 200) {
  return new Response(JSON.stringify(corps), { status, headers: { ...cors, 'Content-Type': 'application/json' } })
}

function enBase64(octets: Uint8Array): string {
  let s = ''
  for (let i = 0; i < octets.length; i += 0x8000) s += String.fromCharCode(...octets.subarray(i, i + 0x8000))
  return btoa(s)
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (req.method !== 'POST') return json({ erreur: 'Méthode non autorisée' }, 405)

  // Vérifie que l'appel vient d'un compte de l'équipe (fiche profiles).
  const auth = req.headers.get('Authorization') ?? ''
  const supabase = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, {
    global: { headers: { Authorization: auth } },
  })
  const { data: user } = await supabase.auth.getUser()
  if (!user?.user) return json({ erreur: 'Connexion requise' }, 401)
  const { data: profil } = await supabase.from('profiles').select('id').eq('id', user.user.id).maybeSingle()
  if (!profil) return json({ erreur: 'Réservé à l’équipe' }, 403)

  const compte = Deno.env.get('CLOUDFLARE_ACCOUNT_ID')
  const jeton = Deno.env.get('CLOUDFLARE_API_TOKEN')
  if (!compte || !jeton) return json({ erreur: 'Génération pas encore configurée (clés Cloudflare manquantes).' }, 503)

  let prompt = ''
  let qualite: keyof typeof MODELES = 'standard'
  // grande carte 10 × 15 (2:3, debout) ou petite carte de pub 10 × 7 (couchée) ; dimensions multiples de 16
  let taille: [number, number] = [1280, 1920]
  try {
    const corps = await req.json()
    prompt = String(corps.prompt ?? '').trim()
    if (corps.qualite === 'haute') qualite = 'haute'
    if (corps.format === 'petit') taille = [1600, 1120]
  } catch {
    /* corps invalide */
  }
  if (!prompt || prompt.length > 2000) return json({ erreur: 'Description manquante ou trop longue' }, 400)

  const form = new FormData()
  form.append('prompt', prompt)
  form.append('width', String(taille[0]))
  form.append('height', String(taille[1]))
  form.append('seed', String(Math.floor(Math.random() * 2_000_000_000)))

  const rep = await fetch(`https://api.cloudflare.com/client/v4/accounts/${compte}/ai/run/${MODELES[qualite]}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${jeton}` },
    body: form,
  })

  const type = rep.headers.get('content-type') ?? ''
  if (!rep.ok) {
    const texte = await rep.text()
    console.error('Cloudflare', rep.status, texte.slice(0, 500))
    const quota = rep.status === 429 || /neuron|limit|quota/i.test(texte)
    return json(
      { erreur: quota ? 'Limite gratuite du jour atteinte : réessayez demain.' : `Cloudflare a refusé (${rep.status}).` },
      502,
    )
  }
  if (type.startsWith('image/')) {
    return json({ image: enBase64(new Uint8Array(await rep.arrayBuffer())), type })
  }
  const corps = await rep.json()
  const image = corps?.result?.image ?? corps?.image
  if (!image) {
    console.error('Réponse inattendue', JSON.stringify(corps).slice(0, 500))
    return json({ erreur: 'Réponse inattendue de Cloudflare' }, 502)
  }
  return json({ image, type: 'image/jpeg' })
})
