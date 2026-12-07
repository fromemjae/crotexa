// Side-effect CSS imports (Metro handles them; NativeWind compiles global.css).
declare module "*.css";

// eslint-config-expo ships its flat config without types.
declare module "eslint-config-expo/flat" {
  import type { Linter } from "eslint";
  const config: Linter.Config[];
  export default config;
}
