import { describe, it, expect, afterEach } from "vitest";
import { createCatalogIndex } from "./catalogIndex.js";
import { ADAPTERS, detectFormat, toInternalCards } from "./catalogSources.js";

// Cartes FICTIVES (marques et numéros inventés) pour tester sans fichier ni réseau.
const cards = [
  { name: "Zorua de N", category: "basic_pokemon", stage: "Basic", regulationMark: "I", setCode: "JTG", number: "97" },
  { name: "Zoroark-ex de N", category: "evolution", stage: "Stage 1", evolvesFrom: "zorua de n", regulationMark: "I", setCode: "JTG", number: "98" },
  { name: "Ordres du Boss", category: "trainer", regulationMark: "G", setCode: "PAL", number: "172" },
  { name: "Ordres du Boss", category: "trainer", regulationMark: "I", setCode: "MEG", number: "114" },
  { name: "Montagne Gravité", category: "trainer", regulationMark: "H" },
];
const index = createCatalogIndex(cards);

describe("createCatalogIndex.find", () => {
  it("trouve une carte par extension + numéro (code en minuscules, zéro de tête acceptés)", () => {
    expect(index.find({ name: "Zorua de N", setCode: "jtg", number: "097" })).toMatchObject({ name: "Zorua de N" });
  });

  it("choisit l'impression exacte quand elle est indiquée", () => {
    const old = index.find({ name: "Ordres du Boss", setCode: "PAL", number: "172" });
    expect(old.regulationMark).toBe("G");
  });

  it.each(["zoroark ex de n", "ZOROARK-EX DE N", "Zoroark–ex  de N", "Zoroárk ex de n".replace("á", "a")])(
    "trouve par le nom malgré les différences d'écriture : %j",
    (name) => {
      expect(index.find({ name })?.name).toBe("Zoroark-ex de N");
    }
  );

  it("renvoie le nom exact du catalogue (accents corrigés)", () => {
    expect(index.find({ name: "montagne gravite" }).name).toBe("Montagne Gravité");
  });

  it("garde la marque la plus récente quand il y a plusieurs impressions et aucun numéro", () => {
    expect(index.find({ name: "Ordres du Boss" }).regulationMark).toBe("I");
  });

  it("retombe sur le nom si l'extension est inconnue", () => {
    expect(index.find({ name: "Zorua de N", setCode: "XXX", number: "1" })?.name).toBe("Zorua de N");
  });

  it("ignore un numéro qui désigne une AUTRE carte (nom différent)", () => {
    const found = index.find({ name: "Ordres du Boss", setCode: "JTG", number: "97" });
    expect(found.name).toBe("Ordres du Boss");
    expect(found.regulationMark).toBe("I");
  });

  it("n'expose ni extension ni numéro dans le résultat", () => {
    const found = index.find({ name: "Zorua de N", setCode: "JTG", number: "97" });
    expect(found).not.toHaveProperty("setCode");
    expect(found).not.toHaveProperty("number");
  });

  it("réécrit evolvesFrom avec le nom exact du catalogue", () => {
    expect(index.find({ name: "Zoroark-ex de N" }).evolvesFrom).toBe("Zorua de N");
  });

  it("reconnaît une Énergie de base absente du catalogue", () => {
    expect(index.find({ name: "Énergie Obscurité" })).toEqual({ name: "Énergie Obscurité", category: "basic_energy" });
  });

  it("renvoie null pour une carte inconnue", () => {
    expect(index.find({ name: "Pikachu" })).toBeNull();
  });

  it("ne reconnaît pas une Énergie spéciale absente du catalogue", () => {
    expect(index.find({ name: "Énergie Double Turbo" })).toBeNull();
  });
});

describe("createCatalogIndex.suggest", () => {
  it("propose le nom proche d'une faute de frappe", () => {
    expect(index.suggest("Montagne Gravity")).toEqual(["Montagne Gravité"]);
  });

  it("propose les noms qui contiennent le texte cherché", () => {
    expect(index.suggest("Zorua")).toContain("Zorua de N");
  });

  it("propose au plus 3 noms", () => {
    const many = createCatalogIndex(
      ["Potion A", "Potion B", "Potion C", "Potion D"].map((name) => ({ name, category: "trainer", regulationMark: "I" }))
    );
    expect(many.suggest("Potion")).toHaveLength(3);
  });

  it("ne propose rien si rien ne ressemble", () => {
    expect(index.suggest("Xyzzy Quux")).toEqual([]);
  });
});

