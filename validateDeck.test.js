import { describe, it, expect, afterEach, vi } from "vitest";
import { readFileSync } from "node:fs";
import { validateDeck } from "./validateDeck.js";

// --- Dates de référence fixes (les tests ne dépendent JAMAIS de la vraie date) ---

const BEFORE_ROTATION = new Date("2026-12-14T12:00:00Z");
const LAST_MOMENT_BEFORE = new Date("2027-02-08T23:59:59.999Z");
const ROTATION_DAY = new Date("2027-02-09T00:00:00Z"); // inclus : H devient illégale
const AFTER_ROTATION = new Date("2027-03-01T12:00:00Z");

// --- Outils de test ---------------------------------------------------------

const sampleDeck = JSON.parse(
  readFileSync(new URL("./sample-deck.json", import.meta.url), "utf-8")
);

// Copie le deck d'exemple et applique une modification (l'original reste intact).
function makeDeck(modify) {
  const deck = structuredClone(sampleDeck);
  modify?.(deck);
  return deck;
}

// Retrouve une ligne de carte par son nom.
function card(deck, name) {
  return deck.cards.find((c) => c.name === name);
}

// Retire toutes les lignes portant ce nom.
function removeCard(deck, name) {
  deck.cards = deck.cards.filter((c) => c.name !== name);
}

// Ajuste l'Énergie pour que le deck reste à 60 cartes
// (ainsi un test ne vérifie QU'UNE règle à la fois).
function fixDeckSize(deck) {
  const energy = deck.cards.find((c) => c.category === "basic_energy");
  const others = deck.cards
    .filter((c) => c !== energy)
    .reduce((sum, c) => sum + c.quantity, 0);
  energy.quantity = 60 - others;
}

// Appelle validateDeck avec une date fixe par défaut.
function validate(deck, options = {}) {
  return validateDeck(deck, { referenceDate: BEFORE_ROTATION, ...options });
}

const codes = (deck, options) => validate(deck, options).errors.map((e) => e.code);
const cardNames = (deck, options) =>
  validate(deck, options).errors.map((e) => e.cardName).sort();

// ============================================================================
// CAS PASSANTS
// ============================================================================

describe("validateDeck - decks valides", () => {
  it("accepte le deck d'exemple avant la rotation", () => {
    expect(validate(sampleDeck)).toEqual({ valid: true, errors: [] });
  });

  it("accepte 4 exemplaires d'une même carte (limite incluse)", () => {
    expect(card(sampleDeck, "Nosferapti de la Team Rocket").quantity).toBe(4);
    expect(validate(sampleDeck).valid).toBe(true);
  });

  it("accepte plus de 4 Énergies de base, sans marque de régulation", () => {
    const energy = card(sampleDeck, "Énergie Électrique");
    expect(energy.quantity).toBeGreaterThan(4);
    expect(energy.regulationMark).toBeUndefined();
    expect(validate(sampleDeck).valid).toBe(true);
  });

  it("accepte exactement 1 carte ACE SPEC", () => {
    expect(card(sampleDeck, "Master Ball").quantity).toBe(1);
    expect(validate(sampleDeck).valid).toBe(true);
  });

  it("accepte un deck sans ACE SPEC", () => {
    const deck = makeDeck((d) => {
      removeCard(d, "Master Ball");
      fixDeckSize(d);
    });
    expect(validate(deck)).toEqual({ valid: true, errors: [] });
  });

  it("accepte une chaîne complète Basic -> Stage 1 -> Stage 2", () => {
    expect(card(sampleDeck, "Magnéti").stage).toBe("Basic");
    expect(card(sampleDeck, "Magnéton").stage).toBe("Stage 1");
    expect(card(sampleDeck, "Magnézone").stage).toBe("Stage 2");
    expect(validate(sampleDeck).valid).toBe(true);
  });
});

// ============================================================================
// ROTATION (referenceDate)
// ============================================================================

