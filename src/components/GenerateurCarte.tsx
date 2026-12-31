// Création d'une carte avec l'IA (Cloudflare Workers AI via la fonction Supabase « generer-carte »).
// L'IA fait l'illustration SANS texte ; le texte (« Sincères condoléances »…) et la signature
// « By Carpe Diem » sont écrits ensuite par l'appli, en belle écriture, pour un résultat net.

import { useState } from 'react'
import { EditeurTexte, exporterCarte, reglagesParDefaut, type ReglagesTexte } from './EditeurTexteCarte'
import { EditeurPub, exporterPub, pubParDefaut, TEXTES_PUB, type ReglagesPub } from './EditeurPubCarte'
import { supabase } from '../lib/supabase'
import { useAuth } from '../contexts/AuthContext'
import { BUCKET_CARTES, FORMATS, chargerImageDepuis, ratioFormat, type DossierCartes, type FormatCarte } from '../lib/cartesVoeux'

// Chaque occasion a une liste de sujets variés [français, anglais pour l'IA] : à chaque
// génération on en tire un au hasard, avec une palette, un cadrage et une lumière au hasard,
// pour éviter d'avoir toujours la même image (ex. toujours un nounours pour une naissance).
type Sujet = [string, string]
type Occasion = { cle: string; nom: string; texte: string; ambiance: string; mots: string[]; sujets: Sujet[] }

