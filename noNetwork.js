// Chargé avant chaque fichier de test (voir vitest.config.js) :
// tout appel à fetch() pendant les tests échoue immédiatement.
globalThis.fetch = async () => {
  throw new Error("Appel réseau interdit pendant les tests : lisez card-catalog.json (npm run catalog:build) ou injectez un faux fetchJson.");
};