describe("validateDeck - rotation", () => {
  it("accepte la marque H la veille de la rotation (08/02/2027 à 23:59:59)", () => {
    expect(validate(sampleDeck, { referenceDate: LAST_MOMENT_BEFORE }).valid).toBe(true);
  });

  it("refuse la marque H le jour de la rotation (09/02/2027 inclus)", () => {
    const result = validate(sampleDeck, { referenceDate: ROTATION_DAY });
    expect(result.valid).toBe(false);
    expect(result.errors.every((e) => e.code === "ILLEGAL_REGULATION_MARK")).toBe(true);
  });

  it("refuse la marque H après la rotation et cite les cartes concernées", () => {
    // Dans le deck d'exemple, 4 cartes ont la marque H.
    expect(cardNames(sampleDeck, { referenceDate: AFTER_ROTATION })).toEqual(
      ["Magnéti", "Magnéton", "Magnézone", "Ordres du Boss"].sort()
    );
  });

  it("accepte les marques I et J après la rotation", () => {
    const deck = makeDeck((d) => {
      d.cards.filter((c) => c.regulationMark === "H").forEach((c) => (c.regulationMark = "I"));
    });
    expect(validate(deck, { referenceDate: AFTER_ROTATION }).valid).toBe(true);
  });

  it("refuse une marque non listée (G) quand la carte n'est pas une réédition", () => {
    const deck = makeDeck((d) => (card(d, "Potion").regulationMark = "G"));
    expect(codes(deck)).toEqual(["ILLEGAL_REGULATION_MARK"]);
    expect(cardNames(deck)).toEqual(["Potion"]);
  });

  it("refuse une carte sans marque de régulation (hors Énergie de base)", () => {
    const deck = makeDeck((d) => delete card(d, "Potion").regulationMark);
    expect(codes(deck)).toEqual(["MISSING_REGULATION_MARK"]);
  });

  describe("avec la date du jour (horloge simulée)", () => {
    afterEach(() => vi.useRealTimers());

    it("utilise la date du jour quand referenceDate est absent", () => {
      vi.useFakeTimers();

      vi.setSystemTime(new Date("2027-02-08T12:00:00Z"));
      expect(validateDeck(sampleDeck).valid).toBe(true);

      vi.setSystemTime(new Date("2027-02-09T12:00:00Z"));
      expect(validateDeck(sampleDeck).valid).toBe(false);
    });
  });

  it.each([
    ["une chaîne", "2027-02-09"],
    ["une date invalide", new Date("pas une date")],
    ["null", null],
    ["un nombre", 1800000000000],
  ])("refuse une referenceDate invalide : %s", (_label, referenceDate) => {
    expect(codes(sampleDeck, { referenceDate })).toEqual(["INVALID_REFERENCE_DATE"]);
  });
});

// ============================================================================
// RÉÉDITIONS (legalReprints)
// ============================================================================

describe("validateDeck - rééditions (reprints)", () => {
  it("accepte une ancienne carte (marque G) présente dans la liste par défaut", () => {
    expect(card(sampleDeck, "Recherches Professorales").regulationMark).toBe("G");
    expect(card(sampleDeck, "Hyper Ball").regulationMark).toBe("G");
    expect(validate(sampleDeck).valid).toBe(true);
  });

  it("accepte aussi une marque F si la carte est une réédition", () => {
    const deck = makeDeck((d) => (card(d, "Hyper Ball").regulationMark = "F"));
    expect(validate(deck).valid).toBe(true);
  });

  it("garde la réédition légale après la rotation", () => {
    const names = cardNames(sampleDeck, { referenceDate: AFTER_ROTATION });
    expect(names).not.toContain("Recherches Professorales");
    expect(names).not.toContain("Hyper Ball");
  });

  it("refuse la même ancienne marque si la carte n'est pas dans la liste", () => {
    const deck = makeDeck((d) => (card(d, "Super Ball").regulationMark = "F"));
    expect(cardNames(deck)).toEqual(["Super Ball"]);
  });

  it("utilise la liste fournie dans les options (liste vide : tout est refusé)", () => {
    const result = validate(sampleDeck, { legalReprints: [] });
    expect(cardNames(sampleDeck, { legalReprints: [] })).toEqual(
      ["Hyper Ball", "Recherches Professorales"].sort()
    );
    expect(result.valid).toBe(false);
  });

  it("accepte une réédition ajoutée via les options (Set)", () => {
    const deck = makeDeck((d) => (card(d, "Potion").regulationMark = "G"));
    const options = { legalReprints: new Set(["Potion", "Hyper Ball", "Recherches Professorales"]) };
    expect(validate(deck, options).valid).toBe(true);
  });
});

// ============================================================================
// CHAÎNES D'ÉVOLUTION
// ============================================================================

