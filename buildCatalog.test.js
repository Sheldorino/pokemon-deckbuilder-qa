import { describe, it, expect } from "vitest";
import { buildCatalog, createHttpFetchJson, mergeCards, resolveSets } from "./buildCatalog.js";

// Faux TCGdex : des réponses fixes + la liste des routes demandées.
// Aucune requête réelle n'est envoyée. Données FICTIVES (identifiants et marques inventés).
function createFakeApi() {
  const routes = {
    "/sets": [{ id: "sv06" }, { id: "sv08" }, { id: "sv09" }], // ancienne -> récente
    "/sets/sv09": { id: "sv09", abbreviation: { official: "JTG" }, cards: [{ id: "sv09-097", localId: "097", name: "Zorua de N" }] },
    "/sets/sv08": { id: "sv08", abbreviation: { official: "SSP" }, cards: [] },
    "/sets/sv06": { id: "sv06", abbreviation: { official: "TWM" }, cards: [{ id: "sv06-095", localId: "095", name: "Fortusimia" }] },
    "/cards/sv09-097": { category: "Pokémon", id: "sv09-097", localId: "097", name: "Zorua de N", stage: "Base", regulationMark: "I" },
    "/cards/sv06-095": { category: "Pokémon", id: "sv06-095", localId: "095", name: "Fortusimia", stage: "Base", regulationMark: "H" },
    [`/cards?name=${encodeURIComponent("Montagne Gravité")}`]: [
      { id: "sv07-100", localId: "100", name: "Montagne Gravité" },
      { id: "sv08-300", localId: "300", name: "Montagne Gravité" },
      { id: "sv08-301", localId: "301", name: "Montagne Gravité Géante" },
    ],
    "/cards/sv08-300": { category: "Dresseur", id: "sv08-300", localId: "300", name: "Montagne Gravité", trainerType: "Stadium", regulationMark: "H" },
    [`/cards?name=${encodeURIComponent("Inconnue")}`]: [],
    [`/cards?name=${encodeURIComponent("Zorua de N")}`]: [], // recherche par nom : rien
    "/cards/sv09-999": { category: "Pokémon", id: "sv09-999", localId: "999", name: "Zorua de N", stage: "MEGA", regulationMark: "I" },
  };
  const calls = [];
  const fetchJson = async (route) => {
    calls.push(route);
    if (!(route in routes)) throw new Error(`Route non prévue dans le faux TCGdex : ${route}`);
    return structuredClone(routes[route]);
  };
  return { fetchJson, calls };
}

const ref = (name, setCode, number) => ({ name, setCode, number });

