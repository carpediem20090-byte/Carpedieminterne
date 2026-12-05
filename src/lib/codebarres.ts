// Codes-barres pour la douchette de la caisse.
// EAN-13 quand le code est un EAN valide (cas le plus courant), sinon Code 128 :
// la douchette lit le Code 128 et tape exactement les mêmes caractères,
// ce qui marche aussi pour les codes courts de la caisse (ex. « 3138 ») ou à 14 chiffres.
import { eanBits, codeOk } from './etiquettes/dessin'

// Largeurs des 107 motifs Code 128 (barre, espace, barre, espace, barre, espace[, barre])
const C128 = [
  '212222', '222122', '222221', '121223', '121322', '131222', '122213', '122312', '132212', '221213',
  '221312', '231212', '112232', '122132', '122231', '113222', '123122', '123221', '223211', '221132',
  '221231', '213212', '223112', '312131', '311222', '321122', '321221', '312212', '322112', '322211',
  '212123', '212321', '232121', '111323', '131123', '131321', '112313', '132113', '132311', '211313',
  '231113', '231311', '112133', '112331', '132131', '113123', '113321', '133121', '313121', '211331',
  '231131', '213113', '213311', '213131', '311123', '311321', '331121', '312113', '312311', '332111',
  '314111', '221411', '431111', '111224', '111422', '121124', '121421', '141122', '141221', '112214',
  '112412', '122114', '122411', '142112', '142211', '241211', '221114', '413111', '241112', '134111',
  '111242', '121142', '121241', '114212', '124112', '124211', '411212', '421112', '421211', '212141',
  '214121', '412121', '111143', '111341', '131141', '114113', '114311', '411113', '411311', '113141',
  '114131', '311141', '411131', '211412', '211214', '211232', '2331112',
]

function motif(largeurs: string) {
  let b = ''
  for (let i = 0; i < largeurs.length; i++) b += (i % 2 ? '0' : '1').repeat(+largeurs[i])
  return b
}

/** Code 128 : jeu C (paires de chiffres, plus court) si le code n'a que des chiffres en nombre pair, sinon jeu B. */
export function code128Bits(texte: string): string | null {
  const valeurs: number[] = []
  if (/^\d+$/.test(texte) && texte.length % 2 === 0 && texte.length >= 4) {
    valeurs.push(105)
    for (let i = 0; i < texte.length; i += 2) valeurs.push(+texte.slice(i, i + 2))
  } else {
    valeurs.push(104)
    for (const ch of texte) {
      const v = ch.charCodeAt(0) - 32
      if (v < 0 || v > 95) return null
      valeurs.push(v)
    }
  }
  let somme = valeurs[0]
  for (let i = 1; i < valeurs.length; i++) somme += valeurs[i] * i
  valeurs.push(somme % 103)
  return valeurs.map(v => motif(C128[v])).join('') + motif(C128[106])
}

/** Le code tel qu'il faut l'afficher pour la caisse (EAN 12 chiffres → 13 avec un 0 devant). */
export function codeAffiche(code: string) {
  const c = String(code || '').trim()
  return /^\d{12}$/.test(c) && codeOk(c) ? '0' + c : c
}

/** Suite de 0/1 (1 module par caractère) à dessiner, ou null si le code ne peut pas être dessiné. */
export function bitsCode(code: string): { bits: string; type: 'EAN-13' | 'Code 128' } | null {
  const c = codeAffiche(code)
  if (!c) return null
  if (/^\d{13}$/.test(c) && codeOk(c)) return { bits: eanBits(c), type: 'EAN-13' }
  const b = code128Bits(c)
  return b ? { bits: b, type: 'Code 128' } : null
}