const OCCASIONS: Occasion[] = [
  { cle: 'deces', nom: 'Décès', texte: 'Sincères\ncondoléances', mots: ['décès', 'deces', 'condol', 'deuil'],
    ambiance: 'sympathy card, serene, respectful, peaceful and comforting mood',
    sujets: [
      ['Lys blancs et bougie', 'white lilies beside a softly glowing candle'],
      ['Arbre seul sur une colline au lever du soleil', 'a lone tree on a gentle hill at sunrise, mist in the valley'],
      ['Plume blanche', 'a single white feather floating in soft light'],
      ['Colombe en vol', 'a white dove flying through soft clouds'],
      ['Lac calme à l’aube', 'a calm lake at dawn with mirror reflections and light fog'],
      ['Chemin de forêt baigné de lumière', 'a forest path with sunbeams filtering through the trees'],
      ['Roses blanches et gouttes de rosée', 'white roses with dew drops'],
      ['Mer au coucher du soleil', 'a peaceful sea at sunset, gentle waves, golden sky'],
      ['Phare dans la brume', 'a distant lighthouse in soft evening mist'],
      ['Pissenlit qui s’envole', 'a dandelion releasing seeds in the wind against a soft sky'],
      ['Montagnes au-dessus des nuages', 'mountain peaks above a sea of clouds at dawn'],
      ['Branches d’olivier', 'olive branches with soft Mediterranean light'],
      ['Papillon bleu sur une fleur', 'a delicate blue butterfly resting on a white flower'],
      ['Lanternes qui s’envolent', 'paper lanterns rising into a twilight sky'],
    ] },
  { cle: 'anniversaire', nom: 'Anniversaire', texte: 'Joyeux\nanniversaire', mots: ['anniv'],
    ambiance: 'birthday card, joyful, festive, celebratory mood',
    sujets: [
      ['Gâteau avec bougies', 'a beautiful layered birthday cake with lit candles'],
      ['Ballons multicolores', 'a bunch of colorful balloons floating in the sky'],
      ['Cadeaux et rubans', 'wrapped gift boxes with silk ribbons and bows'],
      ['Feux d’artifice', 'colorful fireworks over a city at night'],
      ['Champagne et paillettes', 'champagne glasses with sparkling bubbles and gold confetti'],
      ['Bouquet de fleurs des champs', 'a cheerful bouquet of wildflowers'],
      ['Fête dans un jardin', 'a garden party with string lights and bunting flags'],
      ['Cupcakes colorés', 'colorful cupcakes with sprinkles'],
      ['Animaux qui font la fête', 'cute woodland animals with party hats'],
      ['Confettis et serpentins', 'an explosion of confetti and streamers'],
      ['Montgolfières', 'hot air balloons in a bright sky'],
      ['Tournesols au soleil', 'sunflowers under a bright summer sky'],
      ['Macarons et douceurs', 'pastel macarons and sweet treats on a table'],
      ['Ciel étoilé et étoile filante', 'a starry night sky with a shooting star'],
    ] },
  { cle: 'bapteme', nom: 'Baptême', texte: 'Joyeux\nbaptême', mots: ['bapt'],
    ambiance: 'christening card, gentle, pure, blessed and peaceful mood',
    sujets: [
      ['Colombe blanche', 'a white dove with an olive branch'],
      ['Petits chaussons de bébé', 'tiny knitted baby shoes'],
      ['Ange gardien endormi', 'a sleeping little guardian angel on a cloud'],
      ['Croix délicate et fleurs', 'a delicate small cross surrounded by white flowers'],
      ['Gouttes d’eau et lumière', 'water drops and soft light rays in a baptismal font'],
      ['Couronne de fleurs blanches', 'a wreath of white flowers and greenery'],
      ['Agneau dans un pré', 'a little lamb in a spring meadow'],
      ['Nuages et rayons de soleil', 'soft clouds with heavenly sun rays'],
      ['Chapelle de campagne', 'a small countryside chapel among flowers'],
      ['Bougie de baptême', 'a decorated baptism candle with a ribbon'],
      ['Papillons pastel', 'pastel butterflies in soft light'],
      ['Branche de coton', 'cotton flower branches in soft light'],
    ] },
  { cle: 'naissance', nom: 'Naissance', texte: 'Bienvenue\nbébé', mots: ['naiss', 'bébé', 'bebe'],
    ambiance: 'newborn baby card, tender, sweet, joyful mood',
    sujets: [
      ['Lune et étoiles endormies', 'a sleepy crescent moon with little stars'],
      ['Cigogne qui livre un bébé', 'a stork carrying a little bundle through the sky'],
      ['Petits pieds de bébé', 'tiny baby feet wrapped in a soft knitted blanket'],
      ['Faon dans la forêt', 'a baby deer fawn in a flowery forest'],
      ['Mobile d’animaux', 'a baby mobile with felt animals and clouds'],
      ['Montgolfières pastel', 'pastel hot air balloons floating among clouds'],
      ['Lapin dans les fleurs', 'a little bunny among spring flowers'],
      ['Arc-en-ciel et nuages', 'a soft rainbow with fluffy clouds'],
      ['Berceau en osier', 'a wicker cradle with soft linen and flowers'],
      ['Baleine et vagues douces', 'a cute baby whale swimming in gentle waves'],
      ['Éléphanteau', 'a baby elephant with a balloon'],
      ['Renard endormi', 'a little fox curled up asleep under the stars'],
      ['Nid avec oisillons', 'a bird nest with tiny chicks and blossoms'],
      ['Petit bateau en papier', 'a little paper boat on calm water'],
      ['Ourson en peluche', 'a vintage plush teddy bear'],
    ] },
  { cle: 'communion', nom: 'Communion', texte: 'Belle\ncommunion', mots: ['commun'],
    ambiance: 'first communion card, spiritual, luminous, peaceful mood',
    sujets: [
      ['Calice doré et hostie', 'a golden chalice with a host and soft light'],
      ['Vitrail coloré', 'a colorful church stained glass window with sunlight'],
      ['Colombe et rayons de lumière', 'a dove in rays of heavenly light'],
      ['Épis de blé et raisins', 'wheat ears and grapes in warm light'],
      ['Croix et lys', 'a simple cross with white lilies'],
      ['Chapelet et fleurs', 'a rosary with white flowers'],
      ['Église au soleil couchant', 'a church at golden sunset'],
      ['Bougies dans une église', 'candles glowing in a quiet church'],
      ['Agneau et fleurs', 'a lamb among white flowers'],
      ['Poisson symbole et vagues', 'a stylized fish symbol with gentle waves'],
    ] },
  { cle: 'mariage', nom: 'Mariage', texte: 'Félicitations\naux mariés', mots: ['mariage', 'mari'],
    ambiance: 'wedding card, romantic, elegant, joyful mood',
    sujets: [
      ['Alliances dorées', 'two golden wedding rings on silk'],
      ['Roses blanches et pivoines', 'white roses and blush peonies'],
      ['Deux colombes', 'two white doves facing each other'],
      ['Arche fleurie', 'a floral wedding arch in a garden'],
      ['Cœurs entrelacés', 'two intertwined hearts made of flowers'],
      ['Couple au coucher du soleil (silhouette)', 'a couple silhouette at sunset on a beach'],
      ['Champagne et pétales', 'champagne glasses with rose petals'],
      ['Voile de mariée et bouquet', 'a bridal veil and a bouquet on a chair'],
      ['Cygnes formant un cœur', 'two swans forming a heart on a lake'],
      ['Pièce montée', 'an elegant tiered wedding cake'],
      ['Village méditerranéen fleuri', 'a Mediterranean village street decorated with flowers'],
      ['Lanternes et guirlandes lumineuses', 'lanterns and fairy lights at an evening garden reception'],
    ] },
  { cle: 'fetes', nom: 'Fêtes', texte: 'Joyeuses\nfêtes', mots: ['fête', 'fete', 'noël', 'noel', 'année', 'annee', 'voeux', 'vœux'],
    ambiance: 'Christmas and New Year card, festive, warm, magical mood',
    sujets: [
      ['Boules de Noël dorées', 'golden Christmas ornaments on pine branches'],
      ['Village sous la neige', 'a snowy village at night with warm windows'],
      ['Sapin illuminé', 'a decorated Christmas tree with glowing lights'],
      ['Feux d’artifice du Nouvel An', 'New Year fireworks over a harbor'],
      ['Renne dans la forêt enneigée', 'a reindeer in a snowy forest'],
      ['Couronne de l’Avent', 'an advent wreath with candles and pine cones'],
      ['Cheminée et chaussettes', 'a cozy fireplace with stockings'],
      ['Flocons de neige', 'delicate snowflakes on a dark blue background'],
      ['Champagne et horloge à minuit', 'champagne and a clock at midnight with confetti'],
      ['Chalet de montagne', 'a mountain chalet in snow under the northern lights'],
      ['Rouge-gorge sur une branche', 'a robin on a snowy branch with holly'],
      ['Pain d’épices et biscuits', 'gingerbread cookies and spices'],
      ['Étoile de Bethléem', 'a bright star over a desert night sky'],
    ] },
  { cle: 'merci', nom: 'Merci', texte: 'Merci', mots: ['merci', 'remerc'],
    ambiance: 'thank you card, warm, grateful, elegant mood',
    sujets: [
      ['Bouquet de fleurs', 'an elegant bouquet of mixed flowers'],
      ['Tasse de café et fleurs', 'a cup of coffee with a small flower bouquet'],
      ['Champ de lavande', 'a lavender field in warm light'],
      ['Cœur en pétales', 'a heart shape made of flower petals'],
      ['Coquelicots', 'red poppies in a wheat field'],
      ['Oiseaux sur une branche fleurie', 'little birds on a blossoming branch'],
      ['Agrumes et feuillage', 'lemons and orange blossoms'],
      ['Cadeau et ruban', 'a small gift box with a silk ribbon'],
      ['Paquets cadeaux emballés', 'beautifully wrapped gift boxes with kraft paper and twine'],
      ['Cigare et briquet sur du cuir', 'a cigar and a lighter on leather'],
      ['Café et croissant', 'a coffee cup and a croissant'],
      ['Ballons et confettis', 'balloons and confetti'],
      ['Agrumes et mimosa', 'mimosa and lemon branches'],
      ['Étoiles dorées', 'golden stars and sparkles'],
      ['Ruban de satin rouge', 'a red satin ribbon bow'],
      ['Mer turquoise', 'turquoise Mediterranean sea'],
    ] },
  { cle: 'autre', nom: 'Autre', texte: '', mots: [], ambiance: 'elegant greeting card',
    sujets: [
      ['Fleurs élégantes', 'elegant flowers'],
      ['Paysage méditerranéen', 'a Mediterranean coastal landscape'],
      ['Motif doré abstrait', 'an abstract golden pattern'],
      ['Ciel au coucher du soleil', 'a colorful sunset sky'],
    ] },
]

