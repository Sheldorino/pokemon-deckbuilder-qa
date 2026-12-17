import { CATEGORIES } from "./config.js";
import { makeError } from "./errors.js";

function isNonEmptyString(value) {
  return typeof value === "string" && value.trim() !== "";
}

// Vérifie la forme d'UNE carte. Retourne une liste d'erreurs (vide si OK).
export function checkCardShape(card, index) {
  if (card === null || typeof card !== "object") {
    return [makeError("INVALID_CARD", `Carte n°${index + 1} : doit être un objet.`)];
  }

  // "Carte n°3 ("Magnéti")" : on cite le nom pour retrouver la carte facilement
  const cardName = isNonEmptyString(card.name) ? card.name : undefined;
  const where = `Carte n°${index + 1}${cardName ? ` ("${cardName}")` : ""}`;

  const errors = [];

  if (!isNonEmptyString(card.name)) {
    errors.push(makeError("INVALID_CARD_NAME", `${where} : le nom est obligatoire.`));
  }
  if (!CATEGORIES.includes(card.category)) {
    errors.push(makeError("INVALID_CATEGORY", `${where} : catégorie inconnue "${card.category}".`));
  }
  if (!Number.isInteger(card.quantity) || card.quantity < 1) {
    errors.push(makeError("INVALID_QUANTITY", `${where} : la quantité doit être un entier ≥ 1.`));
  }

  // V2 : marque de régulation obligatoire, sauf pour l'Énergie de base (toujours légale)
  if (card.category !== "basic_energy" && !isNonEmptyString(card.regulationMark)) {
    errors.push(
      makeError(
        "MISSING_REGULATION_MARK",
        `${where} : la marque de régulation est obligatoire (donnée absente du catalogue ?).`,
        cardName
      )
    );
  }

  // V2 : cohérence stage / catégorie
  if (card.category === "basic_pokemon" && card.stage !== "Basic") {
    errors.push(makeError("INVALID_STAGE", `${where} : un Pokémon de base doit avoir le stage "Basic".`, cardName));
  }
  if (card.category === "evolution") {
    if (card.stage !== "Stage 1" && card.stage !== "Stage 2") {
      errors.push(makeError("INVALID_STAGE", `${where} : une Évolution doit avoir le stage "Stage 1" ou "Stage 2".`, cardName));
    }
    if (!isNonEmptyString(card.evolvesFrom)) {
      errors.push(makeError("MISSING_EVOLVES_FROM", `${where} : \`evolvesFrom\` est obligatoire pour une Évolution.`, cardName));
    }
  }

  return errors;
}
