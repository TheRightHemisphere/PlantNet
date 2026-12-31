import js from "@eslint/js";
import globals from "globals";
import tseslint from "typescript-eslint";

export default tseslint.config(
  {
    ignores: ["**/dist/**", "**/node_modules/**", "**/coverage/**"]
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ["**/*.{ts,tsx}"],
    languageOptions: {
      globals: globals.browser
    },
    rules: {
      "no-undef": "off"
    }
  },
  {
    files: ["**/*.{config.js,config.ts}", "eslint.config.js"],
    languageOptions: {
      globals: globals.node
    }
  }
);
