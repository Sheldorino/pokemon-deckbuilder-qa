import { describe, it, expect } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const PROJECT_DIR = path.dirname(fileURLToPath(import.meta.url));
const sourceFiles = readdirSync(PROJECT_DIR).filter((file) => file.endsWith(".js"));

// Fichiers qui ont le droit de parler de "fetch" : le script de construction (réseau),
// et les garde-fous qui BLOQUENT le réseau.
const ALLOWED = new Set(["buildCatalog.js", "noNetwork.js", "globalSetup.js"]);
const productionFiles = sourceFiles.filter((file) => !file.endsWith(".test.js") && !ALLOWED.has(file));

describe("aucun appel réseau pendant les tests", () => {
  it("bloque fetch() dans les fichiers de test", async () => {
    await expect(fetch("https://api.tcgdex.net/v2/fr/sets")).rejects.toThrow(/réseau interdit/);
  });

  it("trouve les fichiers à vérifier", () => {
    expect(productionFiles).toContain("validateDeck.js");
    expect(productionFiles).toContain("convertDecklists.js");
    expect(productionFiles).toContain("catalogIndex.js");
  });

  it.each(productionFiles)("%s ne contient aucun appel réseau", (file) => {
    const code = readFileSync(path.join(PROJECT_DIR, file), "utf-8");
    expect(code).not.toMatch(/\bfetch\s*\(/);
    expect(code).not.toMatch(/tcgdex\.net/);
    expect(code).not.toMatch(/@tcgdex\/sdk/);
    expect(code).not.toMatch(/node:https?/);
  });

  it.each(productionFiles)("%s n'importe pas buildCatalog.js (le seul fichier réseau)", (file) => {
    const code = readFileSync(path.join(PROJECT_DIR, file), "utf-8");
    expect(code).not.toMatch(/buildCatalog\.js/);
  });

  it("globalSetup.js (qui tourne hors des tests) n'importe pas buildCatalog.js", () => {
    expect(readFileSync(path.join(PROJECT_DIR, "globalSetup.js"), "utf-8")).not.toMatch(/buildCatalog/);
  });
});
