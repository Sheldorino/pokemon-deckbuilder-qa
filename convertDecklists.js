import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { parseDeckList, pickCatalogName } from "./deckListParser.js";
import { createCatalogIndex } from "./catalogIndex.js";
import { DEFAULT_LEGAL_REPRINTS } from "./config.js";

// Tout est calculé à partir de l'emplacement de ce fichier (donc du dossier DeckBuilder).
const PROJECT_DIR = path.dirname(fileURLToPath(import.meta.url));
export const DECKLISTS_DIR = path.join(PROJECT_DIR, "tests");
export const GENERATED_DIR = path.join(DECKLISTS_DIR, ".generated");
export const CATALOG_PATH = path.join(PROJECT_DIR, "card-catalog.json"); // catalogue RÉEL (généré)
export const TEST_CATALOG_PATH = path.join(PROJECT_DIR, "test-catalog.json"); // catalogue de TEST (écrit à la main, figé)
export const OVERRIDES_PATH = path.join(PROJECT_DIR, "catalog-overrides.json"); // corrections manuelles (catalogue réel)
export const REPRINTS_PATH = path.join(PROJECT_DIR, "legal-reprints.json"); // rééditions légales (catalogue réel)

const readJson = (file) => JSON.parse(readFileSync(file, "utf-8"));

// Charge l'index d'un catalogue LOCAL ("real" ou "test"). Jamais de réseau.
export function loadCatalogIndex(
  catalogName,
  { catalogPath = CATALOG_PATH, testCatalogPath = TEST_CATALOG_PATH, overridesPath = OVERRIDES_PATH } = {}
) {
  if (catalogName === "test") {
    if (!existsSync(testCatalogPath)) throw new Error(`Catalogue de test introuvable : ${testCatalogPath}`);
    return createCatalogIndex(readJson(testCatalogPath));
  }
  if (!existsSync(catalogPath)) {
    throw new Error(`Catalogue introuvable : ${catalogPath}\nGénérez-le d'abord avec : npm run catalog:build`);
  }
  const overrides = existsSync(overridesPath) ? readJson(overridesPath) : {};
  return createCatalogIndex(readJson(catalogPath), { overrides });
}

// Liste des rééditions légales : celle du code pour les decks de test (stable),
// celle de legal-reprints.json pour les vraies decklists (modifiable).
export function loadLegalReprints(catalogName, reprintsPath = REPRINTS_PATH) {
  if (catalogName === "test" || !existsSync(reprintsPath)) return new Set(DEFAULT_LEGAL_REPRINTS);
  const names = readJson(reprintsPath);
  if (!Array.isArray(names) || names.some((name) => typeof name !== "string")) {
    throw new Error(`${reprintsPath} doit contenir un tableau de noms de cartes, ex. ["Hyper Ball"].`);
  }
  return new Set(names);
}

// Supprime UNIQUEMENT le dossier des .json générés. Les .txt ne sont jamais touchés.
export function cleanGenerated(outputDir = GENERATED_DIR) {
  if (path.basename(outputDir) !== ".generated") {
    throw new Error(`Suppression refusée : "${outputDir}" n'est pas un dossier ".generated".`);
  }
  rmSync(outputDir, { recursive: true, force: true });
}

// Lit chaque .txt de sourceDir et écrit un .json de même nom dans outputDir.
// Retourne la liste des fichiers .json créés.
export function convertDecklists({ sourceDir = DECKLISTS_DIR, outputDir = GENERATED_DIR, ...catalogOptions } = {}) {
  if (!existsSync(sourceDir)) throw new Error(`Dossier de decklists introuvable : ${sourceDir}`);

  cleanGenerated(outputDir); // repart de zéro : pas de vieux .json orphelins
  mkdirSync(outputDir, { recursive: true });

  const indexes = new Map(); // chargés seulement si une decklist en a besoin
  const indexFor = (catalogName) => {
    if (!indexes.has(catalogName)) indexes.set(catalogName, loadCatalogIndex(catalogName, catalogOptions));
    return indexes.get(catalogName);
  };

  const created = [];
  for (const file of readdirSync(sourceDir)) {
    if (path.extname(file).toLowerCase() !== ".txt") continue;

    const name = path.basename(file, path.extname(file));
    const text = readFileSync(path.join(sourceDir, file), "utf-8");
    const catalogName = pickCatalogName(text);
    const parsed = parseDeckList(text, name, indexFor(catalogName));
    const deck = { source: file, ...parsed, catalog: catalogName };

    const target = path.join(outputDir, `${name}.json`);
    writeFileSync(target, JSON.stringify(deck, null, 2), "utf-8");
    created.push(target);
  }
  return created;
}

// --- Utilisation en ligne de commande ---
//   node convertDecklists.js          -> convertit (et garde les .json pour les lire)
//   node convertDecklists.js --clean  -> supprime les .json générés
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (process.argv.includes("--clean")) {
    cleanGenerated();
    console.log("Dossier .generated supprimé (les decklists .txt sont intactes).");
  } else {
    const created = convertDecklists();
    console.log(`${created.length} decklist(s) convertie(s) dans ${GENERATED_DIR}`);
  }
}
