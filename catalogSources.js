import { CATEGORIES } from "./config.js";
import { fromTcgdexCard } from "./tcgdexAdapter.js";

// Format INTERNE (celui que lit le reste du programme) : un tableau de cartes
//   { name, category, stage?, evolvesFrom?, regulationMark?, setCode?, number? }
//
// Un "adaptateur" est une fonction : données brutes -> tableau au format interne.
// Pour brancher une nouvelle source, ajoutez simplement une ligne ici.
export const ADAPTERS = {
  internal: (raw) => raw,
  // Ancien format : { "Magnéti": { category: "...", ... }, ... }
  legacy: (raw) => Object.entries(raw).map(([name, info]) => ({ name, ...info })),
  // Cartes brutes de TCGdex : [ { id, localId, name, category, stage, ... }, ... ]
  tcgdex: (raw) => raw.map((card) => fromTcgdexCard(card).card),
};

// Devine le format à partir du contenu du fichier JSON.
export function detectFormat(raw) {
  if (Array.isArray(raw)) {
    const looksLikeTcgdex = raw.some((item) => item && typeof item === "object" && "localId" in item);
    return looksLikeTcgdex ? "tcgdex" : "internal";
  }
  if (raw !== null && typeof raw === "object") return "legacy";
  throw new Error("Catalogue illisible : attendu un tableau de cartes ou un objet { nom: infos }.");
}

function assertInternalCard(card, index) {
  const label = `Catalogue, carte n°${index + 1}`;
  if (card === null || typeof card !== "object" || typeof card.name !== "string" || card.name.trim() === "") {
    throw new Error(`${label} : le nom est obligatoire.`);
  }
  if (!CATEGORIES.includes(card.category)) {
    throw new Error(`${label} ("${card.name}") : catégorie invalide "${card.category}".`);
  }
}

/**
 * Transforme des données brutes (n'importe quelle source connue) en cartes au format interne.
 * @param {*} raw
 * @param {string} [format]  "internal" | "legacy" | "tcgdex" | clé ajoutée dans ADAPTERS (défaut : auto)
 */
export function toInternalCards(raw, format = detectFormat(raw)) {
  const adapter = ADAPTERS[format];
  if (!adapter) {
    throw new Error(`Format de catalogue inconnu : "${format}" (formats : ${Object.keys(ADAPTERS).join(", ")}).`);
  }
  const cards = adapter(raw);
  cards.forEach(assertInternalCard);
  return cards;
}
