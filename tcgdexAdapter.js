import { basicEnergyCard, normalizeKey, normalizeNumber } from "./normalize.js";

// Valeurs de "stage" TCGdex (français ou anglais) -> valeurs attendues par validateDeck.
// Si TCGdex renvoie une valeur absente de cette table, un avertissement est produit :
// ajoutez-la ici.
const STAGE_MAP = {
  "base": "Basic",
  "basic": "Basic",
  "niveau 1": "Stage 1",
  "stage1": "Stage 1",
  "stage 1": "Stage 1",
  "niveau 2": "Stage 2",
  "stage2": "Stage 2",
  "stage 2": "Stage 2",
};

// Une carte est ACE SPEC si son type de Dresseur ou sa rareté le dit.
function isAceSpec(raw) {
  const text = `${normalizeKey(raw.trainerType ?? "")} ${normalizeKey(raw.rarity ?? "")}`;
  return /\bace\b/.test(text);
}

/**
 * Convertit UNE carte TCGdex (réponse de tcgdex.card.get) vers le format interne :
 *   { name, category, stage?, evolvesFrom?, regulationMark?, setCode?, number? }
 * Fonction pure : aucun appel réseau.
 *
 * @param {object} raw  carte TCGdex
 * @param {{ setCode?: string }} [options]  code d'extension "TCG Live" (ex. "JTG"), s'il est connu
 * @returns {{ card: object, warnings: string[] }}
 */
export function fromTcgdexCard(raw, options = {}) {
  const warnings = [];
  const card = { name: raw.name };
  const category = normalizeKey(raw.category ?? "");

  if (category === "pokemon") {
    const stage = STAGE_MAP[normalizeKey(raw.stage ?? "")];
    if (!stage) warnings.push(`stage inconnu "${raw.stage}" (à ajouter dans STAGE_MAP de tcgdexAdapter.js)`);
    card.category = stage === "Basic" ? "basic_pokemon" : "evolution";
    card.stage = stage ?? raw.stage;
    if (raw.evolveFrom) card.evolvesFrom = raw.evolveFrom;
  } else if (category === "dresseur" || category === "trainer") {
    card.category = isAceSpec(raw) ? "ace_spec" : "trainer";
  } else if (category === "energie" || category === "energy") {
    const energyType = normalizeKey(raw.energyType ?? "");
    if (isAceSpec(raw)) {
      card.category = "ace_spec";
    } else if (energyType.includes("special")) {
      card.category = "special_energy";
    } else if (/basic|base|normal/.test(energyType)) {
      card.category = "basic_energy";
    } else {
      card.category = basicEnergyCard(raw.name) ? "basic_energy" : "special_energy";
      warnings.push(`energyType inconnu "${raw.energyType}" : catégorie déduite du nom`);
    }
  } else {
    card.category = raw.category;
    warnings.push(`catégorie inconnue "${raw.category}"`);
  }

  if (raw.regulationMark) card.regulationMark = raw.regulationMark;

  const setCode = options.setCode ?? raw.set?.abbreviation?.official;
  if (setCode && raw.localId !== undefined) {
    card.setCode = String(setCode).toUpperCase();
    card.number = normalizeNumber(raw.localId);
  }

  return { card, warnings };
}