describe("buildCatalog (faux TCGdex, sans réseau)", () => {
  it("télécharge une carte via son extension et son numéro", async () => {
    const { fetchJson } = createFakeApi();
    const { cards, problems, warnings } = await buildCatalog({ refs: [ref("Zorua de N", "JTG", "97")], fetchJson });
    expect(problems).toEqual([]);
    expect(warnings).toEqual([]);
    expect(cards).toEqual([
      { name: "Zorua de N", category: "basic_pokemon", stage: "Basic", regulationMark: "I", setCode: "JTG", number: "97" },
    ]);
  });

  it("s'arrête dès que les extensions voulues sont trouvées (récentes d'abord)", async () => {
    const { fetchJson, calls } = createFakeApi();
    await buildCatalog({ refs: [ref("Zorua de N", "JTG", "97")], fetchJson });
    expect(calls).toContain("/sets/sv09");
    expect(calls).not.toContain("/sets/sv06");
  });

  it("retrouve plusieurs extensions", async () => {
    const { fetchJson } = createFakeApi();
    const { cards } = await buildCatalog({
      refs: [ref("Zorua de N", "JTG", "97"), ref("Fortusimia", "TWM", "95")],
      fetchJson,
    });
    expect(cards.map((c) => c.name)).toEqual(["Zorua de N", "Fortusimia"]);
  });

  it("n'envoie aucune requête pour les Énergies de base", async () => {
    const { fetchJson, calls } = createFakeApi();
    const result = await buildCatalog({
      refs: [ref("Énergie Obscurité", "SVE", "7"), ref("Énergie Électrique")],
      fetchJson,
    });
    expect(calls).toEqual([]);
    expect(result).toEqual({ cards: [], problems: [], warnings: [] });
  });

  it("ne télécharge qu'une fois une carte citée sur plusieurs lignes", async () => {
    const { fetchJson, calls } = createFakeApi();
    await buildCatalog({ refs: [ref("Zorua de N", "JTG", "97"), ref("zorua de n", "JTG", "097")], fetchJson });
    expect(calls.filter((route) => route === "/cards/sv09-097")).toHaveLength(1);
  });

  it("cherche par nom quand la decklist n'a pas d'extension (nom exact, la plus récente)", async () => {
    const { fetchJson } = createFakeApi();
    const { cards, problems } = await buildCatalog({ refs: [ref("Montagne Gravité")], fetchJson });
    expect(problems).toEqual([]);
    expect(cards).toEqual([{ name: "Montagne Gravité", category: "trainer", regulationMark: "H" }]);
  });

  it("choisit l'impression de l'extension la plus récente, quel que soit l'ordre des résultats", async () => {
    const api = createFakeApi();
    const reversed = async (route) => {
      const answer = await api.fetchJson(route);
      return route.startsWith("/cards?name=") ? [...answer].reverse() : answer;
    };
    const { cards } = await buildCatalog({ refs: [ref("Montagne Gravité")], fetchJson: reversed });
    expect(cards).toHaveLength(1);
    expect(cards[0].regulationMark).toBe("H"); // sv08-300 (extension récente), pas sv07-100
    expect(api.calls).toContain("/cards/sv08-300");
    expect(api.calls).not.toContain("/cards/sv07-100");
  });

  it("ne demande la liste des extensions qu'une seule fois", async () => {
    const { fetchJson, calls } = createFakeApi();
    await buildCatalog({ refs: [ref("Zorua de N", "JTG", "97"), ref("Montagne Gravité")], fetchJson });
    expect(calls.filter((route) => route === "/sets")).toHaveLength(1);
  });

  it("cherche par nom quand le numéro ne correspond pas au nom", async () => {
    const { fetchJson } = createFakeApi();
    const { cards } = await buildCatalog({ refs: [ref("Montagne Gravité", "JTG", "97")], fetchJson });
    expect(cards[0].name).toBe("Montagne Gravité");
    expect(cards[0]).not.toHaveProperty("setCode"); // on ne prétend pas que c'est cette impression
  });

  it("signale un code d'extension introuvable", async () => {
    const { fetchJson } = createFakeApi();
    const { problems } = await buildCatalog({ refs: [ref("Zorua de N", "ZZZ", "1")], fetchJson, maxSets: 3 });
    expect(problems[0]).toContain('"ZZZ"');
  });

  it("limite le nombre d'extensions parcourues", async () => {
    const { fetchJson, calls } = createFakeApi();
    await buildCatalog({ refs: [ref("Zorua de N", "ZZZ", "1")], fetchJson, maxSets: 1 });
    expect(calls.filter((route) => route.startsWith("/sets/"))).toEqual(["/sets/sv09"]);
  });

  it("signale une carte introuvable", async () => {
    const { fetchJson } = createFakeApi();
    const { cards, problems } = await buildCatalog({ refs: [ref("Inconnue")], fetchJson });
    expect(cards).toEqual([]);
    expect(problems).toEqual(['Carte introuvable : "Inconnue".']);
  });

  it("remonte les avertissements de conversion (stage inconnu)", async () => {
    const api = createFakeApi();
    const patched = async (route) => (route === "/sets/sv09"
      ? { id: "sv09", abbreviation: { official: "JTG" }, cards: [{ id: "sv09-999", localId: "999", name: "Zorua de N" }] }
      : api.fetchJson(route));
    const { warnings } = await buildCatalog({ refs: [ref("Zorua de N", "JTG", "999")], fetchJson: patched });
    expect(warnings[0]).toContain('stage inconnu "MEGA"');
  });
});

describe("resolveSets", () => {
  it("ne fait aucune requête s'il n'y a pas de code d'extension", async () => {
    const { fetchJson, calls } = createFakeApi();
    expect((await resolveSets(new Set(), fetchJson)).size).toBe(0);
    expect(calls).toEqual([]);
  });
});

describe("mergeCards", () => {
  it("garde les anciennes cartes et remplace les doublons par la version récente", () => {
    const merged = mergeCards(
      [{ name: "Potion", category: "trainer", regulationMark: "G" }, { name: "Magnéti", category: "basic_pokemon" }],
      [{ name: "potion", category: "trainer", regulationMark: "I" }, { name: "Potion", category: "trainer", regulationMark: "I" }]
    );
    // "potion" et "Potion" sont la même carte : la plus récente remplace l'ancienne
    expect(merged.map((c) => [c.name, c.regulationMark])).toEqual([
      ["Potion", "I"],
      ["Magnéti", undefined],
    ]);
  });

  it("distingue deux impressions d'une même carte", () => {
    const merged = mergeCards([], [
      { name: "Potion", category: "trainer", setCode: "PAL", number: "1" },
      { name: "Potion", category: "trainer", setCode: "MEG", number: "2" },
    ]);
    expect(merged).toHaveLength(2);
  });
});

describe("createHttpFetchJson (faux fetch)", () => {
  it("construit l'adresse de l'API TCGdex et renvoie le JSON", async () => {
    const urls = [];
    const fetchImpl = async (url) => {
      urls.push(url);
      return { ok: true, json: async () => [{ id: "sv09" }] };
    };
    expect(await createHttpFetchJson({ fetchImpl })("/sets")).toEqual([{ id: "sv09" }]);
    expect(urls).toEqual(["https://api.tcgdex.net/v2/fr/sets"]);
  });

  it("échoue clairement si TCGdex répond une erreur", async () => {
    const fetchImpl = async () => ({ ok: false, status: 404 });
    await expect(createHttpFetchJson({ fetchImpl })("/cards/zzz")).rejects.toThrow(/404/);
  });
});
