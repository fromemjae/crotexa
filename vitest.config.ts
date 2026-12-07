import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
      // The app is web-first (React Native Web): app modules that touch react-native run on RNW.
      "react-native": "react-native-web",
    },
  },
  test: {
    environment: "node",
    include: ["tests/unit/**/*.test.ts"],
    setupFiles: ["fake-indexeddb/auto"],
    testTimeout: 30_000,
  },
});
