// https://docs.expo.dev/guides/using-eslint/ (TypeScript config is loaded through jiti)
import { defineConfig } from "eslint/config";
import expoConfig from "eslint-config-expo/flat";

export default defineConfig([
  expoConfig,
  { ignores: ["dist/*", "supabase/*", ".taste-skill/*", "node_modules/*", "public/vendor/*", ".wrangler/*"] },
]);
