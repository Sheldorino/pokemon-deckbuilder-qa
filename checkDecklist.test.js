import { describe, it, expect } from "vitest";
import { checkDecklist, formatReport } from "./checkDecklist.js";
import { createCatalogIndex } from "./catalogIndex.js";

// Cartes FICTIVES (marques et numéros inventés).
const index = createCatalogIndex([
  { name: "Zorua de N", category: "basic_pokemon", stage: "Basic", regulationMark: "I", setCode: "JTG", number: "97" },
  { name: "Ordres du Boss", category: "trainer", regulationMark: "G", setCode: "PAL", number: "172" },
  { name: "Ordres du Boss", category: "trainer", regulationMark: "I", setCode: "MEG", number: "114" },
  { name: "Montagne Gravité", category: "trainer", regulationMark: "H" },
  { name: "Magnéti", category: "basic_pokemon", stage: "Basic" }, // SANS marque
  { name: "Maximum Belt", category: "ace_spec", regulationMark: "I", setCode: "TWM", number: "154" },
  { name: "Potion", category: "trainer", regulationMark: "G", setCode: "SVI", number: "1" },
  { name: "Méga Truc", category: "evolution", stage: "MEGA", evolvesFrom: "Truc", regulationMark: "I" },
]);

const BEFORE = new Date("2026-12-14T12:00:00Z");
const AFTER = new Date("2027-03-01T12:00:00Z");

const check = (text, options = { referenceDate: BEFORE }) => checkDecklist(text, index, options);
const flagsOf = (text, options) => check(text, options).rows[0].flags;

describe("checkDecklist - comment la carte a été trouvée", () => {
  it("par extension + numéro", () => {
    const [row] = check("4 Zorua de N JTG 97").rows;
    expect(row).toMatchObject({ matchedBy: "print", flags: [], print: "JTG 97" });
    expect(row.card.name).toBe("Zorua de N");
  });

  it("par le nom, avec les marques de toutes les impressions connues", () => {
    const [row] = check("1 Ordres du Boss").rows;
    expect(row.matchedBy).toBe("name");
    expect(row.marks).toEqual(["G", "I"]);
    expect(row.card.regulationMark).toBe("I");
  });

  it("Énergie de base reconnue sans catalogue, sans alerte", () => {
    const [row] = check("11 Énergie Obscurité SVE 7").rows;
    expect(row).toMatchObject({ matchedBy: "basic-energy", flags: [] });
    expect(row.card.category).toBe("basic_energy");
  });

  it("carte inconnue : alerte INCONNUE et noms proches", () => {
    const [row] = check("1 Montagne Gravity").rows;
    expect(row.flags).toEqual(["INCONNUE"]);
    expect(row.suggestions).toEqual(["Montagne Gravité"]);
  });
});

describe("checkDecklist - alertes", () => {
  it("IMPRESSION_ABSENTE : le catalogue connaît des extensions mais pas celle-ci", () => {
    expect(flagsOf("1 Zorua de N XXX 1")).toEqual(["IMPRESSION_ABSENTE"]);
  });

  it("pas d'IMPRESSION_ABSENTE si le catalogue ne contient aucune extension", () => {
    const noPrints = createCatalogIndex([{ name: "Potion", category: "trainer", regulationMark: "I" }]);
    expect(checkDecklist("1 Potion SVI 1", noPrints, { referenceDate: BEFORE }).rows[0].flags).toEqual([]);
  });

  it("SANS_MARQUE : carte sans marque de régulation (cause de MISSING_REGULATION_MARK)", () => {
    expect(flagsOf("4 Magnéti")).toEqual(["SANS_MARQUE"]);
  });

  it("MARQUE_ILLEGALE dépend de la date", () => {
    expect(flagsOf("1 Montagne Gravité", { referenceDate: BEFORE })).toEqual([]); // H légale avant le 09/02/2027
    expect(flagsOf("1 Montagne Gravité", { referenceDate: AFTER })).toEqual(["MARQUE_ILLEGALE"]);
  });

  it("une réédition déclarée évite MARQUE_ILLEGALE", () => {
    const text = "1 Potion SVI 1"; // marque G
    expect(flagsOf(text)).toEqual(["MARQUE_ILLEGALE"]);
    expect(flagsOf(text, { referenceDate: BEFORE, legalReprints: new Set(["Potion"]) })).toEqual([]);
  });

  it("STAGE_INCONNU pour un stage non géré (ex. MEGA)", () => {
    expect(flagsOf("1 Méga Truc")).toEqual(["STAGE_INCONNU"]);
  });

  it("ACE SPEC : la catégorie est visible dans le rapport", () => {
    const report = check("1 Maximum Belt TWM 154");
    expect(report.rows[0].card.category).toBe("ace_spec");
    expect(formatReport(report)).toContain("ACE SPEC détectés : 1 (Maximum Belt)");
  });
});

describe("checkDecklist - validation et rapport", () => {
  it("ne valide pas le deck si une carte est inconnue", () => {
    expect(check("1 Pikachu").validation).toBeNull();
    expect(formatReport(check("1 Pikachu"))).toContain("Validation impossible");
  });

  it("valide le deck quand tout est reconnu", () => {
    const { validation } = check("1 Zorua de N JTG 97");
    expect(validation.valid).toBe(false);
    expect(validation.errors.map((e) => e.code)).toContain("WRONG_DECK_SIZE");
  });

  it("le rapport contient le tableau, la légende des alertes et la date", () => {
    const text = formatReport(check("4 Magnéti\n1 Pikachu"), { title: "ma-decklist.txt", catalogName: "real" });
    expect(text).toContain("ma-decklist.txt  (catalogue real, date de référence 2026-12-14)");
    expect(text).toContain("Carte (decklist)");
    expect(text).toContain("Cartes reconnues : 1/2");
    expect(text).toContain("SANS_MARQUE : aucune marque");
    expect(text).toContain("INCONNUE : absente du catalogue");
  });

  it("ignore en-têtes, commentaires et lignes vides", () => {
    expect(check("# note\nPokémon: 1\n\n1 Zorua de N").rows).toHaveLength(1);
  });
});