// Styles : « Surprise » tire un style différent à chaque génération.
const STYLES = [
  { cle: 'surprise', nom: '🎲 Surprise', prompt: '' },
  { cle: 'photo', nom: 'Photo réaliste', prompt: 'photorealistic photography, high detail, shallow depth of field, soft bokeh' },
  { cle: 'aquarelle', nom: 'Aquarelle', prompt: 'soft watercolor painting on textured paper, delicate washes' },
  { cle: 'dore', nom: 'Élégant doré', prompt: 'luxurious elegant illustration, cream tones with gold foil accents' },
  { cle: 'huile', nom: 'Peinture', prompt: 'impressionist oil painting, visible brush strokes' },
  { cle: 'pastel', nom: 'Pastel', prompt: 'soft chalk pastel drawing, dreamy and grainy' },
  { cle: 'papier', nom: 'Papier découpé', prompt: 'layered paper cut art, 3D paper craft, soft shadows' },
  { cle: 'gravure', nom: 'Gravure ancienne', prompt: 'vintage botanical engraving, fine ink lines, aged paper' },
  { cle: 'enfant', nom: 'Illustration douce', prompt: 'cute children’s book illustration, soft gouache' },
  { cle: 'mini', nom: 'Minimaliste', prompt: 'minimalist modern design, flat shapes, lots of empty space' },
  { cle: 'artdeco', nom: 'Art déco', prompt: 'art deco style, geometric gold lines, elegant symmetry' },
]

const PALETTES = [
  'soft pastel palette', 'warm golden and cream tones', 'cool blue and silver tones', 'earthy terracotta and sage green',
  'blush pink and ivory', 'deep jewel tones', 'monochrome with one accent color', 'fresh spring colors',
  'muted vintage colors', 'lavender and soft lilac', 'Mediterranean blue and white', 'autumn warm colors',
]
const CADRAGES = [
  'centered composition', 'subject placed off-center with negative space', 'close-up detail', 'wide scenic view',
  'top-down flat lay', 'framed by an elegant border of leaves', 'soft vignette around the subject',
]
const LUMIERES = ['morning light', 'golden hour light', 'soft diffused light', 'candlelight glow', 'bright airy daylight', 'twilight blue hour']

// Thèmes / ambiances (saisons, fêtes, univers du tabac…) : ils remplacent les sujets de l'occasion
// par les leurs, l'occasion (« Merci », « Anniversaire »…) gardant le texte et l'ambiance générale.
type Theme = { cle: string; nom: string; ambiance: string; sujets: Sujet[]; mois?: number[] }

