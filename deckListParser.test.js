import { describe, it, expect } from "vitest";
import { parseDeckList, pickCatalogName, readCardRefs, dayToDate } from "./deckListParser.js";
import { createCatalogIndex } from "./catalogIndex.js";
import { validateDeck } from "./validateDeck.js";

const catalog = {
  "Magnéti": { category: "basic_pokemon", stage: "Basic", regulationMark: "H" },
  "Magnéton": { category: "evolution", stage: "Stage 1", evolvesFrom: "Magnéti", regulationMark: "H" },
  "Potion": { category: "trainer", regulationMark: "I" },
  "Master Ball": { category: "ace_spec", regulationMark: "I" },
  "Énergie Électrique": { category: "basic_energy" },
};

const index = createCatalogIndex(catalog); // format ancien { nom: infos } : toujours accepté
const parse = (text) => parseDeckList(text, "test", index);
const problemCodes = (text) => parse(text).problems.map((p) => p.code);

// ============================================================================
// CAS PASSANTS
// ============================================================================

describe("parseDeckList - lecture correcte", () => {
  it("lit une ligne et reprend les infos du catalogue", () => {
    expect(parse("4 Magnéti")).toEqual({
      name: "test",
      referenceDate: null,
      expect: "valid",
      catalog: null,
      problems: [],
      cards: [{ name: "Magnéti", category: "basic_pokemon", stage: "Basic", regulationMark: "H", quantity: 4 }],
    });
  });

  it.each(["4 Magnéti", "4 Magnéti MEG 51", "4 Magnéti SVI 7", "   4    Magnéti   "])(
    "lit la ligne %j (code d'extension et espaces ignorés)",
    (line) => {
      const { cards, problems } = parse(line);
      expect(problems).toEqual([]);
      expect(cards.map((c) => [c.name, c.quantity])).toEqual([["Magnéti", 4]]);
    }
  );

  it("ignore les en-têtes, lignes vides et commentaires", () => {
    const text = "Pokémon: 1\n\n# commentaire\n// autre commentaire\n1 Magnéti\nTotal Cards: 1";
    const { cards, problems } = parse(text);
    expect(problems).toEqual([]);
    expect(cards).toHaveLength(1);
  });

  it("gère les fins de ligne Windows (\\r\\n) et le BOM", () => {
    const { cards, problems } = parse("\uFEFF1 Magnéti\r\n2 Potion\r\n");
    expect(problems).toEqual([]);
    expect(cards.map((c) => c.name)).toEqual(["Magnéti", "Potion"]);
  });

  it("reconnaît un accent écrit en deux caractères (é = e + accent)", () => {
    expect(parse("1 Magne\u0301ti").cards[0].name).toBe("Magnéti");
  });

  it.each(["4 magnéti", "4 MAGNÉTI", "4 magneti", "4   Magnéti", "4 Magne\u0301ti"])(
    "ignore la casse, les accents et les espaces : %j",
    (line) => {
      const { cards, problems } = parse(line);
      expect(problems).toEqual([]);
      expect(cards[0].name).toBe("Magnéti"); // le nom du catalogue est utilisé
    }
  );

  it.each(["1 Énergie Électrique", "1 énergie electrique de base", "1 Énergie Obscurité", "1 Basic {D} Energy SVE 7"])(
    "reconnaît l'Énergie de base sans catalogue : %j",
    (line) => {
      const { cards, problems } = parse(line);
      expect(problems).toEqual([]);
      expect(cards[0].category).toBe("basic_energy");
    }
  );

  it("extrait les cartes citées (nom, extension, numéro) pour construire le catalogue", () => {
    const text = "Pokémon: 2\n4 Zorua de N JTG 97\n2 Fortusimia TWM 95\n\nÉnergie: 1\n11 Énergie Obscurité\n# commentaire";
    expect(readCardRefs(text)).toEqual([
      { name: "Zorua de N", setCode: "JTG", number: "97" },
      { name: "Fortusimia", setCode: "TWM", number: "95" },
      { name: "Énergie Obscurité", setCode: undefined, number: undefined },
    ]);
  });

  it("garde deux lignes pour une même carte (c'est validateDeck qui additionne)", () => {
    const { cards } = parse("3 Potion\n2 Potion");
    expect(cards).toHaveLength(2);
    const deck = { cards: [...cards, { ...catalog["Magnéti"], name: "Magnéti", quantity: 55 }] };
    const codes = validateDeck(deck, { referenceDate: new Date("2026-12-14T12:00:00Z") }).errors.map((e) => e.code);
    expect(codes).toEqual(["TOO_MANY_COPIES", "TOO_MANY_COPIES"]); // Potion 5 et Magnéti 55
  });

  it("valeurs par défaut sans directive : date absente, deck attendu valide", () => {
    const result = parse("1 Magnéti");
    expect(result.referenceDate).toBeNull();
    expect(result.expect).toBe("valid");
  });

  it("lit la directive # date:", () => {
    expect(parse("# date: 2027-02-09").referenceDate).toBe("2027-02-09");
  });

  it("lit la directive # expect: valid", () => {
    expect(parse("# expect: valid").expect).toBe("valid");
  });

  it("lit la directive # expect: avec plusieurs codes (virgules, minuscules acceptées)", () => {
    expect(parse("# expect: too_many_copies, WRONG_DECK_SIZE").expect).toEqual([
      "TOO_MANY_COPIES",
      "WRONG_DECK_SIZE",
    ]);
  });

  it.each(["test", "real", "TEST"])("lit la directive # catalog: %s", (value) => {
    expect(parse(`# catalog: ${value}`).catalog).toBe(value.toLowerCase());
  });

  it.each([
    ["4 Magnéti", "real"], // vraie decklist : pas de # expect
    ["# expect: valid\n4 Magnéti", "test"], // deck de test
    ["# expect: WRONG_DECK_SIZE", "test"],
    ["# catalog: test\n4 Magnéti", "test"],
    ["# expect: valid\n# catalog: real", "real"], // le choix explicite gagne
    ["# catalog: real\n# expect: valid", "real"], // quel que soit l'ordre
    ["# catalog: foo\n# expect: valid", "test"], // valeur invalide ignorée
  ])("pickCatalogName(%j) = %s", (text, expected) => {
    expect(pickCatalogName(text)).toBe(expected);
  });

  it("dayToDate donne le début du jour en UTC", () => {
    expect(dayToDate("2027-02-09").toISOString()).toBe("2027-02-09T00:00:00.000Z");
  });

  it("ne modifie pas le catalogue reçu (fonction pure)", () => {
    const copy = structuredClone(catalog);
    parse("4 Magnéti\n1 Potion");
    expect(catalog).toEqual(copy);
  });
});

