// ============================================================================
// Diagnostic HORS LIGNE d'une decklist : « mes cartes sont-elles reconnues ? »
//   npm run decklists:check                     -> toutes les vraies decklists de tests/
//   npm run decklists:check -- ma-decklist.txt  -> un fichier précis
//   Options : --date 2027-03-01   --catalog real|test
// Lit uniquement les fichiers locaux (aucun réseau).
// ============================================================================
import { existsSync, readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { DEFAULT_LEGAL_REPRINTS } from "./config.js";
import { dayToDate, parseDeckList, pickCatalogName, readLine, splitLines } from "./deckListParser.js";
import { DECKLISTS_DIR, loadCatalogIndex, loadLegalReprints } from "./convertDecklists.js";
import { getLegalMarks } from "./rotation.js";
import { validateDeck } from "./validateDeck.js";

const FLAG_HELP = {
  INCONNUE: "absente du catalogue : lancez « npm run catalog:build » ou corrigez le nom.",
  IMPRESSION_ABSENTE: "extension + numéro absents du catalogue : la marque vient de l'impression la plus récente connue du même nom.",
  SANS_MARQUE: "aucune marque de régulation dans le catalogue : carte ancienne, ou donnée manquante (voir catalog-overrides.json).",
  MARQUE_ILLEGALE: "marque non légale à cette date : si la carte a été rééditée, ajoutez son nom à legal-reprints.json.",
  STAGE_INCONNU: "stage non reconnu : voir STAGE_MAP dans tcgdexAdapter.js, ou catalog-overrides.json.",
};

const MATCH_LABEL = { print: "impression", name: "nom", "basic-energy": "énergie de base", none: "—" };

/**
 * Analyse chaque ligne de carte d'une decklist (fonction pure : texte + index -> rapport).
 * @returns {{ rows: object[], validation: object|null, referenceDate: Date }}
 */
export function checkDecklist(text, index, { referenceDate = new Date(), legalReprints = DEFAULT_LEGAL_REPRINTS } = {}) {
  const legalMarks = getLegalMarks(referenceDate);
  const reprints = new Set(legalReprints);
  const rows = [];
  const deckCards = [];

  for (const rawLine of splitLines(text)) {
    const line = readLine(rawLine);
    if (line.type !== "card") continue;

    const { card, matchedBy, printRequested, marks } = index.explain(line);
    const row = {
      quantity: line.quantity,
      written: line.name,
      print: line.setCode ? `${line.setCode} ${line.number}` : "",
      matchedBy,
      card,
      marks: marks ?? [],
      suggestions: [],
      flags: [],
    };

    if (!card) {
      row.flags.push("INCONNUE");
      row.suggestions = index.suggest(line.name);
    } else {
      const isBasicEnergy = card.category === "basic_energy";

      // Le catalogue connaît des extensions, mais pas celle de cette ligne
      if (matchedBy === "name" && printRequested && index.printCount > 0 && !isBasicEnergy) {
        row.flags.push("IMPRESSION_ABSENTE");
      }
      if (!isBasicEnergy) {
        if (!card.regulationMark) row.flags.push("SANS_MARQUE");
        else if (!legalMarks.includes(card.regulationMark) && !reprints.has(card.name)) row.flags.push("MARQUE_ILLEGALE");
      }
      const goodStage =
        (card.category === "basic_pokemon" && card.stage === "Basic") ||
        (card.category === "evolution" && ["Stage 1", "Stage 2"].includes(card.stage));
      if ((card.category === "basic_pokemon" || card.category === "evolution") && !goodStage) {
        row.flags.push("STAGE_INCONNU");
      }

      deckCards.push({ ...card, quantity: line.quantity });
    }
    rows.push(row);
  }

  // On ne valide le deck que si toutes les cartes sont connues (sinon le résultat serait trompeur)
  const validation = rows.some((row) => !row.card)
    ? null
    : validateDeck({ cards: deckCards }, { referenceDate, legalReprints: reprints });

  return { rows, validation, referenceDate };
}

// Met le rapport en texte lisible dans un terminal.
export function formatReport(report, { title = "", catalogName = "real" } = {}) {
  const day = report.referenceDate.toISOString().slice(0, 10);
  const header = ["Qté", "Carte (decklist)", "Impression", "Trouvée par", "Catégorie", "Stage", "Marque", "Alertes"];
  const body = report.rows.map((row) => [
    String(row.quantity),
    row.written,
    row.print,
    MATCH_LABEL[row.matchedBy ?? "none"],
    row.card?.category ?? "—",
    row.card?.stage ?? "",
    row.card ? (row.card.regulationMark ?? "—") : "",
    row.flags.join(" "),
  ]);
  const widths = header.map((cell, i) => Math.max(cell.length, ...body.map((cells) => cells[i].length)));
  const format = (cells) => cells.map((cell, i) => cell.padEnd(widths[i])).join("  ").trimEnd();

  const lines = [
    `${title}  (catalogue ${catalogName}, date de référence ${day})`,
    "",
    format(header),
    format(widths.map((width) => "-".repeat(width))),
    ...body.map(format),
    "",
  ];

  const known = report.rows.filter((row) => row.card);
  lines.push(`Cartes reconnues : ${known.length}/${report.rows.length}`);

  const aceSpecs = known.filter((row) => row.card.category === "ace_spec");
  lines.push(`ACE SPEC détectés : ${aceSpecs.length}${aceSpecs.length ? ` (${aceSpecs.map((row) => row.card.name).join(", ")})` : ""}`);

  for (const row of report.rows.filter((r) => !r.card && r.suggestions.length > 0)) {
    lines.push(`  « ${row.written} » : vouliez-vous dire ${row.suggestions.map((s) => `« ${s} »`).join(", ")} ?`);
  }

  const usedFlags = [...new Set(report.rows.flatMap((row) => row.flags))];
  if (usedFlags.length > 0) {
    lines.push("", "Alertes :");
    for (const flag of usedFlags) lines.push(`  ${flag} : ${FLAG_HELP[flag]}`);
  }

  lines.push("");
  if (report.validation === null) {
    lines.push("Validation impossible : des cartes sont inconnues.");
  } else if (report.validation.valid) {
    lines.push(`Validation : deck légal au ${day}.`);
  } else {
    lines.push(`Validation : ${report.validation.errors.length} erreur(s) au ${day}`);
    for (const error of report.validation.errors) lines.push(`  - ${error.code} : ${error.message}`);
  }
  return lines.join("\n");
}

// --- Utilisation en ligne de commande ---
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2);
  const option = (name) => {
    const position = args.indexOf(name);
    return position >= 0 ? args[position + 1] : undefined;
  };
  const files = args.filter((arg, i) => !arg.startsWith("--") && !args[i - 1]?.startsWith("--"));

  const targets = files.length > 0
    ? files.map((file) => (existsSync(file) ? file : path.join(DECKLISTS_DIR, file)))
    : readdirSync(DECKLISTS_DIR)
        .filter((file) => file.toLowerCase().endsWith(".txt"))
        .map((file) => path.join(DECKLISTS_DIR, file))
        .filter((file) => pickCatalogName(readFileSync(file, "utf-8")) === "real");

  if (targets.length === 0) {
    console.log("Aucune vraie decklist trouvée (les decks avec « # expect: » utilisent le catalogue de test).");
  }

  for (const file of targets) {
    const text = readFileSync(file, "utf-8");
    const catalogName = option("--catalog") ?? pickCatalogName(text);
    const index = loadCatalogIndex(catalogName);
    const parsed = parseDeckList(text, path.basename(file), index);
    const day = option("--date") ?? parsed.referenceDate;
    const report = checkDecklist(text, index, {
      referenceDate: day ? dayToDate(day) : new Date(),
      legalReprints: loadLegalReprints(catalogName),
    });

    console.log(formatReport(report, { title: path.basename(file), catalogName }));
    for (const name of index.unusedOverrides) {
      console.warn(`AVERTISSEMENT : correction manuelle « ${name} » ne correspond à aucune carte du catalogue.`);
    }
    console.log("");
    if (report.rows.some((row) => !row.card)) process.exitCode = 1;
  }
}
