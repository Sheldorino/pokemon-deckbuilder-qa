// Transforme un nom en "clé de comparaison" :
// sans accents, en minuscules, avec espaces / tirets / apostrophes unifiés.
//   "Zoroark-ex de N"  ->  "zoroark ex de n"
//   "Énergie  Obscurité" -> "energie obscurite"
export function normalizeKey(text) {
  return String(text)
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "") // retire les accents
    .toLowerCase()
    .replace(/œ/g, "oe")
    .replace(/æ/g, "ae")
    .replace(/[’‘`´]/g, "'") // apostrophes typographiques -> '
    .replace(/[-‐‑‒–—−]/g, " ") // tous les tirets -> espace
    .replace(/\s+/g, " ") // espaces multiples (et insécables) -> 1 espace
    .trim();
}

// "097" -> "97" (TCGdex écrit "097", les decklists écrivent "97"). "TG01" reste "TG01".
export function normalizeNumber(value) {
  const text = String(value).trim();
  return /^\d+$/.test(text) ? String(Number(text)) : text;
}

// Clé d'une impression précise : "JTG 97"
export function printKey(setCode, number) {
  return `${String(setCode).toUpperCase()} ${normalizeNumber(number)}`;
}

// --- Énergies de base : reconnues par leur nom, sans catalogue ---
const FRENCH_ENERGY_NAMES = {
  plante: "Plante",
  feu: "Feu",
  eau: "Eau",
  electrique: "Électrique",
  psy: "Psy",
  combat: "Combat",
  obscurite: "Obscurité",
  metal: "Métal",
};
const FRENCH_ENERGY = /^energie (plante|feu|eau|electrique|psy|combat|obscurite|metal)( de base)?$/;
const ENGLISH_ENERGY =
  /^basic (\{[a-z]\}|grass|fire|water|lightning|psychic|fighting|darkness|metal) energy$/;

// Retourne { name, category: "basic_energy" } ou null si ce n'est pas une Énergie de base.
export function basicEnergyCard(name) {
  const key = normalizeKey(name);
  const french = key.match(FRENCH_ENERGY);
  if (french) return { name: `Énergie ${FRENCH_ENERGY_NAMES[french[1]]}`, category: "basic_energy" };
  if (ENGLISH_ENERGY.test(key)) return { name: String(name).trim().replace(/\s+/g, " "), category: "basic_energy" };
  return null;
}