// ============================================================================
// CAS NON PASSANTS
// ============================================================================

describe("parseDeckList - problèmes détectés", () => {
  it("signale une carte inconnue avec son numéro de ligne, et garde les cartes connues", () => {
    const { cards, problems } = parse("1 Magnéti\n2 Pikachu");
    expect(cards).toHaveLength(1);
    expect(problems).toHaveLength(1);
    expect(problems[0]).toMatchObject({ line: 2, code: "UNKNOWN_CARD", cardName: "Pikachu" });
  });

  it("propose des noms proches pour une carte inconnue", () => {
    const { problems } = parse("4 Master");
    expect(problems.map((p) => p.code)).toEqual(["UNKNOWN_CARD"]);
    expect(problems[0].suggestions).toEqual(["Master Ball"]);
    expect(problems[0].message).toContain("Vouliez-vous dire");
    expect(problems[0].message).toContain("npm run catalog:build");
  });

  it("ne propose rien quand aucun nom n'est proche", () => {
    expect(parse("4 Xyzzy Quux").problems[0].suggestions).toEqual([]);
  });

  it.each(["Magnéti 4", "quatre Magnéti", "Magnéti", "4", "1.5 Magnéti"])(
    "signale la ligne illisible %j",
    (line) => {
      expect(problemCodes(line)).toEqual(["INVALID_LINE"]);
    }
  );

  it.each(["09/02/2027", "2027-02-31", "demain", ""])(
    "refuse la directive date invalide %j",
    (value) => {
      const result = parse(`# date: ${value}`);
      expect(result.problems.map((p) => p.code)).toEqual(["INVALID_DIRECTIVE"]);
      expect(result.referenceDate).toBeNull();
    }
  );

  it("refuse une directive catalog invalide", () => {
    expect(problemCodes("# catalog: autre")).toEqual(["INVALID_DIRECTIVE"]);
  });

  it.each(["", "!!!", "TOO MANY?"])("refuse la directive expect invalide %j", (value) => {
    expect(problemCodes(`# expect: ${value}`)).toEqual(["INVALID_DIRECTIVE"]);
  });

  it("laisse validateDeck refuser une quantité à 0", () => {
    const { cards, problems } = parse("0 Magnéti");
    expect(problems).toEqual([]);
    expect(validateDeck({ cards }, { referenceDate: new Date("2026-12-14T12:00:00Z") }).errors.map((e) => e.code)).toEqual([
      "INVALID_QUANTITY",
    ]);
  });
});