const THEMES: Theme[] = [
  { cle: 'nouvel-an', nom: '🥂 Début d’année', mois: [1], ambiance: 'New Year, fresh start, sparkling and elegant',
    sujets: [['Coupes de champagne et paillettes', 'champagne flutes with golden sparkles'], ['Feux d’artifice', 'fireworks in a night sky'], ['Horloge à minuit', 'a vintage clock at midnight with confetti'], ['Calendrier neuf et café', 'a fresh new calendar with a coffee cup'], ['Ballons dorés', 'golden and silver balloons'], ['Lever de soleil sur la mer', 'first sunrise of the year over the sea']] },
  { cle: 'hiver', nom: '❄️ Hiver cosy', mois: [1, 2], ambiance: 'cozy winter, warm and snug',
    sujets: [['Tasse fumante et plaid', 'a steaming mug on a knitted blanket'], ['Montagne enneigée', 'snowy mountains at dawn'], ['Flocons de neige', 'delicate snowflakes'], ['Chalet sous la neige', 'a wooden chalet under snow with warm windows'], ['Bonnet et écharpe en laine', 'a wool beanie and scarf'], ['Bois de cheminée et bougies', 'firewood and candles by a fireplace']] },
  { cle: 'valentin', nom: '❤️ Saint-Valentin', mois: [2], ambiance: 'romantic Valentine’s Day',
    sujets: [['Cœurs en papier', 'paper hearts'], ['Roses rouges', 'red roses'], ['Boîte de chocolats', 'a heart-shaped box of chocolates'], ['Lettre d’amour', 'a love letter with a wax seal'], ['Bougies et pétales', 'candles and rose petals']] },
  { cle: 'printemps', nom: '🌷 Printemps', mois: [3, 4, 5], ambiance: 'fresh spring, light and joyful',
    sujets: [['Branches de cerisier en fleurs', 'cherry blossom branches'], ['Tulipes', 'colorful tulips'], ['Oiseaux et nids', 'little birds and a nest'], ['Papillons', 'butterflies among flowers'], ['Prairie fleurie', 'a flower meadow'], ['Mimosa', 'mimosa branches in sunlight']] },
  { cle: 'paques', nom: '🐣 Pâques', mois: [3, 4], ambiance: 'Easter, cheerful pastel spring',
    sujets: [['Œufs en chocolat', 'chocolate eggs'], ['Lapin de Pâques', 'an Easter bunny'], ['Œufs peints', 'painted Easter eggs in a basket'], ['Poussins', 'cute chicks among flowers']] },
  { cle: 'meres', nom: '💐 Fête des mères', mois: [5], ambiance: 'Mother’s Day, tender and elegant',
    sujets: [['Bouquet de pivoines', 'a peony bouquet'], ['Parfum et fleurs', 'a perfume bottle with flowers'], ['Cœur fleuri', 'a heart made of flowers'], ['Thé et pâtisseries', 'tea and pastries']] },
  { cle: 'peres', nom: '👔 Fête des pères', mois: [6], ambiance: 'Father’s Day, classy and warm',
    sujets: [['Cravate et montre', 'a tie and a wristwatch'], ['Cigare et whisky', 'a cigar and a glass of whisky'], ['Outils vintage', 'vintage tools on wood'], ['Barbecue et jardin', 'a garden barbecue'], ['Briquet de luxe', 'a luxury lighter on leather']] },
  { cle: 'ete', nom: '☀️ Été', mois: [6, 7, 8], ambiance: 'sunny summer, bright and relaxed',
    sujets: [['Plage et parasol', 'a beach with a parasol'], ['Glaces et sorbets', 'ice creams'], ['Citrons et agrumes', 'lemons and citrus'], ['Palmiers et soleil', 'palm trees and sun'], ['Lunettes de soleil et chapeau', 'sunglasses and a straw hat'], ['Pastèque', 'watermelon slices'], ['Coucher de soleil sur la mer', 'sunset over the sea']] },
  { cle: 'corse', nom: '🏝️ Corse & Méditerranée', ambiance: 'Corsica and the Mediterranean, sunny and authentic',
    sujets: [['Îles Sanguinaires au coucher du soleil', 'rocky islands at sunset off a Mediterranean coast'], ['Maquis et immortelles', 'Mediterranean scrubland with yellow wild flowers'], ['Port et bateaux de pêche', 'a small harbor with fishing boats'], ['Village perché', 'a hilltop stone village'], ['Oliviers', 'old olive trees'], ['Eau turquoise et rochers', 'turquoise water and granite rocks'], ['Citadelle au bord de mer', 'a seaside citadel']] },
  { cle: 'automne', nom: '🍂 Automne', mois: [9, 10, 11], ambiance: 'warm autumn',
    sujets: [['Feuilles d’érable', 'maple leaves'], ['Châtaignes', 'chestnuts'], ['Citrouilles', 'pumpkins'], ['Forêt dorée', 'a golden forest'], ['Champignons et mousse', 'mushrooms and moss'], ['Pluie et parapluie', 'an umbrella in the rain']] },
  { cle: 'halloween', nom: '🎃 Halloween', mois: [10], ambiance: 'fun Halloween, spooky but friendly',
    sujets: [['Citrouilles sculptées', 'carved pumpkins'], ['Chauves-souris et lune', 'bats and a full moon'], ['Bonbons', 'candies'], ['Fantôme mignon', 'a cute little ghost']] },
  { cle: 'noel', nom: '🎄 Noël & fêtes', mois: [11, 12], ambiance: 'Christmas, magical and festive',
    sujets: [['Boules et sapin', 'Christmas ornaments on fir branches'], ['Paquets cadeaux', 'wrapped gifts with ribbons'], ['Père Noël', 'Santa Claus'], ['Village enneigé', 'a snowy village'], ['Renne', 'a reindeer'], ['Pain d’épices', 'gingerbread cookies'], ['Guirlandes lumineuses', 'string lights bokeh']] },
  { cle: 'festif', nom: '🎉 Festif', ambiance: 'festive party, colorful and joyful',
    sujets: [['Confettis', 'confetti and streamers'], ['Ballons', 'colorful balloons'], ['Cotillons', 'party hats and noisemakers'], ['Champagne', 'champagne bottle popping'], ['Boule à facettes', 'a disco ball with lights']] },
  { cle: 'chic', nom: '✨ Chic & doré', ambiance: 'luxurious, elegant, black and gold',
    sujets: [['Motifs art déco dorés', 'golden art deco patterns'], ['Marbre et or', 'marble with gold veins'], ['Ruban de satin', 'a satin ribbon on black'], ['Perles et bijoux', 'pearls and jewelry'], ['Plumes dorées', 'golden feathers']] },
  { cle: 'cigare', nom: '🚬 Cigare & lounge', ambiance: 'cigar lounge, warm, classy, wood and leather',
    sujets: [['Cigare et volute de fumée', 'a cigar with a wisp of smoke'], ['Cave à cigares', 'a wooden cigar humidor'], ['Whisky et glaçons', 'a glass of whisky with ice'], ['Fauteuil club en cuir', 'a leather club chair'], ['Briquet et coupe-cigare', 'a lighter and a cigar cutter'], ['Feuilles de tabac', 'dried tobacco leaves']] },
  { cle: 'presse', nom: '📰 Presse & rétro', ambiance: 'vintage press, newspapers, retro',
    sujets: [['Journaux anciens', 'vintage newspapers'], ['Kiosque parisien', 'a Parisian newsstand'], ['Machine à écrire', 'a vintage typewriter'], ['Magazines et café', 'magazines and a coffee cup'], ['Cartes postales anciennes', 'old postcards']] },
  { cle: 'cafe', nom: '☕ Café & douceurs', ambiance: 'cozy café, warm and gourmet',
    sujets: [['Tasse de café', 'a cup of coffee with latte art'], ['Croissants', 'croissants'], ['Macarons', 'pastel macarons'], ['Chocolat chaud', 'hot chocolate with marshmallows']] },
  { cle: 'nature', nom: '🌿 Nature & botanique', ambiance: 'natural, calm, botanical',
    sujets: [['Feuillage d’eucalyptus', 'eucalyptus leaves'], ['Fougères', 'ferns'], ['Fleurs séchées', 'dried flowers'], ['Forêt brumeuse', 'a misty forest'], ['Cactus et plantes', 'cactus and succulents']] },
  { cle: 'mer', nom: '⚓ Bord de mer', ambiance: 'seaside, nautical, fresh',
    sujets: [['Coquillages', 'seashells on sand'], ['Voilier', 'a sailboat'], ['Phare', 'a lighthouse'], ['Ancre et cordage', 'an anchor and rope'], ['Vagues', 'ocean waves']] },
  { cle: 'retro', nom: '📻 Rétro années 50-70', ambiance: 'retro vintage 1950s to 1970s',
    sujets: [['Tourne-disque', 'a record player with vinyl'], ['Voiture ancienne', 'a vintage car'], ['Motifs géométriques 70s', '1970s geometric patterns'], ['Juke-box', 'a jukebox']] },
  { cle: 'graphique', nom: '🔷 Moderne graphique', ambiance: 'modern graphic design, bold shapes',
    sujets: [['Formes géométriques', 'bold geometric shapes'], ['Vagues abstraites', 'abstract waves'], ['Dégradés colorés', 'colorful gradients'], ['Terrazzo', 'terrazzo pattern']] },
  { cle: 'etoiles', nom: '🌙 Nuit étoilée', ambiance: 'magical starry night',
    sujets: [['Lune et étoiles', 'moon and stars'], ['Voie lactée', 'the milky way'], ['Lanternes', 'floating lanterns'], ['Aurore boréale', 'northern lights']] },
  { cle: 'enfants', nom: '🧸 Pour les enfants', ambiance: 'playful and cute for children',
    sujets: [['Animaux mignons', 'cute animals'], ['Dinosaures', 'friendly dinosaurs'], ['Licorne', 'a unicorn'], ['Fusée et planètes', 'a rocket and planets'], ['Jouets en bois', 'wooden toys']] },
]

