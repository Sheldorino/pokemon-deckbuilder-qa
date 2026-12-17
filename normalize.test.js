import { describe, it, expect } from "vitest";
import { normalizeKey, normalizeNumber, printKey, basicEnergyCard } from "./normalize.js";

describe("normalizeKey", () => {
  it.each([
    ["Énergie Obscurité", "energie obscurite"],
    ["  Ordres   du Boss ", "ordres du boss"],
    ["ORDRES DU BOSS", "ordres du boss"],
    ["Zoroark-ex de N", "zoroark ex de n"],
    ["Zoroark ex de N", "zoroark ex de n"],
    ["Zoroark–ex de N", "zoroark ex de n"], // tiret long
    ["Art Secret d’Erika", "art secret d'erika"], // apostrophe typographique
    ["Montagne\u00a0Gravité", "montagne gravite"], // espace insécable
    ["Magne\u0301ti", "magneti"], // accent en 2 caractères
    ["Sœur", "soeur"],
  ])("%j -> %j", (input, expected) => {
    expect(normalizeKey(input)).toBe(expected);
  });

  it("donne la même clé pour des écritures différentes d'un même nom", () => {
    expect(normalizeKey("Pêchaminus-ex")).toBe(normalizeKey("pechaminus  EX"));
  });

  it("garde deux noms réellement différents distincts", () => {
    expect(normalizeKey("Zorua de N")).not.toBe(normalizeKey("Zorua"));
  });
});

describe("normalizeNumber et printKey", () => {
  it.each([["097", "97"], ["97", "97"], [97, "97"], [" 5 ", "5"], ["TG01", "TG01"]])(
    "normalizeNumber(%j) = %j",
    (input, expected) => expect(normalizeNumber(input)).toBe(expected)
  );

  it("printKey unifie la casse du code et le zéro de tête", () => {
    expect(printKey("jtg", "097")).toBe("JTG 97");
  });
});

describe("basicEnergyCard", () => {
  it.each([
    ["Énergie Obscurité", "Énergie Obscurité"],
    ["énergie obscurité de base", "Énergie Obscurité"],
    ["ENERGIE ELECTRIQUE", "Énergie Électrique"],
    ["Énergie Métal", "Énergie Métal"],
    ["Basic {D} Energy", "Basic {D} Energy"],
    ["Basic  Darkness Energy", "Basic Darkness Energy"],
  ])("reconnaît %j", (input, name) => {
    expect(basicEnergyCard(input)).toEqual({ name, category: "basic_energy" });
  });

  it.each(["Énergie Double Turbo", "Énergie Fée", "Énergie", "Montagne Gravité", "Basic Energy"])(
    "ne reconnaît pas %j",
    (input) => expect(basicEnergyCard(input)).toBeNull()
  );
});
