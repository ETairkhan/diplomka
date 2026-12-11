import js from "@eslint/js";
import globals from "globals";
import tseslint from "typescript-eslint";
import reactHooks from "eslint-plugin-react-hooks";
import reactRefresh from "eslint-plugin-react-refresh";
import i18next from "eslint-plugin-i18next";
import prettier from "eslint-config-prettier";

export default tseslint.config(
    { ignores: ["dist", "public", "src/components/ui"] },
    {
        files: ["**/*.{ts,tsx}"],
        extends: [
            js.configs.recommended,
            tseslint.configs.recommended,
            reactHooks.configs.flat.recommended,
            reactRefresh.configs.vite,
            i18next.configs["flat/recommended"],
        ],
        languageOptions: {
            globals: globals.browser,
        },
    },
    prettier
);
