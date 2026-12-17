import { describe, it, expect } from "vitest";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { GENERATED_DIR, loadLegalReprints } from "./convertDecklists.js";
import { dayToDate } from "./deckListParser.js";
import { validateDeck } from "./validateDeck.js";

// Les .json ont été créés par globalSetup.js à partir des .txt du dossier tests.
const decks = existsSync(GENERATED_DIR)
  ? readdirSync(GENERATED_DIR)
      .filter((file) => file.endsWith(".json"))
      .map((file) => JSON.parse(readFileSync(path.join(GENERATED_DIR, file), "utf-8")))
  : [];

describe("decklists du dossier tests", () => {
  it("trouve au moins une decklist .txt", () => {
    expect(decks.length, "Aucune decklist .txt dans le dossier tests").toBeGreaterThan(0);
  });

  describe.each(decks)("$source", (deck) => {
    it("est lisible (lignes valides, cartes connues du catalogue)", () => {
      expect(deck.problems).toEqual([]);
    });

    // Si la decklist n'est pas lisible, valider un deck incomplet n'aurait pas de sens.
    const title =
      deck.expect === "valid"
        ? "est un deck légal"
        : `produit exactement les erreurs : ${deck.expect.join(", ")}`;

    it.skipIf(deck.problems.length > 0)(title, () => {
      const options = { legalReprints: loadLegalReprints(deck.catalog) };
      if (deck.referenceDate) options.referenceDate = dayToDate(deck.referenceDate);
      const result = validateDeck({ cards: deck.cards }, options);

      if (deck.expect === "valid") {
        expect(result.errors).toEqual([]);
      } else {
        const codes = [...new Set(result.errors.map((error) => error.code))].sort();
        expect(codes).toEqual([...deck.expect].sort());
      }
    });
  });
});
