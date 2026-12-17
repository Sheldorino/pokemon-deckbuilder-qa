// ---- Règles de base (V1) ----
export const DECK_SIZE = 60;
export const MAX_COPIES_PER_NAME = 4;
export const MAX_ACE_SPEC = 1;
export const MIN_BASIC_POKEMON = 1;

export const CATEGORIES = [
  "basic_pokemon", // Pokémon de base
  "evolution",     // Évolution
  "trainer",       // Dresseur
  "ace_spec",      // ACE SPEC
  "basic_energy",  // Énergie de base
  "special_energy", // Énergie spéciale (limitée à 4 exemplaires, a une marque)
];

// ---- Évolutions (V2) ----
export const STAGES = ["Basic", "Stage 1", "Stage 2"];

// ---- Rotation (V2) ----
// Les dates sont en UTC. À partir de cette date (incluse), la marque H n'est plus légale.
export const ROTATION_DATE = new Date("2027-02-09T00:00:00Z");
export const LEGAL_MARKS_BEFORE_ROTATION = ["H", "I", "J"];
export const LEGAL_MARKS_AFTER_ROTATION = ["I", "J"];

// ---- Rééditions (V2) ----
// Anciennes cartes (marque F, G...) rééditées dans la rotation active : elles restent légales.
export const DEFAULT_LEGAL_REPRINTS = new Set([
  "Recherches Professorales",
  "Hyper Ball",
]);
