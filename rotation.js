import {
  ROTATION_DATE,
  LEGAL_MARKS_BEFORE_ROTATION,
  LEGAL_MARKS_AFTER_ROTATION,
} from "./config.js";
import { makeError } from "./errors.js";

// Quelles marques sont légales à cette date ?
// (On peut comparer deux objets Date avec >= : JavaScript compare leurs instants.)
export function getLegalMarks(referenceDate) {
  return referenceDate >= ROTATION_DATE
    ? LEGAL_MARKS_AFTER_ROTATION
    : LEGAL_MARKS_BEFORE_ROTATION;
}

// Une carte est acceptée si :
//   - c'est une Énergie de base (toujours légale), OU
//   - son nom est dans la liste des rééditions, OU
//   - sa marque est légale à la date de référence.
export function checkRotation(cards, referenceDate, legalReprints) {
  const legalMarks = getLegalMarks(referenceDate);
  const day = referenceDate.toISOString().slice(0, 10); // ex. "2027-02-09"
  const errors = [];

  for (const card of cards) {
    if (card.category === "basic_energy") continue;
    if (legalReprints.has(card.name)) continue;
    if (!legalMarks.includes(card.regulationMark)) {
      errors.push(
        makeError(
          "ILLEGAL_REGULATION_MARK",
          `"${card.name}" : marque ${card.regulationMark} non légale au ${day} (légales : ${legalMarks.join(", ")}).`,
          card.name
        )
      );
    }
  }

  return errors;
}
