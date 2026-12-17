import { CATEGORIES } from "./config.js";
import { basicEnergyCard, normalizeKey, printKey } from "./normalize.js";
import { toInternalCards } from "./catalogSources.js";

// Distance de Levenshtein : nombre de modifications pour passer de a à b.
function distance(a, b) {
  const row = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    let previous = row[0];
    row[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const saved = row[j];
      row[j] = Math.min(row[j] + 1, row[j - 1] + 1, previous + (a[i - 1] === b[j - 1] ? 0 : 1));
      previous = saved;
    }
  }
  return row[b.length];
}

// Parmi plusieurs impressions du même nom, on garde la marque la plus récente (A < B < ... < J).
function newest(candidates) {
  return candidates.reduce((best, card) =>
    (card.regulationMark ?? "") > (best.regulationMark ?? "") ? card : best
  );
}

// Retire les infos d'impression (extension, numéro) : validateDeck n'en a pas besoin.
function withoutPrint({ setCode, number, ...rest }) {
  return rest;
}

/**
 * Construit un index de recherche à partir de données brutes (voir catalogSources.js).
 * Aucune lecture de fichier, aucun réseau : on lui donne des données, il les indexe.
 *
 * @param {*} raw
 * @param {{ overrides?: Record<string, object> }} [options]
 *   overrides : corrections manuelles par nom de carte, ex. { "Maximum Belt": { category: "ace_spec" } }.
 *   Elles sont appliquées après lecture du catalogue, donc elles survivent à « npm run catalog:build ».
 */
export function createCatalogIndex(raw, { overrides = {} } = {}) {
  // --- corrections manuelles (le champ "name" ne peut pas être modifié) ---
  const patches = new Map(); // clé normalisée -> { name, fields }
  for (const [name, patch] of Object.entries(overrides)) {
    const { name: ignored, ...fields } = patch;
    if (fields.category !== undefined && !CATEGORIES.includes(fields.category)) {
      throw new Error(`Correction manuelle "${name}" : catégorie invalide "${fields.category}".`);
    }
    patches.set(normalizeKey(name), { name, fields });
  }
  const usedPatches = new Set();

  const cards = toInternalCards(raw).map((card) => {
    const key = normalizeKey(card.name);
    const patch = patches.get(key);
    if (!patch) return card;
    usedPatches.add(key);
    return { ...card, ...patch.fields };
  });

  const byName = new Map(); // clé normalisée du nom -> cartes
  const byPrint = new Map(); // "JTG 97" -> carte
  for (const card of cards) {
    const key = normalizeKey(card.name);
    if (!byName.has(key)) byName.set(key, []);
    byName.get(key).push(card);
    if (card.setCode && card.number) byPrint.set(printKey(card.setCode, card.number), card);
  }

  // Si evolvesFrom désigne une carte du catalogue, on le réécrit avec son nom exact.
  function canonicalize(card) {
    const result = withoutPrint(card);
    if (result.evolvesFrom) {
      const preEvolution = byName.get(normalizeKey(result.evolvesFrom));
      if (preEvolution) result.evolvesFrom = preEvolution[0].name;
    }
    return result;
  }

  // Cherche une carte et explique COMMENT elle a été trouvée :
  //   "print"        : extension + numéro exacts
  //   "name"         : par le nom (marques = marques de toutes les impressions connues)
  //   "basic-energy" : Énergie de base reconnue par son nom, sans catalogue
  function explain({ name, setCode, number }) {
    const key = normalizeKey(name);
    const printRequested = Boolean(setCode && number);

    if (printRequested) {
      const printed = byPrint.get(printKey(setCode, number));
      // On vérifie le nom : un numéro d'extension erroné ne doit pas renvoyer une autre carte.
      if (printed && normalizeKey(printed.name) === key) {
        return { card: canonicalize(printed), matchedBy: "print" };
      }
    }

    const sameName = byName.get(key);
    if (sameName) {
      const marks = [...new Set(sameName.map((card) => card.regulationMark ?? "aucune"))].sort();
      return { card: canonicalize(newest(sameName)), matchedBy: "name", printRequested, marks };
    }

    const energy = basicEnergyCard(name);
    if (energy) return { card: energy, matchedBy: "basic-energy" };

    return { card: null, matchedBy: null };
  }

  return {
    size: cards.length,
    printCount: byPrint.size, // 0 = le catalogue ne connaît aucune extension/numéro
    // Corrections manuelles qui ne correspondent à aucune carte (faute de frappe ?)
    unusedOverrides: [...patches].filter(([key]) => !usedPatches.has(key)).map(([, patch]) => patch.name),

    explain,
    find: (ref) => explain(ref).card,

    // Noms de cartes proches (pour aider à comprendre une carte inconnue).
    suggest(name, max = 3) {
      const key = normalizeKey(name);
      const scored = [];
      for (const [candidateKey, list] of byName) {
        const bothLong = key.length >= 4 && candidateKey.length >= 4;
        if (bothLong && (candidateKey.includes(key) || key.includes(candidateKey))) {
          scored.push([0, list[0].name]);
        } else if (Math.abs(candidateKey.length - key.length) <= 3) {
          const d = distance(key, candidateKey);
          if (d <= 3) scored.push([d, list[0].name]);
        }
      }
      return scored
        .sort((a, b) => a[0] - b[0] || a[1].localeCompare(b[1]))
        .slice(0, max)
        .map(([, cardName]) => cardName);
    },
  };
}
