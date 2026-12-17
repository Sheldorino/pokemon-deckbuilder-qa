// Fabrique une erreur de validation.
// `cardName` est optionnel : il indique quelle carte est concernée (pratique pour les tests).
export function makeError(code, message, cardName) {
  return cardName === undefined ? { code, message } : { code, message, cardName };
}
