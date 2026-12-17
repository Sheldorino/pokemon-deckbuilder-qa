import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { convertDecklists, cleanGenerated, loadLegalReprints } from "./convertDecklists.js";

let tmp, sourceDir, outputDir, catalogPath;

beforeEach(() => {
  tmp = mkdtempSync(path.join(os.tmpdir(), "decklists-"));
  sourceDir = path.join(tmp, "tests");
  outputDir = path.join(sourceDir, ".generated");
  catalogPath = path.join(tmp, "catalog.json");
  mkdirSync(sourceDir);
  writeFileSync(catalogPath, JSON.stringify({ Potion: { category: "trainer", regulationMark: "I" } }));
});

afterEach(() => rmSync(tmp, { recursive: true, force: true }));

const convert = (extra = {}) =>
  convertDecklists({ sourceDir, outputDir, catalogPath, testCatalogPath: catalogPath, ...extra });

describe("convertDecklists", () => {
  it("crée un .json par .txt et laisse les .txt intacts", () => {
    const txt = "# expect: valid\n4 Potion\n";
    writeFileSync(path.join(sourceDir, "mon-deck.txt"), txt);

    const created = convert();

    expect(created).toEqual([path.join(outputDir, "mon-deck.json")]);
    const json = JSON.parse(readFileSync(created[0], "utf-8"));
    expect(json).toMatchObject({ source: "mon-deck.txt", name: "mon-deck", expect: "valid" });
    expect(json.cards).toEqual([{ name: "Potion", category: "trainer", regulationMark: "I", quantity: 4 }]);
    expect(readFileSync(path.join(sourceDir, "mon-deck.txt"), "utf-8")).toBe(txt); // .txt inchangé
  });

  it("ignore les fichiers qui ne sont pas des .txt", () => {
    writeFileSync(path.join(sourceDir, "notes.md"), "4 Potion");
    writeFileSync(path.join(sourceDir, "deck.TXT"), "4 Potion");
    expect(readdirSync(outputDir.replace(".generated", "")).length).toBe(2);
    expect(convert().map((f) => path.basename(f))).toEqual(["deck.json"]);
  });

  it("supprime les anciens .json quand le .txt n'existe plus", () => {
    writeFileSync(path.join(sourceDir, "a.txt"), "4 Potion");
    convert();
    rmSync(path.join(sourceDir, "a.txt"));
    writeFileSync(path.join(sourceDir, "b.txt"), "1 Potion");
    convert();
    expect(readdirSync(outputDir)).toEqual(["b.json"]);
  });

  it("rapporte les problèmes de lecture dans le .json au lieu de planter", () => {
    writeFileSync(path.join(sourceDir, "x.txt"), "4 Inconnue");
    const json = JSON.parse(readFileSync(convert()[0], "utf-8"));
    expect(json.problems.map((p) => p.code)).toEqual(["UNKNOWN_CARD"]);
  });

  it("échoue clairement si le dossier de decklists n'existe pas", () => {
    expect(() => convertDecklists({ sourceDir: path.join(tmp, "absent"), outputDir, catalogPath })).toThrow(
      /introuvable/
    );
  });
});

describe("cleanGenerated", () => {
  it("supprime le dossier .generated mais pas les .txt", () => {
    writeFileSync(path.join(sourceDir, "a.txt"), "4 Potion");
    convert();
    cleanGenerated(outputDir);
    expect(existsSync(outputDir)).toBe(false);
    expect(existsSync(path.join(sourceDir, "a.txt"))).toBe(true);
  });

  it("refuse de supprimer un dossier qui n'est pas .generated", () => {
    expect(() => cleanGenerated(sourceDir)).toThrow(/refusée/);
    expect(existsSync(sourceDir)).toBe(true);
  });

  it("ne plante pas si .generated n'existe pas", () => {
    expect(() => cleanGenerated(outputDir)).not.toThrow();
  });
});

