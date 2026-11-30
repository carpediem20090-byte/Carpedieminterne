// Carpe Diem — Prix des impressions (grille de la caisse Bimedia, famille
// « Photocopies », liste du 30 nov. 2026) et lignes à passer en caisse.
//
// Règles (validées avec le patron, à ajuster ici si besoin) :
//   * on compte les FEUILLES imprimées (exemplaires compris ; en recto-verso,
//     2 pages = 1 feuille) ;
//   * noir et blanc et couleur sont comptés SÉPARÉMENT ;
//   * TOUTES les feuilles d'un type sont au prix de la tranche atteinte
//     (8 feuilles N&B → 8 × prix « 6 à 15 ») ;
//   * tranches : 1 à 5, 6 à 15, 16 et plus (« 15 PLUS » de la caisse) ;
//   * A3 : prix unique, pas de tranches ;
//   * une feuille recto-verso est « couleur » si l'une de ses faces l'est.

export type Format = 'A4' | 'A3'
type Palier = { max: number; code: string; libelle: string; prix: number }

const P = (max: number, code: string, libelle: string, prix: number): Palier => ({ max, code, libelle, prix })
const TOUT = Number.POSITIVE_INFINITY

export const TARIFS: Record<Format, Record<'simple' | 'rv', Record<'nb' | 'couleur', Palier[]>>> = {
  A4: {
    simple: {
      nb: [
        P(5, '3100000000196', 'A4 noir et blanc', 0.4),
        P(15, '3100000020040', 'N&B 6 à 15', 0.3),
        P(TOUT, '3100000020057', 'N&B 15 plus', 0.25),
      ],
      couleur: [
        P(5, '3100000000202', 'A4 couleur', 0.8),
        P(15, '3100000020064', 'Couleur 6 à 15', 0.6),
        P(TOUT, '3100000020071', 'Couleur 15 plus', 0.5),
      ],
    },
    rv: {
      nb: [
        P(5, '3100000000226', 'A4 recto-verso', 0.6),
        P(15, '3100000020095', 'N&B RV 6 à 15', 0.5),
        P(TOUT, '3100000020088', 'N&B RV 15 plus', 0.4),
      ],
      couleur: [
        P(5, '3100000018627', 'Couleur RV', 1.2),
        P(15, '3100000020101', 'Couleur RV 6 à 15', 1.0),
        P(TOUT, '3100000020118', 'Couleur RV 15 plus', 0.8),
      ],
    },
  },
  A3: {
    simple: {
      nb: [P(TOUT, '3100000018658', 'A3 noir et blanc', 0.6)],
      couleur: [P(TOUT, '3100000018672', 'A3 couleur', 1.0)],
    },
    rv: {
      nb: [P(TOUT, '3100000018665', 'A3 noir et blanc RV', 0.8)],
      couleur: [P(TOUT, '3100000018689', 'A3 couleur RV', 1.4)],
    },
  },
}

export type LigneCaisse = { code: string; libelle: string; prix: number; qte: number }

export type Calcul = {
  feuillesNB: number
  feuillesCouleur: number
  lignes: LigneCaisse[]
  total: number
}

/**
 * `pages` : pour chaque page imprimée d'UN exemplaire, dans l'ordre, `true` si
 * elle est en couleur.
 */
export function calculerPrix(
  pages: boolean[],
  options: { format: Format; rectoVerso: boolean; toutNB: boolean; copies: number }
): Calcul {
  const exemplaire = pages.map((c) => c && !options.toutNB)
  const feuilles: boolean[] = []
  if (options.rectoVerso) {
    for (let i = 0; i < exemplaire.length; i += 2) feuilles.push(exemplaire[i] || !!exemplaire[i + 1])
  } else feuilles.push(...exemplaire)
  const copies = Math.max(1, options.copies)
  const feuillesCouleur = feuilles.filter(Boolean).length * copies
  const feuillesNB = (feuilles.length - feuilles.filter(Boolean).length) * copies

  const lignes: LigneCaisse[] = []
  const grille = TARIFS[options.format][options.rectoVerso ? 'rv' : 'simple']
  for (const [type, n] of [['nb', feuillesNB], ['couleur', feuillesCouleur]] as const) {
    if (!n) continue
    const palier = grille[type].find((p) => n <= p.max)!
    lignes.push({ code: palier.code, libelle: palier.libelle, prix: palier.prix, qte: n })
  }
  const total = Math.round(lignes.reduce((s, l) => s + l.prix * l.qte, 0) * 100) / 100
  return { feuillesNB, feuillesCouleur, lignes, total }
}
