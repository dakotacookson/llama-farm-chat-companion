// Report-only ESLint for the Electron main/preload code. Node/Electron
// globals are declared so the output is signal, not a wall of no-undef.
const nodeGlobals = {
  require: "readonly", module: "writable", exports: "writable",
  process: "readonly", __dirname: "readonly", __filename: "readonly",
  Buffer: "readonly", console: "readonly", global: "readonly",
  setTimeout: "readonly", clearTimeout: "readonly", setInterval: "readonly",
  clearInterval: "readonly", URL: "readonly", URLSearchParams: "readonly",
  TextDecoder: "readonly", TextEncoder: "readonly", fetch: "readonly",
  AbortController: "readonly", structuredClone: "readonly",
};

export default [
  {
    files: ["**/*.js"],
    ignores: ["node_modules/**", "dist/**", "build/**", "release/**"],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: "commonjs",
      globals: nodeGlobals,
    },
    rules: {
      "no-undef": "warn",
      "no-unused-vars": ["warn", { args: "none" }],
    },
  },
];