const auHasard = <T,>(t: T[]): T => t[Math.floor(Math.random() * t.length)]
function autreSujetDans(liste: Sujet[], actuel?: Sujet): Sujet {
  if (liste.length < 2) return liste[0]
  let s = auHasard(liste)
  while (s === actuel) s = auHasard(liste)
  return s
}
function autreSujet(o: Occasion, actuel?: Sujet): Sujet {
  return autreSujetDans(o.sujets, actuel)
}
/** Thème de saison pour « Selon la saison » : un des thèmes du mois en cours, au hasard. */
function themeDeSaison(): Theme {
  const m = new Date().getMonth() + 1
  return auHasard(THEMES.filter((t) => t.mois?.includes(m)))
}

function occasionPour(dossier: DossierCartes | null, nomFamille?: string): Occasion {
  const nom = (nomFamille ?? dossier?.nom ?? '').toLowerCase()
  return OCCASIONS.find((o) => o.mots.some((m) => nom.includes(m))) ?? OCCASIONS[OCCASIONS.length - 1]
}

export default function GenerateurCarte({
  dossier,
  nomFamille,
  formatInitial = 'grand',
  onFermer,
  onAjoute,
}: {
  dossier: DossierCartes | null
  /** Pour un sous-dossier : « Anniversaire Enfant » (sert à deviner l'occasion et le thème) */
  nomFamille?: string
  formatInitial?: FormatCarte
  onFermer: () => void
  onAjoute: () => void
}) {
  const [format, setFormat] = useState<FormatCarte>(formatInitial)
  const { profile } = useAuth()
  const [occasion, setOccasion] = useState<Occasion>(() => occasionPour(dossier, nomFamille))
  const [style, setStyle] = useState(STYLES[0])
  const [idee, setIdee] = useState('')
  const [sujet, setSujet] = useState<Sujet>(() =>
    /enfant|kid|bébé|bebe/i.test(nomFamille ?? dossier?.nom ?? '')
      ? autreSujetDans(THEMES.find((t) => t.cle === 'enfants')!.sujets)
      : autreSujet(occasionPour(dossier, nomFamille)),
  )
  // Thème : 'aucun' = sujets de l'occasion ; 'saison' = thème du mois ; 'perso' = thème écrit à la main
  // Un sous-dossier « Enfant » part directement sur le thème enfants
  const [themeCle, setThemeCle] = useState<string>(() => (/enfant|kid|bébé|bebe/i.test(nomFamille ?? dossier?.nom ?? '') ? 'enfants' : 'aucun'))
  const [themeSaison, setThemeSaison] = useState<Theme>(() => themeDeSaison())
  const [themePerso, setThemePerso] = useState('')
  const theme: Theme | null =
    themeCle === 'saison' ? themeSaison : themeCle === 'aucun' || themeCle === 'perso' ? null : THEMES.find((t) => t.cle === themeCle) ?? null
  const sujetSuivant = (actuel?: Sujet) => (theme ? autreSujetDans(theme.sujets, actuel) : autreSujet(occasion, actuel))
  function choisirTheme(cle: string) {
    setThemeCle(cle)
    const t = cle === 'saison' ? themeDeSaison() : THEMES.find((x) => x.cle === cle)
    if (cle === 'saison' && t) setThemeSaison(t)
    setSujet(t ? autreSujetDans(t.sujets) : autreSujet(occasion))
  }
  const [styleTire, setStyleTire] = useState<string | null>(null)
  const [hauteQualite, setHauteQualite] = useState(false)
  const [reglages, setReglages] = useState<ReglagesTexte>(() => reglagesParDefaut(occasionPour(dossier, nomFamille).texte))
  // Petite carte de pub (cadeaux) : bloc « Tabac • Presse • Concept Store / Carpe Diem / … / adresse »
  const [pub, setPub] = useState<ReglagesPub>(() => pubParDefaut(occasionPour(dossier, nomFamille).cle))
  const [img, setImg] = useState<HTMLImageElement | null>(null)
  const [fond, setFond] = useState<Blob | null>(null)
  const [travail, setTravail] = useState<string | null>(null)
  const [erreur, setErreur] = useState<string | null>(null)

  function choisirOccasion(o: Occasion) {
    setOccasion(o)
    if (!theme) setSujet(autreSujet(o))
    setReglages((r) => ({ ...r, texte: o.texte }))
    setPub((p) => ({ ...p, ...(TEXTES_PUB[o.cle] ?? TEXTES_PUB.autre) }))
  }

  async function generer() {
    setErreur(null)
    setTravail('L’IA dessine la carte… (10 à 30 secondes)')
    const zone = reglages.y < 0.4 ? 'top' : reglages.y > 0.6 ? 'bottom' : 'center'
    const st = style.cle === 'surprise' ? auHasard(STYLES.slice(1)) : style
    setStyleTire(style.cle === 'surprise' ? st.nom : null)
    const prompt = [
      `${occasion.ambiance}.`,
      themeCle === 'perso' && themePerso.trim()
        ? `Theme and mood: ${themePerso.trim()}.`
        : theme
          ? `Theme and mood: ${theme.ambiance}.`
          : '',
      idee.trim()
        ? `Main subject: ${idee.trim()}.`
        : themeCle === 'perso' && themePerso.trim()
          ? `Main subject: decorative elements matching the theme "${themePerso.trim()}".`
          : `Main subject: ${sujet[1]}.`,
      `Style: ${st.prompt}. ${auHasard(PALETTES)}, ${auHasard(CADRAGES)}, ${auHasard(LUMIERES)}.`,
      format === 'petit'
        ? `Small horizontal landscape advertising card for gift wrapping. Decorative elements only along the edges and corners, mostly on the ${
            pub.x < 0.45 ? 'right' : pub.x > 0.55 ? 'left' : 'left and right'
          } side; a large calm, plain, softly lit empty area on the ${
            pub.x < 0.45 ? 'left two thirds' : pub.x > 0.55 ? 'right two thirds' : 'center'
          } of the card to hold text.`
        : `Vertical portrait greeting card, beautiful balanced composition, keep a calm, softly blurred empty area in the ${zone} third of the image for a title.`,
      'Absolutely no text, no letters, no words, no numbers, no watermark, no signature.',
    ]
      .filter(Boolean)
      .join(' ')
    try {
      const { data, error } = await supabase.functions.invoke('generer-carte', {
        body: { prompt, qualite: hauteQualite ? 'haute' : 'standard', format },
      })
      if (error) {
        let msg = error.message
        try {
          const corps = await (error as { context?: Response }).context?.json()
          if (corps?.erreur) msg = corps.erreur
        } catch {
          /* rien */
        }
        throw new Error(msg)
      }
      if (!data?.image) throw new Error(data?.erreur ?? 'Pas d’image reçue')
      const url = `data:${data.type ?? 'image/jpeg'};base64,${data.image}`
      const image = await chargerImageDepuis(url)
      setFond(await (await fetch(url)).blob())
      setImg(image)
      setSujet((s) => sujetSuivant(s)) // la prochaine image partira sur un autre sujet
    } catch (e) {
      setErreur(e instanceof Error ? e.message : 'Génération impossible')
    } finally {
      setTravail(null)
    }
  }

  async function garder() {
    if (!img || !fond || !profile) return
    setTravail('Enregistrement de la carte…')
    setErreur(null)
    try {
      const { blob, w, h } = format === 'petit' ? await exporterPub(img, pub) : await exporterCarte(img, reglages, ratioFormat(format))
      const id = crypto.randomUUID()
      const chemin = `${id}.jpg`
      const fond_chemin = `${id}-fond.${fond.type === 'image/png' ? 'png' : 'jpg'}`
      const { error: e0 } = await supabase.storage
        .from(BUCKET_CARTES)
        .upload(fond_chemin, fond, { contentType: fond.type || 'image/jpeg' })
      if (e0) throw new Error(e0.message)
      const { error: e1 } = await supabase.storage.from(BUCKET_CARTES).upload(chemin, blob, { contentType: 'image/jpeg' })
      if (e1) throw new Error(e1.message)
      const texte = format === 'petit' ? pub.message : reglages.texte
      const titre = (texte.replace(/\s*\n\s*/g, ' ').trim() || occasion.nom).slice(0, 60) + ` · ${format === 'petit' ? 'pub ' : ''}${style.nom}`
      const { error: e2 } = await supabase.from('cartes_voeux').insert({
        titre: titre.slice(0, 80),
        chemin,
        fond_chemin,
        reglages: format === 'petit' ? pub : reglages,
        format,
        largeur: w,
        hauteur: h,
        ajoute_par: profile.id,
        dossier_id: dossier?.id ?? null,
      })
      if (e2) throw new Error(e2.message)
      onAjoute()
      onFermer()
    } catch (e) {
      setErreur(e instanceof Error ? e.message : 'Enregistrement impossible')
    } finally {
      setTravail(null)
    }
  }

  const puce = (actif: boolean) =>
    `rounded-full px-3 py-1.5 text-sm border ${actif ? 'bg-havane text-white border-havane' : 'bg-white text-havane border-havane/30'}`

  return (
    <div className="fixed inset-0 z-50 bg-black/50 flex items-end sm:items-center justify-center" onClick={onFermer}>
      <div
        className="bg-creme w-full sm:max-w-md max-h-[94vh] overflow-y-auto rounded-t-2xl sm:rounded-2xl p-4 space-y-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <h2 className="font-semibold text-havane text-lg">✨ Créer une carte avec l’IA</h2>
          <button onClick={onFermer} className="text-2xl leading-none text-encre/50 px-2" aria-label="Fermer">
            ×
          </button>
        </div>

        <div className="space-y-2">
          <p className="text-sm font-medium">Taille</p>
          <div className="grid grid-cols-2 gap-2">
            {(['grand', 'petit'] as FormatCarte[]).map((f) => (
              <button
                key={f}
                onClick={() => {
                  if (f !== format) {
                    setFormat(f)
                    setImg(null) // l'image déjà faite n'a pas les bonnes proportions
                    setFond(null)
                  }
                }}
                className={`rounded-xl border px-2 py-2 text-sm text-left ${
                  format === f ? 'bg-havane text-white border-havane' : 'bg-white text-havane border-havane/30'
                }`}
              >
                <b>{f === 'grand' ? 'Grande carte' : 'Petite carte de pub (cadeaux)'}</b>
                <span className="block text-xs opacity-80">
                  {FORMATS[f].court} cm · {FORMATS[f].parFeuille} par feuille
                </span>
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-2">
          <p className="text-sm font-medium">Occasion</p>
          <div className="flex flex-wrap gap-2">
            {OCCASIONS.map((o) => (
              <button key={o.cle} onClick={() => choisirOccasion(o)} className={puce(occasion.cle === o.cle)}>
                {o.nom}
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-2">
          <p className="text-sm font-medium">Style</p>
          <div className="flex flex-wrap gap-2">
            {STYLES.map((s) => (
              <button key={s.cle} onClick={() => setStyle(s)} className={puce(style.cle === s.cle)}>
                {s.nom}
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-2">
          <p className="text-sm font-medium">Thème</p>
          <div className="flex gap-2 overflow-x-auto pb-1 -mx-1 px-1">
            {[
              { cle: 'aucun', nom: 'Classique' },
              { cle: 'saison', nom: '📅 Selon la saison' },
              ...THEMES,
              { cle: 'perso', nom: '✍️ Mon thème' },
            ].map((t) => (
              <button key={t.cle} onClick={() => choisirTheme(t.cle)} className={`${puce(themeCle === t.cle)} whitespace-nowrap shrink-0`}>
                {t.nom}
              </button>
            ))}
          </div>
          {themeCle === 'saison' && (
            <p className="text-xs text-encre/60">
              Ce mois-ci : <b>{themeSaison.nom}</b>{' '}
              <button onClick={() => choisirTheme('saison')} className="text-havane underline">
                🎲 un autre thème de saison
              </button>
            </p>
          )}
          {themeCle === 'perso' && (
            <input
              value={themePerso}
              onChange={(e) => setThemePerso(e.target.value)}
              placeholder="ex. : festif tropical, soirée jazz, rentrée des classes, plage corse au coucher du soleil…"
              className="w-full border rounded-lg px-3 py-2"
            />
          )}
        </div>

        {!idee.trim() && themeCle !== 'perso' && (
          <div className="flex items-center gap-2 bg-white rounded-xl p-3 text-sm">
            <span className="flex-1">
              <span className="text-encre/50">{img ? 'Prochain sujet : ' : 'Sujet : '}</span>
              {sujet[0]}
            </span>
            <button onClick={() => setSujet((s) => sujetSuivant(s))} className="text-havane font-medium">
              🎲 Autre
            </button>
          </div>
        )}

        <div className="space-y-1">
          <p className="text-sm font-medium">Votre idée à la place (facultatif)</p>
          <input
            value={idee}
            onChange={(e) => setIdee(e.target.value)}
            placeholder="ex. : roses blanches et coucher de soleil sur la mer"
            className="w-full border rounded-lg px-3 py-2"
          />
        </div>

        <label className="flex items-start gap-2 text-sm">
          <input type="checkbox" checked={hauteQualite} onChange={(e) => setHauteQualite(e.target.checked)} className="mt-1" />
          <span>
            Qualité supérieure
            <span className="block text-xs text-encre/50">
              Plus fin, mais seulement 5 ou 6 images par jour (au lieu d’une trentaine) dans l’offre gratuite.
            </span>
          </span>
        </label>

        <button
          onClick={generer}
          disabled={!!travail}
          className="w-full bg-havane text-white rounded-xl py-3 font-semibold disabled:opacity-50"
        >
          {img ? '🔄 Une autre image' : '✨ Générer'}
        </button>

        {travail && <p className="text-sm text-havane text-center">{travail}</p>}
        {styleTire && !travail && img && <p className="text-xs text-encre/50 text-center">Style tiré au sort : {styleTire}</p>}
        {erreur && <p className="text-sm text-corail">{erreur}</p>}

        {img && (
          <>
            {format === 'petit' ? (
              <EditeurPub img={img} reglages={pub} onChange={setPub} />
            ) : (
              <EditeurTexte img={img} reglages={reglages} onChange={setReglages} ratio={ratioFormat(format)} />
            )}

            <button
              onClick={garder}
              disabled={!!travail}
              className="w-full bg-laiton text-white rounded-xl py-3 font-semibold disabled:opacity-50"
            >
              💾 Garder cette carte{dossier ? ` dans « ${dossier.nom} »` : ''}
            </button>
          </>
        )}
      </div>
    </div>
  )
}
