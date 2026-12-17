import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    globalSetup: ["./globalSetup.js"], // .txt -> .json temporaires
    setupFiles: ["./noNetwork.js"],    // interdit tout appel réseau dans les tests
  },
});