describe("createCatalogIndex - corrections manuelles (overrides)", () => {
  const base = [
    { name: "Maximum Belt", category: "trainer", regulationMark: "I", setCode: "TWM", number: "154" },
    { name: "Magnéti", category: "basic_pokemon", stage: "Basic" },
  ];

  it("corrige la catégorie d'une carte (ex. ACE SPEC mal détecté), nom insensible à la casse", () => {
    const fixed = createCatalogIndex(base, { overrides: { "maximum belt": { category: "ace_spec" } } });
    expect(fixed.find({ name: "Maximum Belt" }).category).toBe("ace_spec");
  });

  it("peut ajouter une marque manquante", () => {
    const fixed = createCatalogIndex(base, { overrides: { Magnéti: { regulationMark: "H" } } });
    expect(fixed.find({ name: "Magnéti" }).regulationMark).toBe("H");
  });

  it("ne peut pas renommer une carte", () => {
    const fixed = createCatalogIndex(base, { overrides: { Magnéti: { name: "Autre" } } });
    expect(fixed.find({ name: "Magnéti" }).name).toBe("Magnéti");
    expect(fixed.find({ name: "Autre" })).toBeNull();
  });

  it("refuse une catégorie invalide", () => {
    expect(() => createCatalogIndex(base, { overrides: { Magnéti: { category: "legendaire" } } })).toThrow(/catégorie invalide/);
  });

  it("signale les corrections qui ne correspondent à aucune carte (faute de frappe)", () => {
    const fixed = createCatalogIndex(base, { overrides: { "Maximum Blet": { category: "ace_spec" }, Magnéti: {} } });
    expect(fixed.unusedOverrides).toEqual(["Maximum Blet"]);
  });

  it("ne modifie pas le catalogue d'origine", () => {
    const copy = structuredClone(base);
    createCatalogIndex(base, { overrides: { Magnéti: { regulationMark: "H" } } });
    expect(base).toEqual(copy);
  });
});

describe("createCatalogIndex.explain", () => {
  it("indique comment la carte a été trouvée", () => {
    expect(index.explain({ name: "Zorua de N", setCode: "JTG", number: "97" }).matchedBy).toBe("print");
    expect(index.explain({ name: "Zorua de N" }).matchedBy).toBe("name");
    expect(index.explain({ name: "Énergie Feu" }).matchedBy).toBe("basic-energy");
    expect(index.explain({ name: "Pikachu" })).toEqual({ card: null, matchedBy: null });
  });

  it("liste les marques de toutes les impressions connues", () => {
    expect(index.explain({ name: "Ordres du Boss" }).marks).toEqual(["G", "I"]);
  });

  it("signale qu'une impression était demandée mais absente", () => {
    expect(index.explain({ name: "Zorua de N", setCode: "XXX", number: "1" })).toMatchObject({ matchedBy: "name", printRequested: true });
  });

  it("printCount compte les impressions connues", () => {
    expect(index.printCount).toBe(4);
    expect(createCatalogIndex({ Potion: { category: "trainer" } }).printCount).toBe(0);
  });
});

describe("catalogSources - brancher une source", () => {
  const tcgdexCard = { category: "Pokémon", id: "swsh3-136", localId: "136", name: "Fouinar", stage: "Niveau 1", evolveFrom: "Fouinette", regulationMark: "D" };

  afterEach(() => {
    delete ADAPTERS.maSource;
  });

  it.each([
    [[{ name: "Potion", category: "trainer" }], "internal"],
    [[tcgdexCard], "tcgdex"],
    [{ Potion: { category: "trainer" } }, "legacy"],
    [[], "internal"],
  ])("détecte le format de %j", (raw, expected) => {
    expect(detectFormat(raw)).toBe(expected);
  });

  it.each([null, "texte", 42])("refuse un contenu illisible : %j", (raw) => {
    expect(() => detectFormat(raw)).toThrow(/illisible/);
  });

  it("convertit l'ancien format { nom: infos }", () => {
    expect(toInternalCards({ Magnéti: { category: "basic_pokemon", stage: "Basic", regulationMark: "H" } })).toEqual([
      { name: "Magnéti", category: "basic_pokemon", stage: "Basic", regulationMark: "H" },
    ]);
  });

  it("convertit des cartes TCGdex brutes", () => {
    expect(toInternalCards([tcgdexCard])[0]).toMatchObject({ name: "Fouinar", category: "evolution", stage: "Stage 1" });
  });

  it("createCatalogIndex accepte directement un export TCGdex brut", () => {
    expect(createCatalogIndex([tcgdexCard]).find({ name: "fouinar" }).evolvesFrom).toBe("Fouinette");
  });

  it("refuse une carte de catalogue sans nom ou avec une catégorie invalide", () => {
    expect(() => toInternalCards([{ category: "trainer" }])).toThrow(/nom est obligatoire/);
    expect(() => toInternalCards([{ name: "X", category: "legendaire" }])).toThrow(/catégorie invalide/);
  });

  it("refuse un format inconnu", () => {
    expect(() => toInternalCards([], "nimportequoi")).toThrow(/Format de catalogue inconnu/);
  });

  it("accepte un adaptateur ajouté pour une autre source JSON", () => {
    // Autre source imaginaire : { cartes: [{ nom, type, marque }] }
    ADAPTERS.maSource = (raw) =>
      raw.cartes.map((c) => ({ name: c.nom, category: c.type === "dresseur" ? "trainer" : "basic_pokemon", ...(c.marque && { regulationMark: c.marque }) }));

    const raw = { cartes: [{ nom: "Potion", type: "dresseur", marque: "I" }] };
    expect(toInternalCards(raw, "maSource")).toEqual([{ name: "Potion", category: "trainer", regulationMark: "I" }]);
    expect(createCatalogIndex(toInternalCards(raw, "maSource")).find({ name: "potion" }).regulationMark).toBe("I");
  });
});