describe("convertDecklists - catalogue de test et catalogue réel", () => {
  let realPath, testPath, overridesPath, reprintsPath;
  const card = (mark) => ({ Potion: { category: "trainer", regulationMark: mark } });
  const markIn = (file) => JSON.parse(readFileSync(path.join(outputDir, file), "utf-8")).cards[0].regulationMark;

  beforeEach(() => {
    realPath = path.join(tmp, "real.json");
    testPath = path.join(tmp, "test.json");
    overridesPath = path.join(tmp, "overrides.json");
    reprintsPath = path.join(tmp, "reprints.json");
    writeFileSync(realPath, JSON.stringify(card("G"))); // le catalogue réel dit G
    writeFileSync(testPath, JSON.stringify(card("I"))); // le catalogue de test dit I
  });

  const run = () => convertDecklists({ sourceDir, outputDir, catalogPath: realPath, testCatalogPath: testPath, overridesPath });

  it("un deck avec # expect: lit le catalogue de TEST", () => {
    writeFileSync(path.join(sourceDir, "regle.txt"), "# expect: valid\n4 Potion");
    run();
    expect(markIn("regle.json")).toBe("I");
    expect(JSON.parse(readFileSync(path.join(outputDir, "regle.json"), "utf-8")).catalog).toBe("test");
  });

  it("un deck sans # expect: lit le catalogue RÉEL", () => {
    writeFileSync(path.join(sourceDir, "vraie.txt"), "4 Potion");
    run();
    expect(markIn("vraie.json")).toBe("G");
    expect(JSON.parse(readFileSync(path.join(outputDir, "vraie.json"), "utf-8")).catalog).toBe("real");
  });

  it("# catalog: real l'emporte sur # expect:", () => {
    writeFileSync(path.join(sourceDir, "mix.txt"), "# expect: valid\n# catalog: real\n4 Potion");
    run();
    expect(markIn("mix.json")).toBe("G");
  });

  it("# catalog: test permet de tester une decklist sans # expect:", () => {
    writeFileSync(path.join(sourceDir, "forcee.txt"), "# catalog: test\n4 Potion");
    run();
    expect(markIn("forcee.json")).toBe("I");
  });

  it("le changement du catalogue réel ne touche pas les decks de test", () => {
    writeFileSync(path.join(sourceDir, "regle.txt"), "# expect: valid\n4 Potion");
    writeFileSync(realPath, JSON.stringify({})); // catalogue réel vidé
    run();
    expect(markIn("regle.json")).toBe("I");
  });

  it("n'exige pas le catalogue réel s'il n'y a que des decks de test", () => {
    writeFileSync(path.join(sourceDir, "regle.txt"), "# expect: valid\n4 Potion");
    rmSync(realPath);
    expect(() => run()).not.toThrow();
  });

  it("exige le catalogue réel pour une vraie decklist, avec un message clair", () => {
    writeFileSync(path.join(sourceDir, "vraie.txt"), "4 Potion");
    rmSync(realPath);
    expect(() => run()).toThrow(/npm run catalog:build/);
  });

  it("applique catalog-overrides.json au catalogue réel seulement", () => {
    writeFileSync(overridesPath, JSON.stringify({ potion: { category: "ace_spec" } }));
    writeFileSync(path.join(sourceDir, "vraie.txt"), "1 Potion");
    writeFileSync(path.join(sourceDir, "regle.txt"), "# expect: valid\n1 Potion");
    run();
    const category = (file) => JSON.parse(readFileSync(path.join(outputDir, file), "utf-8")).cards[0].category;
    expect(category("vraie.json")).toBe("ace_spec");
    expect(category("regle.json")).toBe("trainer");
  });
});

describe("loadLegalReprints", () => {
  let reprintsPath;
  beforeEach(() => (reprintsPath = path.join(tmp, "reprints.json")));

  it("decks de test : toujours la liste par défaut (stable)", () => {
    writeFileSync(reprintsPath, JSON.stringify(["Potion"]));
    expect(loadLegalReprints("test", reprintsPath).has("Hyper Ball")).toBe(true);
    expect(loadLegalReprints("test", reprintsPath).has("Potion")).toBe(false);
  });

  it("vraies decklists : la liste du fichier", () => {
    writeFileSync(reprintsPath, JSON.stringify(["Potion"]));
    expect([...loadLegalReprints("real", reprintsPath)]).toEqual(["Potion"]);
  });

  it("vraies decklists sans fichier : la liste par défaut", () => {
    expect(loadLegalReprints("real", reprintsPath).has("Hyper Ball")).toBe(true);
  });

  it("refuse un fichier mal formé", () => {
    writeFileSync(reprintsPath, JSON.stringify({ Potion: true }));
    expect(() => loadLegalReprints("real", reprintsPath)).toThrow(/tableau de noms/);
  });
});
