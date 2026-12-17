import { makeError } from "./errors.js";

// Vérifie les chaînes d'évolution, maillon par maillon :
//   Stage 1 -> doit avoir son Basic dans le deck
//   Stage 2 -> doit avoir son Stage 1 dans le deck (qui, lui, doit avoir son Basic)
// Le nom doit correspondre EXACTEMENT (majuscules, "de la Team Rocket", etc.).
export function checkEvolutionChains(cards) {
  const errors = [];

  const deckHas = (name, stage) =>
    cards.some((card) => card.name === name && card.stage === stage);

  for (const card of cards) {
    if (card.stage === "Stage 1" && !deckHas(card.evolvesFrom, "Basic")) {
      errors.push(
        makeError(
          "MISSING_BASIC",
          `"${card.name}" (Stage 1) : il manque "${card.evolvesFrom}" (Basic) dans le deck.`,
          card.name
        )
      );
    }
    if (card.stage === "Stage 2" && !deckHas(card.evolvesFrom, "Stage 1")) {
      errors.push(
        makeError(
          "MISSING_STAGE_1",
          `"${card.name}" (Stage 2) : il manque "${card.evolvesFrom}" (Stage 1) dans le deck.`,
          card.name
        )
      );
    }
  }

  return errors;
}