describe("validateDeck - chaînes d'évolution", () => {
  it("refuse un Stage 1 sans son Basic", () => {
    const deck = makeDeck((d) => {
      removeCard(d, "Nosferapti de la Team Rocket");
      fixDeckSize(d);
    });
    expect(codes(deck)).toEqual(["MISSING_BASIC"]);
    expect(cardNames(deck)).toEqual(["Nosferalto de la Team Rocket"]);
  });

  it("refuse un nom incomplet : « Nosferapti » classique n'est pas « Nosferapti de la Team Rocket »", () => {
    const deck = makeDeck((d) => (card(d, "Nosferapti de la Team Rocket").name = "Nosferapti"));
    expect(codes(deck)).toEqual(["MISSING_BASIC"]);
    expect(cardNames(deck)).toEqual(["Nosferalto de la Team Rocket"]);
  });

  it("est sensible à la casse du nom", () => {
    const deck = makeDeck((d) => (card(d, "Magnéton").evolvesFrom = "magnéti"));
    expect(codes(deck)).toEqual(["MISSING_BASIC"]);
    expect(cardNames(deck)).toEqual(["Magnéton"]);
  });

  it("refuse un Stage 2 sans son Stage 1", () => {
    const deck = makeDeck((d) => {
      removeCard(d, "Magnéton");
      fixDeckSize(d);
    });
    expect(codes(deck)).toEqual(["MISSING_STAGE_1"]);
    expect(cardNames(deck)).toEqual(["Magnézone"]);
  });

  it("refuse un Stage 2 dont le Stage 1 n'a pas son Basic", () => {
    const deck = makeDeck((d) => {
      removeCard(d, "Magnéti");
      fixDeckSize(d);
    });
    expect(codes(deck)).toEqual(["MISSING_BASIC"]);
    expect(cardNames(deck)).toEqual(["Magnéton"]);
  });

  it("refuse un Stage 2 qui pointe vers un Basic au lieu d'un Stage 1", () => {
    const deck = makeDeck((d) => (card(d, "Magnézone").evolvesFrom = "Magnéti"));
    expect(codes(deck)).toEqual(["MISSING_STAGE_1"]);
  });

  it("refuse un stage invalide sur une Évolution", () => {
    const deck = makeDeck((d) => (card(d, "Magnéton").stage = "Stage 3"));
    expect(codes(deck)).toEqual(["INVALID_STAGE"]);
  });

  it("refuse un Pokémon de base qui n'a pas le stage Basic", () => {
    const deck = makeDeck((d) => (card(d, "Magnéti").stage = "Stage 1"));
    expect(codes(deck)).toEqual(["INVALID_STAGE"]);
  });

  it("refuse une Évolution sans evolvesFrom", () => {
    const deck = makeDeck((d) => delete card(d, "Magnéton").evolvesFrom);
    expect(codes(deck)).toEqual(["MISSING_EVOLVES_FROM"]);
  });
});

// ============================================================================
// RÈGLES DE BASE (V1) ET FORME
// ============================================================================

describe("validateDeck - forme invalide", () => {
  it.each([
    ["null", null],
    ["undefined", undefined],
    ["une chaîne", "deck"],
    ["un objet sans cards", { name: "vide" }],
    ["cards qui n'est pas un tableau", { cards: "abc" }],
  ])("refuse un deck invalide : %s", (_label, deck) => {
    expect(codes(deck)).toEqual(["INVALID_DECK"]);
  });

  it("refuse une carte qui n'est pas un objet", () => {
    expect(codes(makeDeck((d) => d.cards.push(null)))).toEqual(["INVALID_CARD"]);
  });

  it("refuse une carte sans nom", () => {
    expect(codes(makeDeck((d) => (d.cards[0].name = "")))).toEqual(["INVALID_CARD_NAME"]);
  });

  it("refuse une catégorie inconnue", () => {
    expect(codes(makeDeck((d) => (d.cards[0].category = "legendaire")))).toEqual(["INVALID_CATEGORY"]);
  });

  it.each([0, -1, 1.5, "4", undefined])("refuse la quantité %s", (quantity) => {
    expect(codes(makeDeck((d) => (d.cards[0].quantity = quantity)))).toEqual(["INVALID_QUANTITY"]);
  });
});

