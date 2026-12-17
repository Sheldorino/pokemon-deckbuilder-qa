// ============================================================================
// SEUL fichier du projet qui contacte TCGdex (réseau).
// Lancé À LA MAIN :  npm run catalog:build
// Il lit les decklists .txt de tests/, télécharge les cartes citées, et écrit le
// fichier LOCAL card-catalog.json. Vitest ne lit ensuite que ce fichier.
// ============================================================================
import { copyFileSync, existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { readCardRefs } from "./deckListParser.js";
import { basicEnergyCard, normalizeKey, normalizeNumber } from "./normalize.js";
import { fromTcgdexCard } from "./tcgdexAdapter.js";
import { toInternalCards } from "./catalogSources.js";
import { CATALOG_PATH, DECKLISTS_DIR } from "./convertDecklists.js";

// La SEULE fonction qui fait un appel réseau. Tout le reste reçoit `fetchJson` en paramètre.
export function createHttpFetchJson({ lang = "fr", fetchImpl = globalThis.fetch } = {}) {
  return async (route) => {
    const url = `https://api.tcgdex.net/v2/${lang}${route}`;
    const response = await fetchImpl(url);
    if (!response.ok) throw new Error(`TCGdex a répondu ${response.status} pour ${url}`);
    return response.json();
  };
}

// Trouve, pour chaque code d'extension (ex. "JTG"), l'extension TCGdex correspondante.
// On regarde les extensions de la plus récente à la plus ancienne et on s'arrête dès que tout est trouvé.
export async function resolveSets(setCodes, fetchJson, { maxSets = 40 } = {}) {
  const found = new Map();
  if (setCodes.size === 0) return found;

  const briefs = await fetchJson("/sets"); // classées de la plus ancienne à la plus récente
  for (const brief of [...briefs].reverse().slice(0, maxSets)) {
    if (found.size === setCodes.size) break;
    const set = await fetchJson(`/sets/${brief.id}`);
    const code = set.abbreviation?.official?.toUpperCase();
    if (code && setCodes.has(code) && !found.has(code)) found.set(code, set);
  }
  return found;
}

/**
 * Télécharge les cartes citées dans `refs` ([{ name, setCode, number }]).
 * Les Énergies de base ne demandent aucun appel : elles sont reconnues par leur nom.
 * @returns {{ cards: object[], problems: string[], warnings: string[] }}
 */
export async function buildCatalog({ refs, fetchJson: rawFetchJson, maxSets = 40 }) {
  // Une même adresse n'est demandée qu'une fois (ex. la liste des extensions)
  const answers = new Map();
  const fetchJson = (route) => {
    if (!answers.has(route)) answers.set(route, rawFetchJson(route));
    return answers.get(route);
  };

  // Rang de chaque extension (0 = la plus ancienne). Sert à trouver l'impression la plus RÉCENTE
  // d'une carte : on ne se fie pas à l'ordre des résultats de la recherche par nom.
  let setRank;
  const rankOf = async (card) => {
    setRank ??= new Map((await fetchJson("/sets")).map((set, position) => [set.id, position]));
    const setId = card.id.slice(0, card.id.length - String(card.localId).length - 1);
    return setRank.get(setId) ?? -1;
  };

  const cards = [];
  const problems = [];
  const warnings = [];

  // Une seule demande par carte distincte (4 lignes identiques = 1 requête)
  const seen = new Set();
  const needed = refs.filter((ref) => {
    if (basicEnergyCard(ref.name)) return false;
    const key = `${normalizeKey(ref.name)}|${ref.setCode?.toUpperCase() ?? ""}|${ref.number ? normalizeNumber(ref.number) : ""}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });

  const setCodes = new Set(needed.filter((ref) => ref.setCode).map((ref) => ref.setCode.toUpperCase()));
  const sets = await resolveSets(setCodes, fetchJson, { maxSets });
  for (const code of setCodes) {
    if (!sets.has(code)) problems.push(`Extension "${code}" introuvable dans TCGdex (parmi les ${maxSets} plus récentes).`);
  }

  for (const ref of needed) {
    const where = ref.setCode ? ` (${ref.setCode} ${ref.number})` : "";

    // 1. Via l'extension et le numéro (on vérifie aussi le nom)
    const set = ref.setCode ? sets.get(ref.setCode.toUpperCase()) : undefined;
    const brief = set?.cards?.find((card) => normalizeNumber(card.localId) === normalizeNumber(ref.number));
    let id = brief && normalizeKey(brief.name) === normalizeKey(ref.name) ? brief.id : undefined;
    const setCode = id ? ref.setCode.toUpperCase() : undefined;

    // 2. Sinon, recherche par nom : on garde les noms exacts et l'impression de l'extension la plus récente
    if (!id) {
      const candidates = await fetchJson(`/cards?name=${encodeURIComponent(ref.name)}`);
      const exact = candidates.filter((card) => normalizeKey(card.name) === normalizeKey(ref.name));
      let bestRank = -2;
      for (const card of exact) {
        const rank = await rankOf(card);
        if (rank >= bestRank) {
          id = card.id;
          bestRank = rank;
        }
      }
    }

    if (!id) {
      problems.push(`Carte introuvable : "${ref.name}"${where}.`);
      continue;
    }

    const raw = await fetchJson(`/cards/${id}`);
    const converted = fromTcgdexCard(raw, { setCode });
    cards.push(converted.card);
    converted.warnings.forEach((warning) => warnings.push(`${raw.name} : ${warning}`));
  }

  return { cards, problems, warnings };
}

// Fusionne : les cartes déjà présentes sont gardées, les nouvelles remplacent leurs doublons.
export function mergeCards(existing, added) {
  const keyOf = (card) => `${normalizeKey(card.name)}|${card.setCode ?? ""}|${card.number ?? ""}`;
  const merged = new Map(existing.map((card) => [keyOf(card), card]));
  for (const card of added) merged.set(keyOf(card), card);
  return [...merged.values()];
}

// --- Utilisation en ligne de commande :  node buildCatalog.js ---
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const files = readdirSync(DECKLISTS_DIR).filter((file) => file.toLowerCase().endsWith(".txt"));
  const refs = files.flatMap((file) => readCardRefs(readFileSync(path.join(DECKLISTS_DIR, file), "utf-8")));
  console.log(`${files.length} decklist(s), ${refs.length} ligne(s) de cartes. Interrogation de TCGdex...`);

  const { cards, problems, warnings } = await buildCatalog({ refs, fetchJson: createHttpFetchJson() });

  const existing = existsSync(CATALOG_PATH) ? toInternalCards(JSON.parse(readFileSync(CATALOG_PATH, "utf-8"))) : [];
  if (existsSync(CATALOG_PATH)) copyFileSync(CATALOG_PATH, `${CATALOG_PATH}.bak`); // sauvegarde
  const merged = mergeCards(existing, cards);
  writeFileSync(CATALOG_PATH, JSON.stringify(merged, null, 2), "utf-8");

  console.log(`${cards.length} carte(s) téléchargée(s), ${merged.length} au total dans ${CATALOG_PATH}`);
  if (existsSync(`${CATALOG_PATH}.bak`)) console.log("Ancien catalogue conservé dans card-catalog.json.bak");
  warnings.forEach((w) => console.warn(`AVERTISSEMENT : ${w}`));
  problems.forEach((p) => console.error(`PROBLÈME : ${p}`));
  if (problems.length > 0) process.exitCode = 1;
}
