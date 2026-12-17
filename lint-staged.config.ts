export default {
  "*.{js,ts,mjs,mts,cjs,cts,jsx,tsx}": ["oxlint --fix", "oxfmt --write"],
  "!(pnpm-lock).{json,jsonc,md,yml,yaml}": "oxfmt --write",
};
