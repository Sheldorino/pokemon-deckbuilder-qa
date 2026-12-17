# DeckBuilder — validateur de decks Pokémon TCG

Projet d'apprentissage **QA / JavaScript** : une fonction pure `validateDeck(deck, options)` qui vérifie qu'un deck Pokémon respecte les règles, des **decklists `.txt`** testées automatiquement, et une suite de tests **Vitest** qui tourne **sans jamais appeler le réseau**.

- Langage : JavaScript (modules ES), Node.js 18 ou plus récent
- Tests : [Vitest](https://vitest.dev)
- Données : JSON uniquement (pas de base SQL pour l'instant)
- Version actuelle : **V5**

---

## Démarrage rapide

```bash
npm install          # une seule fois
npm test             # lance tous les tests (100 % local)
```

Pour tester **vos vraies decklists** (exportées d'un site) :

```bash
npm run catalog:build      # télécharge les cartes citées dans tests/*.txt depuis TCGdex (internet requis)
npm run decklists:check    # diagnostic : mes cartes sont-elles reconnues ?
npm test                   # tests, de nouveau 100 % local
```

---

## Structure du projet

Les fichiers sont **à plat** dans le dossier `DeckBuilder` (pas de sous-dossier `src/`).

```
DeckBuilder/
├── package.json              scripts npm
├── vitest.config.js          configuration Vitest
├── globalSetup.js            avant les tests : convertit les .txt en .json temporaires ; après : les supprime
├── noNetwork.js              interdit fetch() pendant les tests
│
├── config.js                 constantes (60 cartes, 4 exemplaires, dates de rotation, catégories...)
├── errors.js                 fabrique des erreurs { code, message, cardName? }
│
├── validateDeck.js           ★ la fonction principale (chef d'orchestre)
├── cardShape.js              règle : forme d'une carte
├── deckRules.js              règles : 60 cartes, 4 exemplaires, Pokémon de base, ACE SPEC
├── rotation.js               règle : marques de régulation + date (rotation)
├── evolutionChains.js        règle : chaînes d'évolution Basic → Stage 1 → Stage 2
│
├── deckListParser.js         lit une decklist .txt (lignes, directives)
├── convertDecklists.js       convertit tests/*.txt en tests/.generated/*.json
├── normalize.js              normalisation des noms (casse, accents, espaces...), Énergies de base
├── catalogIndex.js           recherche d'une carte dans un catalogue
├── catalogSources.js         formats de catalogue acceptés (adaptateurs)
├── tcgdexAdapter.js          traduit une carte TCGdex vers notre format
├── buildCatalog.js           ★ SEUL fichier qui contacte TCGdex (lancé à la main)
├── checkDecklist.js          diagnostic hors ligne d'une decklist
│
├── sample-deck.json          deck d'exemple (60 cartes)
├── card-catalog.json         catalogue RÉEL (généré par catalog:build)
├── test-catalog.json         catalogue de TEST (écrit à la main, figé)
├── catalog-overrides.json    corrections manuelles du catalogue réel
├── legal-reprints.json       liste des rééditions légales (vraies decklists)
│
├── tests/                    vos decklists .txt
│   └── .generated/           .json temporaires (créés et supprimés automatiquement)
└── *.test.js                 les tests (voir « Les tests »)
```

---

## Comment ça marche

```
tests/ma-decklist.txt
        │  (npm test)
        ▼
globalSetup.js ──► convertDecklists.js ──► tests/.generated/ma-decklist.json
                        │                              │
          lit le catalogue LOCAL                       ▼
   (card-catalog.json ou test-catalog.json)    decklists.test.js ──► validateDeck()
                                                       │
                                        les .json sont supprimés à la fin
```

- Les `.txt` ne sont **jamais modifiés** : ils restent utilisables hors des tests.
- Un `.txt` ne contient ni la marque de régulation, ni le stage, ni `evolvesFrom` : ces informations viennent du **catalogue**.
- Le catalogue réel est un **fichier local**, généré à l'avance. Vitest ne l'interroge pas sur Internet.

---

## Utiliser `validateDeck`

```js
import { validateDeck } from "./validateDeck.js";

const deck = {
  cards: [
    { name: "Magnéti", category: "basic_pokemon", stage: "Basic", regulationMark: "H", quantity: 4 },
    // ...
  ],
};

const result = validateDeck(deck, {
  referenceDate: new Date("2027-02-09T00:00:00Z"), // facultatif : par défaut, maintenant
  legalReprints: ["Hyper Ball"],                    // facultatif : noms de cartes rééditées
});
// { valid: false, errors: [ { code: "ILLEGAL_REGULATION_MARK", message: "...", cardName: "Magnéti" } ] }
```

La fonction est **pure** : elle ne modifie ni le deck ni les options, ne lit aucun fichier, n'utilise pas le réseau et ne plante pas sur une entrée invalide (elle renvoie une erreur).

### Format d'une carte

| Champ | Obligatoire | Valeurs |
|---|---|---|
| `name` | oui | texte non vide |
| `category` | oui | `basic_pokemon`, `evolution`, `trainer`, `ace_spec`, `basic_energy`, `special_energy` |
| `quantity` | oui | entier ≥ 1 |
| `regulationMark` | oui, sauf `basic_energy` | `"H"`, `"I"`, `"J"`... |
| `stage` | pour les Pokémon | `basic_pokemon` → `"Basic"` ; `evolution` → `"Stage 1"` ou `"Stage 2"` |
| `evolvesFrom` | pour `evolution` | nom exact de la carte d'origine |

---

## Les règles métier

Les règles (dates de rotation comprises) sont celles **définies pour ce projet**. Elles sont regroupées dans `config.js`.

| Règle | Détail | Code d'erreur | Version |
|---|---|---|---|
| Taille | exactement 60 cartes | `WRONG_DECK_SIZE` | V1 |
| Exemplaires | 4 maximum par nom (toutes lignes additionnées), sauf Énergie de base | `TOO_MANY_COPIES` | V1 |
| Pokémon de base | au moins 1 (les Évolutions ne comptent pas) | `NO_BASIC_POKEMON` | V1 |
| ACE SPEC | 1 maximum au total, tous noms confondus | `TOO_MANY_ACE_SPEC` | V1 |
| Rotation | avant le 2027-02-09 : marques H, I, J ; à partir du 2027-02-09 **inclus** : I, J. L'Énergie de base est toujours légale | `ILLEGAL_REGULATION_MARK` | V2 |
| Rééditions | une carte dont le nom est dans `legalReprints` est acceptée quelle que soit sa marque | (aucune erreur) | V2 |
| Stage 1 | doit avoir son **Basic** dans le deck, nom exact | `MISSING_BASIC` | V2 |
| Stage 2 | doit avoir son **Stage 1** dans le deck (qui doit avoir son Basic) | `MISSING_STAGE_1` | V2 |

**Erreurs de forme** (vérifiées en premier ; s'il y en a, les règles métier ne sont pas évaluées) :

| Code | Signification |
|---|---|
| `INVALID_DECK` | le deck n'est pas un objet avec un tableau `cards` |
| `INVALID_REFERENCE_DATE` | `referenceDate` n'est pas un objet `Date` valide |
| `INVALID_CARD` / `INVALID_CARD_NAME` | carte non objet / nom absent |
| `INVALID_CATEGORY` / `INVALID_QUANTITY` | catégorie inconnue / quantité non entière ≥ 1 |
| `MISSING_REGULATION_MARK` | marque absente (souvent : donnée manquante dans le catalogue) |
| `INVALID_STAGE` / `MISSING_EVOLVES_FROM` | stage incohérent avec la catégorie / `evolvesFrom` absent |

Les dates sont comparées en **UTC** : `2027-02-09T00:00:00Z` est le premier instant où la marque H devient illégale.

---

## Les decklists `.txt`

### Format

```text
# Commentaire
# date: 2026-12-14
# expect: valid

Pokémon: 17
4 Zorua de N JTG 97
2 Fortusimia TWM 95

Dresseur: 35
4 Détermination de Lilie MEG 119

Énergie: 8
8 Énergie Obscurité MEE 15
```

- Une carte par ligne : `quantité nom` ou `quantité nom CODE_EXTENSION NUMÉRO`.
- Les en-têtes (`Pokémon: 17`), les lignes vides et les commentaires (`#` ou `//`) sont ignorés.
- Les fins de ligne Windows et le BOM sont gérés.

### Directives (lignes de commentaire spéciales)

| Directive | Rôle | Valeur par défaut |
|---|---|---|
| `# date: AAAA-MM-JJ` | date de référence (début de journée, UTC) | date du jour |
| `# expect: valid` ou `# expect: CODE1, CODE2` | résultat attendu : deck légal, ou **ensemble exact** des codes d'erreur (sans doublons) | `valid` |
| `# catalog: real` ou `# catalog: test` | catalogue à utiliser | voir ci-dessous |

### Deux types de decklists

| Type | Repérage | Catalogue | Usage |
|---|---|---|---|
| **Deck de test** (règles) | contient `# expect:` | `test-catalog.json` (figé) | vérifier qu'une règle produit bien telle erreur |
| **Vraie decklist** (site, export) | pas de `# expect:` | `card-catalog.json` (réel) | vérifier la légalité d'un vrai deck |

`# catalog: real` ou `# catalog: test` impose le choix. Ainsi, un changement des données réelles ne casse jamais les decks de test.

Pour chaque `.txt`, deux tests sont exécutés : « est lisible » (lignes valides, cartes connues) et « est un deck légal » (ou « produit exactement les erreurs attendues »).

---

## Les catalogues

### Format interne

```json
[
  { "name": "Zoroark-ex de N", "category": "evolution", "stage": "Stage 1",
    "evolvesFrom": "Zorua de N", "regulationMark": "I", "setCode": "JTG", "number": "98" }
]
```

`setCode` et `number` (l'impression) sont facultatifs. Trois formats sont reconnus **automatiquement** : le format interne, l'ancien format `{ "nom": { ...infos } }`, et les cartes brutes de TCGdex.

### Retrouver une carte (`catalogIndex.js`)

1. **Impression exacte** (`JTG 97`), seulement si le nom correspond.
2. **Par le nom**, en ignorant casse, accents, espaces, tirets et apostrophes (`zoroark ex de n` retrouve `Zoroark-ex de N`). S'il existe plusieurs impressions, la marque la plus récente est retenue.
3. **Énergie de base** reconnue par son nom (`Énergie Obscurité`, `… de base`, `Basic {D} Energy`), sans catalogue.

Le nom du catalogue est utilisé dans le deck, ce qui rend les chaînes d'évolution cohérentes. Une carte inconnue est signalée avec des **noms proches** (« Vouliez-vous dire… ? »).

### Construire le catalogue réel

`npm run catalog:build` lit `tests/*.txt`, trouve les extensions par leur abréviation officielle, télécharge **uniquement les cartes citées**, puis les **fusionne** dans `card-catalog.json`. L'ancien fichier est sauvegardé dans `card-catalog.json.bak`. Les Énergies de base ne demandent aucune requête.

### Corrections manuelles

`catalog-overrides.json` corrige le catalogue réel **sans être écrasé** par `catalog:build` :

```json
{
  "Maximum Belt": { "category": "ace_spec" },
  "Magnéti": { "regulationMark": "H" }
}
```

Une correction dont le nom ne correspond à aucune carte est signalée par un avertissement (faute de frappe probable).

### Rééditions

`legal-reprints.json` est un tableau de noms de cartes dont l'ancienne impression reste légale (`["Recherches Professorales", "Hyper Ball"]`). Les decks de test utilisent toujours la liste par défaut de `config.js`, pour rester stables.

### Brancher une autre source JSON

Dans `catalogSources.js`, ajoutez une ligne à `ADAPTERS` : une fonction qui transforme vos données en cartes au format interne, puis appelez `toInternalCards(données, "maSource")`. Un test montre un exemple complet.

---

## Le diagnostic `decklists:check`

```bash
npm run decklists:check                                 # toutes les vraies decklists de tests/
npm run decklists:check -- ma-decklist.txt              # un fichier
npm run decklists:check -- ma-decklist.txt --date 2027-03-01
```

Pour chaque ligne : comment la carte a été trouvée (impression, nom, énergie de base), sa catégorie, son stage, sa marque et des alertes. Il liste aussi les ACE SPEC détectés et valide le deck si toutes les cartes sont reconnues. Il ne fait **aucun appel réseau**.

| Alerte | Cause | Que faire |
|---|---|---|
| `INCONNUE` | carte absente du catalogue | `npm run catalog:build` ou corriger le nom |
| `SANS_MARQUE` | pas de marque dans le catalogue | `catalog-overrides.json` |
| `MARQUE_ILLEGALE` | marque non légale à cette date | si rééditée, l'ajouter à `legal-reprints.json` |
| `IMPRESSION_ABSENTE` | extension + numéro absents du catalogue | relancer `catalog:build` |
| `STAGE_INCONNU` | stage non géré (ex. `MEGA`) | `STAGE_MAP` dans `tcgdexAdapter.js` |

---

## Commandes npm

| Commande | Effet |
|---|---|
| `npm test` | convertit les `.txt`, lance tous les tests, supprime les `.json` temporaires |
| `npm run test:watch` | relance les tests à chaque modification |
| `npm run decklists:convert` | convertit les `.txt` et **garde** les `.json` (pour les lire) |
| `npm run decklists:clean` | supprime `tests/.generated/` (les `.txt` ne sont pas touchés) |
| `npm run catalog:build` | **seule commande qui utilise Internet** : met à jour `card-catalog.json` |
| `npm run decklists:check` | diagnostic hors ligne d'une decklist |

---

## Les tests

| Fichier | Ce qu'il vérifie |
|---|---|
| `validateDeck.test.js` | toutes les règles métier, la forme des decks, la pureté |
| `deckListParser.test.js` | lecture des lignes, directives, normalisation, énergies |
| `convertDecklists.test.js` | conversion `.txt` → `.json`, choix du catalogue, corrections, rééditions |
| `decklists.test.js` | chaque `.txt` de `tests/` : lisible, puis légal ou erreurs attendues |
| `normalize.test.js` | normalisation des noms et des numéros, Énergies de base |
| `tcgdexAdapter.test.js` | conversion d'une carte TCGdex (stages, ACE SPEC, énergies) |
| `catalogIndex.test.js` | recherche, suggestions, corrections, formats de catalogue |
| `buildCatalog.test.js` | construction du catalogue avec un **faux TCGdex** |
| `checkDecklist.test.js` | alertes et rapport du diagnostic |
| `noNetwork.test.js` | garde-fou : aucun appel réseau pendant les tests |

Principes de QA appliqués :

- **Un test = une règle.** Les helpers (`makeDeck`, `fixDeckSize`) gardent le deck à 60 cartes pour qu'un test ne vérifie qu'une seule règle à la fois.
- **Cas passants et non passants** pour chaque règle, y compris les valeurs limites (4 et 5 exemplaires, 59 et 61 cartes, veille et jour de la rotation).
- **Dates fixes** : aucun test ne dépend de la vraie date. Un seul test utilise l'horloge, simulée avec `vi.useFakeTimers()`.
- **Aucun réseau** : `fetch()` est interdit pendant les tests, y compris dans `globalSetup.js`. Un test scanne le code et échoue si un fichier autre que `buildCatalog.js` contient un appel réseau.
- **Données fictives** dans les tests : marques et numéros inventés, jamais de dépendance aux données réelles.

---

## Évolution du projet : de la V1 à la V5

| Version | Thème | Tests* |
|---|---|---|
| V1 | Validation de base | 30 |
| V2 | Rotation, rééditions, chaînes d'évolution | 57 |
| V3 | Decklists `.txt` et conversion temporaire | 105 |
| V4 | Catalogue TCGdex, hors ligne pour les tests | 246 |
| V5 | Séparation test / réel, diagnostic, corrections | 298 |

\* nombre de tests au moment de la livraison de chaque version.

### V1 — Les bases

**Objectif :** une première fonction pure, testée, avec des données JSON.

- Arborescence simple (`src/`, `data/`, `tests/`) et `sample-deck.json` (5 catégories de cartes).
- `validateDeck(deck)` avec 4 règles : 60 cartes, 4 exemplaires par nom (sauf Énergie de base), au moins 1 Pokémon de base, 1 ACE SPEC maximum.
- Retour `{ valid, errors }` ; chaque erreur a un `code` (pour les tests) et un `message` (pour l'humain).
- Deux passes : forme du deck d'abord, règles ensuite.

### V2 — Des règles orientées QA

**Objectif :** trois règles plus subtiles, et un code modulaire.

- **Rotation** : champ `regulationMark`, paramètre `referenceDate`. Avant le 2027-02-09 : H, I, J ; à partir de cette date incluse : I, J.
- **Rééditions** : liste `legalReprints` pour accepter une ancienne carte réimprimée.
- **Chaînes d'évolution** : champs `stage` et `evolvesFrom`, avec correspondance de **nom exact** (« Nosferalto de la Team Rocket » ne vient pas d'un « Nosferapti » classique).
- Découpage en modules : `config.js`, `errors.js` et un fichier par règle ; `cardName` ajouté aux erreurs.
- Leçon de QA : les tests ne dépendent jamais de la vraie date. Un test de mutation (`>=` remplacé par `>`) a vérifié que la bascule du 9 février est bien détectée.

### V3 — Les decklists `.txt`

**Objectif :** tester de vraies listes de cartes sans perdre le format `.txt`.

- Le code s'adapte au dossier de travail (fichiers à plat, decklists dans `tests/`).
- `deckListParser.js` lit les lignes `4 Magnéti` ; `convertDecklists.js` génère des `.json` **temporaires** dans `tests/.generated/`, supprimés après les tests.
- `card-catalog.json` apporte ce que le `.txt` ne contient pas (catégorie, stage, marque).
- Directives `# date:` et `# expect:` : une decklist devient un cas de test, valide ou volontairement invalide.
- Sécurité : seul un dossier nommé `.generated` peut être supprimé ; les `.txt` ne sont jamais touchés.

### V4 — Catalogue TCGdex, tests sans réseau

**Objectif :** comprendre pourquoi des cartes réelles n'étaient pas reconnues, sans jamais appeler Internet depuis Vitest.

- Diagnostic : les codes TCG Live (`JTG`) ne sont pas les identifiants TCGdex (`sv09`), les noms diffèrent légèrement, les Énergies de base et certaines extensions manquaient au catalogue, et le format TCGdex n'est pas celui du validateur.
- Normalisation des noms ; recherche par impression exacte puis par nom ; Énergies de base reconnues par leur nom ; nouvelle catégorie `special_energy`.
- Adaptateur TCGdex et table `ADAPTERS` pour brancher d'autres sources JSON.
- `buildCatalog.js` : **seul** fichier réseau, lancé à la main ; il ne télécharge que les cartes citées dans vos decklists et fusionne avec l'existant (avec sauvegarde `.bak`).
- Garde-fous : `fetch()` bloqué pendant les tests, test qui scanne le code, faux TCGdex injecté dans les tests du builder.
- Cartes inconnues : suggestions de noms proches.

### V5 — Isoler les tests, diagnostiquer, corriger

**Objectif :** que des données réelles changeantes ne cassent jamais les tests de règles.

- **Deux catalogues** : `test-catalog.json` (figé) pour les decks avec `# expect:`, `card-catalog.json` (réel) pour les autres ; directive `# catalog:` pour forcer.
- **`decklists:check`** : rapport hors ligne ligne par ligne, avec alertes.
- **`catalog-overrides.json`** : corrections manuelles qui survivent à `catalog:build`.
- **`legal-reprints.json`** : liste de rééditions modifiable pour les vraies decklists.
- `buildCatalog.js` choisit l'impression **la plus récente** grâce à l'ordre des extensions, et ne demande la liste des extensions qu'une fois.
- Les messages d'erreur citent la carte : `Carte n°3 ("Magnéti")`.
- Origine : un deck de test marqué `# expect: valid` échouait en `MISSING_REGULATION_MARK`, car il lisait des données réelles sans marque. La cause était un défaut de conception des tests (dépendance à des données vivantes), pas une règle fausse.

---

## Limites connues

- Le catalogue est indexé par **nom**, avec la marque la plus récente quand aucun numéro ne désigne l'impression.
- La détection des **ACE SPEC** via TCGdex (type de Dresseur ou rareté) n'est pas validée sur toutes les cartes : vérifiez la ligne « ACE SPEC détectés » du diagnostic et corrigez avec `catalog-overrides.json`.
- Les stages spéciaux (`MEGA`, `VMAX`, `BREAK`…) ne sont pas gérés : ils produisent une alerte.
- `buildCatalog.js` est testé avec un faux TCGdex, pas contre l'API réelle dans l'environnement de développement : surveillez son premier lancement.
- Règles non couvertes : cartes à restrictions particulières (Radiant, Prism Star…), cartes de même nom mais d'effet différent, légalité par format autre que celui défini ici.
- Le dossier à plat devient chargé : un regroupement en sous-dossiers (`src/`, `tests/`, `data/`) est possible.

## Pistes pour la suite

- Stocker catalogues et decks dans une **base SQL** (prévu après la V5).
- Gérer les stages spéciaux et d'autres restrictions de cartes.
- Ajouter une directive pour vérifier une date de rotation précise par decklist dans un rapport.

---

## Glossaire

- **Stage** : niveau d'évolution (`Basic`, `Stage 1`, `Stage 2`).
- **Marque de régulation** : lettre sur la carte (H, I, J…) qui détermine sa légalité à une date donnée.
- **Rotation** : date à partir de laquelle certaines marques ne sont plus légales.
- **Réédition (reprint)** : réimpression d'une ancienne carte, qui reste légale.
- **ACE SPEC** : carte limitée à un seul exemplaire par deck, tous noms confondus.
- **Decklist** : liste de cartes d'un deck, ici au format `.txt`.
- **Catalogue** : fichier JSON qui décrit les cartes (catégorie, stage, marque…).