describe("validateDeck - règle des 60 cartes", () => {
  it("refuse un deck de 59 cartes", () => {
    const deck = makeDeck((d) => (card(d, "Énergie Électrique").quantity -= 1));
    expect(codes(deck)).toEqual(["WRONG_DECK_SIZE"]);
  });

  it("refuse un deck de 61 cartes", () => {
    const deck = makeDeck((d) => (card(d, "Énergie Électrique").quantity += 1));
    expect(codes(deck)).toEqual(["WRONG_DECK_SIZE"]);
  });

  it("refuse un deck vide", () => {
    expect(codes({ cards: [] })).toContain("WRONG_DECK_SIZE");
  });
});

describe("validateDeck - règle des 4 exemplaires max", () => {
  it("refuse 5 exemplaires d'une même carte", () => {
    const deck = makeDeck((d) => {
      card(d, "Potion").quantity = 5;
      fixDeckSize(d);
    });
    expect(codes(deck)).toEqual(["TOO_MANY_COPIES"]);
    expect(cardNames(deck)).toEqual(["Potion"]);
  });

  it("additionne les exemplaires d'une même carte répartis sur 2 lignes", () => {
    const deck = makeDeck((d) => {
      d.cards.push({ ...card(d, "Nosferalto de la Team Rocket"), quantity: 2 }); // 3 + 2 = 5
      fixDeckSize(d);
    });
    expect(codes(deck)).toEqual(["TOO_MANY_COPIES"]);
  });
});

describe("validateDeck - règle du Pokémon de base", () => {
  it("refuse un deck sans Pokémon de base", () => {
    const deck = makeDeck((d) => {
      d.cards = d.cards.filter((c) => c.category !== "basic_pokemon" && c.category !== "evolution");
      fixDeckSize(d);
    });
    expect(codes(deck)).toEqual(["NO_BASIC_POKEMON"]);
  });

  it("ne compte pas les Évolutions comme des Pokémon de base", () => {
    const deck = {
      cards: [
        { name: "Raichu", category: "evolution", stage: "Stage 1", evolvesFrom: "Pikachu", regulationMark: "I", quantity: 60 },
      ],
    };
    expect(codes(deck)).toContain("NO_BASIC_POKEMON");
  });
});

describe("validateDeck - règle ACE SPEC", () => {
  it("refuse 2 ACE SPEC de noms différents", () => {
    const deck = makeDeck((d) => {
      d.cards.push({ name: "Maximum Belt", category: "ace_spec", regulationMark: "I", quantity: 1 });
      fixDeckSize(d);
    });
    expect(codes(deck)).toEqual(["TOO_MANY_ACE_SPEC"]);
  });

  it("refuse 2 exemplaires du même ACE SPEC", () => {
    const deck = makeDeck((d) => {
      card(d, "Master Ball").quantity = 2;
      fixDeckSize(d);
    });
    expect(codes(deck)).toEqual(["TOO_MANY_ACE_SPEC"]);
  });
});

// ============================================================================
// COMPORTEMENT GÉNÉRAL
// ============================================================================

describe("validateDeck - comportement général", () => {
  it("signale toutes les erreurs en même temps", () => {
    const deck = {
      cards: [
        { name: "Raichu", category: "evolution", stage: "Stage 1", evolvesFrom: "Pikachu", regulationMark: "G", quantity: 5 },
        { name: "Master Ball", category: "ace_spec", regulationMark: "I", quantity: 2 },
      ],
    };
    expect(codes(deck).sort()).toEqual([
      "ILLEGAL_REGULATION_MARK",
      "MISSING_BASIC",
      "NO_BASIC_POKEMON",
      "TOO_MANY_ACE_SPEC",
      "TOO_MANY_COPIES",
      "WRONG_DECK_SIZE",
    ]);
  });

  it("est pure : ne modifie ni le deck, ni les options", () => {
    const deck = makeDeck((d) => (card(d, "Potion").quantity = 9)); // deck invalide
    const deckCopy = structuredClone(deck);
    const reprints = new Set(["Hyper Ball"]);
    const date = new Date(AFTER_ROTATION);

    validateDeck(deck, { referenceDate: date, legalReprints: reprints });

    expect(deck).toEqual(deckCopy);
    expect([...reprints]).toEqual(["Hyper Ball"]);
    expect(date.getTime()).toBe(AFTER_ROTATION.getTime());
  });

  it("donne le même résultat à chaque appel", () => {
    expect(validate(sampleDeck)).toEqual(validate(sampleDeck));
  });
});
