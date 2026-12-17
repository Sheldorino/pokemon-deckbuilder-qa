import { DEFAULT_LEGAL_REPRINTS } from "./config.js";
import { makeError } from "./errors.js";
import { checkCardShape } from "./cardShape.js";
import { checkDeckRules } from "./deckRules.js";
import { checkRotation } from "./rotation.js";
import { checkEvolutionChains } from "./evolutionChains.js";

/**
 * Valide un deck. Fonction pure : ne modifie ni le deck, ni les options.
 *
 * @param {{ cards: Array<object> }} deck
 * @param {object} [options]
 * @param {Date} [options.referenceDate]  Date de référence (par défaut : maintenant).
 * @param {Iterable<string>} [options.legalReprints]  Noms des cartes rééditées légales.
 * @returns {{ valid: boolean, errors: Array<{code: string, message: string, cardName?: string}> }}
 */
export function validateDeck(deck, options = {}) {
  const { referenceDate = new Date(), legalReprints = DEFAULT_LEGAL_REPRINTS } = options ?? {};

  // 1. Le deck a-t-il la bonne forme ?
  if (deck === null || typeof deck !== "object" || !Array.isArray(deck.cards)) {
    return fail(makeError("INVALID_DECK", "Le deck doit être un objet avec un tableau `cards`."));
  }

  // 2. La date de référence est-elle une vraie date ?
  if (!(referenceDate instanceof Date) || Number.isNaN(referenceDate.getTime())) {
    return fail(makeError("INVALID_REFERENCE_DATE", "`referenceDate` doit être un objet Date valide."));
  }

  // 3. Chaque carte a-t-elle la bonne forme ? (sinon on s'arrête : impossible de compter)
  const shapeErrors = deck.cards.flatMap(checkCardShape);
  if (shapeErrors.length > 0) {
    return { valid: false, errors: shapeErrors };
  }

  // 4. Règles métier
  const errors = [
    ...checkDeckRules(deck.cards),
    ...checkRotation(deck.cards, referenceDate, new Set(legalReprints)),
    ...checkEvolutionChains(deck.cards),
  ];

  return { valid: errors.length === 0, errors };
}

function fail(error) {
  return { valid: false, errors: [error] };
}
