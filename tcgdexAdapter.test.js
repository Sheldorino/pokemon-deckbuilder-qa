import { describe, it, expect } from "vitest";
import { fromTcgdexCard } from "./tcgdexAdapter.js";

// Carte réelle de la documentation TCGdex (version française), abrégée.
const fouinar = {
  category: "Pokémon",
  id: "swsh3-136",
  localId: "136",
  name: "Fouinar",
  rarity: "Peu Commune",
  set: { id: "swsh3", name: "Ténèbres Embrasées" },
  hp: 110,
  evolveFrom: "Fouinette",
  stage: "Niveau 1",
  regulationMark: "D",
};

const convert = (raw, options) => fromTcgdexCard(raw, options);

describe("fromTcgdexCard - Pokémon", () => {
  it("convertit une carte TCGdex française vers le format interne", () => {
    expect(convert(fouinar)).toEqual({
      card: {
        name: "Fouinar",
        category: "evolution",
        stage: "Stage 1",
        evolvesFrom: "Fouinette",
        regulationMark: "D",
      },
      warnings: [],
    });
  });

  it("ajoute extension et numéro quand le code d'extension est connu", () => {
    const { card } = convert({ ...fouinar, localId: "097" }, { setCode: "daa" });
    expect(card).toMatchObject({ setCode: "DAA", number: "97" });
  });

  it.each([
    ["Base", "basic_pokemon", "Basic"],
    ["Basic", "basic_pokemon", "Basic"],
    ["Niveau 1", "evolution", "Stage 1"],
    ["Stage1", "evolution", "Stage 1"],
    ["Niveau 2", "evolution", "Stage 2"],
    ["Stage2", "evolution", "Stage 2"],
  ])("stage %j -> %s / %s", (stage, category, expectedStage) => {
    const { card, warnings } = convert({ ...fouinar, stage });
    expect(card).toMatchObject({ category, stage: expectedStage });
    expect(warnings).toEqual([]);
  });

  it("signale un stage inconnu (ex. MEGA) au lieu de le deviner", () => {
    const { card, warnings } = convert({ ...fouinar, stage: "MEGA" });
    expect(card.stage).toBe("MEGA");
    expect(warnings).toHaveLength(1);
    expect(warnings[0]).toContain('stage inconnu "MEGA"');
  });

  it("n'ajoute pas evolvesFrom pour un Pokémon de base", () => {
    const { evolveFrom, ...basic } = { ...fouinar, stage: "Base" };
    expect(convert(basic).card).not.toHaveProperty("evolvesFrom");
  });
});

describe("fromTcgdexCard - Dresseur", () => {
  const supporter = { category: "Dresseur", id: "x-1", localId: "1", name: "Ordres du Boss", trainerType: "Supporter", regulationMark: "I" };

  it("convertit un Supporter en trainer", () => {
    expect(convert(supporter).card).toMatchObject({ category: "trainer", regulationMark: "I" });
  });

  it.each([
    ["via trainerType", { trainerType: "Ace Spec" }],
    ["via la rareté", { rarity: "ACE SPEC Rare" }],
  ])("reconnaît un ACE SPEC %s", (_label, extra) => {
    expect(convert({ ...supporter, trainerType: "Item", ...extra }).card.category).toBe("ace_spec");
  });

  it("ne confond pas avec un mot qui contient « ace »", () => {
    expect(convert({ ...supporter, rarity: "Palace Rare" }).card.category).toBe("trainer");
  });
});

describe("fromTcgdexCard - Énergie", () => {
  const energy = { category: "Énergie", id: "sve-7", localId: "007", name: "Énergie Obscurité", energyType: "Basic" };

  it.each(["Basic", "Normale", "De base"])("energyType %j -> basic_energy", (energyType) => {
    expect(convert({ ...energy, energyType }).card.category).toBe("basic_energy");
  });

  it("energyType Special -> special_energy, avec sa marque", () => {
    const { card } = convert({ ...energy, name: "Énergie Double Turbo", energyType: "Special", regulationMark: "G" });
    expect(card).toMatchObject({ category: "special_energy", regulationMark: "G" });
  });

  it("une Énergie spéciale ACE SPEC compte comme ACE SPEC", () => {
    const { card } = convert({ ...energy, energyType: "Special", rarity: "ACE SPEC Rare" });
    expect(card.category).toBe("ace_spec");
  });

  it("energyType inconnu : déduit du nom, avec avertissement", () => {
    const basic = convert({ ...energy, energyType: "???" });
    expect(basic.card.category).toBe("basic_energy");
    expect(basic.warnings).toHaveLength(1);

    const special = convert({ ...energy, name: "Énergie Double Turbo", energyType: "???" });
    expect(special.card.category).toBe("special_energy");
  });
});

describe("fromTcgdexCard - cas limites", () => {
  it("signale une catégorie inconnue", () => {
    const { warnings } = convert({ ...fouinar, category: "Mystère" });
    expect(warnings[0]).toContain('catégorie inconnue "Mystère"');
  });

  it("garde un numéro non numérique tel quel (TG01)", () => {
    expect(convert({ ...fouinar, localId: "TG01" }, { setCode: "SIT" }).card.number).toBe("TG01");
  });

  it("ne modifie pas la carte reçue (fonction pure)", () => {
    const copy = structuredClone(fouinar);
    convert(fouinar, { setCode: "DAA" });
    expect(fouinar).toEqual(copy);
  });
});
