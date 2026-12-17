import { convertDecklists, cleanGenerated } from "./convertDecklists.js";

// Exécuté une fois AVANT tous les tests : .txt -> .json temporaires.
// Cette étape tourne hors des fichiers de test : on y bloque aussi le réseau.
export function setup() {
  globalThis.fetch = async () => {
    throw new Error("Appel réseau interdit pendant les tests.");
  };
  convertDecklists();
}

// Exécuté une fois APRÈS tous les tests : on supprime les .json temporaires
export function teardown() {
  cleanGenerated();
}
