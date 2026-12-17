import { makeError } from "./errors.js";

// "4 Magnéti"  ou  "4 Zorua de N JTG 97"  (extension + numéro facultatifs)
const CARD_LINE = /^(\d+)\s+(.+?)(?:\s+([A-Z0-9-]{2,6})\s+(\d+))?$/;
// "Pokémon: 16", "Total Cards: 60" : en-têtes ignorés
const HEADER_LINE = /^[^\d#/].*:\s*\d*$/;
// "# date: 2027-03-01"  |  "# expect: valid"  |  "# expect: WRONG_DECK_SIZE"  |  "# catalog: test"
const DIRECTIVE = /^#\s*(date|expect|catalog)\s*:\s*(.*)$/i;

// "2027-03-01" -> Date au début de ce jour, en UTC
export function dayToDate(day) {
  return new Date(`${day}T00:00:00Z`);
}

function isValidDay(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = dayToDate(value);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value);
}

// On enlève le BOM que Windows ajoute parfois, et on accepte les fins de ligne \r\n
export function splitLines(text) {
  return text.replace(/^\uFEFF/, "").split(/\r?\n/);
}

// Classe UNE ligne : "ignore" | "directive" | "invalid" | "card"
export function readLine(rawLine) {
  const line = rawLine.trim();
  if (line === "") return { type: "ignore" };

  const directive = line.match(DIRECTIVE);
  if (directive) return { type: "directive", key: directive[1].toLowerCase(), value: directive[2].trim() };

  if (line.startsWith("#") || line.startsWith("//") || HEADER_LINE.test(line)) return { type: "ignore" };

  const match = line.match(CARD_LINE);
  if (!match) return { type: "invalid", text: line };

  return { type: "card", quantity: Number(match[1]), name: match[2].trim(), setCode: match[3], number: match[4] };
}

// Liste les cartes citées dans une decklist : [{ name, setCode, number }] (sert à construire le catalogue)
export function readCardRefs(text) {
  return splitLines(text)
    .map(readLine)
    .filter((line) => line.type === "card")
    .map(({ name, setCode, number }) => ({ name, setCode, number }));
}

// Quel catalogue utiliser pour cette decklist ?
//   - "# catalog: real" ou "# catalog: test" : choix explicite
//   - sinon, un deck avec "# expect:" est un deck de TEST (catalogue figé test-catalog.json)
//   - sinon, c'est une vraie decklist (catalogue réel card-catalog.json)
export function pickCatalogName(text) {
  let hasExpect = false;
  for (const rawLine of splitLines(text)) {
    const line = readLine(rawLine);
    if (line.type !== "directive") continue;
    if (line.key === "catalog" && /^(real|test)$/i.test(line.value)) return line.value.toLowerCase();
    if (line.key === "expect") hasExpect = true;
  }
  return hasExpect ? "test" : "real";
}

function applyDirective(result, key, value, line) {
  const problem = (message) =>
    result.problems.push({ line, ...makeError("INVALID_DIRECTIVE", message) });

  if (key === "date") {
    if (isValidDay(value)) result.referenceDate = value;
    else problem(`Date invalide "${value}" (format attendu : AAAA-MM-JJ).`);
    return;
  }

  if (key === "catalog") {
    if (/^(real|test)$/i.test(value)) result.catalog = value.toLowerCase();
    else problem(`"catalog" doit valoir "real" ou "test" (reçu : "${value}").`);
    return;
  }

  // key === "expect"
  if (/^valide?$/i.test(value)) {
    result.expect = "valid";
    return;
  }
  const codes = value.split(/[\s,]+/).filter(Boolean).map((code) => code.toUpperCase());
  if (codes.length === 0 || codes.some((code) => !/^[A-Z0-9_]+$/.test(code))) {
    problem(`"expect" doit valoir "valid" ou une liste de codes d'erreur (reçu : "${value}").`);
    return;
  }
  result.expect = codes;
}

/**
 * Transforme le texte d'une decklist en objet "deck" (fonction pure : pas de fichier, pas de réseau).
 * Les infos absentes du .txt (catégorie, stage, marque...) viennent de l'index du catalogue local.
 *
 * @param {string} text
 * @param {string} name  nom du deck
 * @param {{ find: Function, suggest: Function }} index  voir createCatalogIndex()
 */
export function parseDeckList(text, name, index) {
  const result = { name, referenceDate: null, expect: "valid", catalog: null, problems: [], cards: [] };

  splitLines(text).forEach((rawLine, i) => {
    const lineNumber = i + 1;
    const line = readLine(rawLine);

    if (line.type === "ignore") return;

    if (line.type === "directive") {
      applyDirective(result, line.key, line.value, lineNumber);
      return;
    }

    if (line.type === "invalid") {
      result.problems.push({
        line: lineNumber,
        ...makeError("INVALID_LINE", `Ligne illisible : "${line.text}" (format attendu : "4 Nom de la carte").`),
      });
      return;
    }

    const found = index.find(line);
    if (!found) {
      const suggestions = index.suggest(line.name);
      const hint = suggestions.length > 0 ? ` Vouliez-vous dire : ${suggestions.map((s) => `"${s}"`).join(", ")} ?` : "";
      result.problems.push({
        line: lineNumber,
        ...makeError(
          "UNKNOWN_CARD",
          `Carte absente du catalogue local : "${line.name}".${hint} Lancez « npm run catalog:build » pour l'ajouter.`,
          line.name
        ),
        suggestions,
      });
      return;
    }

    result.cards.push({ ...found, quantity: line.quantity });
  });

  return result;
}
