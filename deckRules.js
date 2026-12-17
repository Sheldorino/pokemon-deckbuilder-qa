import {
  DECK_SIZE,
  MAX_COPIES_PER_NAME,
  MAX_ACE_SPEC,
  MIN_BASIC_POKEMON,
} from "./config.js";
import { makeError } from "./errors.js";

// Additionne les quantités des cartes qui respectent un critère.
function countCards(cards, matches) {
  return cards.filter(matches).reduce((sum, card) => sum + card.quantity, 0);
}

// Règles de base (V1) : taille, exemplaires, Pokémon de base, ACE SPEC.
export function checkDeckRules(cards) {
  const errors = [];

  // 60 cartes exactement
  const total = countCards(cards, () => true);
  if (total !== DECK_SIZE) {
    errors.push(makeError("WRONG_DECK_SIZE", `Le deck doit contenir ${DECK_SIZE} cartes (actuellement ${total}).`));
  }

  // 4 exemplaires max par nom (sauf Énergie de base), toutes lignes confondues
  const copiesByName = new Map();
  for (const card of cards) {
    if (card.category === "basic_energy") continue;
    copiesByName.set(card.name, (copiesByName.get(card.name) ?? 0) + card.quantity);
  }
  for (const [name, copies] of copiesByName) {
    if (copies > MAX_COPIES_PER_NAME) {
      errors.push(
        makeError("TOO_MANY_COPIES", `"${name}" : ${copies} exemplaires (maximum ${MAX_COPIES_PER_NAME}).`, name)
      );
    }
  }

  // Au moins 1 Pokémon de base
  const basics = countCards(cards, (card) => card.category === "basic_pokemon");
  if (basics < MIN_BASIC_POKEMON) {
    errors.push(makeError("NO_BASIC_POKEMON", "Le deck doit contenir au moins 1 Pokémon de base."));
  }

  // 1 ACE SPEC maximum au total
  const aceSpecs = countCards(cards, (card) => card.category === "ace_spec");
  if (aceSpecs > MAX_ACE_SPEC) {
    errors.push(
      makeError("TOO_MANY_ACE_SPEC", `Maximum ${MAX_ACE_SPEC} carte ACE SPEC par deck (actuellement ${aceSpecs}).`)
    );
  }

  return errors;
}
